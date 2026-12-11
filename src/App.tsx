/**
 * Astralis Sky — Open-Source Web Planetarium & Star Chart (1,000,000 Stars)
 *
 * Architecture:
 *  - Isolated WebGL2 canvas mount (useEffect(..., [])) so React UI state never recreates WebGL
 *  - Progressive binary Web Worker streaming 1,000,000 stars (Tier 0 instant <1s + Tiers 1..10 background)
 *  - Pure TypeScript astronomy + Zustand URL-synced store + restrained minimalist observatory HUD
 */
import React, { useCallback, useEffect, useRef } from 'react';
import { BottomDock } from './components/BottomDock';
import { CreditsModal } from './components/CreditsModal';
import { FilterDrawer } from './components/FilterDrawer';
import { LoadingOverlay } from './components/LoadingOverlay';
import { LocationPicker } from './components/LocationPicker';
import { ObjectInspector } from './components/ObjectInspector';
import { TimeMachine } from './components/TimeMachine';
import { TopBar } from './components/TopBar';
import { StarScene } from './engine/StarScene';
import type { HRStarSample } from './engine/StarField';
import { INITIAL_URL_STATE, useSkyStore } from './store/useSkyStore';
import type {
  CityRecord,
  ConstellationData,
  MessierDSO,
  MeteorShowerRecord,
  NamedStar,
  SelectedObject,
  StarWorkerMessage,
} from './types/catalog';

export const App: React.FC = () => {
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<StarScene | null>(null);
  const lastRevRef = useRef<number>(0);

  // 1. Mount Three.js WebGL2 engine once + load JSON catalogs + spawn progressive 1M-star Worker
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const st = useSkyStore.getState();
    const scene = new StarScene(
      container,
      {
        lat: st.observer.lat,
        lng: st.observer.lng,
        simTimeMs: st.simTimeMs,
        isPlaying: st.isPlaying,
        timeScale: st.timeScale,
        showConstellations: st.showConstellations,
        showAtmosphere: st.showAtmosphere,
        showMeteors: st.showMeteors,
        showAzimuthalGrid: st.showAzimuthalGrid,
        showEquatorialGrid: st.showEquatorialGrid,
        showDSOs: st.showDSOs,
        nightMode: st.nightMode,
        magLimit: st.magLimit,
        bortleScale: st.bortleScale,
        minDistLy: st.minDistLy,
        maxDistLy: st.maxDistLy,
        spectralMask: st.spectralMask,
        bloomIntensity: st.bloomIntensity,
        starScale: st.starScale,
        milkyWayIntensity: st.milkyWayIntensity,
        constellationLineOpacity: st.constellationLineOpacity,
        planetScale: st.planetScale,
        labelDensity: st.labelDensity,
        selectedObject: st.selectedObject,
        tracking: st.tracking,
      },
      {
        onSelectObject: (obj) => useSkyStore.getState().setSelectedObject(obj, false),
        onStopTracking: () => useSkyStore.getState().setTracking(false),
        onFovChange: (fov) => useSkyStore.getState().setFovDeg(fov),
        onStatsTick: (stats) => useSkyStore.getState().setStatsTick(stats),
      }
    );

    scene.controls.setFovImmediate(st.fovDeg);
    sceneRef.current = scene;

    // Fetch lightweight JSON metadata catalogs in parallel
    let cancelled = false;
    Promise.all([
      fetch('./data/named_stars.json').then((r) => (r.ok ? r.json() : [])),
      fetch('./data/constellations.json').then((r) => (r.ok ? r.json() : [])),
      fetch('./data/dso_messier.json').then((r) => (r.ok ? r.json() : [])),
      fetch('./data/cities.json').then((r) => (r.ok ? r.json() : [])),
      fetch('./data/meteor_showers.json').then((r) => (r.ok ? r.json() : [])),
    ])
      .then(([namedStars, constellations, dsos, cities, meteorShowers]: [NamedStar[], ConstellationData[], MessierDSO[], CityRecord[], MeteorShowerRecord[]]) => {
        if (cancelled) return;
        useSkyStore.getState().setCatalogs({ namedStars, constellations, dsos, cities });
        scene.setCatalogData({ namedStars, constellations, dsos, meteorShowers });

        // Honor initial ?obj= URL query parameter if provided
        const initObj = INITIAL_URL_STATE.initialObjQuery;
        if (initObj) {
          const q = initObj.toLowerCase();
          const star = namedStars.find((s) => s.name.toLowerCase() === q);
          if (star) {
            const sel: SelectedObject = {
              kind: 'star',
              id: star.gaiaId ? `gaia-${star.gaiaId}` : `star-${star.index}`,
              name: star.name,
              subtitle: [star.bayer, star.con].filter(Boolean).join(' · ') || 'Catalog Star',
              gaiaId: star.gaiaId,
              hip: star.hip,
              bayer: star.bayer,
              con: star.con,
              raHours: star.ra,
              decDeg: star.dec,
              distLy: star.distLy,
              appMag: star.mag,
              absMag: star.absMag,
              spectral: star.spectral,
              spectralIdx: star.spectralIdx,
              teffK: star.teffK,
              x: star.x,
              y: star.y,
              z: star.z,
              starIndex: star.index,
            };
            useSkyStore.getState().setSelectedObject(sel, true);
            scene.focusObject(sel);
          } else {
            const dso = dsos.find(
              (d) => d.id.toLowerCase() === q || d.name.toLowerCase().includes(q)
            );
            if (dso) {
              const sel: SelectedObject = {
                kind: 'dso',
                id: dso.id,
                name: `${dso.id} — ${dso.name}`,
                subtitle: `${dso.type} · ${dso.ngc}`,
                con: dso.con,
                raHours: dso.ra,
                decDeg: dso.dec,
                distLy: dso.distKly * 1000,
                appMag: dso.mag,
                dsoType: dso.type,
                sizeArcmin: dso.sizeArcmin,
                x: dso.x,
                y: dso.y,
                z: dso.z,
                notes: dso.notes,
              };
              useSkyStore.getState().setSelectedObject(sel, true);
              scene.focusObject(sel);
            }
          }
        }
      })
      .catch(() => {
        // Non-fatal: WebGL starfield still renders
      });

    // Spawn progressive binary Web Worker for 1,000,000 stars
    const worker = new Worker(new URL('./workers/starLoader.worker.ts', import.meta.url), {
      type: 'module',
    });

    worker.onmessage = (event: MessageEvent<StarWorkerMessage>) => {
      if (cancelled) return;
      const msg = event.data;
      if (msg.type === 'tier') {
        const totalLoaded = scene.uploadStarTier(msg);
        useSkyStore.getState().setLoadingProgress({
          starsLoaded: totalLoaded,
          totalStarsTarget: msg.totalStars,
          tier0Ready: msg.tierId === 0 ? true : useSkyStore.getState().tier0Ready,
        });
      } else if (msg.type === 'done') {
        useSkyStore.getState().setLoadingProgress({
          starsLoaded: msg.totalLoaded,
          tier0Ready: true,
          catalogComplete: true,
          catalogSource: msg.source,
        });
      }
    };

    worker.onerror = () => {
      useSkyStore.getState().setLoadingProgress({ tier0Ready: true });
    };

    const baseUrl = new URL('./', window.location.href).href;
    worker.postMessage({ type: 'start', baseUrl });

    return () => {
      cancelled = true;
      worker.terminate();
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);

  // 2. Subscribe Zustand state changes into StarScene without causing WebGL re-mounts
  useEffect(() => {
    const unsub = useSkyStore.subscribe((state) => {
      const scene = sceneRef.current;
      if (!scene) return;
      const timeJumped = state.simTimeRevision !== lastRevRef.current;
      if (timeJumped) {
        lastRevRef.current = state.simTimeRevision;
      }
      scene.syncConfig(
        {
          lat: state.observer.lat,
          lng: state.observer.lng,
          simTimeMs: state.simTimeMs,
          isPlaying: state.isPlaying,
          timeScale: state.timeScale,
          showConstellations: state.showConstellations,
          showAtmosphere: state.showAtmosphere,
          showMeteors: state.showMeteors,
          showAzimuthalGrid: state.showAzimuthalGrid,
          showEquatorialGrid: state.showEquatorialGrid,
          showDSOs: state.showDSOs,
          nightMode: state.nightMode,
          magLimit: state.magLimit,
          bortleScale: state.bortleScale,
          minDistLy: state.minDistLy,
          maxDistLy: state.maxDistLy,
          spectralMask: state.spectralMask,
          bloomIntensity: state.bloomIntensity,
          starScale: state.starScale,
          milkyWayIntensity: state.milkyWayIntensity,
          constellationLineOpacity: state.constellationLineOpacity,
          planetScale: state.planetScale,
          labelDensity: state.labelDensity,
          selectedObject: state.selectedObject,
          tracking: state.tracking,
        },
        timeJumped
      );
    });
    return unsub;
  }, []);

  const handleSelectAndFocus = useCallback((obj: SelectedObject) => {
    useSkyStore.getState().setSelectedObject(obj, true);
    sceneRef.current?.focusObject(obj);
  }, []);

  const handleCenterTrack = useCallback((obj: SelectedObject) => {
    useSkyStore.getState().setTracking(true);
    sceneRef.current?.focusObject(obj);
  }, []);

  const handleZoomStep = useCallback((factor: number) => {
    sceneRef.current?.controls.zoomByFactor(factor);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const st = useSkyStore.getState();
        if (
          st.filterDrawerOpen ||
          st.timePopoverOpen ||
          st.locationModalOpen ||
          st.creditsModalOpen
        ) {
          st.closeAllPanels();
        } else if (st.selectedObject) {
          st.setSelectedObject(null);
        }
        return;
      }
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        sceneRef.current?.controls.zoomByFactor(0.78);
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        sceneRef.current?.controls.zoomByFactor(1.28);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleCanvasPointerDown = useCallback(() => {
    useSkyStore.getState().closeAllPanels();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, []);

  const getHRSamples = useCallback((): HRStarSample[] => {
    return sceneRef.current?.sampleHRDiagram(2200) ?? [];
  }, []);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#04070e] select-none">
      {/* Dedicated isolated WebGL2 canvas viewport */}
      <div
        ref={mountRef}
        onPointerDown={handleCanvasPointerDown}
        className="absolute inset-0 w-full h-full"
      />

      {/* Minimalist Observatory HUD */}
      <TopBar onSelectAndFocus={handleSelectAndFocus} />
      <ObjectInspector onCenterTrack={handleCenterTrack} />
      <FilterDrawer getHRSamples={getHRSamples} />
      <BottomDock onZoomStep={handleZoomStep} />
      <TimeMachine />
      <LocationPicker />
      <CreditsModal />
      <LoadingOverlay />
    </main>
  );
};

export default App;
