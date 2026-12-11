/**
 * 3D Stellarium-Powered Solar System Renderer:
 *  - Sun: 3D HEALPix-textured solar photosphere + additive Stellarium corona sprite
 *  - Moon: 3D HEALPix-textured lunar sphere with NASA CGI Moon Kit albedo + normal map
 *          and real 3D directional solar phase illumination + subtle earthshine
 *  - 7 Planets (Mercury..Neptune): Real 3D HEALPix-textured spheres with axial tilt,
 *    continuous rotation, Saturn's 3D textured ring system, Mars atmospheric rim,
 *    and wide-FOV optical glare halos that smoothly reveal the 3D discs on zoom.
 */
import * as THREE from 'three';
import type { SolarBodyId, SolarSystemBodyState } from '../astronomy/solarSystem';
import { createHealpixSphereGeometry, loadHealpixTileTextures } from './HealpixSphere';

interface PlanetRenderUnit {
  id: SolarBodyId;
  root: THREE.Group;
  tiltGroup: THREE.Group;
  sphereMesh: THREE.Mesh;
  materials: Array<THREE.MeshStandardMaterial | THREE.MeshBasicMaterial>;
  textures: Array<THREE.Texture | null>;
  normalTextures: Array<THREE.Texture | null>;
  haloSprite: THREE.Sprite;
  extraMesh?: THREE.Object3D;
  siderealPeriodSec: number;
  baseColorHex: number;
}

const AXIAL_TILT_DEG: Record<SolarBodyId, number> = {
  sun: 7.25,
  moon: 6.68,
  mercury: 0.03,
  venus: 177.4,
  mars: 25.19,
  jupiter: 3.13,
  saturn: 26.73,
  uranus: 97.77,
  neptune: 28.32,
};

// Real sidereal rotation periods in seconds (negative = retrograde; 0 = tidally locked Moon)
const SIDEREAL_PERIOD_SEC: Record<SolarBodyId, number> = {
  sun: 25.38 * 86400,
  moon: 0,
  mercury: 58.646 * 86400,
  venus: -243.025 * 86400,
  mars: 24.6229 * 3600,
  jupiter: 9.925 * 3600,
  saturn: 10.656 * 3600,
  uranus: -17.24 * 3600,
  neptune: 16.11 * 3600,
};

const J2000_MS = Date.UTC(2000, 0, 1, 12, 0, 0);

const BODY_COLORS: Record<SolarBodyId, number> = {
  sun: 0xfff4d2,
  moon: 0xe8ecf4,
  mercury: 0xc8bfb3,
  venus: 0xf6e6c2,
  mars: 0xe6845c,
  jupiter: 0xe4c8a0,
  saturn: 0xebd7aa,
  uranus: 0xa4dfe8,
  neptune: 0x6296f5,
};

function createSaturnRingGeometry(innerR: number, outerR: number, segments = 80): THREE.BufferGeometry {
  const geo = new THREE.RingGeometry(innerR, outerR, segments, 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const r = v.length();
    const rNorm = THREE.MathUtils.clamp((r - innerR) / (outerR - innerR), 0, 1);
    // Stellarium's saturn_rings.png is a vertical radial strip (inner edge at bottom, outer at top)
    uv.setXY(i, 0.5, 1.0 - rNorm);
  }
  uv.needsUpdate = true;
  // Lay flat in XZ plane (equatorial plane of Saturn)
  geo.rotateX(-Math.PI / 2);
  return geo;
}

export class SolarSystemLayer {
  public readonly group: THREE.Group;
  private readonly units = new Map<SolarBodyId, PlanetRenderUnit>();
  private readonly sharedSphereGeo: THREE.BufferGeometry;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly ambientLight: THREE.AmbientLight;
  private readonly haloTex: THREE.Texture;
  private readonly coronaTex: THREE.Texture;
  private readonly saturnRingTex: THREE.Texture;
  private readonly marsAtmoTex: THREE.Texture;
  private readonly tmpVec = new THREE.Vector3();
  private readonly tmpSunHor = new THREE.Vector3(0, 1, 0);

  constructor() {
    this.group = new THREE.Group();

    // Shared 12-face HEALPix unit sphere (subdivisions = 14 -> smooth 3D planetary spheres)
    this.sharedSphereGeo = createHealpixSphereGeometry({
      radius: 1.0,
      subdivisions: 14,
      frame: 'planet',
      inward: false,
    });

    // Real 3D solar lighting for planets & Moon (balanced ambient so planets are always crisply legible)
    this.sunLight = new THREE.DirectionalLight(0xfff9ee, 3.2);
    this.sunLight.position.set(1, 0.5, 0.5);
    this.ambientLight = new THREE.AmbientLight(0x3a4a68, 0.72);
    this.group.add(this.sunLight, this.ambientLight);

    const loader = new THREE.TextureLoader();
    this.haloTex = loader.load('./assets/stellarium/textures/halo.png');
    this.haloTex.colorSpace = THREE.SRGBColorSpace;
    this.coronaTex = loader.load('./assets/stellarium/textures/corona.jpg');
    this.coronaTex.colorSpace = THREE.SRGBColorSpace;
    this.saturnRingTex = loader.load('./assets/stellarium/textures/saturn_rings.png');
    this.saturnRingTex.colorSpace = THREE.SRGBColorSpace;
    this.saturnRingTex.wrapS = THREE.ClampToEdgeWrapping;
    this.saturnRingTex.wrapT = THREE.ClampToEdgeWrapping;
    this.marsAtmoTex = loader.load('./assets/stellarium/textures/mars_atmosphere.png');
    this.marsAtmoTex.colorSpace = THREE.SRGBColorSpace;

    const bodies: SolarBodyId[] = [
      'sun',
      'moon',
      'mercury',
      'venus',
      'mars',
      'jupiter',
      'saturn',
      'uranus',
      'neptune',
    ];

    for (const id of bodies) {
      this.units.set(id, this.buildBodyUnit(id));
    }
  }

  private buildBodyUnit(id: SolarBodyId): PlanetRenderUnit {
    const root = new THREE.Group();
    const tiltGroup = new THREE.Group();
    tiltGroup.rotation.z = THREE.MathUtils.degToRad(AXIAL_TILT_DEG[id]);
    root.add(tiltGroup);

    const baseUrl = `./assets/stellarium/planets/${id}`;
    const textures = loadHealpixTileTextures(baseUrl, { srgb: true });
    const normalTextures =
      id === 'moon'
        ? loadHealpixTileTextures('./assets/stellarium/planets/moon-normal', { srgb: false })
        : new Array(12).fill(null);

    const materials: Array<THREE.MeshStandardMaterial | THREE.MeshBasicMaterial> = [];
    for (let f = 0; f < 12; f++) {
      if (id === 'sun') {
        materials.push(
          new THREE.MeshBasicMaterial({
            map: textures[f],
            color: 0xfff8e6,
            depthWrite: true,
          })
        );
      } else {
        const isMoon = id === 'moon';
        materials.push(
          new THREE.MeshStandardMaterial({
            map: textures[f],
            normalMap: isMoon ? normalTextures[f] : null,
            normalScale: isMoon ? new THREE.Vector2(0.55, 0.55) : undefined,
            roughness: isMoon ? 0.94 : id === 'venus' ? 0.85 : 0.78,
            metalness: 0.0,
            emissive: new THREE.Color(isMoon ? 0x101828 : 0x090e18),
            emissiveIntensity: isMoon ? 0.35 : 0.16,
          })
        );
      }
    }

    const sphereMesh = new THREE.Mesh(this.sharedSphereGeo, materials);
    sphereMesh.renderOrder = 4;
    tiltGroup.add(sphereMesh);

    let extraMesh: THREE.Object3D | undefined;

    // Saturn 3D Ring System
    if (id === 'saturn') {
      const ringGeo = createSaturnRingGeometry(1.24, 2.38, 84);
      const ringMat = new THREE.MeshStandardMaterial({
        map: this.saturnRingTex,
        transparent: true,
        opacity: 0.94,
        side: THREE.DoubleSide,
        roughness: 0.8,
        metalness: 0.0,
        depthWrite: false,
        emissive: new THREE.Color(0x2d2618),
        emissiveIntensity: 0.25,
      });
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.renderOrder = 4;
      tiltGroup.add(ringMesh);
      extraMesh = ringMesh;
    } else if (id === 'mars') {
      // Subtle Mars atmospheric limb glow
      const atmoMat = new THREE.SpriteMaterial({
        map: this.marsAtmoTex,
        color: 0xffa07a,
        transparent: true,
        opacity: 0.32,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const atmoSprite = new THREE.Sprite(atmoMat);
      atmoSprite.scale.set(2.35, 2.35, 1);
      atmoSprite.renderOrder = 4;
      root.add(atmoSprite);
      extraMesh = atmoSprite;
    }

    // Optical glare / solar corona sprite
    const haloMat = new THREE.SpriteMaterial({
      map: id === 'sun' ? this.coronaTex : this.haloTex,
      color: BODY_COLORS[id],
      transparent: true,
      opacity: id === 'sun' ? 0.95 : 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const haloSprite = new THREE.Sprite(haloMat);
    haloSprite.renderOrder = 4;
    root.add(haloSprite);

    this.group.add(root);

    return {
      id,
      root,
      tiltGroup,
      sphereMesh,
      materials,
      textures,
      normalTextures,
      haloSprite,
      extraMesh,
      siderealPeriodSec: SIDEREAL_PERIOD_SEC[id],
      baseColorHex: BODY_COLORS[id],
    };
  }

  public update(params: {
    bodies: SolarSystemBodyState[];
    skyMatrix: THREE.Matrix4;
    fovDeg: number;
    landscapeOn: boolean;
    nightMode: boolean;
    planetScale?: number;
    selectedId?: string | null;
    simTimeMs: number;
  }): void {
    const pScale = params.planetScale ?? 1.5;
    const simSecSinceJ2000 = (params.simTimeMs - J2000_MS) / 1000;

    const R = 11100;
    const fovFactor = THREE.MathUtils.clamp(params.fovDeg / 60, 0.015, 1.4);

    // Update real 3D Sun directional light in horizontal frame
    const sunBody = params.bodies.find((b) => b.id === 'sun');
    if (sunBody) {
      this.tmpSunHor.copy(sunBody.eqDir).applyMatrix4(params.skyMatrix).normalize();
      this.sunLight.position.copy(this.tmpSunHor).multiplyScalar(30000);
    }

    for (const body of params.bodies) {
      const unit = this.units.get(body.id);
      if (!unit) continue;

      this.tmpVec.copy(body.eqDir).applyMatrix4(params.skyMatrix).normalize();
      const isSelected = params.selectedId === body.id;
      const belowHorizon = params.landscapeOn && this.tmpVec.y < -0.025;
      unit.root.visible = !belowHorizon || isSelected;
      unit.root.position.copy(this.tmpVec).multiplyScalar(R);

      if (!unit.root.visible) continue;

      // Render selected below-horizon planet cleanly over the dark ground so searching any planet always shows it
      const targetOrder = belowHorizon && isSelected ? 9 : 4;
      unit.sphereMesh.renderOrder = targetOrder;
      unit.haloSprite.renderOrder = targetOrder;
      if (unit.extraMesh) unit.extraMesh.renderOrder = targetOrder;
      for (const m of unit.materials) {
        m.depthTest = !(belowHorizon && isSelected);
      }
      if (unit.extraMesh instanceof THREE.Mesh) {
        (unit.extraMesh.material as THREE.Material).depthTest = !(belowHorizon && isSelected);
      }

      // Exact 1:1 physical angular radius on the R=11100 celestial sphere (scaled only by user's planetScale slider, default 1.0x)
      const trueRadius = R * Math.tan(((body.angularDiamArcsec / 3600) * Math.PI) / 360);
      const sphereRadius = Math.max(0.08, trueRadius * pScale);
      let haloScale: number;
      let haloOpacity: number;

      if (body.id === 'sun') {
        haloScale = sphereRadius * 5.2;
        haloOpacity = 0.92;
      } else if (body.id === 'moon') {
        haloScale = sphereRadius * 2.8;
        haloOpacity = 0.18 + 0.24 * body.phaseFraction;
        // Tidally lock near side of Moon toward observer at origin
        unit.root.lookAt(0, 0, 0);
      } else {
        // Star-like optical glare at wide FOV (scaled by apparent magnitude), fading smoothly away as you zoom in to telescope FOV
        const magBrightness = THREE.MathUtils.clamp((4.5 - body.mag) / 9.0, 0.25, 1.0);
        const widePinpoint = R * Math.tan(THREE.MathUtils.degToRad(params.fovDeg) * 0.5) * 0.032 * magBrightness;
        haloScale = Math.max(sphereRadius * 2.6, widePinpoint);
        haloOpacity = THREE.MathUtils.clamp((params.fovDeg - 0.18) / 2.5, 0.0, 0.92) * magBrightness;
      }

      unit.tiltGroup.scale.setScalar(sphereRadius);
      if (unit.siderealPeriodSec !== 0) {
        unit.sphereMesh.rotation.y =
          ((simSecSinceJ2000 / unit.siderealPeriodSec) % 1) * Math.PI * 2;
      }

      unit.haloSprite.scale.set(haloScale, haloScale, 1);
      const hMat = unit.haloSprite.material as THREE.SpriteMaterial;
      hMat.opacity = haloOpacity;
      hMat.color.setHex(params.nightMode ? 0xff2b2b : unit.baseColorHex);

      // Night vision tint on 3D planet surfaces
      const tint = params.nightMode ? 0xff3b3b : 0xffffff;
      for (const m of unit.materials) {
        m.color.setHex(tint);
      }
      if (unit.extraMesh && unit.extraMesh instanceof THREE.Mesh) {
        const rm = unit.extraMesh.material as THREE.MeshStandardMaterial;
        rm.color.setHex(tint);
      }
    }
  }

  public dispose(): void {
    this.sharedSphereGeo.dispose();
    this.haloTex.dispose();
    this.coronaTex.dispose();
    this.saturnRingTex.dispose();
    this.marsAtmoTex.dispose();
    for (const unit of this.units.values()) {
      for (const m of unit.materials) m.dispose();
      for (const t of unit.textures) t?.dispose();
      for (const nt of unit.normalTextures) nt?.dispose();
      (unit.haloSprite.material as THREE.SpriteMaterial).dispose();
      if (unit.extraMesh instanceof THREE.Mesh) {
        unit.extraMesh.geometry.dispose();
        (unit.extraMesh.material as THREE.Material).dispose();
      } else if (unit.extraMesh instanceof THREE.Sprite) {
        (unit.extraMesh.material as THREE.SpriteMaterial).dispose();
      }
    }
  }
}
