/**
 * 3D Sky-Dome Spacecraft, Dwarf Planets & Minor Bodies Layer.
 * Renders all 9 Stellarium 3D .glb objects (ISS, Hubble, JWST, Voyager 1,
 * Pluto, 1 Ceres, 4 Vesta, 101955 Bennu, 1P/Halley) directly on the celestial
 * sphere with glowing solar-glint beacons at wide FOV and lazy-loaded real 3D
 * GLB models when selected or zoomed in.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { eqDistToCartesian } from '../astronomy/coordinates';
import { STELLARIUM_3D_MODELS, type Model3DCatalogItem } from '../astronomy/spacecraftCatalog';

interface SkyModelUnit {
  item: Model3DCatalogItem;
  root: THREE.Group;
  modelPivot: THREE.Group;
  beacon: THREE.Sprite;
  eqDir: THREE.Vector3;
  glbRequested: boolean;
  glbLoaded: boolean;
}

function createBeaconTexture(category: Model3DCatalogItem['category']): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  const cx = 48;
  const cy = 48;

  const isCraft = category === 'spacecraft';
  const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, 38);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.22, isCraft ? 'rgba(125, 211, 252, 0.95)' : 'rgba(253, 224, 160, 0.9)');
  grad.addColorStop(0.55, isCraft ? 'rgba(56, 189, 248, 0.35)' : 'rgba(251, 191, 36, 0.25)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 96, 96);

  // Subtle diamond indicator for spacecraft so ISS/JWST/Hubble stand out cleanly
  if (isCraft) {
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 18);
    ctx.lineTo(cx + 18, cy);
    ctx.lineTo(cx, cy + 18);
    ctx.lineTo(cx - 18, cy);
    ctx.closePath();
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Real sidereal rotation periods in seconds (0 = attitude-stabilized spacecraft)
const MODEL_PERIOD_SEC: Record<string, number> = {
  pluto: 6.3872 * 86400,
  ceres: 9.074 * 3600,
  vesta: 5.342 * 3600,
  bennu: 4.296 * 3600,
  comet: 2.2 * 86400,
  iss: 0,
  hst: 0,
  jwst: 0,
  voyager1: 0,
};

const J2000_MS = Date.UTC(2000, 0, 1, 12, 0, 0);

export class SpacecraftLayer {
  public readonly group: THREE.Group;
  private readonly units: SkyModelUnit[] = [];
  private readonly loader = new GLTFLoader();
  private readonly craftTex: THREE.CanvasTexture;
  private readonly bodyTex: THREE.CanvasTexture;
  private readonly tmpVec = new THREE.Vector3();
  private disposed = false;

  constructor() {
    this.group = new THREE.Group();
    this.craftTex = createBeaconTexture('spacecraft');
    this.bodyTex = createBeaconTexture('dwarf-planet');

    for (const item of STELLARIUM_3D_MODELS) {
      const root = new THREE.Group();
      const modelPivot = new THREE.Group();
      root.add(modelPivot);

      const mat = new THREE.SpriteMaterial({
        map: item.category === 'spacecraft' ? this.craftTex : this.bodyTex,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const beacon = new THREE.Sprite(mat);
      beacon.renderOrder = 4;
      root.add(beacon);

      const eqDir = new THREE.Vector3();
      eqDistToCartesian(item.raHours, item.decDeg, 1.0, eqDir);
      eqDir.normalize();

      this.group.add(root);
      this.units.push({
        item,
        root,
        modelPivot,
        beacon,
        eqDir,
        glbRequested: false,
        glbLoaded: false,
      });
    }
  }

  private ensureGlbLoaded(unit: SkyModelUnit): void {
    if (unit.glbRequested) return;
    unit.glbRequested = true;

    this.loader.load(
      unit.item.glbUrl,
      (gltf) => {
        if (this.disposed) return;
        const model = gltf.scene;
        const box = new THREE.Box3().setFromObject(model);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z, 0.001);
        const scale = 2.0 / maxDim;
        model.scale.setScalar(scale);
        model.position.sub(center.multiplyScalar(scale));

        // Give metallic spacecraft models gentle self-illumination so they remain clearly visible in the sky dome
        model.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.renderOrder = 5;
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const m of mats) {
              if (m instanceof THREE.MeshStandardMaterial) {
                if (m.emissive.r === 0 && m.emissive.g === 0 && m.emissive.b === 0) {
                  m.emissive.setHex(0x283548);
                  m.emissiveIntensity = 0.45;
                }
              }
            }
          }
        });

        unit.modelPivot.add(model);
        unit.glbLoaded = true;
      },
      undefined,
      () => {
        // Non-fatal: beacon sprite remains visible
      }
    );
  }

  public update(params: {
    skyMatrix: THREE.Matrix4;
    fovDeg: number;
    landscapeOn: boolean;
    nightMode: boolean;
    selectedId: string | null;
    simTimeMs: number;
  }): void {
    const simSecSinceJ2000 = (params.simTimeMs - J2000_MS) / 1000;
    const R = 11050;
    const fovFactor = THREE.MathUtils.clamp(params.fovDeg / 60, 0.02, 1.4);

    for (const unit of this.units) {
      this.tmpVec.copy(unit.eqDir).applyMatrix4(params.skyMatrix).normalize();
      const isSelected = params.selectedId === unit.item.id;
      const belowHorizon = params.landscapeOn && this.tmpVec.y < -0.02;
      unit.root.visible = !belowHorizon || isSelected;
      if (!unit.root.visible) continue;

      unit.root.position.copy(this.tmpVec).multiplyScalar(R);

      // Keep selected below-horizon spacecraft/dwarf planet visible over the dark ground
      const forceOverGround = belowHorizon && isSelected;
      unit.beacon.renderOrder = forceOverGround ? 9 : 4;
      (unit.beacon.material as THREE.SpriteMaterial).depthTest = !forceOverGround;
      unit.modelPivot.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.renderOrder = forceOverGround ? 9 : 5;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) m.depthTest = !forceOverGround;
        }
      });
      // Resolve 3D .glb model only at genuine telescope magnification (FOV < 0.6°)
      const show3D = params.fovDeg < 0.6;

      if (show3D && !unit.glbRequested) {
        this.ensureGlbLoaded(unit);
      }

      unit.modelPivot.visible = show3D && unit.glbLoaded;
      if (unit.modelPivot.visible) {
        // Realistically tiny angular size compared to Moon (50.4 world units) and planets
        // ISS (~45" at 420 km) ~ 1.2 units; dwarf planets/asteroids resolve only under deep telescope zoom
        const baseScale = unit.item.id === 'iss' ? 1.2 : 0.65;
        unit.modelPivot.scale.setScalar(baseScale);
        const period = MODEL_PERIOD_SEC[unit.item.id] ?? 0;
        if (period > 0) {
          unit.modelPivot.rotation.y = ((simSecSinceJ2000 / period) % 1) * Math.PI * 2;
        } else {
          unit.modelPivot.rotation.y = 0.45;
        }
        unit.modelPivot.rotation.x = 0.28;
      }

      const bMat = unit.beacon.material as THREE.SpriteMaterial;
      const pinpointScale = R * Math.tan(THREE.MathUtils.degToRad(params.fovDeg) * 0.5) * 0.022;
      unit.beacon.scale.set(pinpointScale, pinpointScale, 1);
      bMat.opacity = unit.modelPivot.visible ? 0.12 : 0.82;
      bMat.color.setHex(params.nightMode ? 0xff3333 : 0xffffff);
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.craftTex.dispose();
    this.bodyTex.dispose();
    for (const unit of this.units) {
      (unit.beacon.material as THREE.SpriteMaterial).dispose();
    }
  }
}
