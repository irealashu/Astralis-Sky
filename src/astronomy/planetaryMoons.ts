/**
 * Real-Time Major Planetary Moons Catalog & Equatorial Orbital Mechanics:
 *  - Mars (2): Phobos, Deimos
 *  - Jupiter (4 Galilean Moons): Io, Europa, Ganymede, Callisto
 *  - Saturn (7): Mimas, Enceladus, Tethys, Dione, Rhea, Titan, Iapetus
 *  - Uranus (5): Miranda, Ariel, Umbriel, Titania, Oberon
 *  - Neptune (1): Triton (retrograde)
 */
import * as THREE from 'three';
import type { SolarBodyId } from './solarSystem';

export interface PlanetaryMoonDef {
  id: string;
  name: string;
  parent: Extract<SolarBodyId, 'mars' | 'jupiter' | 'saturn' | 'uranus' | 'neptune'>;
  /** Semi-major axis in units of parent planet's equatorial radius */
  orbitRadii: number;
  /** Sidereal orbital period in Earth days (negative = retrograde) */
  periodDays: number;
  /** Orbital inclination to parent equatorial plane in degrees */
  incDeg: number;
  /** J2000 mean longitude phase in degrees */
  phase0Deg: number;
  /** Moon radius / parent equatorial radius (physical scale ratio) */
  radiusRatio: number;
  /** Mean physical diameter in km */
  diameterKm: number;
  /** Typical apparent magnitude at opposition */
  appMag: number;
  /** Base tint color hex */
  color: string;
  /** Optional HiPS planet texture folder id (io, europa, ganymede, callisto) */
  hipsId?: string;
  /** Optional 3D GLB model URL for interactive ObjectInspector preview */
  glbUrl?: string;
  notes: string;
}

export const PLANETARY_MOONS: PlanetaryMoonDef[] = [
  // Mars
  {
    id: 'phobos',
    name: 'Phobos',
    parent: 'mars',
    orbitRadii: 2.76,
    periodDays: 0.31891,
    incDeg: 1.09,
    phase0Deg: 35,
    radiusRatio: 0.035, // gently boosted from 0.0033 for telescope legibility
    diameterKm: 22.5,
    appMag: 11.4,
    color: '#b8a898',
    glbUrl: './assets/sky/models/Phobos.glb',
    notes: 'Innermost Martian moon orbiting faster than Mars rotates, rising in the west and setting in the east.',
  },
  {
    id: 'deimos',
    name: 'Deimos',
    parent: 'mars',
    orbitRadii: 6.91,
    periodDays: 1.26244,
    incDeg: 1.79,
    phase0Deg: 190,
    radiusRatio: 0.028,
    diameterKm: 12.4,
    appMag: 12.5,
    color: '#c2b3a3',
    glbUrl: './assets/sky/models/Deimos.glb',
    notes: 'Smaller, outer Martian moon with a smooth regolith-blanketed surface.',
  },

  // Jupiter — 4 Galilean Moons
  {
    id: 'io',
    name: 'Io',
    parent: 'jupiter',
    orbitRadii: 5.90,
    periodDays: 1.769138,
    incDeg: 0.05,
    phase0Deg: 106.1,
    radiusRatio: 0.026, // true 1821 / 71492 = 0.0255
    diameterKm: 3643,
    appMag: 5.0,
    color: '#f5dc78',
    hipsId: 'io',
    notes: 'Most volcanically active world in the Solar System, heated by tidal resonance with Europa and Ganymede.',
  },
  {
    id: 'europa',
    name: 'Europa',
    parent: 'jupiter',
    orbitRadii: 9.39,
    periodDays: 3.551181,
    incDeg: 0.47,
    phase0Deg: 175.7,
    radiusRatio: 0.022, // true 1560 / 71492 = 0.0218
    diameterKm: 3122,
    appMag: 5.3,
    color: '#e8e2d5',
    hipsId: 'europa',
    notes: 'Smooth water-ice crust concealing a global subsurface saltwater ocean.',
  },
  {
    id: 'ganymede',
    name: 'Ganymede',
    parent: 'jupiter',
    orbitRadii: 14.97,
    periodDays: 7.154553,
    incDeg: 0.20,
    phase0Deg: 120.5,
    radiusRatio: 0.037, // true 2634 / 71492 = 0.0368
    diameterKm: 5268,
    appMag: 4.6,
    color: '#cfc4b2',
    hipsId: 'ganymede',
    notes: 'Largest moon in the Solar System — larger than Mercury and the only moon with its own magnetosphere.',
  },
  {
    id: 'callisto',
    name: 'Callisto',
    parent: 'jupiter',
    orbitRadii: 26.33,
    periodDays: 16.689018,
    incDeg: 0.19,
    phase0Deg: 84.4,
    radiusRatio: 0.034, // true 2410 / 71492 = 0.0337
    diameterKm: 4821,
    appMag: 5.7,
    color: '#a89f94',
    hipsId: 'callisto',
    notes: 'Heavily cratered ancient icy world orbiting outside Jupiter’s main radiation belts.',
  },

  // Saturn — 7 Major Moons
  {
    id: 'mimas',
    name: 'Mimas',
    parent: 'saturn',
    orbitRadii: 3.08,
    periodDays: 0.942422,
    incDeg: 1.57,
    phase0Deg: 14,
    radiusRatio: 0.022,
    diameterKm: 396,
    appMag: 12.9,
    color: '#d8d8dc',
    glbUrl: './assets/sky/models/Mimas.glb',
    notes: 'Icy inner Saturnian moon dominated by the giant Herschel impact crater.',
  },
  {
    id: 'enceladus',
    name: 'Enceladus',
    parent: 'saturn',
    orbitRadii: 3.95,
    periodDays: 1.370218,
    incDeg: 0.02,
    phase0Deg: 112,
    radiusRatio: 0.024,
    diameterKm: 504,
    appMag: 11.7,
    color: '#f8fafc',
    glbUrl: './assets/sky/models/Enceladus.glb',
    notes: 'Bright reflective ice moon venting cryovolcanic water-ice plumes into Saturn’s E ring.',
  },
  {
    id: 'tethys',
    name: 'Tethys',
    parent: 'saturn',
    orbitRadii: 4.89,
    periodDays: 1.887802,
    incDeg: 1.12,
    phase0Deg: 215,
    radiusRatio: 0.026,
    diameterKm: 1062,
    appMag: 10.2,
    color: '#e5e7eb',
    glbUrl: './assets/sky/models/Tethys.glb',
    notes: 'Nearly pure water-ice moon marked by the Odysseus basin and Ithaca Chasma canyon.',
  },
  {
    id: 'dione',
    name: 'Dione',
    parent: 'saturn',
    orbitRadii: 6.26,
    periodDays: 2.736915,
    incDeg: 0.02,
    phase0Deg: 305,
    radiusRatio: 0.028,
    diameterKm: 1123,
    appMag: 10.4,
    color: '#e2e4e8',
    glbUrl: './assets/sky/models/Dione.glb',
    notes: 'Icy Saturnian moon etched with bright tectonic ice cliffs on its trailing hemisphere.',
  },
  {
    id: 'rhea',
    name: 'Rhea',
    parent: 'saturn',
    orbitRadii: 8.74,
    periodDays: 4.518212,
    incDeg: 0.35,
    phase0Deg: 62,
    radiusRatio: 0.032,
    diameterKm: 1527,
    appMag: 9.7,
    color: '#d6d8de',
    glbUrl: './assets/sky/models/Rhea.glb',
    notes: 'Second-largest moon of Saturn, composed of roughly three-quarters water ice and one-quarter rock.',
  },
  {
    id: 'titan',
    name: 'Titan',
    parent: 'saturn',
    orbitRadii: 20.27,
    periodDays: 15.945421,
    incDeg: 0.35,
    phase0Deg: 189,
    radiusRatio: 0.044, // true 2575 / 60268 = 0.0427
    diameterKm: 5150,
    appMag: 8.4,
    color: '#e8b86b',
    glbUrl: './assets/sky/models/Titan.glb',
    notes: 'Largest moon of Saturn, shrouded in a dense golden nitrogen-methane atmosphere with liquid hydrocarbon seas.',
  },
  {
    id: 'iapetus',
    name: 'Iapetus',
    parent: 'saturn',
    orbitRadii: 59.09,
    periodDays: 79.3215,
    incDeg: 15.47,
    phase0Deg: 278,
    radiusRatio: 0.030,
    diameterKm: 1469,
    appMag: 11.1,
    color: '#c9c2b8',
    glbUrl: './assets/sky/models/Iapetus.glb',
    notes: 'Two-toned outer Saturnian moon with a dark leading hemisphere and bright icy trailing hemisphere.',
  },

  // Uranus — 5 Major Moons
  {
    id: 'miranda',
    name: 'Miranda',
    parent: 'uranus',
    orbitRadii: 5.08,
    periodDays: 1.413479,
    incDeg: 4.23,
    phase0Deg: 40,
    radiusRatio: 0.025,
    diameterKm: 472,
    appMag: 15.8,
    color: '#cbd5e1',
    glbUrl: './assets/sky/models/Miranda.glb',
    notes: 'Innermost major Uranian moon with dramatic 20 km-high Verona Rupes ice cliffs.',
  },
  {
    id: 'ariel',
    name: 'Ariel',
    parent: 'uranus',
    orbitRadii: 7.47,
    periodDays: 2.520379,
    incDeg: 0.26,
    phase0Deg: 135,
    radiusRatio: 0.030,
    diameterKm: 1158,
    appMag: 14.2,
    color: '#d8e0e8',
    glbUrl: './assets/sky/models/Ariel.glb',
    notes: 'Brightest and geologically youngest of Uranus’s five major moons.',
  },
  {
    id: 'umbriel',
    name: 'Umbriel',
    parent: 'uranus',
    orbitRadii: 10.41,
    periodDays: 4.144177,
    incDeg: 0.13,
    phase0Deg: 220,
    radiusRatio: 0.030,
    diameterKm: 1169,
    appMag: 14.8,
    color: '#94a3b8',
    glbUrl: './assets/sky/models/Umbriel.glb',
    notes: 'Darkest of the major Uranian moons, covered in ancient impact craters.',
  },
  {
    id: 'titania',
    name: 'Titania',
    parent: 'uranus',
    orbitRadii: 17.08,
    periodDays: 8.705872,
    incDeg: 0.34,
    phase0Deg: 310,
    radiusRatio: 0.034,
    diameterKm: 1577,
    appMag: 13.7,
    color: '#cfd6df',
    glbUrl: './assets/sky/models/Titania.glb',
    notes: 'Largest moon of Uranus, crisscrossed by vast fault valleys.',
  },
  {
    id: 'oberon',
    name: 'Oberon',
    parent: 'uranus',
    orbitRadii: 22.83,
    periodDays: 13.463234,
    incDeg: 0.06,
    phase0Deg: 85,
    radiusRatio: 0.033,
    diameterKm: 1523,
    appMag: 13.9,
    color: '#c2b9b2',
    glbUrl: './assets/sky/models/Oberon.glb',
    notes: 'Outermost major moon of Uranus with dark-floored craters.',
  },

  // Neptune — Major Moon
  {
    id: 'triton',
    name: 'Triton',
    parent: 'neptune',
    orbitRadii: 14.33,
    periodDays: -5.876854, // Retrograde orbit!
    incDeg: 156.8,
    phase0Deg: 142,
    radiusRatio: 0.055, // true 1353 / 24764 = 0.0546
    diameterKm: 2707,
    appMag: 13.5,
    color: '#e5d5d0',
    glbUrl: './assets/sky/models/Triton.glb',
    notes: 'Neptune’s largest moon, a captured Kuiper Belt object in a retrograde orbit with active nitrogen geysers.',
  },
];

const J2000_MS = Date.UTC(2000, 0, 1, 12, 0, 0);

/**
 * Compute moon position in its parent planet's local equatorial frame (in parent planetary radii).
 */
export function computeMoonLocalOffset(
  moon: PlanetaryMoonDef,
  simTimeMs: number,
  out: THREE.Vector3
): THREE.Vector3 {
  const days = (simTimeMs - J2000_MS) / 86400000;
  const angle =
    THREE.MathUtils.degToRad(moon.phase0Deg) +
    ((days / moon.periodDays) % 1) * Math.PI * 2;
  const inc = THREE.MathUtils.degToRad(moon.incDeg);
  const r = moon.orbitRadii;
  const x = r * Math.cos(angle);
  const zOrb = -r * Math.sin(angle);
  const y = zOrb * Math.sin(inc);
  const z = zOrb * Math.cos(inc);
  return out.set(x, y, z);
}
