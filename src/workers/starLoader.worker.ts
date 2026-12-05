/**
 * Web Worker that progressively fetches & unpacks the 1,000,000-star binary catalog
 * (stars_tier0.bin -> stars_tier1..10.bin) off the main thread and posts zero-copy
 * transferable TypedArrays back to the GPU StarField buffer.
 *
 * Binary record format (Little-Endian):
 *   Header (16 bytes): "STAR" (4B), version uint32 (4B), count uint32 (4B), reserved uint32 (4B)
 *   Per-star (24 bytes): x, y, z (3x float32), absMag (float32), appMag (float32),
 *                        r, g, b (3x uint8), spectralClass (uint8: 0=O..6=M)
 */
import type { CatalogManifest, StarWorkerMessage } from '../types/catalog';

const MAGIC_STAR = 0x52415453; // "STAR" in Little-Endian ASCII ('S'=0x53,'T'=0x54,'A'=0x41,'R'=0x52)

function unpackBinaryTier(buffer: ArrayBuffer): {
  count: number;
  positions: Float32Array;
  absMag: Float32Array;
  appMag: Float32Array;
  colors: Uint8Array;
  spectral: Uint8Array;
} {
  if (buffer.byteLength < 16) {
    throw new Error('Binary star tier too small (< 16 bytes header).');
  }
  const view = new DataView(buffer);
  const magic = view.getUint32(0, true);
  if (magic !== MAGIC_STAR) {
    throw new Error(`Invalid star binary magic: 0x${magic.toString(16)}`);
  }
  const count = view.getUint32(8, true);
  const expectedBytes = 16 + count * 24;
  const safeCount =
    buffer.byteLength >= expectedBytes
      ? count
      : Math.floor((buffer.byteLength - 16) / 24);

  const positions = new Float32Array(safeCount * 3);
  const absMag = new Float32Array(safeCount);
  const appMag = new Float32Array(safeCount);
  const colors = new Uint8Array(safeCount * 3);
  const spectral = new Uint8Array(safeCount);
  const bytes = new Uint8Array(buffer);

  let ptr = 16;
  for (let i = 0; i < safeCount; i++) {
    const i3 = i * 3;
    positions[i3] = view.getFloat32(ptr, true);
    positions[i3 + 1] = view.getFloat32(ptr + 4, true);
    positions[i3 + 2] = view.getFloat32(ptr + 8, true);
    absMag[i] = view.getFloat32(ptr + 12, true);
    appMag[i] = view.getFloat32(ptr + 16, true);
    colors[i3] = bytes[ptr + 20];
    colors[i3 + 1] = bytes[ptr + 21];
    colors[i3 + 2] = bytes[ptr + 22];
    spectral[i] = bytes[ptr + 23];
    ptr += 24;
  }

  return { count: safeCount, positions, absMag, appMag, colors, spectral };
}

/** Deterministic PRNG fallback if public/data/ is unavailable */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SPEC_RGB: [number, number, number][] = [
  [155, 176, 255],
  [170, 191, 255],
  [202, 215, 255],
  [248, 247, 255],
  [255, 244, 234],
  [255, 210, 161],
  [255, 204, 111],
];

function generateFallbackTier(tierId: number, count: number): {
  positions: Float32Array;
  absMag: Float32Array;
  appMag: Float32Array;
  colors: Uint8Array;
  spectral: Uint8Array;
} {
  const rng = mulberry32(20260401 + tierId * 7919);
  const positions = new Float32Array(count * 3);
  const absMag = new Float32Array(count);
  const appMag = new Float32Array(count);
  const colors = new Uint8Array(count * 3);
  const spectral = new Uint8Array(count);

  for (let i = 0; i < count; i++) {
    const u = rng();
    const specIdx = u < 0.01 ? 0 : u < 0.04 ? 1 : u < 0.11 ? 2 : u < 0.22 ? 3 : u < 0.42 ? 4 : u < 0.68 ? 5 : 6;
    const distLy = 6 + Math.pow(rng(), 2.2) * (tierId === 0 ? 600 : 4200);
    const ra = rng() * Math.PI * 2;
    const sinDec = rng() * 2 - 1;
    const dec = Math.asin(sinDec);
    const cosDec = Math.cos(dec);
    const i3 = i * 3;
    positions[i3] = distLy * cosDec * Math.cos(ra);
    positions[i3 + 1] = distLy * sinDec;
    positions[i3 + 2] = -distLy * cosDec * Math.sin(ra);

    const baseAbs = [-4.2, -1.4, 1.3, 3.2, 4.8, 6.8, 10.4][specIdx] + (rng() - 0.5) * 1.4;
    const distPc = Math.max(1.3, distLy / 3.26156);
    absMag[i] = baseAbs;
    appMag[i] = baseAbs + 5 * Math.log10(distPc) - 5;
    const [r, g, b] = SPEC_RGB[specIdx];
    colors[i3] = r;
    colors[i3 + 1] = g;
    colors[i3 + 2] = b;
    spectral[i] = specIdx;
  }

  return { positions, absMag, appMag, colors, spectral };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runLoader(baseUrl: string) {
  const resolveDataUrl = (relPath: string) =>
    baseUrl ? new URL(relPath, baseUrl).toString() : `./${relPath}`;

  let manifest: CatalogManifest | null = null;
  try {
    const res = await fetch(resolveDataUrl('data/manifest.json'));
    if (res.ok) {
      manifest = (await res.json()) as CatalogManifest;
    }
  } catch {
    manifest = null;
  }

  if (manifest && Array.isArray(manifest.tiers) && manifest.tiers.length > 0) {
    let offset = 0;
    const totalTiers = manifest.tiers.length;
    const totalStars = manifest.totalStars;

    for (const tier of manifest.tiers) {
      try {
        const res = await fetch(resolveDataUrl(`data/${tier.file}`));
        if (!res.ok) throw new Error(`HTTP ${res.status} loading ${tier.file}`);
        const buf = await res.arrayBuffer();
        const unpacked = unpackBinaryTier(buf);

        const msg: StarWorkerMessage = {
          type: 'tier',
          tierId: tier.id,
          totalTiers,
          offset,
          count: unpacked.count,
          totalStars,
          positions: unpacked.positions,
          absMag: unpacked.absMag,
          appMag: unpacked.appMag,
          colors: unpacked.colors,
          spectral: unpacked.spectral,
        };

        (self as unknown as Worker).postMessage(msg, [
          unpacked.positions.buffer,
          unpacked.absMag.buffer,
          unpacked.appMag.buffer,
          unpacked.colors.buffer,
          unpacked.spectral.buffer,
        ]);

        offset += unpacked.count;
        // Brief pause between background chunks so GPU bufferSubData stays at 60 FPS
        if (tier.id >= 0) {
          await sleep(tier.id === 0 ? 32 : 18);
        }
      } catch (err) {
        const errorMsg: StarWorkerMessage = {
          type: 'error',
          message: err instanceof Error ? err.message : `Failed to load ${tier.file}`,
        };
        (self as unknown as Worker).postMessage(errorMsg);
      }
    }

    const done: StarWorkerMessage = {
      type: 'done',
      totalLoaded: offset,
      source: manifest.source,
    };
    (self as unknown as Worker).postMessage(done);
    return;
  }

  // Fallback: generate lightweight synthetic neighborhood in-worker if public/data/ is absent
  const fallbackTiers = [50000, 100000, 100000];
  const totalStars = fallbackTiers.reduce((a, b) => a + b, 0);
  let offset = 0;
  for (let t = 0; t < fallbackTiers.length; t++) {
    const count = fallbackTiers[t];
    const data = generateFallbackTier(t, count);
    const msg: StarWorkerMessage = {
      type: 'tier',
      tierId: t,
      totalTiers: fallbackTiers.length,
      offset,
      count,
      totalStars,
      ...data,
    };
    (self as unknown as Worker).postMessage(msg, [
      data.positions.buffer,
      data.absMag.buffer,
      data.appMag.buffer,
      data.colors.buffer,
      data.spectral.buffer,
    ]);
    offset += count;
    await sleep(30);
  }
  const done: StarWorkerMessage = {
    type: 'done',
    totalLoaded: offset,
    source: 'In-Browser Synthetic Fallback',
  };
  (self as unknown as Worker).postMessage(done);
}

self.onmessage = (event: MessageEvent<{ type: string; baseUrl?: string }>) => {
  if (event.data?.type === 'start') {
    const baseUrl = event.data.baseUrl ?? '';
    void runLoader(baseUrl);
  }
};
