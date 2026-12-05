/**
 * Angular Sky Grid Spatial Index for <1ms Planetarium celestial-sphere star picking.
 *
 * Stores integer star indices referencing the central StarField typed buffers
 * to keep memory overhead minimal and raycast performance instantaneous.
 */
import * as THREE from 'three';

export interface StarPickFilter {
  magLimit: number;
  minDistLy: number;
  maxDistLy: number;
  spectralMask: number;
}

export interface StarPickResult {
  starIndex: number;
  x: number;
  y: number;
  z: number;
  appMag: number;
  absMag: number;
  spectralIdx: number;
  r: number;
  g: number;
  b: number;
  score: number;
}

export class StarSpatialIndex {
  // Angular grid for Planetarium picking: 72 RA bins (5 deg) x 36 Dec bins (5 deg)
  private readonly raBins = 72;
  private readonly decBins = 36;
  private readonly skyBuckets: number[][];

  // Reference views into StarField's backing typed arrays
  private positions: Float32Array;
  private absMag: Float32Array;
  private appMag: Float32Array;
  private colors: Uint8Array;
  private spectral: Uint8Array;

  constructor(
    positions: Float32Array,
    absMag: Float32Array,
    appMag: Float32Array,
    colors: Uint8Array,
    spectral: Uint8Array
  ) {
    this.positions = positions;
    this.absMag = absMag;
    this.appMag = appMag;
    this.colors = colors;
    this.spectral = spectral;

    this.skyBuckets = Array.from({ length: this.raBins * this.decBins }, () => []);
  }

  /**
   * Incrementally index a newly loaded tier chunk.
   * Tier 0 (50k brightest/nearest stars) is 100% indexed.
   * For background tiers 1..10, index stars bright enough or close enough
   * to be realistically clickable (appMag <= 10.5 or dist <= 300 ly), keeping
   * insertion <2ms per chunk while covering every visible interactive star.
   */
  public insertRange(offset: number, count: number, isTier0: boolean): void {
    const pos = this.positions;
    const app = this.appMag;
    for (let i = 0; i < count; i++) {
      const idx = offset + i;
      const i3 = idx * 3;
      const x = pos[i3];
      const y = pos[i3 + 1];
      const z = pos[i3 + 2];
      const m = app[idx];

      if (!isTier0) {
        const d2 = x * x + y * y + z * z;
        if (m > 10.5 && d2 > 300 * 300) continue;
      }

      const d = Math.hypot(x, y, z);
      if (d > 1e-6) {
        const dec = Math.asin(Math.max(-1, Math.min(1, y / d))); // [-pi/2, pi/2]
        let ra = Math.atan2(-z, x);
        if (ra < 0) ra += Math.PI * 2;
        const rBin = Math.min(this.raBins - 1, Math.floor((ra / (Math.PI * 2)) * this.raBins));
        const dBin = Math.min(
          this.decBins - 1,
          Math.floor(((dec + Math.PI * 0.5) / Math.PI) * this.decBins)
        );
        this.skyBuckets[dBin * this.raBins + rBin].push(idx);
      }
    }
  }

  /**
   * Planetarium mode picking: given a unit J2000 equatorial ray direction `eqDir`,
   * finds the best matching star within `maxAngleRad` (weighted toward brighter stars
   * near the click cursor). Runs in <1ms.
   */
  public pickPlanetarium(
    eqDir: THREE.Vector3,
    maxAngleRad: number,
    filter: StarPickFilter
  ): StarPickResult | null {
    const dec = Math.asin(Math.max(-1, Math.min(1, eqDir.y)));
    let ra = Math.atan2(-eqDir.z, eqDir.x);
    if (ra < 0) ra += Math.PI * 2;

    const dBinCenter = Math.min(
      this.decBins - 1,
      Math.floor(((dec + Math.PI * 0.5) / Math.PI) * this.decBins)
    );
    const rBinCenter = Math.min(
      this.raBins - 1,
      Math.floor((ra / (Math.PI * 2)) * this.raBins)
    );

    const decStepRad = Math.PI / this.decBins;
    const dSpan = Math.max(1, Math.ceil(maxAngleRad / decStepRad));
    const cosDec = Math.max(0.08, Math.cos(dec));
    const raStepRad = (Math.PI * 2) / this.raBins;
    const rSpan = Math.min(
      Math.floor(this.raBins / 2),
      Math.max(1, Math.ceil(maxAngleRad / (raStepRad * cosDec)))
    );

    const cosMax = Math.cos(maxAngleRad);
    const pos = this.positions;
    const app = this.appMag;
    const spec = this.spectral;
    const minD2 = filter.minDistLy * filter.minDistLy;
    const maxD2 = filter.maxDistLy * filter.maxDistLy;

    let bestIdx = -1;
    let bestScore = Infinity;

    for (let dd = -dSpan; dd <= dSpan; dd++) {
      const db = dBinCenter + dd;
      if (db < 0 || db >= this.decBins) continue;
      const nearPole = db <= 1 || db >= this.decBins - 2;
      const rStart = nearPole ? 0 : -rSpan;
      const rEnd = nearPole ? this.raBins - 1 : rSpan;

      for (let dr = rStart; dr <= rEnd; dr++) {
        const rb = nearPole ? dr : (rBinCenter + dr + this.raBins) % this.raBins;
        const bucket = this.skyBuckets[db * this.raBins + rb];
        for (let k = 0; k < bucket.length; k++) {
          const idx = bucket[k];
          const m = app[idx];
          if (m > filter.magLimit) continue;
          const sp = spec[idx];
          if ((filter.spectralMask & (1 << sp)) === 0) continue;

          const i3 = idx * 3;
          const x = pos[i3];
          const y = pos[i3 + 1];
          const z = pos[i3 + 2];
          const d2 = x * x + y * y + z * z;
          if (d2 < minD2 || d2 > maxD2 || d2 < 1e-9) continue;

          const invD = 1 / Math.sqrt(d2);
          const dot = (x * eqDir.x + y * eqDir.y + z * eqDir.z) * invD;
          if (dot < cosMax) continue;

          const ang = Math.acos(Math.min(1, dot));
          const magPenalty = Math.max(0, m + 1.5) * (maxAngleRad * 0.045);
          const score = ang + magPenalty;
          if (score < bestScore) {
            bestScore = score;
            bestIdx = idx;
          }
        }
      }
    }

    if (bestIdx === -1) return null;
    const i3 = bestIdx * 3;
    return {
      starIndex: bestIdx,
      x: this.positions[i3],
      y: this.positions[i3 + 1],
      z: this.positions[i3 + 2],
      appMag: this.appMag[bestIdx],
      absMag: this.absMag[bestIdx],
      spectralIdx: this.spectral[bestIdx],
      r: this.colors[i3],
      g: this.colors[i3 + 1],
      b: this.colors[i3 + 2],
      score: bestScore,
    };
  }
}
