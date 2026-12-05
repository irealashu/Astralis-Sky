/**
 * Procedural Solar System Renderer:
 *  - Sun with soft coronal glow
 *  - Phased Moon with dynamically rendered accurate illuminated terminator & lunar maria
 *  - 7 Planets (Mercury..Neptune) with procedural discs, Jupiter bands, and Saturn rings
 *  - Smooth continuous positioning every frame (zero skidding or discrete jumps)
 */
import * as THREE from 'three';
import type { SolarBodyId, SolarSystemBodyState } from '../astronomy/solarSystem';

function createSunTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 4, 128, 128, 126);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.18, 'rgba(255, 250, 224, 0.98)');
  grad.addColorStop(0.32, 'rgba(255, 222, 145, 0.55)');
  grad.addColorStop(0.62, 'rgba(255, 178, 72, 0.16)');
  grad.addColorStop(1, 'rgba(255, 150, 40, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPlanetTexture(id: SolarBodyId, hex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  const cx = 80;
  const cy = 80;

  // Soft outer optical halo
  const halo = ctx.createRadialGradient(cx, cy, 8, cx, cy, 74);
  halo.addColorStop(0, hex);
  halo.addColorStop(0.34, `${hex}99`);
  halo.addColorStop(0.65, `${hex}28`);
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, 160, 160);

  // Saturn's iconic tilted procedural ring system
  if (id === 'saturn') {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.38);
    ctx.strokeStyle = 'rgba(235, 214, 168, 0.85)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.ellipse(0, 0, 56, 16, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(180, 156, 114, 0.5)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, 46, 12.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Crisp planetary disc
  const r = id === 'jupiter' ? 24 : id === 'saturn' ? 20 : id === 'venus' ? 18 : 15;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();

  const discGrad = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, 2, cx, cy, r * 1.15);
  discGrad.addColorStop(0, '#ffffff');
  discGrad.addColorStop(0.28, hex);
  discGrad.addColorStop(1, '#1e293b');
  ctx.fillStyle = discGrad;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

  // Subtle zonal bands on Jupiter
  if (id === 'jupiter') {
    ctx.fillStyle = 'rgba(155, 92, 54, 0.42)';
    ctx.fillRect(cx - r, cy - 8, r * 2, 4.5);
    ctx.fillRect(cx - r, cy + 3, r * 2, 5);
    ctx.fillStyle = 'rgba(255, 240, 215, 0.35)';
    ctx.fillRect(cx - r, cy - 2, r * 2, 4);
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class SolarSystemLayer {
  public readonly group: THREE.Group;
  private readonly sprites = new Map<SolarBodyId, THREE.Sprite>();
  private readonly moonCanvas: HTMLCanvasElement;
  private readonly moonTex: THREE.CanvasTexture;
  private lastMoonPhaseKey = -1;
  private readonly tmpVec = new THREE.Vector3();

  constructor() {
    this.group = new THREE.Group();

    // Dynamic phased Moon canvas
    this.moonCanvas = document.createElement('canvas');
    this.moonCanvas.width = 192;
    this.moonCanvas.height = 192;
    this.moonTex = new THREE.CanvasTexture(this.moonCanvas);
    this.moonTex.colorSpace = THREE.SRGBColorSpace;
    this.drawMoonPhase(0.75, true);

    const defs: Array<{ id: SolarBodyId; color: string }> = [
      { id: 'sun', color: '#fff4d2' },
      { id: 'moon', color: '#e5e7eb' },
      { id: 'mercury', color: '#c8bfb3' },
      { id: 'venus', color: '#f3e1b9' },
      { id: 'mars', color: '#e27b58' },
      { id: 'jupiter', color: '#e0c097' },
      { id: 'saturn', color: '#e6d3a3' },
      { id: 'uranus', color: '#9ed9e3' },
      { id: 'neptune', color: '#5c8ef0' },
    ];

    for (const d of defs) {
      const map =
        d.id === 'sun'
          ? createSunTexture()
          : d.id === 'moon'
            ? this.moonTex
            : createPlanetTexture(d.id, d.color);
      const mat = new THREE.SpriteMaterial({
        map,
        transparent: true,
        depthWrite: false,
        blending: d.id === 'sun' ? THREE.AdditiveBlending : THREE.NormalBlending,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.renderOrder = 4;
      this.sprites.set(d.id, sprite);
      this.group.add(sprite);
    }
  }

  /** Procedurally render accurate lunar phase disc with soft earthshine & maria texture */
  private drawMoonPhase(phaseFraction: number, waxing: boolean): void {
    const ctx = this.moonCanvas.getContext('2d');
    if (!ctx) return;
    const w = this.moonCanvas.width;
    const cx = w / 2;
    const cy = w / 2;
    const r = 64;
    ctx.clearRect(0, 0, w, w);

    // Subtle atmospheric moonlight aureole
    const glow = ctx.createRadialGradient(cx, cy, r * 0.7, cx, cy, r * 1.45);
    glow.addColorStop(0, `rgba(226, 234, 248, ${0.12 + 0.25 * phaseFraction})`);
    glow.addColorStop(1, 'rgba(226, 234, 248, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, w);

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();

    // Base sunlit regolith + procedural lunar maria patches
    ctx.fillStyle = '#e7e5df';
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

    const maria: Array<[number, number, number, number]> = [
      [-18, -14, 24, 0.2],
      [14, -18, 22, 0.24],
      [26, 2, 18, 0.22],
      [-6, 12, 26, 0.14],
      [-28, 10, 16, 0.16],
      [8, -4, 15, 0.18],
    ];
    for (const [mx, my, mr, alpha] of maria) {
      const mg = ctx.createRadialGradient(cx + mx, cy + my, 2, cx + mx, cy + my, mr);
      mg.addColorStop(0, `rgba(92, 96, 104, ${alpha})`);
      mg.addColorStop(1, 'rgba(92, 96, 104, 0)');
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.arc(cx + mx, cy + my, mr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Shadow terminator (pixel-accurate cosine illumination across the lunar sphere)
    // waxing: right limb illuminated (+x); waning: left limb illuminated (-x)
    const dir = waxing ? 1 : -1;
    const k = Math.cos(phaseFraction * Math.PI); // +1 at New, 0 at Quarter, -1 at Full

    ctx.fillStyle = 'rgba(11, 16, 28, 0.90)';
    ctx.beginPath();
    // Dark hemisphere limb
    if (dir > 0) {
      // Shadow covers left semicircle + terminator ellipse
      ctx.arc(cx, cy, r + 1, Math.PI * 0.5, Math.PI * 1.5, false);
    } else {
      // Shadow covers right semicircle + terminator ellipse
      ctx.arc(cx, cy, r + 1, -Math.PI * 0.5, Math.PI * 0.5, false);
    }
    const rx = Math.abs(k) * r;
    // Close along terminator curve
    const steps = 36;
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * Math.PI - Math.PI * 0.5; // -pi/2 -> +pi/2
      const y = cy + Math.sin(t) * r * (dir > 0 ? 1 : -1);
      // Terminator x-offset: when k > 0 (crescent), shadow bulges into lit side
      const x = cx + Math.cos(t) * rx * (k >= 0 ? dir : -dir);
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();

    // Subtle limb darkening
    const limb = ctx.createRadialGradient(cx, cy, r * 0.72, cx, cy, r);
    limb.addColorStop(0, 'rgba(0,0,0,0)');
    limb.addColorStop(1, 'rgba(10, 14, 24, 0.35)');
    ctx.fillStyle = limb;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

    ctx.restore();
    this.moonTex.needsUpdate = true;
  }

  public update(params: {
    bodies: SolarSystemBodyState[];
    skyMatrix: THREE.Matrix4;
    fovDeg: number;
    landscapeOn: boolean;
    nightMode: boolean;
  }): void {
    const R = 11100;
    // Scale angular discs smoothly with FOV so zooming in reveals realistic Moon/planet size
    const fovFactor = THREE.MathUtils.clamp(params.fovDeg / 60, 0.03, 1.4);

    for (const body of params.bodies) {
      const sprite = this.sprites.get(body.id);
      if (!sprite) continue;

      // Transform equatorial direction to observer's Horizontal frame
      this.tmpVec.copy(body.eqDir).applyMatrix4(params.skyMatrix).normalize();
      const belowHorizon = params.landscapeOn && this.tmpVec.y < -0.025;
      sprite.visible = !belowHorizon;
      sprite.position.copy(this.tmpVec).multiplyScalar(R);

      if (body.id === 'moon') {
        const key = Math.round(body.phaseFraction * 200) * (body.waxing ? 1 : -1);
        if (key !== this.lastMoonPhaseKey) {
          this.lastMoonPhaseKey = key;
          this.drawMoonPhase(body.phaseFraction, body.waxing ?? true);
        }
      }

      let baseScale = 340;
      if (body.id === 'sun') {
        baseScale = Math.max(920 * fovFactor, 380);
      } else if (body.id === 'moon') {
        // Real 0.52 deg angular diameter at R=11100 is ~100 world units; gently enlarged at wide FOV for visibility
        const trueMoonDiameter = R * ((body.angularDiamArcsec / 3600) * (Math.PI / 180)) * 2.9;
        baseScale = Math.max(trueMoonDiameter, 420 * fovFactor);
      } else if (body.id === 'saturn' || body.id === 'jupiter') {
        baseScale = Math.max(170, 320 * Math.pow(fovFactor, 0.72));
      } else if (body.id === 'venus' || body.id === 'mars') {
        baseScale = Math.max(135, 270 * Math.pow(fovFactor, 0.72));
      } else {
        baseScale = Math.max(115, 220 * Math.pow(fovFactor, 0.72));
      }

      sprite.scale.set(baseScale, baseScale, 1);

      const mat = sprite.material as THREE.SpriteMaterial;
      mat.color.setHex(params.nightMode ? 0xff2b2b : 0xffffff);
    }
  }

  public dispose(): void {
    for (const s of this.sprites.values()) {
      const mat = s.material as THREE.SpriteMaterial;
      if (mat.map && mat.map !== this.moonTex) {
        mat.map.dispose();
      }
      mat.dispose();
    }
    this.moonTex.dispose();
  }
}
