/**
 * Clean bottom observatory bar:
 *  - Bottom-Left: Quiet unboxed Location trigger (opens LocationPicker)
 *  - Bottom-Center: Single cohesive icon dock with clear tooltips (zero duplicate controls)
 *  - Bottom-Right: Quiet unboxed Live Clock trigger (opens TimeMachine) + FOV / star count readout
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  Sparkles,
  Shapes,
  CloudSun,
  Mountain,
  Compass,
  Globe2,
  CircleDot,
  Eye,
  Maximize2,
  Minimize2,
  MapPin,
  Clock,
  Plus,
  Minus,
} from 'lucide-react';
import { formatObserverLocalTime } from '../astronomy/time';
import { useSkyStore } from '../store/useSkyStore';

interface BottomDockProps {
  onZoomStep: (factor: number) => void;
}

export const BottomDock: React.FC<BottomDockProps> = ({ onZoomStep }) => {
  const observer = useSkyStore((s) => s.observer);
  const simTimeMs = useSkyStore((s) => s.simTimeMs);
  const timeScale = useSkyStore((s) => s.timeScale);
  const isPlaying = useSkyStore((s) => s.isPlaying);
  const fovDeg = useSkyStore((s) => s.fovDeg);
  const starsLoaded = useSkyStore((s) => s.starsLoaded);
  const totalStarsTarget = useSkyStore((s) => s.totalStarsTarget);
  const catalogComplete = useSkyStore((s) => s.catalogComplete);

  const showConstellations = useSkyStore((s) => s.showConstellations);
  const showConstellationArt = useSkyStore((s) => s.showConstellationArt);
  const showAtmosphere = useSkyStore((s) => s.showAtmosphere);
  const showLandscape = useSkyStore((s) => s.showLandscape);
  const showAzimuthalGrid = useSkyStore((s) => s.showAzimuthalGrid);
  const showEquatorialGrid = useSkyStore((s) => s.showEquatorialGrid);
  const showDSOs = useSkyStore((s) => s.showDSOs);
  const nightMode = useSkyStore((s) => s.nightMode);

  const toggleLayer = useSkyStore((s) => s.toggleLayer);
  const setPanelOpen = useSkyStore((s) => s.setPanelOpen);
  const timePopoverOpen = useSkyStore((s) => s.timePopoverOpen);
  const locationModalOpen = useSkyStore((s) => s.locationModalOpen);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const holdTimerRef = useRef<number | null>(null);

  const startHoldZoom = (factor: number) => {
    onZoomStep(factor);
    if (holdTimerRef.current !== null) window.clearInterval(holdTimerRef.current);
    holdTimerRef.current = window.setInterval(() => {
      onZoomStep(factor);
    }, 95);
  };

  const stopHoldZoom = () => {
    if (holdTimerRef.current !== null) {
      window.clearInterval(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      stopHoldZoom();
    };
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const timeFormatted = formatObserverLocalTime(new Date(simTimeMs), observer.tz);
  const latLabel = `${Math.abs(observer.lat).toFixed(2)}°${observer.lat >= 0 ? 'N' : 'S'}`;
  const lngLabel = `${Math.abs(observer.lng).toFixed(2)}°${observer.lng >= 0 ? 'E' : 'W'}`;

  const dockItems = [
    {
      key: 'constellations',
      label: 'Constellation Lines',
      active: showConstellations,
      icon: Sparkles,
      onClick: () => toggleLayer('showConstellations'),
    },
    {
      key: 'art',
      label: 'Geometric Art',
      active: showConstellationArt,
      icon: Shapes,
      onClick: () => toggleLayer('showConstellationArt'),
    },
    {
      key: 'atmosphere',
      label: 'Atmosphere',
      active: showAtmosphere,
      icon: CloudSun,
      onClick: () => toggleLayer('showAtmosphere'),
    },
    {
      key: 'landscape',
      label: 'Horizon Silhouette',
      active: showLandscape,
      icon: Mountain,
      onClick: () => toggleLayer('showLandscape'),
    },
    {
      key: 'azgrid',
      label: 'Azimuthal Grid',
      active: showAzimuthalGrid,
      icon: Compass,
      onClick: () => toggleLayer('showAzimuthalGrid'),
    },
    {
      key: 'eqgrid',
      label: 'Equatorial Grid',
      active: showEquatorialGrid,
      icon: Globe2,
      onClick: () => toggleLayer('showEquatorialGrid'),
    },
    {
      key: 'dso',
      label: 'Deep Sky Objects',
      active: showDSOs,
      icon: CircleDot,
      onClick: () => toggleLayer('showDSOs'),
    },
    {
      key: 'night',
      label: 'Night Vision',
      active: nightMode,
      icon: Eye,
      onClick: () => toggleLayer('nightMode'),
    },
  ];

  return (
    <footer
      className="fixed bottom-0 inset-x-0 z-30 pointer-events-none flex flex-col lg:flex-row lg:items-end lg:justify-between px-4 sm:px-6 pb-3 pt-6 gap-2.5"
      style={{
        background:
          'linear-gradient(0deg, rgba(4, 7, 14, 0.84) 0%, rgba(4, 7, 14, 0.24) 72%, rgba(4, 7, 14, 0) 100%)',
      }}
    >
      {/* Mobile/Tablet row holding Location (left) + Clock (right) cleanly above the dock; becomes left & right ends on lg+ */}
      <div className="flex items-end justify-between w-full lg:contents gap-3">
        {/* Bottom-Left: Quiet unboxed Location trigger */}
        <div className="pointer-events-auto flex flex-col items-start gap-0.5 min-w-0 lg:order-1">
          <button
            type="button"
            onClick={() => setPanelOpen('locationModalOpen', !locationModalOpen)}
            className="group flex items-center gap-1.5 text-left transition-colors cursor-pointer"
          >
            <MapPin className="w-3.5 h-3.5 text-slate-400 group-hover:text-sky-300 shrink-0" />
            <span className="text-xs font-medium text-slate-200 group-hover:text-white truncate max-w-[140px] sm:max-w-[200px]">
              {observer.name}
            </span>
          </button>
          <div className="text-[11px] font-mono tabular-nums text-slate-400/90 pl-5 flex items-center gap-2 whitespace-nowrap">
            <span className="hidden sm:inline">{latLabel} {lngLabel}</span>
            <span className="hidden sm:inline text-slate-600">·</span>
            <span>FOV {fovDeg.toFixed(fovDeg < 5 ? 1 : 0)}°</span>
          </div>
        </div>

        {/* Bottom-Right: Quiet unboxed Clock & Catalog Readout */}
        <div className="pointer-events-auto flex flex-col items-end gap-0.5 shrink-0 lg:order-3">
          <button
            type="button"
            data-panel-trigger="time"
            onClick={() => setPanelOpen('timePopoverOpen', !timePopoverOpen)}
            className="group flex items-center gap-1.5 text-right transition-colors cursor-pointer"
          >
            <span className="text-xs font-mono tabular-nums font-medium text-slate-200 group-hover:text-white whitespace-nowrap">
              {timeFormatted.dateStr} {timeFormatted.timeStr}
            </span>
            <Clock className="w-3.5 h-3.5 text-slate-400 group-hover:text-sky-300 shrink-0" />
          </button>
          <div className="text-[11px] font-mono tabular-nums text-slate-400/90 flex items-center gap-2 pr-5 whitespace-nowrap">
            <span>
              {!isPlaying
                ? 'Paused'
                : timeScale === 1
                  ? timeFormatted.shortTz
                  : `${timeScale > 0 ? '+' : ''}${Math.round(timeScale).toLocaleString()}×`}
            </span>
            <span className="text-slate-600">·</span>
            <span>
              {catalogComplete
                ? `${starsLoaded.toLocaleString()} stars`
                : `${starsLoaded.toLocaleString()} / ${totalStarsTarget.toLocaleString()}`}
            </span>
          </div>
        </div>
      </div>

      {/* Bottom-Center: Single cohesive obsidian icon toggle & zoom dock */}
      <nav
        aria-label="Sky Chart Controls"
        className={`pointer-events-auto self-center lg:order-2 flex items-center gap-0.5 px-1.5 py-1 rounded-xl border shrink-0 ${
          nightMode
            ? 'bg-[#120406]/92 border-red-900/50'
            : 'bg-[#070b14]/90 border-white/10'
        }`}
      >
        {dockItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                type="button"
                onClick={item.onClick}
                title={item.label}
                aria-label={item.label}
                aria-pressed={item.active}
                className={`relative group w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                  item.active
                    ? nightMode
                      ? 'bg-red-900/55 text-red-200'
                      : 'bg-sky-500/20 text-sky-300'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-white/6'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute -top-9 left-1/2 -translate-x-1/2 px-2 py-1 rounded bg-[#070b14] border border-white/12 text-[10px] font-medium text-slate-200 whitespace-nowrap shadow-lg">
                  {item.label}
                </span>
              </button>
            );
          })}

        <div className="w-px h-4 bg-white/10 mx-1 shrink-0" />

        {/* Dedicated Zoom Out / Zoom In buttons (click or press-and-hold) */}
        <button
          type="button"
          onPointerDown={() => startHoldZoom(1.28)}
          onPointerUp={stopHoldZoom}
          onPointerLeave={stopHoldZoom}
          onPointerCancel={stopHoldZoom}
          title="Zoom Out (−)"
          aria-label="Zoom Out"
          className="relative group w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-slate-300 hover:text-white hover:bg-white/8 active:bg-white/14 transition-colors cursor-pointer"
        >
          <Minus className="w-4 h-4" />
          <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute -top-9 left-1/2 -translate-x-1/2 px-2 py-1 rounded bg-[#070b14] border border-white/12 text-[10px] font-medium text-slate-200 whitespace-nowrap shadow-lg">
            Zoom Out
          </span>
        </button>

        <button
          type="button"
          onPointerDown={() => startHoldZoom(0.78)}
          onPointerUp={stopHoldZoom}
          onPointerLeave={stopHoldZoom}
          onPointerCancel={stopHoldZoom}
          title="Zoom In (+)"
          aria-label="Zoom In"
          className="relative group w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-slate-300 hover:text-white hover:bg-white/8 active:bg-white/14 transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute -top-9 left-1/2 -translate-x-1/2 px-2 py-1 rounded bg-[#070b14] border border-white/12 text-[10px] font-medium text-slate-200 whitespace-nowrap shadow-lg">
            Zoom In
          </span>
        </button>

        <div className="w-px h-4 bg-white/10 mx-1 shrink-0" />

        <button
          type="button"
          onClick={toggleFullscreen}
          title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
          aria-label="Toggle Fullscreen"
          className="relative group w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-slate-400 hover:text-slate-100 hover:bg-white/6 transition-colors cursor-pointer"
        >
          {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute -top-9 left-1/2 -translate-x-1/2 px-2 py-1 rounded bg-[#070b14] border border-white/12 text-[10px] font-medium text-slate-200 whitespace-nowrap shadow-lg">
            {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
          </span>
        </button>
      </nav>
    </footer>
  );
};
