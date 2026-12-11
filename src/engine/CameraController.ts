/**
 * Smooth Planetarium Camera Controller (Exponentially Damped, Zero-Skid):
 * Observer-anchored (0,0,0) with continuous Az/Alt/FOV (0.5 deg .. 100 deg),
 * 1:1 FOV-proportional drag, 2-finger pinch & wheel zoom, and shortest-arc target slewing.
 */
import * as THREE from 'three';
import { DEG2RAD, horToVector3 } from '../astronomy/coordinates';
import { normalizeMod } from '../astronomy/time';

export interface CameraPointerClick {
  ndcX: number;
  ndcY: number;
  clientX: number;
  clientY: number;
}

export class CameraController {
  public readonly camera: THREE.PerspectiveCamera;
  private readonly domElement: HTMLElement;

  // Unbounded continuous Az so 0/360 never snaps
  public currentAz = 180; // Look South initially
  public targetAz = 180;
  public currentAlt = 26;
  public targetAlt = 26;
  public currentFov = 62;
  public targetFov = 62;

  // Pointer & touch gesture state
  private isDragging = false;
  private pointerDownX = 0;
  private pointerDownY = 0;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private pointerTravelPx = 0;
  private activePointers = new Map<number, { x: number; y: number }>();
  private lastPinchDist = 0;

  // Scratch vector (zero GC per frame)
  private readonly lookDir = new THREE.Vector3();

  private onClickCallback: ((click: CameraPointerClick) => void) | null = null;
  private onUserInteractCallback: (() => void) | null = null;
  private onFovChangeCallback: ((fov: number) => void) | null = null;

  constructor(camera: THREE.PerspectiveCamera, domElement: HTMLElement) {
    this.camera = camera;
    this.domElement = domElement;
    this.bindEvents();
    this.applyPlanetariumPose();
  }

  public setCallbacks(cbs: {
    onClick?: (click: CameraPointerClick) => void;
    onUserInteract?: () => void;
    onFovChange?: (fov: number) => void;
  }): void {
    this.onClickCallback = cbs.onClick ?? null;
    this.onUserInteractCallback = cbs.onUserInteract ?? null;
    this.onFovChangeCallback = cbs.onFovChange ?? null;
  }

  public setFovImmediate(fovDeg: number): void {
    const clamped = THREE.MathUtils.clamp(fovDeg, 0.03, 100);
    this.currentFov = clamped;
    this.targetFov = clamped;
    this.camera.fov = clamped;
    this.camera.updateProjectionMatrix();
  }

  public zoomByFactor(factor: number): void {
    this.targetFov = THREE.MathUtils.clamp(this.targetFov * factor, 0.03, 100);
  }

  /** Smoothly slew Planetarium view to target (Az, Alt) along the shortest angular arc. */
  public slewPlanetariumTo(azDeg: number, altDeg: number, optionalFov?: number): void {
    const curMod = normalizeMod(this.currentAz, 360);
    const delta = normalizeMod(azDeg - curMod + 540, 360) - 180;
    this.targetAz = this.currentAz + delta;
    this.targetAlt = THREE.MathUtils.clamp(altDeg, -89.2, 89.2);
    if (typeof optionalFov === 'number') {
      this.targetFov = THREE.MathUtils.clamp(optionalFov, 0.03, 100);
    }
  }

  /** Instantly lock Planetarium view to target (Az, Alt) with zero lag (used when tracking across time jumps/warps). */
  public snapPlanetariumTo(azDeg: number, altDeg: number): void {
    const curMod = normalizeMod(this.currentAz, 360);
    const delta = normalizeMod(azDeg - curMod + 540, 360) - 180;
    const nextAz = this.currentAz + delta;
    const nextAlt = THREE.MathUtils.clamp(altDeg, -89.2, 89.2);
    this.currentAz = nextAz;
    this.targetAz = nextAz;
    this.currentAlt = nextAlt;
    this.targetAlt = nextAlt;
  }

  public isNearTarget(tolDeg = 0.25): boolean {
    return (
      Math.abs(this.targetAz - this.currentAz) < tolDeg &&
      Math.abs(this.targetAlt - this.currentAlt) < tolDeg
    );
  }

  public getNormalizedAz(): number {
    return normalizeMod(this.currentAz, 360);
  }

  public update(dt: number): void {
    const safeDt = Math.min(dt, 0.05);
    const prevFov = this.currentFov;

    this.currentAz = THREE.MathUtils.damp(this.currentAz, this.targetAz, 11, safeDt);
    this.currentAlt = THREE.MathUtils.damp(this.currentAlt, this.targetAlt, 11, safeDt);
    this.currentFov = THREE.MathUtils.damp(this.currentFov, this.targetFov, 16, safeDt);

    if (Math.abs(this.currentFov - prevFov) > 0.0005) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
      this.onFovChangeCallback?.(this.currentFov);
    }

    this.applyPlanetariumPose();
  }

  private applyPlanetariumPose(): void {
    this.camera.position.set(0, 0, 0);
    horToVector3(this.currentAlt, this.currentAz, 100, this.lookDir);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.lookDir);
  }

  // --- Event Listeners ---
  private readonly onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0 && e.button !== 2) return;
    try {
      this.domElement.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic or already-released pointer events
    }
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (this.activePointers.size === 2) {
      const pts = Array.from(this.activePointers.values());
      this.lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      this.isDragging = false;
      this.domElement.style.cursor = 'grab';
      return;
    }

    this.isDragging = true;
    this.domElement.style.cursor = 'grabbing';
    this.pointerDownX = e.clientX;
    this.pointerDownY = e.clientY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.pointerTravelPx = 0;
  };

  private readonly onPointerMove = (e: PointerEvent) => {
    if (!this.activePointers.has(e.pointerId)) return;
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Handle 2-finger pinch zoom
    if (this.activePointers.size === 2) {
      const pts = Array.from(this.activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (this.lastPinchDist > 5 && dist > 5) {
        const ratio = this.lastPinchDist / dist;
        this.zoomByFactor(ratio);
      }
      this.lastPinchDist = dist;
      return;
    }

    if (!this.isDragging) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.pointerTravelPx += Math.hypot(dx, dy);

    if (this.pointerTravelPx > 3) {
      this.onUserInteractCallback?.();
    }

    const h = Math.max(1, this.domElement.clientHeight);
    // Exact 1:1 angular drag proportional to current FOV
    const degPerPx = this.currentFov / h;
    const cosAlt = Math.max(0.18, Math.cos(this.currentAlt * DEG2RAD));
    this.targetAz -= (dx * degPerPx) / cosAlt;
    this.targetAlt = THREE.MathUtils.clamp(this.targetAlt + dy * degPerPx, -89.2, 89.2);
  };

  private readonly onPointerUp = (e: PointerEvent) => {
    const wasClick =
      this.isDragging &&
      this.activePointers.size === 1 &&
      e.button === 0 &&
      this.pointerTravelPx < 6 &&
      Math.hypot(e.clientX - this.pointerDownX, e.clientY - this.pointerDownY) < 6;

    try {
      if (this.domElement.hasPointerCapture(e.pointerId)) {
        this.domElement.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore if capture was already released
    }

    this.activePointers.delete(e.pointerId);
    if (this.activePointers.size < 2) {
      this.lastPinchDist = 0;
    }
    if (this.activePointers.size === 0) {
      this.isDragging = false;
      this.domElement.style.cursor = 'grab';
    }

    if (wasClick && this.onClickCallback) {
      const rect = this.domElement.getBoundingClientRect();
      const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this.onClickCallback({
        ndcX,
        ndcY,
        clientX: e.clientX,
        clientY: e.clientY,
      });
    }
  };

  private readonly onWheel = (e: WheelEvent) => {
    e.preventDefault();
    let dy = e.deltaY;
    if (e.deltaMode === 1) dy *= 28; // DOM_DELTA_LINE
    else if (e.deltaMode === 2) dy *= 240; // DOM_DELTA_PAGE
    const clampedDelta = THREE.MathUtils.clamp(dy, -320, 320);
    // Trackpad pinch gestures set ctrlKey=true with small deltaY; boost gain so pinch & scroll zoom feel snappy
    const gain = e.ctrlKey ? 0.016 : 0.0055;
    const factor = Math.exp(clampedDelta * gain);
    this.zoomByFactor(factor);
  };

  private readonly onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private bindEvents(): void {
    const el = this.domElement;
    el.addEventListener('pointerdown', this.onPointerDown);
    el.addEventListener('pointermove', this.onPointerMove);
    el.addEventListener('pointerup', this.onPointerUp);
    el.addEventListener('pointercancel', this.onPointerUp);
    el.addEventListener('wheel', this.onWheel, { passive: false });
    el.addEventListener('contextmenu', this.onContextMenu);
  }

  public dispose(): void {
    const el = this.domElement;
    el.removeEventListener('pointerdown', this.onPointerDown);
    el.removeEventListener('pointermove', this.onPointerMove);
    el.removeEventListener('pointerup', this.onPointerUp);
    el.removeEventListener('pointercancel', this.onPointerUp);
    el.removeEventListener('wheel', this.onWheel);
    el.removeEventListener('contextmenu', this.onContextMenu);
  }
}
