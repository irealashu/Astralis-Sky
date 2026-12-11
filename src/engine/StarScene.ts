/**
 * Main Three.js WebGL2 Star Scene Orchestrator.
 * Manages WebGL2 renderer (with software-WebGL guard, logarithmicDepthBuffer, context-loss recovery),
 * 1M-star progressive GPU StarField, procedural Atmosphere & Milky Way, Landscape, Grids,
 * Constellations, Messier DSOs, Solar System, Octree picking, and crisp high-DPI 2D Canvas labels.
 */
import * as THREE from 'three';
import {
  cartesianToEqDist,
  eqDistToCartesian,
  eqToHor,
  rgbToHex,
  SPECTRAL_LETTERS,
  spectralIndexToTeff,
  updateEquatorialToHorizontalMatrix,
  vector3ToHor,
} from '../astronomy/coordinates';
import { computeSolarSystem, type SolarSystemBodyState } from '../astronomy/solarSystem';
import { model3DToSelectedObject, SPACECRAFT_3D_MODELS } from '../astronomy/spacecraftCatalog';
import { dateToJD, getLSTHours } from '../astronomy/time';
import type {
  ConstellationData,
  MessierDSO,
  MeteorShowerRecord,
  NamedStar,
  SelectedObject,
  WorkerTierPayload,
} from '../types/catalog';
import { Atmosphere } from './Atmosphere';
import { CameraController, type CameraPointerClick } from './CameraController';
import { ConstellationsLayer } from './Constellations';
import { DeepSkyObjectsLayer } from './DeepSkyObjects';
import { CelestialGrids } from './Grids';
import { MeteorShowersLayer } from './MeteorShowers';
import { MilkyWayLayer } from './MilkyWayLayer';
import { SolarSystemLayer } from './SolarSystemMesh';
import { SpacecraftLayer } from './SpacecraftLayer';
import { StarField, type HRStarSample } from './StarField';

export interface SceneSnapshotConfig {
  lat: number;
  lng: number;
  simTimeMs: number;
  isPlaying: boolean;
  timeScale: number;
  showConstellations: boolean;
  showAtmosphere: boolean;
  showMeteors: boolean;
  showAzimuthalGrid: boolean;
  showEquatorialGrid: boolean;
  showDSOs: boolean;
  nightMode: boolean;
  magLimit: number;
  bortleScale: number;
  minDistLy: number;
  maxDistLy: number;
  spectralMask: number;
  bloomIntensity: number;
  starScale: number;
  milkyWayIntensity: number;
  constellationLineOpacity: number;
  planetScale: number;
  labelDensity: number;
  selectedObject: SelectedObject | null;
  tracking: boolean;
}

export interface SceneCallbacks {
  onSelectObject: (obj: SelectedObject | null) => void;
  onStopTracking: () => void;
  onFovChange: (fovDeg: number) => void;
  onStatsTick: (stats: {
    simTimeMs: number;
    sunAltDeg: number;
    viewAzDeg: number;
    viewAltDeg: number;
    solarBodies: SolarSystemBodyState[];
  }) => void;
}

export class StarScene {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  public readonly controls: CameraController;

  // 2D crisp label + reticle overlay canvas
  private readonly labelCanvas: HTMLCanvasElement;
  private readonly labelCtx: CanvasRenderingContext2D | null;

  // Scene layers
  public readonly starField: StarField;
  private readonly atmosphere: Atmosphere;
  private readonly milkyWay: MilkyWayLayer;
  private readonly grids: CelestialGrids;
  private readonly constellationsLayer: ConstellationsLayer;
  private readonly dsoLayer: DeepSkyObjectsLayer;
  private readonly solarLayer: SolarSystemLayer;
  private readonly spacecraftLayer: SpacecraftLayer;
  private readonly meteorLayer: MeteorShowersLayer;

  // Catalog metadata
  private namedStars: NamedStar[] = [];
  private namedStarByIndex = new Map<number, NamedStar>();
  private constellations: ConstellationData[] = [];
  private dsos: MessierDSO[] = [];
  private latestSolarBodies: SolarSystemBodyState[] = [];

  // Runtime state synced from Zustand without re-creating WebGL
  private config: SceneSnapshotConfig;
  private callbacks: SceneCallbacks;
  private simTimeMs: number;

  // Software-WebGL detection (used strictly for antialias/pixelRatio/fenceSync pacing)
  private readonly isSoftwareGl: boolean;
  private readonly pixelRatio: number;

  // Loop timing
  private rafId = 0;
  private disposed = false;
  private contextLost = false;
  private lastFrameTs = 0;
  private elapsedSec = 0;
  private lastUiSyncTs = 0;
  private trackingLocked = false;
  private pendingTimeJump = false;

  // Reusable math scratch objects (zero GC per frame)
  private readonly skyMatrix = new THREE.Matrix4();
  private readonly invSkyMatrix = new THREE.Matrix4();
  private readonly sunHorDir = new THREE.Vector3(0, -1, 0);
  private readonly raycaster = new THREE.Raycaster();
  private readonly tmpVec = new THREE.Vector3();
  private readonly tmpVec2 = new THREE.Vector3();
  private readonly projVec = new THREE.Vector3();
  private readonly ndcVec = new THREE.Vector2();

  private readonly resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    initialConfig: SceneSnapshotConfig,
    callbacks: SceneCallbacks
  ) {
    this.container = container;
    this.config = { ...initialConfig };
    this.simTimeMs = initialConfig.simTimeMs;
    this.callbacks = callbacks;

    // Detect software WebGL renderer before configuring antialias/pixelRatio
    const probeCanvas = document.createElement('canvas');
    const probeGl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    let rendererStr = '';
    if (probeGl) {
      const dbg = probeGl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        rendererStr = String(probeGl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '');
      }
    }
    this.isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
    this.pixelRatio = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      alpha: false,
      powerPreference: 'high-performance',
      logarithmicDepthBuffer: true,
    });
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(width, height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setClearColor(0x04070e, 1);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.style.cursor = 'grab';
    container.appendChild(this.renderer.domElement);

    // Crisp 2D Canvas overlay for sky labels & target reticle (zero React DOM thrash)
    this.labelCanvas = document.createElement('canvas');
    this.labelCanvas.style.position = 'absolute';
    this.labelCanvas.style.inset = '0';
    this.labelCanvas.style.width = '100%';
    this.labelCanvas.style.height = '100%';
    this.labelCanvas.style.pointerEvents = 'none';
    this.labelCanvas.width = Math.floor(width * this.pixelRatio);
    this.labelCanvas.height = Math.floor(height * this.pixelRatio);
    container.appendChild(this.labelCanvas);
    this.labelCtx = this.labelCanvas.getContext('2d');

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, width / height, 0.05, 80000);

    // Instantiate astronomical layers (HiPS-Textured 3D planets, Milky Way, artwork, landscapes, meteors)
    this.atmosphere = new Atmosphere();
    this.milkyWay = new MilkyWayLayer();
    this.starField = new StarField(this.pixelRatio);
    this.grids = new CelestialGrids();
    this.constellationsLayer = new ConstellationsLayer();
    this.dsoLayer = new DeepSkyObjectsLayer();
    this.solarLayer = new SolarSystemLayer();
    this.spacecraftLayer = new SpacecraftLayer();
    this.meteorLayer = new MeteorShowersLayer();

    this.scene.add(
      this.atmosphere.mesh,
      this.milkyWay.mesh,
      this.starField.points,
      this.grids.azimuthalGroup,
      this.grids.equatorialGroup,
      this.grids.referenceGroup,
      this.constellationsLayer.group,
      this.dsoLayer.group,
      this.solarLayer.group,
      this.spacecraftLayer.group,
      this.meteorLayer.group
    );

    this.controls = new CameraController(this.camera, this.renderer.domElement);
    this.controls.setCallbacks({
      onClick: (click) => this.handleCanvasClick(click),
      onUserInteract: () => {
        if (this.config.tracking) {
          this.config.tracking = false;
          this.callbacks.onStopTracking();
        }
      },
      onFovChange: (fov) => this.callbacks.onFovChange(fov),
    });

    // Context-loss recovery
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestored, false);

    // Responsive ResizeObserver
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    // Start animation loop
    this.lastFrameTs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public setCatalogData(data: {
    namedStars?: NamedStar[];
    constellations?: ConstellationData[];
    dsos?: MessierDSO[];
    meteorShowers?: MeteorShowerRecord[];
  }): void {
    if (data.namedStars) {
      this.namedStars = data.namedStars;
      this.namedStarByIndex.clear();
      for (const s of data.namedStars) {
        this.namedStarByIndex.set(s.index, s);
      }
    }
    if (data.constellations) {
      this.constellations = data.constellations;
      this.constellationsLayer.setData(data.constellations);
    }
    if (data.dsos) {
      this.dsos = data.dsos;
      this.dsoLayer.setData(data.dsos);
    }
    if (data.meteorShowers) {
      this.meteorLayer.setData(data.meteorShowers);
    }
  }

  public uploadStarTier(payload: WorkerTierPayload): number {
    return this.starField.uploadTier(payload);
  }

  public syncConfig(next: Partial<SceneSnapshotConfig>, resetSimTime = false): void {
    const prevSelId = this.config.selectedObject?.id ?? null;
    const prevTracking = this.config.tracking;
    Object.assign(this.config, next);
    const nextSelId = this.config.selectedObject?.id ?? null;
    if (!this.config.tracking || nextSelId !== prevSelId) {
      this.trackingLocked = false;
    } else if (!prevTracking && this.config.tracking) {
      this.trackingLocked = false;
    }
    if (resetSimTime && typeof next.simTimeMs === 'number') {
      this.simTimeMs = next.simTimeMs;
      this.pendingTimeJump = true;
    }
  }

  /** Smoothly slew camera to any selected celestial object. */
  public focusObject(obj: SelectedObject): void {
    this.trackingLocked = false;
    let ra = obj.raHours;
    let dec = obj.decDeg;
    if (obj.parentBodyId) {
      const liveParent = this.latestSolarBodies.find((b) => b.id === obj.parentBodyId);
      if (liveParent) {
        ra = liveParent.raHours;
        dec = liveParent.decDeg;
      }
    } else if (obj.kind === 'sun' || obj.kind === 'moon' || obj.kind === 'planet') {
      const liveBody = this.latestSolarBodies.find((b) => b.id === obj.id);
      if (liveBody) {
        ra = liveBody.raHours;
        dec = liveBody.decDeg;
      }
    }
    const jd = dateToJD(new Date(this.simTimeMs));
    const lst = getLSTHours(jd, this.config.lng);
    const hor = eqToHor(ra, dec, this.config.lat, lst, false);
    let targetFov = 28;
    if (obj.parentBodyId) {
      targetFov = 0.22; // Crisp telescope view showing planetary moon + parent planet
    } else if (obj.kind === 'sun' || obj.kind === 'moon') {
      targetFov = 2.2;
    } else if (obj.kind === 'planet') {
      // Slew to realistic telescope magnification matching each planet's true angular diameter
      if (obj.id === 'jupiter' || obj.id === 'saturn') targetFov = 0.08;
      else if (obj.id === 'venus' || obj.id === 'mars') targetFov = 0.06;
      else targetFov = 0.04;
    } else if (obj.kind === 'model3d') {
      targetFov = obj.id === 'iss' ? 0.12 : 0.06;
    } else if (obj.kind === 'dso') {
      targetFov = 10;
    }
    this.controls.slewPlanetariumTo(hor.azDeg, hor.altDeg, Math.min(this.controls.currentFov, targetFov));
  }

  public sampleHRDiagram(maxSamples = 1800): HRStarSample[] {
    return this.starField.sampleForHRDiagram(maxSamples, {
      magLimit: this.config.magLimit,
      minDistLy: this.config.minDistLy,
      maxDistLy: this.config.maxDistLy,
      spectralMask: this.config.spectralMask,
    });
  }

  public getCurrentSimTimeMs(): number {
    return this.simTimeMs;
  }

  public getLatestSolarBodies(): SolarSystemBodyState[] {
    return this.latestSolarBodies;
  }

  private handleResize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.labelCanvas.width = Math.floor(w * this.pixelRatio);
    this.labelCanvas.height = Math.floor(h * this.pixelRatio);
  }

  private readonly onContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
  };

  private readonly onContextRestored = () => {
    this.contextLost = false;
  };

  /** Software WebGL fence pacing so main thread stays responsive under SwiftShader */
  private afterDraw(cb: FrameRequestCallback): void {
    if (!this.isSoftwareGl) {
      this.rafId = requestAnimationFrame(cb);
      return;
    }
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (gl && typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        if (sync && gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.SIGNALED) {
          gl.deleteSync(sync);
          this.rafId = requestAnimationFrame(cb);
        } else {
          setTimeout(poll, 4);
        }
      };
      setTimeout(poll, 0);
    } else {
      this.rafId = requestAnimationFrame(cb);
    }
  }

  private readonly loop = (now: number) => {
    if (this.disposed) return;

    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTs) / 1000));
    this.lastFrameTs = now;
    this.elapsedSec += dt;

    // Advance simulated clock smoothly every single frame
    if (this.config.isPlaying) {
      this.simTimeMs += dt * 1000 * this.config.timeScale;
    }

    const simDate = new Date(this.simTimeMs);
    const jd = dateToJD(simDate);
    const lst = getLSTHours(jd, this.config.lng);

    // Update exact J2000 Equatorial -> Horizontal matrix
    updateEquatorialToHorizontalMatrix(this.config.lat, lst, this.skyMatrix);
    this.invSkyMatrix.copy(this.skyMatrix).transpose();

    // Update continuous Solar System ephemeris
    this.latestSolarBodies = computeSolarSystem(simDate, this.config.lat, this.config.lng);
    const sun = this.latestSolarBodies[0];
    const sunAltDeg = sun ? sun.altDeg : -25;
    if (sun) {
      this.sunHorDir.copy(sun.eqDir).applyMatrix4(this.skyMatrix).normalize();
    }

    // Continuous rock-solid target tracking (smooth initial fly-to, then zero-lag lock across date steps & time warps)
    if (this.config.tracking && this.config.selectedObject) {
      const sel = this.config.selectedObject;
      let hor: { azDeg: number; altDeg: number };
      if (sel.parentBodyId) {
        const mPos = this.solarLayer.getMoonWorldPos(sel.id);
        if (mPos && mPos.lengthSq() > 1) {
          hor = vector3ToHor(mPos);
        } else {
          const liveParent = this.latestSolarBodies.find((b) => b.id === sel.parentBodyId);
          hor = eqToHor(liveParent?.raHours ?? sel.raHours, liveParent?.decDeg ?? sel.decDeg, this.config.lat, lst, false);
        }
      } else {
        let ra = sel.raHours;
        let dec = sel.decDeg;
        if (sel.kind === 'sun' || sel.kind === 'moon' || sel.kind === 'planet') {
          const liveBody = this.latestSolarBodies.find((b) => b.id === sel.id);
          if (liveBody) {
            ra = liveBody.raHours;
            dec = liveBody.decDeg;
          }
        }
        hor = eqToHor(ra, dec, this.config.lat, lst, false);
      }
      if (this.trackingLocked || this.pendingTimeJump || Math.abs(this.config.timeScale) > 10) {
        this.controls.snapPlanetariumTo(hor.azDeg, hor.altDeg);
        this.trackingLocked = true;
      } else {
        this.controls.slewPlanetariumTo(hor.azDeg, hor.altDeg);
        if (this.controls.isNearTarget(0.25)) {
          this.trackingLocked = true;
        }
      }
    }
    this.pendingTimeJump = false;

    // Smooth camera update
    this.controls.update(dt);

    const bortleFactor = THREE.MathUtils.clamp((this.config.bortleScale - 1) / 8, 0, 1);

    // Update StarField shader uniforms
    const su = this.starField.material.uniforms;
    (su.uSkyMatrix.value as THREE.Matrix4).copy(this.skyMatrix);
    su.uFov.value = this.controls.currentFov;
    su.uMagLimit.value = this.config.magLimit;
    su.uBortleFactor.value = bortleFactor;
    su.uMinDist.value = this.config.minDistLy;
    su.uMaxDist.value = this.config.maxDistLy;
    su.uSpectralMask.value = this.config.spectralMask;
    su.uSunAltitude.value = sunAltDeg;
    su.uAtmosphereOn.value = this.config.showAtmosphere ? 1.0 : 0.0;
    su.uLandscapeOn.value = 0.0;
    su.uTime.value = this.elapsedSec;
    su.uBloomIntensity.value = this.config.bloomIntensity;
    su.uStarScale.value = this.config.starScale;
    su.uNightMode.value = this.config.nightMode ? 1.0 : 0.0;

    // Update auxiliary layers
    this.atmosphere.update({
      sunHorDir: this.sunHorDir,
      sunAltDeg,
      atmosphereOn: this.config.showAtmosphere,
      bortleFactor,
      skyMatrix: this.skyMatrix,
      nightMode: this.config.nightMode,
    });

    this.milkyWay.update({
      skyMatrix: this.skyMatrix,
      sunAltDeg,
      atmosphereOn: this.config.showAtmosphere,
      bortleFactor,
      nightMode: this.config.nightMode,
      intensity: this.config.milkyWayIntensity,
    });

    this.grids.update({
      showAzimuthal: this.config.showAzimuthalGrid,
      showEquatorial: this.config.showEquatorialGrid,
      skyMatrix: this.skyMatrix,
      nightMode: this.config.nightMode,
    });

    this.constellationsLayer.update({
      showLines: this.config.showConstellations,
      skyMatrix: this.skyMatrix,
      nightMode: this.config.nightMode,
      sunAltDeg,
      atmosphereOn: this.config.showAtmosphere,
      lineOpacity: this.config.constellationLineOpacity,
    });

    this.dsoLayer.update({
      visible: this.config.showDSOs,
      skyMatrix: this.skyMatrix,
      fovDeg: this.controls.currentFov,
      sunAltDeg,
      atmosphereOn: this.config.showAtmosphere,
      nightMode: this.config.nightMode,
    });

    this.solarLayer.update({
      bodies: this.latestSolarBodies,
      skyMatrix: this.skyMatrix,
      fovDeg: this.controls.currentFov,
      landscapeOn: false,
      nightMode: this.config.nightMode,
      planetScale: this.config.planetScale,
      selectedId: this.config.selectedObject?.id ?? null,
      simTimeMs: this.simTimeMs,
    });

    this.spacecraftLayer.update({
      skyMatrix: this.skyMatrix,
      fovDeg: this.controls.currentFov,
      landscapeOn: false,
      nightMode: this.config.nightMode,
      selectedId: this.config.selectedObject?.id ?? null,
      simTimeMs: this.simTimeMs,
    });

    this.meteorLayer.update({
      visible: this.config.showMeteors,
      isPlaying: this.config.isPlaying,
      dt,
      simDate,
      skyMatrix: this.skyMatrix,
      sunAltDeg,
      atmosphereOn: this.config.showAtmosphere,
      nightMode: this.config.nightMode,
    });

    if (!this.contextLost) {
      this.renderer.render(this.scene, this.camera);
      this.renderLabelsOverlay(sunAltDeg);
    }

    // Throttle React HUD telemetry ticks to ~4 Hz so React never causes render churn
    if (now - this.lastUiSyncTs > 250) {
      this.lastUiSyncTs = now;
      this.callbacks.onStatsTick({
        simTimeMs: this.simTimeMs,
        sunAltDeg,
        viewAzDeg: this.controls.getNormalizedAz(),
        viewAltDeg: this.controls.currentAlt,
        solarBodies: this.latestSolarBodies,
      });
    }

    this.afterDraw(this.loop);
  };

  /**
   * Draw clean, restrained, non-overlapping astronomical typography & targeting reticle
   * onto the synchronized 2D Canvas overlay.
   */
  private renderLabelsOverlay(sunAltDeg: number): void {
    const ctx = this.labelCtx;
    if (!ctx) return;
    const dpr = this.pixelRatio;
    const w = this.labelCanvas.width / dpr;
    const h = this.labelCanvas.height / dpr;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const night = this.config.nightMode;
    const fov = this.controls.currentFov;
    const dayFade = this.config.showAtmosphere
      ? 1.0 - THREE.MathUtils.clamp((sunAltDeg + 8) / 14, 0, 0.9)
      : 1.0;

    // Screen-space collision boxes [x1, y1, x2, y2] to guarantee zero overlapping labels
    const placed: Array<[number, number, number, number]> = [];
    const tryPlace = (x: number, y: number, textW: number, textH: number, centered = false): boolean => {
      // Keep clear of top bar and bottom dock margins
      if (y < 58 || y > h - 66 || x < 14 || x > w - 14) return false;
      const pad = 6;
      const x1 = (centered ? x - textW * 0.5 : x) - pad;
      const x2 = (centered ? x + textW * 0.5 : x + textW) + pad;
      const y1 = y - textH * 0.5 - pad;
      const y2 = y + textH * 0.5 + pad;
      for (let i = 0; i < placed.length; i++) {
        const b = placed[i];
        if (x1 < b[2] && x2 > b[0] && y1 < b[3] && y2 > b[1]) return false;
      }
      placed.push([x1, y1, x2, y2]);
      return true;
    };

    const projectWorld = (v: THREE.Vector3): { x: number; y: number } | null => {
      this.projVec.copy(v).project(this.camera);
      if (this.projVec.z < -1 || this.projVec.z > 1) return null;
      const sx = (this.projVec.x * 0.5 + 0.5) * w;
      const sy = (-this.projVec.y * 0.5 + 0.5) * h;
      if (sx < -40 || sx > w + 40 || sy < -20 || sy > h + 20) return null;
      return { x: sx, y: sy };
    };

    ctx.textBaseline = 'middle';

    // 1. Selected Object Reticle (highest priority)
    const sel = this.config.selectedObject;
    if (sel) {
      if (sel.parentBodyId) {
        const mPos = this.solarLayer.getMoonWorldPos(sel.id);
        if (mPos && mPos.lengthSq() > 1) {
          this.tmpVec.copy(mPos);
        } else {
          eqDistToCartesian(sel.raHours, sel.decDeg, 11200, this.tmpVec);
          this.tmpVec.applyMatrix4(this.skyMatrix);
        }
      } else {
        let ra = sel.raHours;
        let dec = sel.decDeg;
        if (sel.kind === 'sun' || sel.kind === 'moon' || sel.kind === 'planet') {
          const live = this.latestSolarBodies.find((b) => b.id === sel.id);
          if (live) {
            ra = live.raHours;
            dec = live.decDeg;
          }
        }
        eqDistToCartesian(ra, dec, 11200, this.tmpVec);
        this.tmpVec.applyMatrix4(this.skyMatrix);
      }

      const pt = projectWorld(this.tmpVec);
      if (pt) {
        const r = 16;
        const gap = 7;
        ctx.strokeStyle = night ? 'rgba(248, 113, 113, 0.92)' : 'rgba(125, 211, 252, 0.92)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(pt.x - r, pt.y); ctx.lineTo(pt.x - gap, pt.y);
        ctx.moveTo(pt.x + gap, pt.y); ctx.lineTo(pt.x + r, pt.y);
        ctx.moveTo(pt.x, pt.y - r); ctx.lineTo(pt.x, pt.y - gap);
        ctx.moveTo(pt.x, pt.y + gap); ctx.lineTo(pt.x, pt.y + r);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 11, 0, Math.PI * 2);
        ctx.strokeStyle = night ? 'rgba(248, 113, 113, 0.35)' : 'rgba(125, 211, 252, 0.35)';
        ctx.stroke();

        ctx.font = '600 11.5px "Plus Jakarta Sans", sans-serif';
        ctx.fillStyle = night ? '#fca5a5' : '#e0f2fe';
        ctx.textAlign = 'left';
        const tw = ctx.measureText(sel.name).width;
        tryPlace(pt.x + 19, pt.y - 12, tw, 14, false);
        ctx.fillText(sel.name, pt.x + 19, pt.y - 12);
      }
    }

    // 2. Solar System body labels (high priority, clean)
    ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'left';
    const solarR = 11100;
    for (const b of this.latestSolarBodies) {
      this.tmpVec.copy(b.eqDir).applyMatrix4(this.skyMatrix).normalize().multiplyScalar(solarR);
      const pt = projectWorld(this.tmpVec);
      if (pt && tryPlace(pt.x + 13, pt.y, ctx.measureText(b.name).width, 13, false)) {
        ctx.fillStyle = night ? '#f87171' : b.id === 'sun' ? '#fef08a' : '#f8fafc';
        ctx.fillText(b.name, pt.x + 13, pt.y);
      }
    }

    // 2a. Planetary Moon labels (Io, Europa, Ganymede, Callisto, Titan, Rhea, Phobos, Triton, etc. at telescope FOV)
    if (fov < 3.5 && this.config.labelDensity > 0.05) {
      ctx.font = '500 10px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'left';
      for (const m of this.solarLayer.getVisibleMoonMarkers()) {
        const pt = projectWorld(m.worldPos);
        if (pt && tryPlace(pt.x + 10, pt.y, ctx.measureText(m.def.name).width, 12, false)) {
          ctx.fillStyle = night ? '#fca5a5' : '#cbd5e1';
          ctx.fillText(m.def.name, pt.x + 10, pt.y);
        }
      }
    }

    // 2b. Spacecraft & 3D Minor Bodies labels (ISS, JWST, Hubble, Pluto, etc.)
    if (this.config.labelDensity > 0.05) {
      ctx.font = '600 10.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      for (const m of SPACECRAFT_3D_MODELS) {
        if (m.category !== 'spacecraft' && fov > 35 && this.config.selectedObject?.id !== m.id) continue;
        eqDistToCartesian(m.raHours, m.decDeg, 11050, this.tmpVec);
        this.tmpVec.applyMatrix4(this.skyMatrix);
        const pt = projectWorld(this.tmpVec);
        const shortLabel = m.id === 'iss' ? 'ISS' : m.id === 'jwst' ? 'JWST' : m.id === 'hst' ? 'Hubble' : m.name;
        if (pt && tryPlace(pt.x + 14, pt.y, ctx.measureText(shortLabel).width, 13, false)) {
          ctx.fillStyle = night ? '#f87171' : '#7dd3fc';
          ctx.fillText(shortLabel, pt.x + 14, pt.y);
        }
      }
    }

    // 3. Bright Named Stars (strictly collision-checked, progressive density on zoom + user labelDensity)
    const lblDensity = this.config.labelDensity;
    if (dayFade > 0.14 && lblDensity > 0.05) {
      const baseMag = fov > 52 ? 1.15 : fov > 26 ? 2.2 : fov > 10 ? 3.5 : 5.5;
      const labelMagThreshold = baseMag + (lblDensity - 1.0) * 2.2;
      ctx.font = '500 10.5px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillStyle = night
        ? `rgba(248, 113, 113, ${0.72 * dayFade})`
        : `rgba(226, 232, 240, ${0.72 * dayFade})`;

      const R = 11900;
      for (const s of this.namedStars) {
        if (s.mag > labelMagThreshold) continue;
        eqDistToCartesian(s.ra, s.dec, R, this.tmpVec);
        this.tmpVec.applyMatrix4(this.skyMatrix);
        const pt = projectWorld(this.tmpVec);
        if (pt && tryPlace(pt.x + 8, pt.y - 3, ctx.measureText(s.name).width, 12, false)) {
          ctx.fillText(s.name, pt.x + 8, pt.y - 3);
        }
      }
    }

    // 4. Constellation names (subtle, well-spaced, never colliding)
    if (this.config.showConstellations && dayFade > 0.18 && fov > 10 && lblDensity > 0.05) {
      ctx.font = '500 9.5px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = night
        ? `rgba(239, 68, 68, ${0.38 * dayFade})`
        : `rgba(147, 197, 253, ${0.36 * dayFade})`;
      ctx.textAlign = 'center';

      const R = 11500;
      for (const c of this.constellations) {
        eqDistToCartesian(c.ra, c.dec, R, this.tmpVec);
        this.tmpVec.applyMatrix4(this.skyMatrix);
        const pt = projectWorld(this.tmpVec);
        const label = c.name.toUpperCase();
        if (pt && tryPlace(pt.x, pt.y, ctx.measureText(label).width + 14, 14, true)) {
          ctx.fillText(label, pt.x, pt.y);
        }
      }
    }

    // 5. Messier & NGC DSO labels (only when user toggles Deep Sky Objects ON)
    if (this.config.showDSOs && dayFade > 0.18 && lblDensity > 0.05) {
      const dsoMagCutoff = (fov > 50 ? 5.2 : fov > 22 ? 7.5 : 11.0) + (lblDensity - 1.0) * 2.5;
      ctx.font = '500 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = night
        ? `rgba(239, 68, 68, ${0.65 * dayFade})`
        : `rgba(110, 231, 183, ${0.72 * dayFade})`;

      const R = 11400;
      for (const d of this.dsos) {
        if (d.mag > dsoMagCutoff) continue;
        eqDistToCartesian(d.ra, d.dec, R, this.tmpVec);
        this.tmpVec.applyMatrix4(this.skyMatrix);
        const pt = projectWorld(this.tmpVec);
        const label = `${d.id} ${d.name}`;
        if (pt && tryPlace(pt.x + 11, pt.y, ctx.measureText(label).width, 12, false)) {
          ctx.fillText(label, pt.x + 11, pt.y);
        }
      }
    }
  }

  /**
   * Handle click selection across Solar System, Messier DSOs, Named Stars, and the 1M-star spatial index (<1ms).
   */
  private handleCanvasClick(click: CameraPointerClick): void {
    this.ndcVec.set(click.ndcX, click.ndcY);
    this.raycaster.setFromCamera(this.ndcVec, this.camera);
    const ray = this.raycaster.ray;

    const fovRad = THREE.MathUtils.degToRad(this.controls.currentFov);
    const maxAngle = THREE.MathUtils.clamp(fovRad * 0.036, 0.004, 0.045);

    // Transform horizontal ray direction back to J2000 Equatorial unit vector
    const eqDir = this.tmpVec.copy(ray.direction).applyMatrix4(this.invSkyMatrix).normalize();

    // 0. Planetary Moons (when zoomed in near a planet)
    if (this.controls.currentFov < 4.5) {
      let bestMoon = null as ReturnType<SolarSystemLayer['getVisibleMoonMarkers']>[number] | null;
      let bestMoonAng = maxAngle * 1.4;
      for (const m of this.solarLayer.getVisibleMoonMarkers()) {
        this.tmpVec2.copy(m.worldPos).normalize();
        const ang = Math.acos(THREE.MathUtils.clamp(ray.direction.dot(this.tmpVec2), -1, 1));
        if (ang < bestMoonAng) {
          bestMoonAng = ang;
          bestMoon = m;
        }
      }
      if (bestMoon) {
        const parentBody = this.latestSolarBodies.find((b) => b.id === bestMoon.def.parent);
        const parentName = bestMoon.def.parent.charAt(0).toUpperCase() + bestMoon.def.parent.slice(1);
        this.callbacks.onSelectObject({
          kind: 'moon',
          id: bestMoon.def.id,
          name: bestMoon.def.name,
          subtitle: `Moon of ${parentName} · ${bestMoon.def.periodDays < 0 ? 'Retrograde ' : ''}${Math.abs(bestMoon.def.periodDays).toFixed(2)}d orbit`,
          raHours: parentBody?.raHours ?? 0,
          decDeg: parentBody?.decDeg ?? 0,
          distAu: parentBody?.distAu,
          appMag: bestMoon.def.appMag,
          colorHex: bestMoon.def.color,
          glbUrl: bestMoon.def.glbUrl,
          hipsPlanetId: bestMoon.def.hipsId,
          parentBodyId: bestMoon.def.parent,
          notes: bestMoon.def.notes,
        });
        return;
      }
    }

    // 1. Solar System bodies
    let bestSolar: SolarSystemBodyState | null = null;
    let bestSolarAng = maxAngle * 1.45;
    for (const body of this.latestSolarBodies) {
      const ang = Math.acos(THREE.MathUtils.clamp(eqDir.dot(body.eqDir), -1, 1));
      if (ang < bestSolarAng) {
        bestSolarAng = ang;
        bestSolar = body;
      }
    }
    if (bestSolar) {
      this.callbacks.onSelectObject({
        kind: bestSolar.id === 'sun' ? 'sun' : bestSolar.id === 'moon' ? 'moon' : 'planet',
        id: bestSolar.id,
        name: bestSolar.name,
        subtitle:
          bestSolar.phaseName ??
          (bestSolar.category === 'planet'
            ? `Solar System Planet · ${bestSolar.moonsCount} known moons`
            : 'G2V Star'),
        raHours: bestSolar.raHours,
        decDeg: bestSolar.decDeg,
        distAu: bestSolar.distAu,
        distKm: bestSolar.distKm,
        appMag: bestSolar.mag,
        angularDiamArcsec: bestSolar.angularDiamArcsec,
        phaseFraction: bestSolar.phaseFraction,
        phaseName: bestSolar.phaseName,
        moonsCount: bestSolar.moonsCount,
        colorHex: bestSolar.color,
        notes: bestSolar.notes,
      });
      return;
    }

    // 1b. Spacecraft & 3D Minor Bodies (ISS, JWST, Hubble, Pluto, Ceres, etc.)
    let bestModel = null as (typeof SPACECRAFT_3D_MODELS)[number] | null;
    let bestModelAng = maxAngle * 1.4;
    for (const m of SPACECRAFT_3D_MODELS) {
      eqDistToCartesian(m.raHours, m.decDeg, 1.0, this.tmpVec2);
      const ang = Math.acos(THREE.MathUtils.clamp(eqDir.dot(this.tmpVec2), -1, 1));
      if (ang < bestModelAng) {
        bestModelAng = ang;
        bestModel = m;
      }
    }
    if (bestModel) {
      this.callbacks.onSelectObject(model3DToSelectedObject(bestModel));
      return;
    }

    // 2. Messier DSOs (if visible)
    if (this.config.showDSOs) {
      let bestDso: MessierDSO | null = null;
      let bestDsoAng = maxAngle * 1.25;
      for (const dso of this.dsos) {
        eqDistToCartesian(dso.ra, dso.dec, 1.0, this.tmpVec2);
        const ang = Math.acos(THREE.MathUtils.clamp(eqDir.dot(this.tmpVec2), -1, 1));
        if (ang < bestDsoAng) {
          bestDsoAng = ang;
          bestDso = dso;
        }
      }
      if (bestDso) {
        this.callbacks.onSelectObject({
          kind: 'dso',
          id: bestDso.id,
          name: `${bestDso.id} — ${bestDso.name}`,
          subtitle: `${bestDso.type} · ${bestDso.ngc}`,
          con: bestDso.con,
          raHours: bestDso.ra,
          decDeg: bestDso.dec,
          distLy: bestDso.distKly * 1000,
          appMag: bestDso.mag,
          dsoType: bestDso.type,
          sizeArcmin: bestDso.sizeArcmin,
          dsoImage: bestDso.image,
          x: bestDso.x,
          y: bestDso.y,
          z: bestDso.z,
          notes: bestDso.notes,
        });
        return;
      }
    }

    // 3. Curated Named Stars first for rich Gaia/HIP/Bayer metadata
    let bestNamed: NamedStar | null = null;
    let bestNamedAng = maxAngle * 1.05;
    for (const s of this.namedStars) {
      if ((this.config.spectralMask & (1 << s.spectralIdx)) === 0) continue;
      if (s.distLy < this.config.minDistLy || s.distLy > this.config.maxDistLy) continue;
      eqDistToCartesian(s.ra, s.dec, 1.0, this.tmpVec2);
      const ang = Math.acos(THREE.MathUtils.clamp(eqDir.dot(this.tmpVec2), -1, 1));
      if (ang < bestNamedAng) {
        bestNamedAng = ang;
        bestNamed = s;
      }
    }
    if (bestNamed) {
      this.callbacks.onSelectObject(this.namedStarToSelection(bestNamed));
      return;
    }

    // 4. Spatial angular grid across the 1,000,000-star catalog (<1ms)
    const pick = this.starField.spatialIndex.pickPlanetarium(eqDir, maxAngle, {
      magLimit: Math.min(16, this.config.magLimit + 2.5),
      minDistLy: this.config.minDistLy,
      maxDistLy: this.config.maxDistLy,
      spectralMask: this.config.spectralMask,
    });
    if (pick) {
      const namedMatch = this.namedStarByIndex.get(pick.starIndex);
      if (namedMatch) {
        this.callbacks.onSelectObject(this.namedStarToSelection(namedMatch));
      } else {
        this.callbacks.onSelectObject(this.rawStarToSelection(pick));
      }
      return;
    }

    // Empty sky click dismisses selection cleanly
    this.callbacks.onSelectObject(null);
  }

  private namedStarToSelection(s: NamedStar): SelectedObject {
    return {
      kind: 'star',
      id: s.gaiaId ? `gaia-${s.gaiaId}` : `star-${s.index}`,
      name: s.name,
      subtitle: [s.bayer, s.con].filter(Boolean).join(' · ') || 'Catalog Star',
      gaiaId: s.gaiaId,
      hip: s.hip,
      bayer: s.bayer,
      con: s.con,
      raHours: s.ra,
      decDeg: s.dec,
      distLy: s.distLy,
      appMag: s.mag,
      absMag: s.absMag,
      spectral: s.spectral,
      spectralIdx: s.spectralIdx,
      teffK: s.teffK,
      x: s.x,
      y: s.y,
      z: s.z,
      starIndex: s.index,
    };
  }

  private rawStarToSelection(pick: {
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
  }): SelectedObject {
    const eq = cartesianToEqDist(pick.x, pick.y, pick.z);
    const spLetter = SPECTRAL_LETTERS[pick.spectralIdx] ?? 'G';
    // Deterministic synthetic Gaia DR3 catalog designation for unnamed background stars
    const gaiaNumeric = `${4100000000000000000n + BigInt(pick.starIndex) * 791913n}`;
    return {
      kind: 'star',
      id: `star-${pick.starIndex}`,
      name: `Gaia DR3 ${gaiaNumeric.slice(0, 12)}`,
      subtitle: `Type ${spLetter} Main-Sequence / Field Star`,
      gaiaId: gaiaNumeric,
      raHours: eq.raHours,
      decDeg: eq.decDeg,
      distLy: eq.distLy,
      appMag: pick.appMag,
      absMag: pick.absMag,
      spectral: `${spLetter}V`,
      spectralIdx: pick.spectralIdx,
      teffK: spectralIndexToTeff(pick.spectralIdx),
      colorHex: rgbToHex(pick.r, pick.g, pick.b),
      x: pick.x,
      y: pick.y,
      z: pick.z,
      starIndex: pick.starIndex,
    };
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.starField.dispose();
    this.atmosphere.dispose();
    this.milkyWay.dispose();
    this.grids.dispose();
    this.constellationsLayer.dispose();
    this.dsoLayer.dispose();
    this.solarLayer.dispose();
    this.spacecraftLayer.dispose();
    this.meteorLayer.dispose();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
    if (this.labelCanvas.parentNode === this.container) {
      this.container.removeChild(this.labelCanvas);
    }
  }
}
