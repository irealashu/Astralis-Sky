/**
 * IAU Constellation Lines Renderer:
 * Crisp sky-projected constellation stick figures on the celestial dome.
 */
import * as THREE from 'three';
import type { ConstellationData } from '../types/catalog';

export class ConstellationsLayer {
  public readonly group: THREE.Group;
  private linesDome: THREE.LineSegments | null = null;
  private readonly lineMat: THREE.LineBasicMaterial;

  constructor() {
    this.group = new THREE.Group();
    this.group.matrixAutoUpdate = false;

    this.lineMat = new THREE.LineBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
  }

  public setData(constellations: ConstellationData[]): void {
    if (this.linesDome) {
      this.group.remove(this.linesDome);
      this.linesDome.geometry.dispose();
      this.linesDome = null;
    }

    const domeSegs: number[] = [];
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
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(domeSegs, 3));
    this.linesDome = new THREE.LineSegments(geo, this.lineMat);
    this.linesDome.frustumCulled = false;
    this.linesDome.renderOrder = 2;
    this.group.add(this.linesDome);
  }

  public update(params: {
    showLines: boolean;
    skyMatrix: THREE.Matrix4;
    nightMode: boolean;
    sunAltDeg: number;
    atmosphereOn: boolean;
    lineOpacity?: number;
  }): void {
    const dayFade = params.atmosphereOn
      ? 1.0 - THREE.MathUtils.clamp((params.sunAltDeg + 10) / 14, 0, 0.88)
      : 1.0;

    this.lineMat.color.setHex(params.nightMode ? 0xef4444 : 0x7dd3fc);
    this.lineMat.opacity = (params.lineOpacity ?? 0.42) * dayFade;

    if (this.linesDome) this.linesDome.visible = params.showLines;

    this.group.matrix.copy(params.skyMatrix);
    this.group.matrixWorldNeedsUpdate = true;
  }

  public dispose(): void {
    if (this.linesDome) {
      this.group.remove(this.linesDome);
      this.linesDome.geometry.dispose();
      this.linesDome = null;
    }
    this.lineMat.dispose();
  }
}
