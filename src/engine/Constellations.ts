/**
 * IAU Constellation Renderer:
 * Crisp sky-projected constellation lines & minimalist procedural geometric art on the celestial dome.
 */
import * as THREE from 'three';
import type { ConstellationData } from '../types/catalog';

export class ConstellationsLayer {
  public readonly group: THREE.Group;

  private linesDome: THREE.LineSegments | null = null;
  private artDome: THREE.LineSegments | null = null;

  private readonly lineMat: THREE.LineBasicMaterial;
  private readonly artMat: THREE.LineBasicMaterial;

  constructor() {
    this.group = new THREE.Group();
    this.group.matrixAutoUpdate = false;

    this.lineMat = new THREE.LineBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });

    this.artMat = new THREE.LineBasicMaterial({
      color: 0x93c5fd,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    });
  }

  public setData(constellations: ConstellationData[]): void {
    this.disposeGeometries();

    const domeSegs: number[] = [];
    const domeArt: number[] = [];
    const R = 11550;

    const pushNormalized = (arr: number[], x: number, y: number, z: number) => {
      const d = Math.hypot(x, y, z);
      if (d < 1e-6) return;
      const inv = R / d;
      arr.push(x * inv, y * inv, z * inv);
    };

    for (const c of constellations) {
      for (const seg of c.segments3d) {
        if (seg.length < 6) continue;
        const [x1, y1, z1, x2, y2, z2] = seg;
        pushNormalized(domeSegs, x1, y1, z1);
        pushNormalized(domeSegs, x2, y2, z2);
      }

      // Procedural minimalist geometric constellation art (original polygonal star-web envelopes)
      if (c.artLoops && c.artLoops.length > 0) {
        for (const loop of c.artLoops) {
          if (loop.length < 3) continue;
          let cx = 0;
          let cy = 0;
          let cz = 0;
          for (const p of loop) {
            cx += p[0];
            cy += p[1];
            cz += p[2];
          }
          cx /= loop.length;
          cy /= loop.length;
          cz /= loop.length;

          for (let i = 0; i < loop.length; i++) {
            const a = loop[i];
            const b = loop[(i + 1) % loop.length];
            pushNormalized(domeArt, a[0], a[1], a[2]);
            pushNormalized(domeArt, b[0], b[1], b[2]);

            // Subtle geometric internal spoke toward centroid
            pushNormalized(domeArt, a[0], a[1], a[2]);
            pushNormalized(domeArt, cx, cy, cz);
          }
        }
      }
    }

    const buildSegs = (arr: number[], mat: THREE.LineBasicMaterial) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
      const mesh = new THREE.LineSegments(geo, mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 2;
      return mesh;
    };

    this.linesDome = buildSegs(domeSegs, this.lineMat);
    this.artDome = buildSegs(domeArt, this.artMat);

    this.group.add(this.linesDome, this.artDome);
  }

  public update(params: {
    showLines: boolean;
    showArt: boolean;
    skyMatrix: THREE.Matrix4;
    nightMode: boolean;
    sunAltDeg: number;
    atmosphereOn: boolean;
  }): void {
    const dayFade = params.atmosphereOn
      ? 1.0 - THREE.MathUtils.clamp((params.sunAltDeg + 10) / 14, 0, 0.85)
      : 1.0;

    if (params.nightMode) {
      this.lineMat.color.setHex(0xef4444);
      this.artMat.color.setHex(0xb91c1c);
    } else {
      this.lineMat.color.setHex(0x7dd3fc);
      this.artMat.color.setHex(0x60a5fa);
    }
    this.lineMat.opacity = 0.34 * dayFade;
    this.artMat.opacity = 0.17 * dayFade;

    if (this.linesDome) this.linesDome.visible = params.showLines;
    if (this.artDome) this.artDome.visible = params.showArt;

    this.group.matrix.copy(params.skyMatrix);
    this.group.matrixWorldNeedsUpdate = true;
  }

  private disposeGeometries(): void {
    for (const m of [this.linesDome, this.artDome]) {
      if (m) {
        this.group.remove(m);
        m.geometry.dispose();
      }
    }
    this.linesDome = null;
    this.artDome = null;
  }

  public dispose(): void {
    this.disposeGeometries();
    this.lineMat.dispose();
    this.artMat.dispose();
  }
}
