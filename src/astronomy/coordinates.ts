/**
 * Coordinate transformations:
 * Equatorial (RA/Dec J2000) <-> Horizontal (Alt/Az), Galactic, Heliocentric Cartesian (ly),
 * Three.js rotation matrices, atmospheric refraction, and Planckian color temperature.
 */
import * as THREE from 'three';
import { normalizeMod } from './time';

export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;
export const HOURS2RAD = Math.PI / 12;
export const RAD2HOURS = 12 / Math.PI;
export const LY_PER_PC = 3.261563777;

export interface HorizontalCoords {
  altDeg: number;
  azDeg: number;
}

export interface EquatorialCoords {
  raHours: number;
  decDeg: number;
}

/**
 * Bennett's empirical atmospheric refraction formula (returns arcminutes -> degrees).
 * Applies smoothly for true altitudes above -2 deg.
 */
export function atmosphericRefractionDeg(trueAltDeg: number): number {
  if (trueAltDeg < -2.0) return 0;
  const h = Math.max(trueAltDeg, -0.5);
  const rArcmin = 1.02 / Math.tan((h + 10.3 / (h + 5.11)) * DEG2RAD);
  return Math.max(0, rArcmin / 60.0);
}

/**
 * Convert Equatorial (RA in hours, Dec in degrees) to Horizontal (Alt/Az in degrees).
 * Azimuth is measured clockwise from True North (0=N, 90=E, 180=S, 270=W).
 */
export function eqToHor(
  raHours: number,
  decDeg: number,
  latDeg: number,
  lstHours: number,
  applyRefraction = false
): HorizontalCoords {
  const haRad = (lstHours - raHours) * HOURS2RAD;
  const decRad = decDeg * DEG2RAD;
  const latRad = latDeg * DEG2RAD;

  const sinAlt =
    Math.sin(decRad) * Math.sin(latRad) +
    Math.cos(decRad) * Math.cos(latRad) * Math.cos(haRad);
  let altDeg = Math.asin(Math.max(-1, Math.min(1, sinAlt))) * RAD2DEG;

  const y = -Math.cos(decRad) * Math.sin(haRad); // East
  const x =
    Math.sin(decRad) * Math.cos(latRad) -
    Math.cos(decRad) * Math.sin(latRad) * Math.cos(haRad); // North

  const azDeg = normalizeMod(Math.atan2(y, x) * RAD2DEG, 360);

  if (applyRefraction) {
    altDeg += atmosphericRefractionDeg(altDeg);
  }
  return { altDeg, azDeg };
}

/**
 * Convert Horizontal (Alt/Az in degrees) to Equatorial (RA in hours, Dec in degrees).
 */
export function horToEq(
  altDeg: number,
  azDeg: number,
  latDeg: number,
  lstHours: number
): EquatorialCoords {
  const altRad = altDeg * DEG2RAD;
  const azRad = azDeg * DEG2RAD;
  const latRad = latDeg * DEG2RAD;

  const sinDec =
    Math.sin(altRad) * Math.sin(latRad) +
    Math.cos(altRad) * Math.cos(latRad) * Math.cos(azRad);
  const decRad = Math.asin(Math.max(-1, Math.min(1, sinDec)));

  const y = -Math.cos(altRad) * Math.sin(azRad);
  const x =
    Math.sin(altRad) * Math.cos(latRad) -
    Math.cos(altRad) * Math.sin(latRad) * Math.cos(azRad);
  const haHours = Math.atan2(y, x) * RAD2HOURS;
  const raHours = normalizeMod(lstHours - haHours, 24);

  return { raHours, decDeg: decRad * RAD2DEG };
}

/**
 * Convert Equatorial (RA hours, Dec deg) + distance (ly) to Heliocentric J2000 Cartesian (ly).
 * Matches the binary star catalog convention:
 *   x =  d * cos(dec) * cos(ra)
 *   y =  d * sin(dec)
 *   z = -d * cos(dec) * sin(ra)
 */
export function eqDistToCartesian(
  raHours: number,
  decDeg: number,
  distLy = 1.0,
  out?: THREE.Vector3
): THREE.Vector3 {
  const ra = raHours * HOURS2RAD;
  const dec = decDeg * DEG2RAD;
  const cosDec = Math.cos(dec);
  const x = distLy * cosDec * Math.cos(ra);
  const y = distLy * Math.sin(dec);
  const z = -distLy * cosDec * Math.sin(ra);
  if (out) {
    return out.set(x, y, z);
  }
  return new THREE.Vector3(x, y, z);
}

/**
 * Convert Heliocentric J2000 Cartesian (x, y, z in ly) to (raHours, decDeg, distLy).
 */
export function cartesianToEqDist(x: number, y: number, z: number): {
  raHours: number;
  decDeg: number;
  distLy: number;
} {
  const distLy = Math.hypot(x, y, z);
  if (distLy < 1e-9) {
    return { raHours: 0, decDeg: 0, distLy: 0 };
  }
  const decDeg = Math.asin(Math.max(-1, Math.min(1, y / distLy))) * RAD2DEG;
  const raRad = Math.atan2(-z, x);
  const raHours = normalizeMod(raRad * RAD2HOURS, 24);
  return { raHours, decDeg, distLy };
}

/**
 * Convert Horizontal (Alt/Az in degrees) to Three.js world unit vector:
 *   +X = East (Az 90), +Y = Zenith (Alt 90), -Z = North (Az 0), +Z = South (Az 180)
 */
export function horToVector3(
  altDeg: number,
  azDeg: number,
  radius = 1.0,
  out?: THREE.Vector3
): THREE.Vector3 {
  const alt = altDeg * DEG2RAD;
  const az = azDeg * DEG2RAD;
  const cosAlt = Math.cos(alt);
  const x = radius * cosAlt * Math.sin(az);
  const y = radius * Math.sin(alt);
  const z = -radius * cosAlt * Math.cos(az);
  if (out) {
    return out.set(x, y, z);
  }
  return new THREE.Vector3(x, y, z);
}

/**
 * Convert a Three.js Horizontal direction vector back to (altDeg, azDeg).
 */
export function vector3ToHor(v: THREE.Vector3): HorizontalCoords {
  const len = v.length();
  if (len < 1e-9) return { altDeg: 0, azDeg: 0 };
  const altDeg = Math.asin(Math.max(-1, Math.min(1, v.y / len))) * RAD2DEG;
  const azDeg = normalizeMod(Math.atan2(v.x, -v.z) * RAD2DEG, 360);
  return { altDeg, azDeg };
}

/**
 * Compute exact proper orthogonal 4x4 matrix (det = +1) mapping J2000 Equatorial
 * vectors into the observer's local Horizontal Three.js frame (+Y Zenith, -Z North, +X East).
 */
export function updateEquatorialToHorizontalMatrix(
  latDeg: number,
  lstHours: number,
  target: THREE.Matrix4
): THREE.Matrix4 {
  const phi = latDeg * DEG2RAD;
  const L = lstHours * HOURS2RAD;
  const sinPhi = Math.sin(phi);
  const cosPhi = Math.cos(phi);
  const sinL = Math.sin(L);
  const cosL = Math.cos(L);

  // Row-major set() arguments:
  return target.set(
    -sinL, 0, -cosL, 0,
    cosPhi * cosL, sinPhi, -cosPhi * sinL, 0,
    sinPhi * cosL, -cosPhi, -sinPhi * sinL, 0,
    0, 0, 0, 1
  );
}

/**
 * Convert Equatorial J2000 (raHours, decDeg) to Galactic (lDeg, bDeg).
 * IAU 1958 / J2000 North Galactic Pole: RA = 192.85948 deg, Dec = +27.12825 deg, l_NCP = 122.93192 deg.
 */
export function eqToGalactic(raHours: number, decDeg: number): { lDeg: number; bDeg: number } {
  const ra = raHours * 15 * DEG2RAD;
  const dec = decDeg * DEG2RAD;
  const raNGP = 192.85948 * DEG2RAD;
  const decNGP = 27.12825 * DEG2RAD;
  const lNCP = 122.93192;

  const sinB =
    Math.sin(dec) * Math.sin(decNGP) +
    Math.cos(dec) * Math.cos(decNGP) * Math.cos(ra - raNGP);
  const bDeg = Math.asin(Math.max(-1, Math.min(1, sinB))) * RAD2DEG;

  const y = Math.cos(dec) * Math.sin(ra - raNGP);
  const x =
    Math.sin(dec) * Math.cos(decNGP) -
    Math.cos(dec) * Math.sin(decNGP) * Math.cos(ra - raNGP);
  const lDeg = normalizeMod(lNCP - Math.atan2(y, x) * RAD2DEG, 360);

  return { lDeg, bDeg };
}

/** Format Right Ascension hours as "06h 45m 08.9s". */
export function formatRA(raHours: number): string {
  const norm = normalizeMod(raHours, 24);
  const h = Math.floor(norm);
  const remM = (norm - h) * 60;
  const m = Math.floor(remM);
  const s = (remM - m) * 60;
  return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${s.toFixed(1).padStart(4, '0')}s`;
}

/** Format Declination degrees as "+22° 00' 52\"". */
export function formatDec(decDeg: number): string {
  const sign = decDeg >= 0 ? '+' : '−';
  const abs = Math.abs(decDeg);
  const d = Math.floor(abs);
  const remM = (abs - d) * 60;
  const m = Math.floor(remM);
  const s = Math.round((remM - m) * 60);
  const adjS = s === 60 ? 0 : s;
  const adjM = s === 60 ? m + 1 : m;
  return `${sign}${String(d).padStart(2, '0')}° ${String(adjM).padStart(2, '0')}' ${String(adjS).padStart(2, '0')}"`;
}

/** Format degrees as "142.4°". */
export function formatDeg(deg: number, decimals = 1): string {
  return `${deg.toFixed(decimals)}°`;
}

/** Map spectral index 0..6 to letter and representative effective temperature (K). */
export const SPECTRAL_LETTERS = ['O', 'B', 'A', 'F', 'G', 'K', 'M'] as const;
export const SPECTRAL_HEX = [
  '#9bb0ff', // O
  '#aabfff', // B
  '#cad7ff', // A
  '#f8f7ff', // F
  '#fff4ea', // G
  '#ffd2a1', // K
  '#ffcc6f', // M
] as const;

export function spectralIndexToTeff(idx: number): number {
  const table = [34000, 18000, 8800, 6600, 5750, 4400, 3200];
  return table[Math.max(0, Math.min(6, Math.round(idx)))];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}
