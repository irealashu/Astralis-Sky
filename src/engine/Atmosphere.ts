/**
 * Procedural Rayleigh + Mie Sky Atmosphere & Milky Way Galactic Band Dome.
 */
import * as THREE from 'three';
import atmoVert from './shaders/atmosphere.vert.glsl?raw';
import atmoFrag from './shaders/atmosphere.frag.glsl?raw';

export class Atmosphere {
  public readonly mesh: THREE.Mesh;
  public readonly geometry: THREE.SphereGeometry;
  public readonly material: THREE.ShaderMaterial;

  constructor() {
    // Large dome sitting just outside the 12,000-unit planetarium star sphere
    this.geometry = new THREE.SphereGeometry(28000, 48, 32);
    this.material = new THREE.ShaderMaterial({
      vertexShader: atmoVert,
      fragmentShader: atmoFrag,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      uniforms: {
        uSunDir: { value: new THREE.Vector3(0, -1, 0) },
        uSunAltitude: { value: -25.0 },
        uAtmosphereOn: { value: 1.0 },
        uBortleFactor: { value: 0.375 },
        uSkyMatrix: { value: new THREE.Matrix4() },
        uNightMode: { value: 0.0 },
      },
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -20;
  }

  public update(params: {
    sunHorDir: THREE.Vector3;
    sunAltDeg: number;
    atmosphereOn: boolean;
    bortleFactor: number;
    skyMatrix: THREE.Matrix4;
    nightMode: boolean;
  }): void {
    const u = this.material.uniforms;
    (u.uSunDir.value as THREE.Vector3).copy(params.sunHorDir);
    u.uSunAltitude.value = params.sunAltDeg;
    u.uAtmosphereOn.value = params.atmosphereOn ? 1.0 : 0.0;
    u.uBortleFactor.value = params.bortleFactor;
    (u.uSkyMatrix.value as THREE.Matrix4).copy(params.skyMatrix);
    u.uNightMode.value = params.nightMode ? 1.0 : 0.0;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
