/**
 * Celestial Coordinate Grids:
 *  - Azimuthal (Alt/Az): fixed to observer's horizon frame
 *  - Equatorial (RA/Dec): J2000 hour circles & declination parallels rotated by skyMatrix
 *  - Ecliptic & Galactic Equator reference great circles
 */
import * as THREE from 'three';
import { DEG2RAD } from '../astronomy/coordinates';

function createCircleSegments(
  pointsFn: (theta: number) => THREE.Vector3,
  steps: number,
  out: number[]
): void {
  let prev = pointsFn(0);
  for (let i = 1; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const curr = pointsFn(t);
    out.push(prev.x, prev.y, prev.z, curr.x, curr.y, curr.z);
    prev = curr;
  }
}

export class CelestialGrids {
  public readonly azimuthalGroup: THREE.Group;
  public readonly equatorialGroup: THREE.Group;
  public readonly referenceGroup: THREE.Group;

  private readonly azMat: THREE.LineBasicMaterial;
  private readonly eqMat: THREE.LineBasicMaterial;
  private readonly eqEquatorMat: THREE.LineBasicMaterial;
  private readonly eclipticMat: THREE.LineBasicMaterial;

  private readonly azLines: THREE.LineSegments;
  private readonly eqLines: THREE.LineSegments;
  private readonly eqEquatorLine: THREE.LineLoop;
  private readonly eclipticLine: THREE.LineLoop;

  constructor() {
    const R = 11700;

    // 1. Azimuthal Grid (Horizontal frame: +Y zenith, -Z north, +X east)
    this.azimuthalGroup = new THREE.Group();
    const azPos: number[] = [];
    // Altitude rings every 15 deg from -75 to +75
    for (let altDeg = -75; altDeg <= 75; altDeg += 15) {
      const alt = altDeg * DEG2RAD;
      const cosA = Math.cos(alt);
      const y = R * Math.sin(alt);
      createCircleSegments(
        (az) => new THREE.Vector3(R * cosA * Math.sin(az), y, -R * cosA * Math.cos(az)),
        96,
        azPos
      );
    }
    // Azimuth meridians every 30 deg
    for (let azDeg = 0; azDeg < 360; azDeg += 30) {
      const az = azDeg * DEG2RAD;
      const sinAz = Math.sin(az);
      const cosAz = Math.cos(az);
      const steps = 64;
      for (let i = 0; i < steps; i++) {
        const a0 = -Math.PI * 0.5 + (i / steps) * Math.PI;
        const a1 = -Math.PI * 0.5 + ((i + 1) / steps) * Math.PI;
        azPos.push(
          R * Math.cos(a0) * sinAz, R * Math.sin(a0), -R * Math.cos(a0) * cosAz,
          R * Math.cos(a1) * sinAz, R * Math.sin(a1), -R * Math.cos(a1) * cosAz
        );
      }
    }
    const azGeo = new THREE.BufferGeometry();
    azGeo.setAttribute('position', new THREE.Float32BufferAttribute(azPos, 3));
    this.azMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    });
    this.azLines = new THREE.LineSegments(azGeo, this.azMat);
    this.azLines.frustumCulled = false;
    this.azimuthalGroup.add(this.azLines);

    // 2. Equatorial Grid (J2000: x=cos(dec)cos(ra), y=sin(dec), z=-cos(dec)sin(ra))
    this.equatorialGroup = new THREE.Group();
    this.equatorialGroup.matrixAutoUpdate = false;
    const eqPos: number[] = [];
    // Declination parallels every 15 deg (excluding 0 which gets accented)
    for (let decDeg = -75; decDeg <= 75; decDeg += 15) {
      if (decDeg === 0) continue;
      const dec = decDeg * DEG2RAD;
      const cosD = Math.cos(dec);
      const y = R * Math.sin(dec);
      createCircleSegments(
        (ra) => new THREE.Vector3(R * cosD * Math.cos(ra), y, -R * cosD * Math.sin(ra)),
        96,
        eqPos
      );
    }
    // Right Ascension hour circles every 2 hours (30 deg)
    for (let raH = 0; raH < 24; raH += 2) {
      const ra = (raH / 24) * Math.PI * 2;
      const cosR = Math.cos(ra);
      const sinR = Math.sin(ra);
      const steps = 64;
      for (let i = 0; i < steps; i++) {
        const d0 = -Math.PI * 0.5 + (i / steps) * Math.PI;
        const d1 = -Math.PI * 0.5 + ((i + 1) / steps) * Math.PI;
        eqPos.push(
          R * Math.cos(d0) * cosR, R * Math.sin(d0), -R * Math.cos(d0) * sinR,
          R * Math.cos(d1) * cosR, R * Math.sin(d1), -R * Math.cos(d1) * sinR
        );
      }
    }
    const eqGeo = new THREE.BufferGeometry();
    eqGeo.setAttribute('position', new THREE.Float32BufferAttribute(eqPos, 3));
    this.eqMat = new THREE.LineBasicMaterial({
      color: 0x818cf8,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    });
    this.eqLines = new THREE.LineSegments(eqGeo, this.eqMat);
    this.eqLines.frustumCulled = false;
    this.equatorialGroup.add(this.eqLines);

    // Highlighted Celestial Equator
    const eqRingPts: THREE.Vector3[] = [];
    for (let i = 0; i < 128; i++) {
      const ra = (i / 128) * Math.PI * 2;
      eqRingPts.push(new THREE.Vector3(R * Math.cos(ra), 0, -R * Math.sin(ra)));
    }
    const eqRingGeo = new THREE.BufferGeometry().setFromPoints(eqRingPts);
    this.eqEquatorMat = new THREE.LineBasicMaterial({
      color: 0x818cf8,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });
    this.eqEquatorLine = new THREE.LineLoop(eqRingGeo, this.eqEquatorMat);
    this.eqEquatorLine.frustumCulled = false;
    this.equatorialGroup.add(this.eqEquatorLine);

    // 3. Ecliptic Reference Great Circle (tilted 23.4393 deg from Celestial Equator)
    this.referenceGroup = new THREE.Group();
    this.referenceGroup.matrixAutoUpdate = false;
    const eps = 23.4393 * DEG2RAD;
    const eclPts: THREE.Vector3[] = [];
    for (let i = 0; i < 160; i++) {
      const lon = (i / 160) * Math.PI * 2;
      const x = R * Math.cos(lon);
      const y = R * Math.sin(lon) * Math.sin(eps);
      const z = -R * Math.sin(lon) * Math.cos(eps);
      eclPts.push(new THREE.Vector3(x, y, z));
    }
    const eclGeo = new THREE.BufferGeometry().setFromPoints(eclPts);
    this.eclipticMat = new THREE.LineBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    this.eclipticLine = new THREE.LineLoop(eclGeo, this.eclipticMat);
    this.eclipticLine.frustumCulled = false;
    this.referenceGroup.add(this.eclipticLine);
  }

  public update(params: {
    showAzimuthal: boolean;
    showEquatorial: boolean;
    skyMatrix: THREE.Matrix4;
    nightMode: boolean;
  }): void {
    this.azimuthalGroup.visible = params.showAzimuthal;
    this.equatorialGroup.visible = params.showEquatorial;
    this.referenceGroup.visible = params.showEquatorial || params.showAzimuthal;

    this.equatorialGroup.matrix.copy(params.skyMatrix);
    this.equatorialGroup.matrixWorldNeedsUpdate = true;

    this.referenceGroup.matrix.copy(params.skyMatrix);
    this.referenceGroup.matrixWorldNeedsUpdate = true;

    if (params.nightMode) {
      this.azMat.color.setHex(0xdc2626);
      this.eqMat.color.setHex(0xef4444);
      this.eqEquatorMat.color.setHex(0xf87171);
      this.eclipticMat.color.setHex(0xb91c1c);
    } else {
      this.azMat.color.setHex(0x38bdf8);
      this.eqMat.color.setHex(0x818cf8);
      this.eqEquatorMat.color.setHex(0xa5b4fc);
      this.eclipticMat.color.setHex(0xf59e0b);
    }
  }

  public dispose(): void {
    this.azLines.geometry.dispose();
    this.azMat.dispose();
    this.eqLines.geometry.dispose();
    this.eqMat.dispose();
    this.eqEquatorLine.geometry.dispose();
    this.eqEquatorMat.dispose();
    this.eclipticLine.geometry.dispose();
    this.eclipticMat.dispose();
  }
}
