/**
 * Collapsible Right Filter Drawer (closed by default):
 *  - Magnitude Cutoff, Bortle Light-Pollution Scale (1..9), Distance Radius (ly),
 *    Spectral Class toggles (O B A F G K M), and Star Glow Intensity
 *  - Interactive 2D Canvas Hertzsprung–Russell (H-R) Diagram plotting real loaded visible stars
 */
import React, { useEffect, useRef } from 'react';
import { X, RotateCcw } from 'lucide-react';
import { SPECTRAL_HEX, SPECTRAL_LETTERS } from '../astronomy/coordinates';
import type { HRStarSample } from '../engine/StarField';
import { useSkyStore } from '../store/useSkyStore';

interface FilterDrawerProps {
  getHRSamples: () => HRStarSample[];
}

const BORTLE_LABELS = [
  '',
  'Class 1 · Pristine Dark Sky',
  'Class 2 · Typical Dark Site',
  'Class 3 · Rural Sky',
  'Class 4 · Rural / Suburban',
  'Class 5 · Suburban Sky',
  'Class 6 · Bright Suburban',
  'Class 7 · Urban Transition',
  'Class 8 · City Sky',
  'Class 9 · Inner City',
];

function sliderToDistLy(v: number): number {
  if (v >= 100) return 16000;
  // Logarithmic 10 ly -> 16,000 ly
  return Math.round(10 * Math.pow(1600, v / 100));
}

function distLyToSlider(d: number): number {
  if (d >= 16000) return 100;
  const clamped = Math.max(10, d);
  return Math.round((Math.log(clamped / 10) / Math.log(1600)) * 100);
}

export const FilterDrawer: React.FC<FilterDrawerProps> = ({ getHRSamples }) => {
  const open = useSkyStore((s) => s.filterDrawerOpen);
  const setPanelOpen = useSkyStore((s) => s.setPanelOpen);
  const magLimit = useSkyStore((s) => s.magLimit);
  const bortleScale = useSkyStore((s) => s.bortleScale);
  const maxDistLy = useSkyStore((s) => s.maxDistLy);
  const spectralMask = useSkyStore((s) => s.spectralMask);
  const bloomIntensity = useSkyStore((s) => s.bloomIntensity);
  const starScale = useSkyStore((s) => s.starScale);
  const milkyWayIntensity = useSkyStore((s) => s.milkyWayIntensity);
  const constellationLineOpacity = useSkyStore((s) => s.constellationLineOpacity);
  const planetScale = useSkyStore((s) => s.planetScale);
  const labelDensity = useSkyStore((s) => s.labelDensity);
  const starsLoaded = useSkyStore((s) => s.starsLoaded);
  const selectedObject = useSkyStore((s) => s.selectedObject);
  const nightMode = useSkyStore((s) => s.nightMode);
  const showMeteors = useSkyStore((s) => s.showMeteors);

  const setFilter = useSkyStore((s) => s.setFilter);
  const toggleLayer = useSkyStore((s) => s.toggleLayer);
  const toggleSpectralClass = useSkyStore((s) => s.toggleSpectralClass);

  const hrCanvasRef = useRef<HTMLCanvasElement>(null);
  const drawerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (drawerRef.current?.contains(target)) return;
      if (target.closest('[data-panel-trigger="filter"]')) return;
      setPanelOpen('filterDrawerOpen', false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [open, setPanelOpen]);

  // Render live Hertzsprung–Russell Diagram whenever filters or loaded stars change
  useEffect(() => {
    if (!open) return;
    const canvas = hrCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = 264;
    const height = 168;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Clean deep-slate chart surface
    ctx.fillStyle = nightMode ? '#0d0304' : '#050811';
    ctx.fillRect(0, 0, width, height);

    const padL = 28;
    const padR = 10;
    const padT = 12;
    const padB = 22;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;

    // Temperature log scale (hot left 40,000K -> cool right 2,400K)
    const logMinT = Math.log10(2400);
    const logMaxT = Math.log10(40000);
    const mapX = (teff: number) => {
      const clamped = Math.max(2400, Math.min(40000, teff));
      const norm = (logMaxT - Math.log10(clamped)) / (logMaxT - logMinT);
      return padL + norm * plotW;
    };
    // Absolute magnitude (-8 top -> +16 bottom)
    const mapY = (absMag: number) => {
      const clamped = Math.max(-8, Math.min(16, absMag));
      return padT + ((clamped + 8) / 24) * plotH;
    };

    // Subtle hairline grid
    ctx.strokeStyle = nightMode ? 'rgba(239,68,68,0.12)' : 'rgba(148,163,184,0.10)';
    ctx.lineWidth = 1;
    for (const m of [-5, 0, 5, 10, 15]) {
      const y = mapY(m);
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(width - padR, y);
      ctx.stroke();
    }
    for (const t of [30000, 10000, 6000, 3500]) {
      const x = mapX(t);
      ctx.beginPath();
      ctx.moveTo(x, padT);
      ctx.lineTo(x, height - padB);
      ctx.stroke();
    }

    // Plot sampled stars from the live 1M-star buffer
    const samples = getHRSamples();
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const x = mapX(s.teffK);
      const y = mapY(s.absMag);
      ctx.fillStyle = nightMode
        ? 'rgba(248, 113, 113, 0.55)'
        : `rgba(${s.r}, ${s.g}, ${s.b}, 0.62)`;
      ctx.fillRect(x - 0.8, y - 0.8, 1.7, 1.7);
    }

    // Highlight selected star on H-R diagram if it has Teff and AbsMag
    if (
      selectedObject &&
      selectedObject.kind === 'star' &&
      typeof selectedObject.teffK === 'number' &&
      typeof selectedObject.absMag === 'number'
    ) {
      const sx = mapX(selectedObject.teffK);
      const sy = mapY(selectedObject.absMag);
      ctx.strokeStyle = nightMode ? '#fca5a5' : '#38bdf8';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(sx, sy, 4.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Subtle astrophysical region annotations
    ctx.font = '500 8.5px "JetBrains Mono", monospace';
    ctx.fillStyle = nightMode ? 'rgba(248,113,113,0.42)' : 'rgba(148,163,184,0.45)';
    ctx.textAlign = 'left';
    ctx.fillText('Supergiants', padL + 4, padT + 10);
    ctx.textAlign = 'right';
    ctx.fillText('Red Giants', width - padR - 4, mapY(-0.5));
    ctx.fillText('Main Sequence', width - padR - 4, mapY(12.2));

    // Axis labels
    ctx.fillStyle = nightMode ? 'rgba(248,113,113,0.58)' : 'rgba(148,163,184,0.65)';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (const m of [-5, 0, 5, 10, 15]) {
      ctx.fillText(`${m > 0 ? '+' : ''}${m}`, padL - 5, mapY(m));
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (const [label, t] of [
      ['30k', 30000],
      ['10k', 10000],
      ['6k', 6000],
      ['3.5k K', 3500],
    ] as const) {
      ctx.fillText(label, mapX(t), height - padB + 5);
    }
  }, [open, magLimit, maxDistLy, spectralMask, starsLoaded, selectedObject, nightMode, getHRSamples]);

  if (!open) return null;

  const resetFilters = () => {
    setFilter({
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
    });
  };

  const applyPreset = (preset: 'naked' | 'bino' | 'gaia') => {
    if (preset === 'naked') {
      setFilter({ magLimit: 6.5, bortleScale: 3, bloomIntensity: 0.78, starScale: 1.15, maxDistLy: 16000 });
    } else if (preset === 'bino') {
      setFilter({ magLimit: 10.0, bortleScale: 2, bloomIntensity: 0.9, starScale: 1.3, maxDistLy: 16000 });
    } else {
      setFilter({ magLimit: 16.0, bortleScale: 1, bloomIntensity: 1.05, starScale: 1.45, maxDistLy: 16000 });
    }
  };

  return (
    <aside
      ref={drawerRef}
      className={`fixed right-4 sm:right-6 top-16 z-30 w-[300px] max-h-[calc(100vh-144px)] overflow-y-auto rounded-xl border shadow-2xl ${
        nightMode
          ? 'bg-[#120406]/95 border-red-900/55'
          : 'bg-[#070b14]/94 border-white/12'
      }`}
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-white/8 flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-100">Sky Filters</span>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={resetFilters}
            className="text-[11px] text-slate-400 hover:text-sky-300 flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Reset
          </button>
          <button
            type="button"
            onClick={() => setPanelOpen('filterDrawerOpen', false)}
            className="text-slate-400 hover:text-slate-200 cursor-pointer"
            aria-label="Close Filter Drawer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Quick Density Presets */}
      <div className="px-4 py-3 border-b border-white/8">
        <div className="text-[11px] text-slate-400 mb-2">Sky Depth Preset</div>
        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              { id: 'naked', label: 'Naked Eye', active: magLimit <= 7.2 },
              { id: 'bino', label: 'Binoculars', active: magLimit > 7.2 && magLimit <= 11.5 },
              { id: 'gaia', label: 'Deep Gaia', active: magLimit > 11.5 },
            ] as const
          ).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p.id)}
              className={`h-7 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                p.active
                  ? nightMode
                    ? 'bg-red-900/50 border-red-500/45 text-red-100'
                    : 'bg-sky-500/20 border-sky-400/40 text-sky-200'
                  : 'bg-white/4 border-white/8 text-slate-300 hover:bg-white/8'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Meteor Showers Toggle */}
      <div className="px-4 py-2.5 border-b border-white/8 flex items-center justify-between">
        <span className="text-[11px] text-slate-400">Meteor Showers</span>
        <button
          type="button"
          onClick={() => toggleLayer('showMeteors')}
          className={`px-2.5 py-0.5 rounded text-[10px] font-medium border transition-colors cursor-pointer ${
            showMeteors
              ? nightMode
                ? 'bg-red-900/50 border-red-500/45 text-red-100'
                : 'bg-sky-500/20 border-sky-400/40 text-sky-200'
              : 'bg-white/4 border-white/8 text-slate-400'
          }`}
        >
          {showMeteors ? 'ON' : 'OFF'}
        </button>
      </div>

      {/* Sliders */}
      <div className="px-4 py-3.5 space-y-4 border-b border-white/8">
        <div>
          <div className="flex justify-between text-[11px] mb-1.5">
            <span className="text-slate-400">Star Magnitude Limit</span>
            <span className="font-mono tabular-nums text-slate-100">{magLimit.toFixed(1)} mag</span>
          </div>
          <input
            type="range"
            min={3.5}
            max={16.5}
            step={0.1}
            value={magLimit}
            onChange={(e) => setFilter({ magLimit: Number(e.target.value) })}
            className="w-full accent-sky-400 h-1 bg-white/12 rounded-lg appearance-none cursor-pointer"
          />
        </div>

        <div>
          <div className="flex justify-between text-[11px] mb-1.5">
            <span className="text-slate-400">Star Size Scale</span>
            <span className="font-mono tabular-nums text-slate-100">{starScale.toFixed(2)}×</span>
          </div>
          <input
            type="range"
            min={0.5}
            max={2.5}
            step={0.05}
            value={starScale}
            onChange={(e) => setFilter({ starScale: Number(e.target.value) })}
            className="w-full accent-sky-400 h-1 bg-white/12 rounded-lg appearance-none cursor-pointer"
          />
        </div>

        <div>
          <div className="flex justify-between text-[11px] mb-1.5">
            <span className="text-slate-400">Planet &amp; Moon Scale</span>
            <span className="font-mono tabular-nums text-slate-100">{planetScale.toFixed(1)}×</span>
          </div>
          <input
            type="range"
            min={1.0}
            max={4.0}
            step={0.1}
            value={planetScale}
            onChange={(e) => setFilter({ planetScale: Number(e.target.value) })}
            className="w-full accent-sky-400 h-1 bg-white/12 rounded-lg appearance-none cursor-pointer"
          />
        </div>

        <div>
          <div className="flex justify-between text-[11px] mb-1.5">
            <span className="text-slate-400">Milky Way Brightness</span>
            <span className="font-mono tabular-nums text-slate-100">{Math.round(milkyWayIntensity * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={2.0}
            step={0.05}
            value={milkyWayIntensity}
            onChange={(e) => setFilter({ milkyWayIntensity: Number(e.target.value) })}
            className="w-full accent-sky-400 h-1 bg-white/12 rounded-lg appearance-none cursor-pointer"
          />
        </div>

        <div>
          <div className="flex justify-between text-[11px] mb-1.5">
            <span className="text-slate-400">Constellation Lines</span>
            <span className="font-mono tabular-nums text-slate-100">{Math.round(constellationLineOpacity * 100)}%</span>
          </div>
          <input
            type="range"
            min={0.1}
            max={1.0}
            step={0.05}
            value={constellationLineOpacity}
            onChange={(e) => setFilter({ constellationLineOpacity: Number(e.target.value) })}
            className="w-full accent-sky-400 h-1 bg-white/12 rounded-lg appearance-none cursor-pointer"
          />
        </div>

        <div>
          <div className="flex justify-between text-[11px] mb-1.5">
            <span className="text-slate-400">Sky Label Density</span>
            <span className="font-mono tabular-nums text-slate-100">{Math.round(labelDensity * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={2.0}
            step={0.1}
            value={labelDensity}
            onChange={(e) => setFilter({ labelDensity: Number(e.target.value) })}
            className="w-full accent-sky-400 h-1 bg-white/12 rounded-lg appearance-none cursor-pointer"
          />
        </div>

        <div>
          <div className="flex justify-between text-[11px] mb-1.5">
            <span className="text-slate-400">Light Pollution (Bortle)</span>
            <span className="font-mono tabular-nums text-slate-100">Class {bortleScale}</span>
          </div>
          <input
            type="range"
            min={1}
            max={9}
            step={1}
            value={bortleScale}
            onChange={(e) => setFilter({ bortleScale: Number(e.target.value) })}
            className="w-full accent-sky-400 h-1 bg-white/12 rounded-lg appearance-none cursor-pointer"
          />
          <div className="text-[10px] text-slate-500 mt-1">{BORTLE_LABELS[bortleScale]}</div>
        </div>

        <div>
          <div className="flex justify-between text-[11px] mb-1.5">
            <span className="text-slate-400">Max Distance</span>
            <span className="font-mono tabular-nums text-slate-100">
              {maxDistLy >= 16000 ? 'All (16k ly)' : `${maxDistLy.toLocaleString()} ly`}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={distLyToSlider(maxDistLy)}
            onChange={(e) => setFilter({ maxDistLy: sliderToDistLy(Number(e.target.value)) })}
            className="w-full accent-sky-400 h-1 bg-white/12 rounded-lg appearance-none cursor-pointer"
          />
        </div>

        <div>
          <div className="flex justify-between text-[11px] mb-1.5">
            <span className="text-slate-400">Star Glow</span>
            <span className="font-mono tabular-nums text-slate-100">{Math.round(bloomIntensity * 100)}%</span>
          </div>
          <input
            type="range"
            min={0.4}
            max={1.4}
            step={0.05}
            value={bloomIntensity}
            onChange={(e) => setFilter({ bloomIntensity: Number(e.target.value) })}
            className="w-full accent-sky-400 h-1 bg-white/12 rounded-lg appearance-none cursor-pointer"
          />
        </div>
      </div>

      {/* Spectral Class Filter */}
      <div className="px-4 py-3 border-b border-white/8">
        <div className="flex justify-between items-center mb-2">
          <span className="text-[11px] text-slate-400">Spectral Class</span>
          <button
            type="button"
            onClick={() => setFilter({ spectralMask: 127 })}
            className="text-[10px] text-sky-300 hover:text-sky-200 cursor-pointer"
          >
            All
          </button>
        </div>
        <div className="grid grid-cols-7 gap-1">
          {SPECTRAL_LETTERS.map((letter, idx) => {
            const active = (spectralMask & (1 << idx)) !== 0;
            return (
              <button
                key={letter}
                type="button"
                onClick={() => toggleSpectralClass(idx)}
                className={`h-8 rounded-md border flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                  active
                    ? 'bg-white/10 border-white/25 text-white'
                    : 'bg-transparent border-white/6 text-slate-600 hover:text-slate-400'
                }`}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{
                    backgroundColor: active ? SPECTRAL_HEX[idx] : '#334155',
                  }}
                />
                <span className="text-[10px] font-mono font-semibold leading-none">{letter}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Interactive Hertzsprung–Russell Diagram */}
      <div className="px-4 py-3">
        <div className="flex items-baseline justify-between mb-2">
          <span className="text-[11px] text-slate-300 font-medium">Hertzsprung–Russell Diagram</span>
          <span className="text-[10px] font-mono text-slate-500">Mv vs. Teff</span>
        </div>
        <canvas
          ref={hrCanvasRef}
          className="w-full h-[168px] rounded-lg border border-white/10 block"
        />
      </div>
    </aside>
  );
};
