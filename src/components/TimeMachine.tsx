/**
 * Time Machine Popover anchored cleanly above the bottom-right clock:
 *  - Year / Month / Day / Hour / Minute steppers
 *  - Play / Pause toggle & logarithmic warp speed slider (-10,000x to +10,000x)
 *  - Instant "Now" reset
 */
import React, { useEffect, useRef } from 'react';
import { Play, Pause, RotateCcw, ChevronUp, ChevronDown, X } from 'lucide-react';
import { formatObserverLocalTime } from '../astronomy/time';
import { useSkyStore } from '../store/useSkyStore';

const MS_MIN = 60_000;
const MS_HOUR = 3_600_000;
const MS_DAY = 86_400_000;

/** Bidirectional log mapping between slider [-100..+100] and warp [-10,000x..+10,000x] */
function sliderToScale(val: number): number {
  if (Math.abs(val) < 4) return 1;
  const sign = val >= 0 ? 1 : -1;
  const norm = (Math.abs(val) - 4) / 96; // 0..1
  return sign * Math.round(Math.pow(10, norm * 4));
}

function scaleToSlider(scale: number): number {
  if (Math.abs(scale) <= 1.2) return 0;
  const sign = scale >= 0 ? 1 : -1;
  const norm = Math.min(1, Math.log10(Math.abs(scale)) / 4);
  return sign * (4 + norm * 96);
}

export const TimeMachine: React.FC = () => {
  const open = useSkyStore((s) => s.timePopoverOpen);
  const setPanelOpen = useSkyStore((s) => s.setPanelOpen);
  const observer = useSkyStore((s) => s.observer);
  const simTimeMs = useSkyStore((s) => s.simTimeMs);
  const isPlaying = useSkyStore((s) => s.isPlaying);
  const timeScale = useSkyStore((s) => s.timeScale);
  const setIsPlaying = useSkyStore((s) => s.setIsPlaying);
  const setTimeScale = useSkyStore((s) => s.setTimeScale);
  const stepSimTime = useSkyStore((s) => s.stepSimTime);
  const resetNow = useSkyStore((s) => s.resetNow);
  const nightMode = useSkyStore((s) => s.nightMode);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (panelRef.current?.contains(target)) return;
      if (target.closest('[data-panel-trigger="time"]')) return;
      setPanelOpen('timePopoverOpen', false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [open, setPanelOpen]);

  if (!open) return null;

  const local = formatObserverLocalTime(new Date(simTimeMs), observer.tz);
  const [yr, mo, dy] = local.dateStr.split('-');
  const [hr, mn] = local.timeStr.split(':');
  const parts = [
    { label: 'Year', value: yr || '2026', delta: MS_DAY * 365.25 },
    { label: 'Mon', value: mo || '01', delta: MS_DAY * 30 },
    { label: 'Day', value: dy || '01', delta: MS_DAY },
    { label: 'Hour', value: hr || '00', delta: MS_HOUR },
    { label: 'Min', value: mn || '00', delta: MS_MIN },
  ];

  const sliderVal = scaleToSlider(timeScale);

  return (
    <div
      ref={panelRef}
      className={`fixed right-4 sm:right-6 bottom-28 lg:bottom-16 z-40 w-[308px] rounded-xl border shadow-2xl overflow-hidden ${
        nightMode
          ? 'bg-[#120406]/96 border-red-900/55'
          : 'bg-[#070b14]/95 border-white/12'
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/8">
        <span className="text-xs font-semibold text-slate-100">
          Time &amp; Ephemeris <span className="text-[10px] font-mono text-slate-400 ml-1">{local.shortTz}</span>
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={resetNow}
            className="flex items-center gap-1 text-[11px] font-medium text-sky-300 hover:text-sky-200 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Now
          </button>
          <button
            type="button"
            onClick={() => setPanelOpen('timePopoverOpen', false)}
            className="text-slate-400 hover:text-slate-200 cursor-pointer"
            aria-label="Close Time Machine"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* UTC Date / Time Steppers */}
      <div className="px-4 py-3.5 border-b border-white/8">
        <div className="grid grid-cols-5 gap-1.5 text-center">
          {parts.map((p) => (
            <div key={p.label} className="flex flex-col items-center">
              <button
                type="button"
                onClick={() => stepSimTime(p.delta)}
                className="w-full py-1 flex justify-center text-slate-400 hover:text-white hover:bg-white/6 rounded transition-colors cursor-pointer"
                aria-label={`Increase ${p.label}`}
              >
                <ChevronUp className="w-3.5 h-3.5" />
              </button>
              <span className="text-sm font-mono tabular-nums font-medium text-slate-100 py-0.5">
                {p.value}
              </span>
              <span className="text-[10px] text-slate-500">{p.label}</span>
              <button
                type="button"
                onClick={() => stepSimTime(-p.delta)}
                className="w-full py-1 mt-0.5 flex justify-center text-slate-400 hover:text-white hover:bg-white/6 rounded transition-colors cursor-pointer"
                aria-label={`Decrease ${p.label}`}
              >
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Warp Controls */}
      <div className="px-4 py-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setIsPlaying(!isPlaying)}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              isPlaying
                ? 'bg-sky-500/18 text-sky-200 hover:bg-sky-500/26'
                : 'bg-white/8 text-slate-200 hover:bg-white/14'
            }`}
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {isPlaying ? 'Running' : 'Paused'}
          </button>

          <span className="text-xs font-mono tabular-nums text-slate-300">
            {timeScale === 1
              ? '1× Real Time'
              : `${timeScale > 0 ? '+' : ''}${Math.round(timeScale).toLocaleString()}×`}
          </span>
        </div>

        <input
          type="range"
          min={-100}
          max={100}
          step={1}
          value={sliderVal}
          onChange={(e) => {
            const nextScale = sliderToScale(Number(e.target.value));
            setTimeScale(nextScale);
            if (!isPlaying) setIsPlaying(true);
          }}
          className="w-full accent-sky-400 h-1 bg-white/12 rounded-lg appearance-none cursor-pointer"
          aria-label="Time warp speed"
        />

        <div className="flex items-center justify-between text-[10px] font-mono text-slate-500">
          <button type="button" onClick={() => setTimeScale(-1000)} className="hover:text-slate-300 cursor-pointer">
            −1000×
          </button>
          <button type="button" onClick={() => setTimeScale(1)} className="hover:text-slate-300 cursor-pointer">
            1×
          </button>
          <button type="button" onClick={() => setTimeScale(300)} className="hover:text-slate-300 cursor-pointer">
            +300×
          </button>
          <button type="button" onClick={() => setTimeScale(3600)} className="hover:text-slate-300 cursor-pointer">
            +1h/s
          </button>
          <button type="button" onClick={() => setTimeScale(10000)} className="hover:text-slate-300 cursor-pointer">
            +10k×
          </button>
        </div>
      </div>
    </div>
  );
};
