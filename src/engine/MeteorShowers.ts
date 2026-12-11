/**
 * Stellarium Meteor Showers & Animated Shooting Stars Layer.
 * Uses the 16 real IAU meteor showers from public/data/meteor_showers.json
 * to spawn realistic animated meteor streaks radiating outward from active
 * shower radiants (plus sporadic meteors when skies are dark).
 */
import * as THREE from 'three';
import { eqDistToCartesian } from '../astronomy/coordinates';
import type { MeteorShowerRecord } from '../types/catalog';

interface ActiveMeteor {
  headDir: THREE.Vector3;
  velAxis: THREE.Vector3;
  age: number;
  duration: number;
  angSpeed: number; // rad/sec
  trailLen: number; // rad
}

function mmddToDoy(mmdd: string): number {
  const [m, d] = mmdd.split('-').map(Number);
  if (!m || !d) return 1;
  const daysBefore = [0, 0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  return (daysBefore[m] ?? 0) + d;
}

function isDateInShower(date: Date, start: string, finish: string): boolean {
  const doy = Math.floor((Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - Date.UTC(date.getUTCFullYear(), 0, 0)) / 86400000);
  const s = mmddToDoy(start);
  const f = mmddToDoy(finish);
  if (s <= f) return doy >= s && doy <= f;
  // Wraps across New Year (e.g. Quadrantids 12-28 .. 01-12)
  return doy >= s || doy <= f;
}

const MAX_METEORS = 14;

export class MeteorShowersLayer {
  public readonly group: THREE.Group;
  private showers: MeteorShowerRecord[] = [];
  private activeMeteors: ActiveMeteor[] = [];
  private readonly lineGeo: THREE.BufferGeometry;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly lineMat: THREE.LineBasicMaterial;
  private readonly lines: THREE.LineSegments;
  private spawnCooldown = 1.4;
  private readonly tmpA = new THREE.Vector3();
  private readonly tmpB = new THREE.Vector3();
  private readonly tmpRad = new THREE.Vector3();
  private readonly tmpTang = new THREE.Vector3();

  constructor() {
    this.group = new THREE.Group();
    this.group.matrixAutoUpdate = false;

    this.positions = new Float32Array(MAX_METEORS * 2 * 3);
    this.colors = new Float32Array(MAX_METEORS * 2 * 3);

    this.lineGeo = new THREE.BufferGeometry();
    this.lineGeo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.lineGeo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    this.lineGeo.setDrawRange(0, 0);

    this.lineMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.lines = new THREE.LineSegments(this.lineGeo, this.lineMat);
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 5;
    this.group.add(this.lines);
  }

  public setData(showers: MeteorShowerRecord[]): void {
    this.showers = showers;
  }

  public getActiveShowers(simDate: Date): MeteorShowerRecord[] {
    return this.showers.filter((s) => isDateInShower(simDate, s.start, s.finish));
  }

  private spawnMeteor(activeShowers: MeteorShowerRecord[]): void {
    if (this.activeMeteors.length >= MAX_METEORS) return;

    // Pick an active shower weighted by ZHR, or fall back to a random sporadic radiant
    if (activeShowers.length > 0 && Math.random() < 0.85) {
      const sh = activeShowers[Math.floor(Math.random() * activeShowers.length)];
      eqDistToCartesian(sh.raHours, sh.decDeg, 1.0, this.tmpRad);
      this.tmpRad.normalize();
    } else {
      const u = Math.random() * 2 - 1;
      const phi = Math.random() * Math.PI * 2;
      const s = Math.sqrt(Math.max(0, 1 - u * u));
      this.tmpRad.set(s * Math.cos(phi), u, s * Math.sin(phi));
    }

    // Build random great-circle direction radiating away from radiant
    const up = Math.abs(this.tmpRad.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const e1 = new THREE.Vector3().crossVectors(this.tmpRad, up).normalize();
    const e2 = new THREE.Vector3().crossVectors(this.tmpRad, e1).normalize();
    const ang = Math.random() * Math.PI * 2;
    this.tmpTang.copy(e1).multiplyScalar(Math.cos(ang)).addScaledVector(e2, Math.sin(ang)).normalize();

    // Start 18°–65° away from the radiant along that great circle
    const startOffset = THREE.MathUtils.degToRad(18 + Math.random() * 48);
    const headDir = new THREE.Vector3()
      .copy(this.tmpRad)
      .multiplyScalar(Math.cos(startOffset))
      .addScaledVector(this.tmpTang, Math.sin(startOffset))
      .normalize();

    // Rotation axis orthogonal to radiant and travel tangent
    const velAxis = new THREE.Vector3().crossVectors(this.tmpRad, this.tmpTang).normalize();

    this.activeMeteors.push({
      headDir,
      velAxis,
      age: 0,
      duration: 0.45 + Math.random() * 0.55,
      angSpeed: 0.16 + Math.random() * 0.18,
      trailLen: 0.032 + Math.random() * 0.045,
    });
  }

  public update(params: {
    visible: boolean;
    isPlaying: boolean;
    dt: number;
    simDate: Date;
    skyMatrix: THREE.Matrix4;
    sunAltDeg: number;
    atmosphereOn: boolean;
    nightMode: boolean;
  }): void {
    const darkEnough = !params.atmosphereOn || params.sunAltDeg < -8;
    this.group.visible = params.visible && darkEnough;
    if (!this.group.visible) return;

    this.group.matrix.copy(params.skyMatrix);
    this.group.matrixWorldNeedsUpdate = true;

    if (!params.isPlaying) return;

    const activeShowers = this.getActiveShowers(params.simDate);
    const totalZhr = activeShowers.reduce((acc, s) => acc + s.zhr, 12);
    // Higher ZHR -> more frequent shooting stars (clamped for tasteful, realistic pacing)
    const meanInterval = THREE.MathUtils.clamp(3.8 / Math.sqrt(totalZhr / 20), 0.75, 4.2);

    this.spawnCooldown -= params.dt;
    if (this.spawnCooldown <= 0) {
      this.spawnMeteor(activeShowers);
      this.spawnCooldown = meanInterval * (0.5 + Math.random());
    }

    const R = 11350;
    let count = 0;

    for (let i = this.activeMeteors.length - 1; i >= 0; i--) {
      const m = this.activeMeteors[i];
      m.age += params.dt;
      if (m.age >= m.duration) {
        this.activeMeteors.splice(i, 1);
        continue;
      }

      const t = m.age / m.duration;
      // Smooth envelope: quick flash-in, gentle burn-out
      const brightness = Math.sin(Math.pow(t, 0.7) * Math.PI);

      // Advance head along great circle
      m.headDir.applyAxisAngle(m.velAxis, m.angSpeed * params.dt).normalize();

      // Tail trails behind head along -velAxis
      this.tmpA.copy(m.headDir).multiplyScalar(R);
      this.tmpB.copy(m.headDir).applyAxisAngle(m.velAxis, -m.trailLen * (0.5 + 0.5 * brightness)).multiplyScalar(R);

      const base = count * 6;
      this.positions[base] = this.tmpA.x;
      this.positions[base + 1] = this.tmpA.y;
      this.positions[base + 2] = this.tmpA.z;
      this.positions[base + 3] = this.tmpB.x;
      this.positions[base + 4] = this.tmpB.y;
      this.positions[base + 5] = this.tmpB.z;

      if (params.nightMode) {
        this.colors[base] = 1.0 * brightness;
        this.colors[base + 1] = 0.22 * brightness;
        this.colors[base + 2] = 0.18 * brightness;
      } else {
        this.colors[base] = 0.92 * brightness;
        this.colors[base + 1] = 0.97 * brightness;
        this.colors[base + 2] = 1.0 * brightness;
      }
      // Tail fades cleanly to transparent black
      this.colors[base + 3] = 0;
      this.colors[base + 4] = 0;
      this.colors[base + 5] = 0;

      count++;
    }

    (this.lineGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.lineGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    this.lineGeo.setDrawRange(0, count * 2);
  }

  public dispose(): void {
    this.lineGeo.dispose();
    this.lineMat.dispose();
  }
}
