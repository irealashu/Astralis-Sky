/**
 * Curated Stellarium 3D GLB Spacecraft, Dwarf Planets & Minor Bodies Catalog.
 * Each entry maps directly to an extracted Stellarium Plus 3D GLB model in
 * public/assets/stellarium/models/ and can be searched, slewed to, and inspected
 * interactively in 3D inside ObjectInspector.
 */
import type { SelectedObject } from '../types/catalog';

export interface Model3DCatalogItem {
  id: string;
  name: string;
  subtitle: string;
  category: 'spacecraft' | 'dwarf-planet' | 'asteroid' | 'comet';
  glbUrl: string;
  raHours: number;
  decDeg: number;
  appMag: number;
  distAu?: number;
  distKm?: number;
  notes: string;
}

export const STELLARIUM_3D_MODELS: Model3DCatalogItem[] = [
  {
    id: 'pluto',
    name: 'Pluto',
    subtitle: 'Dwarf Planet · Kuiper Belt',
    category: 'dwarf-planet',
    glbUrl: './assets/stellarium/models/Pluto.glb',
    raHours: 20.38,
    decDeg: -22.9,
    appMag: 14.4,
    distAu: 35.1,
    notes: 'Largest known Kuiper Belt dwarf planet, featuring the nitrogen-ice heart Tombaugh Regio imaged by New Horizons.',
  },
  {
    id: 'ceres',
    name: '1 Ceres',
    subtitle: 'Dwarf Planet · Main Asteroid Belt',
    category: 'dwarf-planet',
    glbUrl: './assets/stellarium/models/1_Ceres.glb',
    raHours: 19.65,
    decDeg: -28.4,
    appMag: 7.6,
    distAu: 2.77,
    notes: 'Largest object in the Main Asteroid Belt (~940 km diameter), explored in orbit by NASA Dawn.',
  },
  {
    id: 'vesta',
    name: '4 Vesta',
    subtitle: 'Protoplanet · Main Asteroid Belt',
    category: 'asteroid',
    glbUrl: './assets/stellarium/models/4_Vesta.glb',
    raHours: 14.12,
    decDeg: -4.8,
    appMag: 6.4,
    distAu: 2.36,
    notes: 'Second-most massive asteroid in the Solar System with the giant Rheasilvia impact basin.',
  },
  {
    id: 'bennu',
    name: '101955 Bennu',
    subtitle: 'Near-Earth Carbonaceous Asteroid',
    category: 'asteroid',
    glbUrl: './assets/stellarium/models/101955_Bennu.glb',
    raHours: 11.4,
    decDeg: 8.2,
    appMag: 18.5,
    distAu: 1.13,
    notes: 'Rubble-pile carbonaceous asteroid sampled and returned to Earth by NASA OSIRIS-REx.',
  },
  {
    id: 'iss',
    name: 'ISS (International Space Station)',
    subtitle: 'Crewed Orbital Research Station · LEO',
    category: 'spacecraft',
    glbUrl: './assets/stellarium/models/ISS.glb',
    raHours: 6.2,
    decDeg: 28.5,
    appMag: -3.2,
    distKm: 420,
    notes: 'Low-Earth-orbit modular space station orbiting at ~420 km altitude every 92.9 minutes.',
  },
  {
    id: 'hst',
    name: 'Hubble Space Telescope',
    subtitle: '2.4m Optical/UV Space Observatory · LEO',
    category: 'spacecraft',
    glbUrl: './assets/stellarium/models/HST.glb',
    raHours: 8.45,
    decDeg: 19.2,
    appMag: 1.8,
    distKm: 535,
    notes: 'Iconic NASA/ESA space telescope launched in 1990, operating above Earth’s atmosphere.',
  },
  {
    id: 'jwst',
    name: 'James Webb Space Telescope',
    subtitle: '6.5m Infrared Observatory · Sun-Earth L2',
    category: 'spacecraft',
    glbUrl: './assets/stellarium/models/jwst.glb',
    raHours: 5.5,
    decDeg: 22.0,
    appMag: 14.2,
    distKm: 1500000,
    notes: 'Gold-coated beryllium segmented infrared space telescope stationed at the Sun–Earth L2 Lagrange point.',
  },
  {
    id: 'voyager1',
    name: 'Voyager 1',
    subtitle: 'Interstellar Space Probe · Ophiuchus',
    category: 'spacecraft',
    glbUrl: './assets/stellarium/models/voyager.glb',
    raHours: 17.22,
    decDeg: 12.1,
    appMag: 30.0,
    distAu: 165.0,
    notes: 'Farthest human-made spacecraft from Earth, traversing interstellar space beyond the heliopause.',
  },
  {
    id: 'comet',
    name: '1P/Halley (Comet Nucleus)',
    subtitle: 'Periodic Comet · 75-Year Orbit',
    category: 'comet',
    glbUrl: './assets/stellarium/models/comet.glb',
    raHours: 8.15,
    decDeg: 9.4,
    appMag: 24.5,
    distAu: 35.1,
    notes: 'Most famous short-period comet, next returning to the inner Solar System in 2061.',
  },
];

export function model3DToSelectedObject(m: Model3DCatalogItem): SelectedObject {
  return {
    kind: 'model3d',
    id: m.id,
    name: m.name,
    subtitle: m.subtitle,
    raHours: m.raHours,
    decDeg: m.decDeg,
    appMag: m.appMag,
    distAu: m.distAu,
    distKm: m.distKm,
    glbUrl: m.glbUrl,
    notes: m.notes,
  };
}
