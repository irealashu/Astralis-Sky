export interface NamedStar {
  index: number;
  hip?: number;
  gaiaId?: string;
  name: string;
  bayer?: string;
  con?: string;
  ra: number; // hours [0, 24)
  dec: number; // degrees [-90, 90]
  distLy: number;
  mag: number;
  absMag: number;
  bv?: number;
  teffK: number;
  spectral: string;
  spectralIdx: number; // 0..6 (O..M)
  x: number;
  y: number;
  z: number;
}

export interface ConstellationData {
  abbr: string;
  name: string;
  english: string;
  ra: number;
  dec: number;
  /** Each segment is [x1, y1, z1, x2, y2, z2] in heliocentric light-years */
  segments3d: number[][];
  /** Optional procedural geometric art polygon loops of [x, y, z] vertices */
  artLoops?: number[][][];
}

export interface ConstellationArtAnchor {
  px: number;
  py: number;
  hip: number;
  raHours: number;
  decDeg: number;
}

export interface ConstellationArtEntry {
  iau: string;
  name: string;
  english: string;
  image: string;
  width: number;
  height: number;
  anchors: ConstellationArtAnchor[];
}

export interface MeteorShowerRecord {
  code: string;
  name: string;
  start: string; // MM-DD
  peak: string;  // MM-DD
  finish: string; // MM-DD
  raHours: number;
  decDeg: number;
  zhr: number;
  speedKms: number;
  parent: string;
}

export interface MessierDSO {
  id: string;
  ngc: string;
  name: string;
  type: string;
  con: string;
  ra: number;
  dec: number;
  mag: number;
  sizeArcmin: number;
  distKly: number;
  x: number;
  y: number;
  z: number;
  notes?: string;
  image?: string;
}

export interface CityRecord {
  name: string;
  country: string;
  lat: number;
  lng: number;
  tz: string;
}

export interface ManifestTier {
  id: number;
  file: string;
  count: number;
  bytes: number;
}

export interface CatalogManifest {
  version: number;
  source: string;
  totalStars: number;
  recordBytes: number;
  headerBytes: number;
  tiers: ManifestTier[];
}

export interface SelectedObject {
  kind: 'star' | 'planet' | 'sun' | 'moon' | 'dso' | 'model3d';
  id: string;
  name: string;
  subtitle?: string;
  gaiaId?: string;
  hip?: number;
  bayer?: string;
  con?: string;
  raHours: number;
  decDeg: number;
  distLy?: number;
  distAu?: number;
  distKm?: number;
  appMag: number;
  absMag?: number;
  spectral?: string;
  spectralIdx?: number;
  teffK?: number;
  colorHex?: string;
  dsoType?: string;
  sizeArcmin?: number;
  angularDiamArcsec?: number;
  phaseFraction?: number;
  phaseName?: string;
  moonsCount?: number;
  notes?: string;
  glbUrl?: string;
  hipsPlanetId?: string;
  parentBodyId?: string;
  dsoImage?: string;
  x?: number;
  y?: number;
  z?: number;
  starIndex?: number;
}

export interface WorkerTierPayload {
  type: 'tier';
  tierId: number;
  totalTiers: number;
  offset: number;
  count: number;
  totalStars: number;
  positions: Float32Array;
  absMag: Float32Array;
  appMag: Float32Array;
  colors: Uint8Array;
  spectral: Uint8Array;
}

export interface WorkerDonePayload {
  type: 'done';
  totalLoaded: number;
  source: string;
}

export interface WorkerErrorPayload {
  type: 'error';
  message: string;
}

export type StarWorkerMessage = WorkerTierPayload | WorkerDonePayload | WorkerErrorPayload;
