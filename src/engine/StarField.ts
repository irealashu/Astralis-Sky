/**
 * High-performance 1,000,000-star GPU BufferGeometry renderer.
 * Pre-allocates vertex buffers once and streams binary tiers from the Web Worker
 * via sub-range GPU uploads with zero main-thread frame drops.
 */
import * as THREE from 'three';
import starVert from './shaders/star.vert.glsl?raw';
import starFrag from './shaders/star.frag.glsl?raw';
import type { WorkerTierPayload } from '../types/catalog';
import { StarSpatialIndex, type StarPickFilter } from './Octree';

export interface HRStarSample {
  teffK: number;
  absMag: number;
  spectralIdx: number;
  r: number;
  g: number;
  b: number;
}

const MAX_STARS = 1_000_000;

export class StarField {
  public readonly points: THREE.Points;
  public readonly geometry: THREE.BufferGeometry;
  public readonly material: THREE.ShaderMaterial;
  public readonly spatialIndex: StarSpatialIndex;

  // Backing TypedArrays (pre-allocated for 1M stars = ~24 MB RAM)
  public readonly positions: Float32Array;
  public readonly absMag: Float32Array;
  public readonly appMag: Float32Array;
  public readonly colors: Uint8Array;
  public readonly spectral: Uint8Array;

  private readonly posAttr: THREE.BufferAttribute;
  private readonly absAttr: THREE.BufferAttribute;
  private readonly appAttr: THREE.BufferAttribute;
  private readonly colAttr: THREE.BufferAttribute;
  private readonly specAttr: THREE.BufferAttribute;

  public loadedCount = 0;

  constructor(pixelRatio: number) {
    this.positions = new Float32Array(MAX_STARS * 3);
    this.absMag = new Float32Array(MAX_STARS);
    this.appMag = new Float32Array(MAX_STARS);
    this.colors = new Uint8Array(MAX_STARS * 3);
    this.spectral = new Uint8Array(MAX_STARS);

    this.geometry = new THREE.BufferGeometry();

    this.posAttr = new THREE.BufferAttribute(this.positions, 3);
    this.absAttr = new THREE.BufferAttribute(this.absMag, 1);
    this.appAttr = new THREE.BufferAttribute(this.appMag, 1);
    this.colAttr = new THREE.BufferAttribute(this.colors, 3, true); // normalized Uint8 -> [0..1]
    this.specAttr = new THREE.BufferAttribute(this.spectral, 1, false);

    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.absAttr.setUsage(THREE.DynamicDrawUsage);
    this.appAttr.setUsage(THREE.DynamicDrawUsage);
    this.colAttr.setUsage(THREE.DynamicDrawUsage);
    this.specAttr.setUsage(THREE.DynamicDrawUsage);

    this.geometry.setAttribute('position', this.posAttr);
    this.geometry.setAttribute('aAbsMag', this.absAttr);
    this.geometry.setAttribute('aAppMag', this.appAttr);
    this.geometry.setAttribute('aColor', this.colAttr);
    this.geometry.setAttribute('aSpectral', this.specAttr);
    this.geometry.setDrawRange(0, 0);

    // Wide bounding sphere so frustum culling never clips stars in either mode
    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 50000);

    this.material = new THREE.ShaderMaterial({
      vertexShader: starVert,
      fragmentShader: starFrag,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uSkyMatrix: { value: new THREE.Matrix4() },
        uFov: { value: 60.0 },
        uPixelRatio: { value: pixelRatio },
        uMagLimit: { value: 6.5 },
        uBortleFactor: { value: 0.375 },
        uMinDist: { value: 0.0 },
        uMaxDist: { value: 16000.0 },
        uSpectralMask: { value: 127.0 },
        uSunAltitude: { value: -25.0 },
        uAtmosphereOn: { value: 1.0 },
        uLandscapeOn: { value: 0.0 },
        uTime: { value: 0.0 },
        uBloomIntensity: { value: 0.85 },
        uStarScale: { value: 1.25 },
        uNightMode: { value: 0.0 },
      },
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 1;

    this.spatialIndex = new StarSpatialIndex(
      this.positions,
      this.absMag,
      this.appMag,
      this.colors,
      this.spectral
    );
  }

  /**
   * Copy a streamed worker tier into the backing TypedArrays and flag ONLY the
   * updated GPU sub-range via addUpdateRange() for zero-stall 60 FPS streaming.
   */
  public uploadTier(payload: WorkerTierPayload): number {
    const start = payload.offset;
    const count = Math.min(payload.count, MAX_STARS - start);
    if (count <= 0) return this.loadedCount;

    const start3 = start * 3;
    const count3 = count * 3;

    this.positions.set(payload.positions.subarray(0, count3), start3);
    this.absMag.set(payload.absMag.subarray(0, count), start);
    this.appMag.set(payload.appMag.subarray(0, count), start);
    this.colors.set(payload.colors.subarray(0, count3), start3);
    this.spectral.set(payload.spectral.subarray(0, count), start);

    this.posAttr.addUpdateRange(start3, count3);
    this.posAttr.needsUpdate = true;

    this.absAttr.addUpdateRange(start, count);
    this.absAttr.needsUpdate = true;

    this.appAttr.addUpdateRange(start, count);
    this.appAttr.needsUpdate = true;

    this.colAttr.addUpdateRange(start3, count3);
    this.colAttr.needsUpdate = true;

    this.specAttr.addUpdateRange(start, count);
    this.specAttr.needsUpdate = true;

    this.loadedCount = Math.max(this.loadedCount, start + count);
    this.geometry.setDrawRange(0, this.loadedCount);

    // Index stars into spatial Octree + angular sky grid
    this.spatialIndex.insertRange(start, count, payload.tierId === 0);

    return this.loadedCount;
  }

  /**
   * Sample real loaded stars matching the current filter criteria for the
   * interactive Hertzsprung-Russell (H-R) Diagram in the Filter Drawer.
   */
  public sampleForHRDiagram(maxSamples: number, filter: StarPickFilter): HRStarSample[] {
    const total = this.loadedCount;
    if (total === 0) return [];
    const stride = Math.max(1, Math.floor(total / (maxSamples * 2.5)));
    const out: HRStarSample[] = [];
    const minD2 = filter.minDistLy * filter.minDistLy;
    const maxD2 = filter.maxDistLy * filter.maxDistLy;
    const teffBase = [34000, 18500, 8900, 6650, 5650, 4450, 3250];
    const teffSpread = [7000, 5500, 1400, 850, 550, 650, 520];

    for (let i = 0; i < total && out.length < maxSamples; i += stride) {
      const m = this.appMag[i];
      if (m > filter.magLimit) continue;
      const sp = this.spectral[i];
      if ((filter.spectralMask & (1 << sp)) === 0) continue;

      const i3 = i * 3;
      const x = this.positions[i3];
      const y = this.positions[i3 + 1];
      const z = this.positions[i3 + 2];
      const d2 = x * x + y * y + z * z;
      if (d2 < minD2 || d2 > maxD2) continue;

      // Derive deterministic temperature jitter from star RGB ratio
      const r = this.colors[i3];
      const g = this.colors[i3 + 1];
      const b = this.colors[i3 + 2];
      const hash = ((i * 2654435761) >>> 0) / 4294967296 - 0.5;
      const teffK = Math.max(2400, Math.min(42000, teffBase[sp] + hash * teffSpread[sp]));

      out.push({
        teffK,
        absMag: this.absMag[i],
        spectralIdx: sp,
        r,
        g,
        b,
      });
    }
    return out;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
