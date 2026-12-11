/**
 * Global Zustand state store with automatic URL query-string synchronization
 * (?lat=&lng=&t=&fov=&obj=).
 */
import { create } from 'zustand';
import type { SolarSystemBodyState } from '../astronomy/solarSystem';
import type {
  CityRecord,
  ConstellationData,
  MessierDSO,
  NamedStar,
  SelectedObject,
} from '../types/catalog';

export interface ObserverLocation {
  name: string;
  country: string;
  lat: number;
  lng: number;
  tz: string;
}

export interface SkyState {
  // Viewport orientation
  fovDeg: number;
  viewAzDeg: number;
  viewAltDeg: number;

  // Observer & time
  observer: ObserverLocation;
  simTimeMs: number;
  simTimeRevision: number;
  isPlaying: boolean;
  timeScale: number;
  sunAltDeg: number;

  // Layer toggles
  showConstellations: boolean;
  showAtmosphere: boolean;
  showMeteors: boolean;
  showAzimuthalGrid: boolean;
  showEquatorialGrid: boolean;
  showDSOs: boolean;
  nightMode: boolean;

  // Scientific & observatory-style display controls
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

  // Selection & tracking
  selectedObject: SelectedObject | null;
  tracking: boolean;

  // Progressive catalog loading stats
  starsLoaded: number;
  totalStarsTarget: number;
  tier0Ready: boolean;
  catalogComplete: boolean;
  catalogSource: string;

  // Loaded reference catalogs
  namedStars: NamedStar[];
  constellations: ConstellationData[];
  dsos: MessierDSO[];
  cities: CityRecord[];
  solarBodies: SolarSystemBodyState[];

  // Active HUD popover/drawer panels (strictly mutually exclusive)
  filterDrawerOpen: boolean;
  locationModalOpen: boolean;
  timePopoverOpen: boolean;
  creditsModalOpen: boolean;

  // Actions
  setFovDeg: (fovDeg: number) => void;
  setObserver: (loc: ObserverLocation) => void;
  setSimTime: (ms: number) => void;
  stepSimTime: (deltaMs: number) => void;
  resetNow: () => void;
  setIsPlaying: (playing: boolean) => void;
  setTimeScale: (scale: number) => void;

  toggleLayer: (
    key:
      | 'showConstellations'
      | 'showAtmosphere'
      | 'showMeteors'
      | 'showAzimuthalGrid'
      | 'showEquatorialGrid'
      | 'showDSOs'
      | 'nightMode'
  ) => void;

  setFilter: (
    patch: Partial<{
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
    }>
  ) => void;
  toggleSpectralClass: (idx: number) => void;

  setSelectedObject: (obj: SelectedObject | null, autoTrack?: boolean) => void;
  setTracking: (tracking: boolean) => void;

  setLoadingProgress: (patch: {
    starsLoaded?: number;
    totalStarsTarget?: number;
    tier0Ready?: boolean;
    catalogComplete?: boolean;
    catalogSource?: string;
  }) => void;

  setStatsTick: (stats: {
    simTimeMs: number;
    sunAltDeg: number;
    viewAzDeg: number;
    viewAltDeg: number;
    solarBodies: SolarSystemBodyState[];
  }) => void;

  setCatalogs: (patch: {
    namedStars?: NamedStar[];
    constellations?: ConstellationData[];
    dsos?: MessierDSO[];
    cities?: CityRecord[];
  }) => void;

  setPanelOpen: (
    panel: 'filterDrawerOpen' | 'locationModalOpen' | 'timePopoverOpen' | 'creditsModalOpen',
    open: boolean
  ) => void;

  closeAllPanels: () => void;
}

function readInitialUrlParams(): {
  lat: number;
  lng: number;
  simTimeMs: number;
  fovDeg: number;
  initialObjQuery: string | null;
} {
  const defaults = {
    lat: 28.6139,
    lng: 77.209,
    simTimeMs: Date.now(),
    fovDeg: 62,
    initialObjQuery: null as string | null,
  };
  if (typeof window === 'undefined') return defaults;

  const params = new URLSearchParams(window.location.search);
  const lat = parseFloat(params.get('lat') ?? '');
  const lng = parseFloat(params.get('lng') ?? '');
  if (!Number.isNaN(lat) && lat >= -90 && lat <= 90) defaults.lat = lat;
  if (!Number.isNaN(lng) && lng >= -180 && lng <= 180) defaults.lng = lng;

  const tParam = params.get('t');
  if (tParam) {
    const parsed = /^\d+$/.test(tParam) ? Number(tParam) : Date.parse(tParam);
    if (!Number.isNaN(parsed)) defaults.simTimeMs = parsed;
  }

  const fov = parseFloat(params.get('fov') ?? '');
  if (!Number.isNaN(fov) && fov >= 0.02 && fov <= 100) defaults.fovDeg = fov;

  const obj = params.get('obj');
  if (obj) defaults.initialObjQuery = obj;

  return defaults;
}

export const INITIAL_URL_STATE = readInitialUrlParams();

let urlSyncTimer: number | null = null;
function scheduleUrlSync(state: SkyState): void {
  if (typeof window === 'undefined') return;
  if (urlSyncTimer !== null) window.clearTimeout(urlSyncTimer);
  urlSyncTimer = window.setTimeout(() => {
    try {
      const params = new URLSearchParams();
      params.set('lat', state.observer.lat.toFixed(4));
      params.set('lng', state.observer.lng.toFixed(4));
      params.set('t', new Date(state.simTimeMs).toISOString().slice(0, 19) + 'Z');
      params.set('fov', state.fovDeg.toFixed(1));
      if (state.selectedObject) {
        params.set('obj', state.selectedObject.name);
      }
      const nextUrl = `${window.location.pathname}?${params.toString()}`;
      window.history.replaceState(null, '', nextUrl);
    } catch {
      // Ignore sandboxed iframe history restrictions silently
    }
  }, 450);
}

const isDefaultSite =
  INITIAL_URL_STATE.lat === 28.6139 && INITIAL_URL_STATE.lng === 77.209;

export const useSkyStore = create<SkyState>((set, get) => ({
  fovDeg: INITIAL_URL_STATE.fovDeg,
  viewAzDeg: 180,
  viewAltDeg: 26,

  observer: {
    name: isDefaultSite ? 'Delhi, India' : 'Custom Coordinates',
    country: isDefaultSite ? 'India' : '',
    lat: INITIAL_URL_STATE.lat,
    lng: INITIAL_URL_STATE.lng,
    tz: isDefaultSite
      ? 'Asia/Kolkata'
      : Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  },
  simTimeMs: INITIAL_URL_STATE.simTimeMs,
  simTimeRevision: 0,
  isPlaying: true,
  timeScale: 1,
  sunAltDeg: -20,

  showConstellations: true,
  showAtmosphere: true,
  showMeteors: true,
  showAzimuthalGrid: false,
  showEquatorialGrid: false,
  showDSOs: false,
  nightMode: false,

  magLimit: 8.2,
  bortleScale: 2,
  minDistLy: 0,
  maxDistLy: 16000,
  spectralMask: 127,
  bloomIntensity: 0.85,
  starScale: 1.25,
  milkyWayIntensity: 1.0,
  constellationLineOpacity: 0.42,
  planetScale: 1.0,
  labelDensity: 1.0,

  selectedObject: null,
  tracking: false,

  starsLoaded: 0,
  totalStarsTarget: 1_000_000,
  tier0Ready: false,
  catalogComplete: false,
  catalogSource: 'ESA Gaia DR3 / Hipparcos-HYG',

  namedStars: [],
  constellations: [],
  dsos: [],
  cities: [],
  solarBodies: [],

  filterDrawerOpen: false,
  locationModalOpen: false,
  timePopoverOpen: false,
  creditsModalOpen: false,

  setFovDeg: (fovDeg) => {
    set({ fovDeg });
    scheduleUrlSync(get());
  },

  setObserver: (observer) => {
    set({ observer });
    scheduleUrlSync(get());
  },

  setSimTime: (ms) => {
    set((s) => ({ simTimeMs: ms, simTimeRevision: s.simTimeRevision + 1 }));
    scheduleUrlSync(get());
  },

  stepSimTime: (deltaMs) => {
    set((s) => ({ simTimeMs: s.simTimeMs + deltaMs, simTimeRevision: s.simTimeRevision + 1 }));
    scheduleUrlSync(get());
  },

  resetNow: () => {
    set((s) => ({
      simTimeMs: Date.now(),
      simTimeRevision: s.simTimeRevision + 1,
      timeScale: 1,
      isPlaying: true,
    }));
    scheduleUrlSync(get());
  },

  setIsPlaying: (isPlaying) => set({ isPlaying }),
  setTimeScale: (timeScale) => set({ timeScale }),

  toggleLayer: (key) => {
    set((s) => {
      const nextVal = !s[key];
      if (key === 'nightMode' && typeof document !== 'undefined') {
        document.documentElement.classList.toggle('night-mode', nextVal);
      }
      return { [key]: nextVal } as Partial<SkyState>;
    });
  },

  setFilter: (patch) => set(patch),

  toggleSpectralClass: (idx) => {
    set((s) => {
      const bit = 1 << idx;
      const next = s.spectralMask ^ bit;
      return { spectralMask: next === 0 ? bit : next };
    });
  },

  setSelectedObject: (selectedObject, autoTrack = false) => {
    set((s) => ({
      selectedObject,
      tracking: selectedObject ? autoTrack : false,
      filterDrawerOpen: selectedObject ? false : s.filterDrawerOpen,
      timePopoverOpen: selectedObject ? false : s.timePopoverOpen,
      locationModalOpen: selectedObject ? false : s.locationModalOpen,
      creditsModalOpen: selectedObject ? false : s.creditsModalOpen,
    }));
    scheduleUrlSync(get());
  },

  setTracking: (tracking) => set({ tracking }),

  setLoadingProgress: (patch) => set(patch),

  setStatsTick: (stats) =>
    set({
      simTimeMs: stats.simTimeMs,
      sunAltDeg: stats.sunAltDeg,
      viewAzDeg: stats.viewAzDeg,
      viewAltDeg: stats.viewAltDeg,
      solarBodies: stats.solarBodies,
    }),

  setCatalogs: (patch) => set(patch),

  setPanelOpen: (panel, open) => {
    set({
      filterDrawerOpen: panel === 'filterDrawerOpen' ? open : false,
      locationModalOpen: panel === 'locationModalOpen' ? open : false,
      timePopoverOpen: panel === 'timePopoverOpen' ? open : false,
      creditsModalOpen: panel === 'creditsModalOpen' ? open : false,
    });
  },

  closeAllPanels: () => {
    set({
      filterDrawerOpen: false,
      locationModalOpen: false,
      timePopoverOpen: false,
      creditsModalOpen: false,
    });
  },
}));
