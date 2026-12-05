/**
 * Pure TypeScript Solar System ephemeris engine (Keplerian orbital mechanics + lunar perturbations).
 * Computes real-time continuous geocentric RA/Dec, Horizontal Alt/Az, distance, apparent magnitude,
 * angular diameter, and lunar phase without any external API calls.
 */
import * as THREE from 'three';
import { DEG2RAD, RAD2DEG, eqToHor, normalizeModSafe } from './solarSystemHelpers';
import { dateToJD, jdToCenturiesJ2000, getLSTHours } from './time';

export type SolarBodyId =
  | 'sun'
  | 'moon'
  | 'mercury'
  | 'venus'
  | 'mars'
  | 'jupiter'
  | 'saturn'
  | 'uranus'
  | 'neptune';

export interface SolarSystemBodyState {
  id: SolarBodyId;
  name: string;
  category: 'star' | 'moon' | 'planet';
  raHours: number;
  decDeg: number;
  altDeg: number;
  azDeg: number;
  distAu: number;
  distKm: number;
  mag: number;
  angularDiamArcsec: number;
  color: string;
  moonsCount: number;
  phaseFraction: number; // 0..1 illuminated fraction
  phaseAngleDeg: number;
  phaseName?: string;
  waxing?: boolean;
  /** Unit equatorial J2000 direction vector from Earth */
  eqDir: THREE.Vector3;
  /** Heliocentric ecliptic position in AU */
  helioAu: THREE.Vector3;
  notes: string;
}

interface OrbitalElements {
  id: SolarBodyId;
  name: string;
  color: string;
  radiusKm: number;
  moonsCount: number;
  notes: string;
  // J2000 mean elements + century rates (NASA JPL Standish)
  a0: number; aDot: number;
  e0: number; eDot: number;
  i0: number; iDot: number;
  L0: number; LDot: number;
  wBar0: number; wBarDot: number;
  O0: number; ODot: number;
  H: number; // Absolute visual magnitude at 1 AU
}

const AU_KM = 149597870.7;

const PLANET_ELEMENTS: OrbitalElements[] = [
  {
    id: 'mercury', name: 'Mercury', color: '#c8bfb3', radiusKm: 2439.7, moonsCount: 0,
    notes: 'Innermost terrestrial planet with heavily cratered silicate crust and extreme diurnal temperature swings.',
    a0: 0.38709927, aDot: 0.00000037,
    e0: 0.20563593, eDot: 0.00001906,
    i0: 7.00497902, iDot: -0.00594749,
    L0: 252.25032350, LDot: 149472.67411175,
    wBar0: 77.45779628, wBarDot: 0.16047689,
    O0: 48.33076593, ODot: -0.12534081,
    H: -0.42,
  },
  {
    id: 'venus', name: 'Venus', color: '#f3e1b9', radiusKm: 6051.8, moonsCount: 0,
    notes: 'Shrouded in reflective sulfuric acid clouds; brightest planetary object in Earth’s twilight skies.',
    a0: 0.72333566, aDot: 0.00000390,
    e0: 0.00677672, eDot: -0.00004107,
    i0: 3.39467605, iDot: -0.00078890,
    L0: 181.97909950, LDot: 58517.81538729,
    wBar0: 131.60246718, wBarDot: 0.00268329,
    O0: 76.67984255, ODot: -0.27769418,
    H: -4.40,
  },
  {
    id: 'mars', name: 'Mars', color: '#e27b58', radiusKm: 3389.5, moonsCount: 2,
    notes: 'Iron-oxide desert world orbited by Phobos and Deimos; home to Olympus Mons and Valles Marineris.',
    a0: 1.52371034, aDot: 0.00001847,
    e0: 0.09339410, eDot: 0.00007882,
    i0: 1.84969142, iDot: -0.00813131,
    L0: -4.55343205, LDot: 19140.30268499,
    wBar0: -23.94362959, wBarDot: 0.44441088,
    O0: 49.55953891, ODot: -0.29257343,
    H: -1.52,
  },
  {
    id: 'jupiter', name: 'Jupiter', color: '#e0c097', radiusKm: 69911, moonsCount: 115,
    notes: 'Largest gas giant in the Solar System, accompanied by the four Galilean moons and 115 confirmed satellites.',
    a0: 5.20288700, aDot: -0.00011607,
    e0: 0.04838624, eDot: -0.00013253,
    i0: 1.30439695, iDot: -0.00183714,
    L0: 34.39644051, LDot: 3034.74612775,
    wBar0: 14.72847983, wBarDot: 0.21252668,
    O0: 100.47390909, ODot: 0.20469106,
    H: -9.40,
  },
  {
    id: 'saturn', name: 'Saturn', color: '#e6d3a3', radiusKm: 58232, moonsCount: 293,
    notes: 'Ringed gas giant crowned by icy main rings and 293 known moons including Titan and Enceladus.',
    a0: 9.53667594, aDot: -0.00125060,
    e0: 0.05386179, eDot: -0.00050991,
    i0: 2.48599187, iDot: 0.00193609,
    L0: 49.95424423, LDot: 1222.49362201,
    wBar0: 92.59887831, wBarDot: -0.41897216,
    O0: 113.66242448, ODot: -0.28867794,
    H: -8.88,
  },
  {
    id: 'uranus', name: 'Uranus', color: '#9ed9e3', radiusKm: 25362, moonsCount: 29,
    notes: 'Methane-tinted ice giant rotating on a 97.8° axial tilt with 29 known moons and faint dark rings.',
    a0: 19.18916464, aDot: -0.00196176,
    e0: 0.04725744, eDot: -0.00004397,
    i0: 0.77263783, iDot: -0.00242939,
    L0: 313.23810451, LDot: 428.48202785,
    wBar0: 170.95427630, wBarDot: 0.40805281,
    O0: 74.01692503, ODot: 0.04240589,
    H: -7.19,
  },
  {
    id: 'neptune', name: 'Neptune', color: '#5c8ef0', radiusKm: 24622, moonsCount: 16,
    notes: 'Deep azure ice giant swept by supersonic winds and orbited by retrograde Triton among 16 known moons.',
    a0: 30.06992276, aDot: 0.00026291,
    e0: 0.00859048, eDot: 0.00005105,
    i0: 1.77004347, iDot: 0.00035372,
    L0: -55.12002969, LDot: 218.45945325,
    wBar0: 44.96476227, wBarDot: -0.32241464,
    O0: 131.78422574, ODot: -0.00508664,
    H: -6.87,
  },
];

const EARTH_ELEMENTS = {
  a0: 1.00000261, aDot: 0.00000562,
  e0: 0.01671123, eDot: -0.00004392,
  i0: -0.00001531, iDot: -0.01294668,
  L0: 100.46457166, LDot: 35999.37244981,
  wBar0: 102.93768193, wBarDot: 0.32327364,
  O0: 0.0, ODot: 0.0,
};

/** Solve Kepler's equation E - e*sin(E) = M via Newton-Raphson. */
function solveKepler(Mrad: number, e: number): number {
  let E = Mrad + e * Math.sin(Mrad);
  for (let i = 0; i < 6; i++) {
    const dE = (E - e * Math.sin(E) - Mrad) / (1 - e * Math.cos(E));
    E -= dE;
    if (Math.abs(dE) < 1e-9) break;
  }
  return E;
}

/** Heliocentric ecliptic J2000 coordinates (x, y, z in AU). */
function computeHelioEcliptic(
  el: Pick<OrbitalElements, 'a0' | 'aDot' | 'e0' | 'eDot' | 'i0' | 'iDot' | 'L0' | 'LDot' | 'wBar0' | 'wBarDot' | 'O0' | 'ODot'>,
  T: number
): { x: number; y: number; z: number } {
  const a = el.a0 + el.aDot * T;
  const e = el.e0 + el.eDot * T;
  const inc = (el.i0 + el.iDot * T) * DEG2RAD;
  const L = el.L0 + el.LDot * T;
  const wBar = el.wBar0 + el.wBarDot * T;
  const O = (el.O0 + el.ODot * T) * DEG2RAD;
  const w = (wBar - (el.O0 + el.ODot * T)) * DEG2RAD;
  const Mdeg = normalizeModSafe(L - wBar, 360);
  const M = (Mdeg > 180 ? Mdeg - 360 : Mdeg) * DEG2RAD;

  const E = solveKepler(M, e);
  const xOrb = a * (Math.cos(E) - e);
  const yOrb = a * Math.sqrt(Math.max(0, 1 - e * e)) * Math.sin(E);

  const cosO = Math.cos(O), sinO = Math.sin(O);
  const cosW = Math.cos(w), sinW = Math.sin(w);
  const cosI = Math.cos(inc), sinI = Math.sin(inc);

  const x = (cosW * cosO - sinW * sinO * cosI) * xOrb + (-sinW * cosO - cosW * sinO * cosI) * yOrb;
  const y = (cosW * sinO + sinW * cosO * cosI) * xOrb + (-sinW * sinO + cosW * cosO * cosI) * yOrb;
  const z = (sinW * sinI) * xOrb + (cosW * sinI) * yOrb;
  return { x, y, z };
}

/** Mean obliquity of the ecliptic (radians) for Julian centuries T. */
function meanObliquityRad(T: number): number {
  const epsDeg = 23.4392911 - (46.8150 * T + 0.00059 * T * T - 0.001813 * T * T * T) / 3600.0;
  return epsDeg * DEG2RAD;
}

/** Ecliptic rectangular -> Equatorial J2000 (raHours, decDeg, unit Three.js eqDir). */
function eclipticRectToEq(
  xEcl: number,
  yEcl: number,
  zEcl: number,
  epsRad: number
): { raHours: number; decDeg: number; dist: number; eqDir: THREE.Vector3 } {
  const cosE = Math.cos(epsRad);
  const sinE = Math.sin(epsRad);
  const xEq = xEcl;
  const yEq = yEcl * cosE - zEcl * sinE;
  const zEq = yEcl * sinE + zEcl * cosE;
  const dist = Math.hypot(xEq, yEq, zEq);
  const raDeg = normalizeModSafe(Math.atan2(yEq, xEq) * RAD2DEG, 360);
  const decDeg = Math.asin(Math.max(-1, Math.min(1, zEq / Math.max(dist, 1e-12)))) * RAD2DEG;
  const raRad = raDeg * DEG2RAD;
  const decRad = decDeg * DEG2RAD;
  const cosDec = Math.cos(decRad);
  // Our scene equatorial convention: x = cos(dec)cos(ra), y = sin(dec), z = -cos(dec)sin(ra)
  const eqDir = new THREE.Vector3(
    cosDec * Math.cos(raRad),
    Math.sin(decRad),
    -cosDec * Math.sin(raRad)
  );
  return { raHours: raDeg / 15.0, decDeg, dist, eqDir };
}

function lunarPhaseName(elongationDeg: number): string {
  const e = normalizeModSafe(elongationDeg, 360);
  if (e < 12 || e >= 348) return 'New Moon';
  if (e < 78) return 'Waxing Crescent';
  if (e < 102) return 'First Quarter';
  if (e < 168) return 'Waxing Gibbous';
  if (e < 192) return 'Full Moon';
  if (e < 258) return 'Waning Gibbous';
  if (e < 282) return 'Last Quarter';
  return 'Waning Crescent';
}

/**
 * Compute real-time state of Sun, Moon, and all 7 planets for a given Date and observer (lat, lng).
 */
export function computeSolarSystem(
  date: Date,
  latDeg: number,
  lngDeg: number
): SolarSystemBodyState[] {
  const jd = dateToJD(date);
  const T = jdToCenturiesJ2000(jd);
  const lstHours = getLSTHours(jd, lngDeg);
  const eps = meanObliquityRad(T);

  const earth = computeHelioEcliptic(EARTH_ELEMENTS, T);
  const bodies: SolarSystemBodyState[] = [];

  // 1. Sun (geocentric = -earth)
  const sunEq = eclipticRectToEq(-earth.x, -earth.y, -earth.z, eps);
  const sunHor = eqToHor(sunEq.raHours, sunEq.decDeg, latDeg, lstHours, true);
  const sunLonDeg = normalizeModSafe(Math.atan2(-earth.y, -earth.x) * RAD2DEG, 360);
  bodies.push({
    id: 'sun',
    name: 'Sun',
    category: 'star',
    raHours: sunEq.raHours,
    decDeg: sunEq.decDeg,
    altDeg: sunHor.altDeg,
    azDeg: sunHor.azDeg,
    distAu: sunEq.dist,
    distKm: sunEq.dist * AU_KM,
    mag: -26.74,
    angularDiamArcsec: (1919.26 / sunEq.dist),
    color: '#fff4d2',
    moonsCount: 0,
    phaseFraction: 1,
    phaseAngleDeg: 0,
    eqDir: sunEq.eqDir,
    helioAu: new THREE.Vector3(0, 0, 0),
    notes: 'G2V main-sequence star anchoring the Solar System; 4.6 billion years old with a 5,778 K photosphere.',
  });

  // 2. Moon (Meeus truncated ELP-2000 series, accurate to ~0.05 deg)
  const Lprime = normalizeModSafe(218.3164477 + 481267.88123421 * T, 360) * DEG2RAD;
  const D = normalizeModSafe(297.8501921 + 445267.1114034 * T, 360) * DEG2RAD;
  const Msun = normalizeModSafe(357.5291092 + 35999.0502909 * T, 360) * DEG2RAD;
  const Mmoon = normalizeModSafe(134.9633964 + 477198.8675055 * T, 360) * DEG2RAD;
  const F = normalizeModSafe(93.2720950 + 483202.0175233 * T, 360) * DEG2RAD;

  const lonDeg =
    Lprime * RAD2DEG +
    6.288774 * Math.sin(Mmoon) +
    1.274027 * Math.sin(2 * D - Mmoon) +
    0.658314 * Math.sin(2 * D) +
    0.213618 * Math.sin(2 * Mmoon) -
    0.185116 * Math.sin(Msun) -
    0.114332 * Math.sin(2 * F) +
    0.058793 * Math.sin(2 * D - 2 * Mmoon) +
    0.057066 * Math.sin(2 * D - Msun - Mmoon) +
    0.053322 * Math.sin(2 * D + Mmoon) +
    0.045758 * Math.sin(2 * D - Msun) -
    0.040923 * Math.sin(Msun - Mmoon);

  const latMoonDeg =
    5.128122 * Math.sin(F) +
    0.280602 * Math.sin(Mmoon + F) +
    0.277693 * Math.sin(Mmoon - F) +
    0.173237 * Math.sin(2 * D - F) +
    0.055413 * Math.sin(2 * D - Mmoon + F) +
    0.046271 * Math.sin(2 * D - Mmoon - F);

  const distKm =
    385000.56 -
    20905.355 * Math.cos(Mmoon) -
    3699.111 * Math.cos(2 * D - Mmoon) -
    2955.968 * Math.cos(2 * D) -
    569.925 * Math.cos(2 * Mmoon) +
    246.158 * Math.cos(2 * Mmoon - 2 * D);

  const distAuMoon = distKm / AU_KM;
  const lonRad = lonDeg * DEG2RAD;
  const latRad = latMoonDeg * DEG2RAD;
  const xMoonEcl = distAuMoon * Math.cos(latRad) * Math.cos(lonRad);
  const yMoonEcl = distAuMoon * Math.cos(latRad) * Math.sin(lonRad);
  const zMoonEcl = distAuMoon * Math.sin(latRad);

  const moonEq = eclipticRectToEq(xMoonEcl, yMoonEcl, zMoonEcl, eps);
  const moonHor = eqToHor(moonEq.raHours, moonEq.decDeg, latDeg, lstHours, true);
  const elongationDeg = normalizeModSafe(lonDeg - sunLonDeg, 360);
  const phaseFraction = (1 - Math.cos(elongationDeg * DEG2RAD)) * 0.5;
  const phaseAngleDeg = Math.abs(180 - elongationDeg);
  const waxing = elongationDeg < 180;
  // Approximate apparent magnitude of Moon (-12.7 at full, down to ~-2.5 near crescent)
  const moonMag = -12.73 + 0.026 * phaseAngleDeg + 4e-9 * Math.pow(phaseAngleDeg, 4);

  bodies.push({
    id: 'moon',
    name: 'Moon',
    category: 'moon',
    raHours: moonEq.raHours,
    decDeg: moonEq.decDeg,
    altDeg: moonHor.altDeg,
    azDeg: moonHor.azDeg,
    distAu: distAuMoon,
    distKm,
    mag: Math.min(-2.0, moonMag),
    angularDiamArcsec: (2 * 1737.4 / distKm) * RAD2DEG * 3600,
    color: '#e5e7eb',
    moonsCount: 0,
    phaseFraction,
    phaseAngleDeg,
    phaseName: lunarPhaseName(elongationDeg),
    waxing,
    eqDir: moonEq.eqDir,
    helioAu: new THREE.Vector3(earth.x + xMoonEcl, earth.y + yMoonEcl, earth.z + zMoonEcl),
    notes: 'Earth’s tidally locked natural satellite; drives oceanic tides and exhibits a 29.53-day synodic phase cycle.',
  });

  // 3. Planets (Mercury..Neptune)
  for (const el of PLANET_ELEMENTS) {
    const p = computeHelioEcliptic(el, T);
    const gx = p.x - earth.x;
    const gy = p.y - earth.y;
    const gz = p.z - earth.z;
    const eq = eclipticRectToEq(gx, gy, gz, eps);
    const hor = eqToHor(eq.raHours, eq.decDeg, latDeg, lstHours, true);

    const r = Math.hypot(p.x, p.y, p.z); // heliocentric distance
    const delta = eq.dist; // geocentric distance
    const R = Math.hypot(earth.x, earth.y, earth.z);
    const cosPhase = Math.max(-1, Math.min(1, (r * r + delta * delta - R * R) / (2 * r * delta)));
    const phaseAngle = Math.acos(cosPhase) * RAD2DEG;
    const phaseFrac = (1 + cosPhase) * 0.5;

    // Apparent visual magnitude approximation (Meeus)
    const pa = phaseAngle / 100.0;
    let phaseCorr = 0;
    if (el.id === 'mercury') phaseCorr = 3.8 * pa - 2.73 * pa * pa + 2.0 * pa * pa * pa;
    else if (el.id === 'venus') phaseCorr = 0.09 * pa + 2.39 * pa * pa - 0.65 * pa * pa * pa;
    else if (el.id === 'mars') phaseCorr = 1.6 * pa;
    else if (el.id === 'jupiter') phaseCorr = 0.5 * pa;
    else if (el.id === 'saturn') phaseCorr = 0.44 * pa;
    const mag = el.H + 5 * Math.log10(Math.max(1e-4, r * delta)) + phaseCorr;
    const angularDiamArcsec = (2 * el.radiusKm / (delta * AU_KM)) * RAD2DEG * 3600;

    bodies.push({
      id: el.id,
      name: el.name,
      category: 'planet',
      raHours: eq.raHours,
      decDeg: eq.decDeg,
      altDeg: hor.altDeg,
      azDeg: hor.azDeg,
      distAu: delta,
      distKm: delta * AU_KM,
      mag,
      angularDiamArcsec,
      color: el.color,
      moonsCount: el.moonsCount,
      phaseFraction: phaseFrac,
      phaseAngleDeg: phaseAngle,
      eqDir: eq.eqDir,
      helioAu: new THREE.Vector3(p.x, p.y, p.z),
      notes: el.notes,
    });
  }

  return bodies;
}
