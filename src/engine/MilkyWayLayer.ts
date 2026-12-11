/**
 * Real Stellarium Milky Way HiPS Survey Dome.
 * Renders the 12 HEALPix Norder0 Milky Way tiles (`public/assets/stellarium/milkyway/Npix0..11.webp`)
 * in exact J2000 equatorial coordinates, smoothly responding to solar twilight,
 * Bortle light pollution, and Night Vision red-light mode.
 */
import * as THREE from 'three';
import { createHealpixSphereGeometry, loadHealpixTileTextures } from './HealpixSphere';

export class MilkyWayLayer {
  public readonly mesh: THREE.Mesh;
  private readonly geometry: THREE.BufferGeometry;
  private readonly materials: THREE.MeshBasicMaterial[];
  private readonly textures: Array<THREE.Texture | null>;

  constructor() {
    this.geometry = createHealpixSphereGeometry({
      radius: 24000,
      subdivisions: 36,
      frame: 'equatorial',
      inward: true,
    });

    this.textures = loadHealpixTileTextures('./assets/stellarium/milkyway', { srgb: true });
    this.materials = this.textures.map(
      (tex) =>
        new THREE.MeshBasicMaterial({
          map: tex,
          color: 0xdbeafe,
          transparent: true,
          opacity: 0.45,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          depthTest: false,
        })
    );

    this.mesh = new THREE.Mesh(this.geometry, this.materials);
    this.mesh.matrixAutoUpdate = false;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -15;
  }

  public update(params: {
    skyMatrix: THREE.Matrix4;
    sunAltDeg: number;
    atmosphereOn: boolean;
    bortleFactor: number;
    nightMode: boolean;
    intensity?: number;
  }): void {
    const darkSkyFactor = params.atmosphereOn
      ? 1.0 - THREE.MathUtils.clamp((params.sunAltDeg + 14) / 11, 0, 1)
      : 1.0;
    const bortleFade = params.atmosphereOn ? 1.0 - params.bortleFactor * 0.78 : 1.0;
    const opacity = THREE.MathUtils.clamp(0.56 * (params.intensity ?? 1.0) * darkSkyFactor * bortleFade, 0, 1.0);

    this.mesh.visible = opacity > 0.01;
    if (!this.mesh.visible) return;

    this.mesh.matrix.copy(params.skyMatrix);
    this.mesh.matrixWorldNeedsUpdate = true;

    const tint = params.nightMode ? 0xb91c1c : 0xdbeafe;
    for (const mat of this.materials) {
      mat.opacity = opacity;
      mat.color.setHex(tint);
    }
  }

  public dispose(): void {
    this.geometry.dispose();
    for (const m of this.materials) m.dispose();
    for (const t of this.textures) t?.dispose();
  }
}
