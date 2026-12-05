/**
 * Procedural 3D Observatory Horizon Silhouette & Cardinal/Intercardinal Markers.
 * 100% procedural geometry — zero external panorama photos.
 */
import * as THREE from 'three';

const CARDINALS: Array<{ label: string; azDeg: number; major: boolean }> = [
  { label: 'N', azDeg: 0, major: true },
  { label: 'NE', azDeg: 45, major: false },
  { label: 'E', azDeg: 90, major: true },
  { label: 'SE', azDeg: 135, major: false },
  { label: 'S', azDeg: 180, major: true },
  { label: 'SW', azDeg: 225, major: false },
  { label: 'W', azDeg: 270, major: true },
  { label: 'NW', azDeg: 315, major: false },
];

export class Landscape {
  public readonly group: THREE.Group;
  private readonly ridgeMesh: THREE.Mesh;
  private readonly groundMesh: THREE.Mesh;
  private readonly horizonRing: THREE.LineLoop;
  private readonly cardinalSprites: THREE.Sprite[] = [];
  private readonly ridgeMat: THREE.MeshBasicMaterial;
  private readonly groundMat: THREE.MeshBasicMaterial;
  private readonly ringMat: THREE.LineBasicMaterial;
  private readonly spriteMats: THREE.SpriteMaterial[] = [];

  constructor() {
    this.group = new THREE.Group();
    const radius = 10400;

    // 1. Procedural low-profile observatory mountain ridge silhouette cylinder
    const segs = 256;
    const positions: number[] = [];
    const indices: number[] = [];
    const bottomY = -radius * 0.45;

    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      // Multi-octave harmonic ridge elevation (~0.4 deg to ~3.2 deg above horizon)
      const ridgeRad =
        0.008 +
        0.015 * Math.sin(a * 3.0 + 0.6) +
        0.011 * Math.cos(a * 7.0 - 1.1) +
        0.007 * Math.sin(a * 13.0 + 2.3) +
        0.004 * Math.cos(a * 23.0 + 0.4) +
        0.0022 * Math.sin(a * 41.0);
      const topY = radius * Math.max(0.002, ridgeRad);

      const x = radius * Math.sin(a);
      const z = -radius * Math.cos(a);
      positions.push(x, topY, z);
      positions.push(x, bottomY, z);

      if (i < segs) {
        const base = i * 2;
        indices.push(base, base + 1, base + 2);
        indices.push(base + 1, base + 3, base + 2);
      }
    }

    const ridgeGeo = new THREE.BufferGeometry();
    ridgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    ridgeGeo.setIndex(indices);

    this.ridgeMat = new THREE.MeshBasicMaterial({
      color: 0x05080f,
      side: THREE.DoubleSide,
      depthWrite: true,
      depthTest: true,
    });
    this.ridgeMesh = new THREE.Mesh(ridgeGeo, this.ridgeMat);
    this.ridgeMesh.renderOrder = 6;
    this.group.add(this.ridgeMesh);

    // 2. Solid nadir hemisphere cap so stars below ground never bleed through
    const groundGeo = new THREE.SphereGeometry(radius * 0.99, 32, 16, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5);
    this.groundMat = new THREE.MeshBasicMaterial({
      color: 0x04060b,
      side: THREE.BackSide,
      depthWrite: true,
    });
    this.groundMesh = new THREE.Mesh(groundGeo, this.groundMat);
    this.groundMesh.renderOrder = 5;
    this.group.add(this.groundMesh);

    // 3. Hairline horizon azimuth accent ring at Alt = 0 deg
    const ringPts: THREE.Vector3[] = [];
    for (let i = 0; i < 180; i++) {
      const a = (i / 180) * Math.PI * 2;
      ringPts.push(new THREE.Vector3(radius * 0.96 * Math.sin(a), 0, -radius * 0.96 * Math.cos(a)));
    }
    const ringGeo = new THREE.BufferGeometry().setFromPoints(ringPts);
    this.ringMat = new THREE.LineBasicMaterial({
      color: 0x3b82f6,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    });
    this.horizonRing = new THREE.LineLoop(ringGeo, this.ringMat);
    this.horizonRing.renderOrder = 7;
    this.group.add(this.horizonRing);

    // 4. Crisp cardinal & intercardinal markers floating just along the horizon
    for (const c of CARDINALS) {
      const tex = this.createCardinalTexture(c.label, c.major);
      const mat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        opacity: c.major ? 0.88 : 0.48,
      });
      this.spriteMats.push(mat);
      const sprite = new THREE.Sprite(mat);
      const azRad = (c.azDeg * Math.PI) / 180;
      const dist = radius * 0.92;
      sprite.position.set(dist * Math.sin(azRad), dist * 0.022, -dist * Math.cos(azRad));
      const scale = c.major ? 460 : 340;
      sprite.scale.set(scale, scale * 0.5, 1);
      sprite.renderOrder = 8;
      this.cardinalSprites.push(sprite);
      this.group.add(sprite);
    }
  }

  private createCardinalTexture(label: string, major: boolean): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 80;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.font = major
        ? '600 36px "JetBrains Mono", monospace'
        : '500 24px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = label === 'N' ? '#f87171' : major ? '#cbd5e1' : '#94a3b8';
      ctx.fillText(label, canvas.width / 2, canvas.height / 2);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  public update(params: {
    visible: boolean;
    sunAltDeg: number;
    atmosphereOn: boolean;
    nightMode: boolean;
  }): void {
    this.group.visible = params.visible;
    if (!params.visible) return;

    const dayTint = params.atmosphereOn
      ? THREE.MathUtils.clamp((params.sunAltDeg + 8) / 22, 0, 1)
      : 0;

    if (params.nightMode) {
      this.ridgeMat.color.setRGB(0.05 + dayTint * 0.04, 0.005, 0.004);
      this.groundMat.color.setRGB(0.03, 0.003, 0.003);
      this.ringMat.color.setHex(0xb91c1c);
      for (const m of this.spriteMats) m.color.setHex(0xff3333);
    } else {
      this.ridgeMat.color.setRGB(
        0.02 + dayTint * 0.045,
        0.03 + dayTint * 0.058,
        0.055 + dayTint * 0.075
      );
      this.groundMat.color.setRGB(0.014, 0.02, 0.035);
      this.ringMat.color.setHex(0x60a5fa);
      for (const m of this.spriteMats) m.color.setHex(0xffffff);
    }
  }

  public dispose(): void {
    this.ridgeMesh.geometry.dispose();
    this.ridgeMat.dispose();
    this.groundMesh.geometry.dispose();
    this.groundMat.dispose();
    this.horizonRing.geometry.dispose();
    this.ringMat.dispose();
    for (const m of this.spriteMats) {
      m.map?.dispose();
      m.dispose();
    }
  }
}
