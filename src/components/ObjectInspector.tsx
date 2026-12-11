/**
 * Contextual Left Telemetry Sheet (only rendered when an object is selected).
 * Restrained single-column Swiss/observatory typography with hairline dividers (zero nested card clutter).
 */
import React, { useMemo } from 'react';
import { X, Crosshair } from 'lucide-react';
import { eqToHor, formatDec, formatRA, LY_PER_PC } from '../astronomy/coordinates';
import { computeRiseTransitSet } from '../astronomy/riseTransitSet';
import type { SolarBodyId } from '../astronomy/solarSystem';
import { dateToJD, getLSTHours } from '../astronomy/time';
import { useSkyStore } from '../store/useSkyStore';
import type { SelectedObject } from '../types/catalog';
import { ModelViewer3D } from './ModelViewer3D';

interface ObjectInspectorProps {
  onCenterTrack: (obj: SelectedObject) => void;
}

export const ObjectInspector: React.FC<ObjectInspectorProps> = ({
  onCenterTrack,
}) => {
  const sel = useSkyStore((s) => s.selectedObject);
  const tracking = useSkyStore((s) => s.tracking);
  const setSelectedObject = useSkyStore((s) => s.setSelectedObject);
  const observer = useSkyStore((s) => s.observer);
  const simTimeMs = useSkyStore((s) => s.simTimeMs);
  const solarBodies = useSkyStore((s) => s.solarBodies);
  const nightMode = useSkyStore((s) => s.nightMode);
  const modalOpen = useSkyStore(
    (s) => s.locationModalOpen || s.creditsModalOpen
  );

  // Resolve live coordinates for moving Solar System bodies
  const live = useMemo(() => {
    if (!sel) return null;
    if (sel.kind === 'sun' || sel.kind === 'moon' || sel.kind === 'planet') {
      const b = solarBodies.find((item) => item.id === sel.id);
      if (b) {
        return {
          raHours: b.raHours,
          decDeg: b.decDeg,
          altDeg: b.altDeg,
          azDeg: b.azDeg,
          distAu: b.distAu,
          distKm: b.distKm,
          appMag: b.mag,
          angularDiamArcsec: b.angularDiamArcsec,
          phaseFraction: b.phaseFraction,
          phaseName: b.phaseName,
          moonsCount: b.moonsCount,
        };
      }
    }
    const jd = dateToJD(new Date(simTimeMs));
    const lst = getLSTHours(jd, observer.lng);
    const hor = eqToHor(sel.raHours, sel.decDeg, observer.lat, lst, true);
    return {
      raHours: sel.raHours,
      decDeg: sel.decDeg,
      altDeg: hor.altDeg,
      azDeg: hor.azDeg,
      distAu: sel.distAu,
      distKm: sel.distKm,
      appMag: sel.appMag,
      angularDiamArcsec: sel.angularDiamArcsec,
      phaseFraction: sel.phaseFraction,
      phaseName: sel.phaseName,
      moonsCount: sel.moonsCount,
    };
  }, [sel, solarBodies, simTimeMs, observer.lat, observer.lng]);

  const rts = useMemo(() => {
    if (!sel || !live) return null;
    const h0 = sel.kind === 'sun' ? -0.8333 : sel.kind === 'moon' ? 0.125 : -0.5667;
    return computeRiseTransitSet(
      live.raHours,
      live.decDeg,
      new Date(simTimeMs),
      observer.lat,
      observer.lng,
      h0,
      observer.tz
    );
  }, [sel, live, simTimeMs, observer.lat, observer.lng, observer.tz]);

  if (!sel || !live) return null;

  const distDisplay = (() => {
    if ((sel.kind === 'moon' || sel.kind === 'model3d') && live.distKm) {
      return `${Math.round(live.distKm).toLocaleString()} km`;
    }
    if ((sel.kind === 'sun' || sel.kind === 'planet' || sel.kind === 'model3d') && live.distAu) {
      return `${live.distAu.toFixed(3)} AU`;
    }
    if (typeof sel.distLy === 'number' && sel.distLy > 0) {
      const pc = sel.distLy / LY_PER_PC;
      if (sel.distLy >= 10000) {
        return `${(sel.distLy / 1000).toFixed(1)} kly (${(pc / 1000).toFixed(1)} kpc)`;
      }
      return `${sel.distLy.toFixed(sel.distLy < 100 ? 2 : 1)} ly (${pc.toFixed(1)} pc)`;
    }
    return '—';
  })();

  const rows: Array<{ label: string; value: string }> = [
    { label: 'Right Ascension', value: formatRA(live.raHours) },
    { label: 'Declination', value: formatDec(live.decDeg) },
    { label: 'Azimuth / Altitude', value: `${live.azDeg.toFixed(1)}° / ${live.altDeg >= 0 ? '+' : ''}${live.altDeg.toFixed(1)}°` },
    { label: 'Apparent Mag', value: live.appMag.toFixed(2) },
  ];

  if (typeof sel.absMag === 'number') {
    rows.push({ label: 'Absolute Mag', value: sel.absMag.toFixed(2) });
  }
  rows.push({ label: 'Distance', value: distDisplay });

  if (sel.spectral) {
    rows.push({
      label: 'Spectral / Temp',
      value: sel.teffK ? `${sel.spectral} · ${Math.round(sel.teffK).toLocaleString()} K` : sel.spectral,
    });
  }
  if (live.phaseName) {
    rows.push({
      label: 'Lunar Phase',
      value: `${live.phaseName} (${Math.round((live.phaseFraction ?? 0) * 100)}%)`,
    });
  }
  if (typeof live.moonsCount === 'number' && sel.kind === 'planet') {
    rows.push({ label: 'Known Moons', value: String(live.moonsCount) });
  }
  if (typeof sel.sizeArcmin === 'number') {
    rows.push({ label: 'Angular Size', value: `${sel.sizeArcmin.toFixed(1)}′` });
  } else if (typeof live.angularDiamArcsec === 'number') {
    const val =
      live.angularDiamArcsec > 120
        ? `${(live.angularDiamArcsec / 60).toFixed(1)}′`
        : `${live.angularDiamArcsec.toFixed(1)}″`;
    rows.push({ label: 'Angular Diameter', value: val });
  }

  return (
    <aside
      className={`${modalOpen ? 'hidden' : ''} fixed left-4 sm:left-6 top-16 z-30 w-[292px] max-h-[calc(100vh-132px)] overflow-y-auto rounded-xl border shadow-2xl ${
        nightMode
          ? 'bg-[#120406]/94 border-red-900/55'
          : 'bg-[#070b14]/92 border-white/12'
      }`}
    >
      {/* Title Header */}
      <div className="px-4 pt-3.5 pb-3 border-b border-white/8 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-100 leading-snug truncate">
            {sel.name}
          </h2>
          {sel.subtitle && (
            <p className="text-[11px] text-slate-400 mt-0.5 truncate">{sel.subtitle}</p>
          )}
          {(sel.gaiaId || sel.hip) && (
            <div className="text-[10px] font-mono text-slate-500 mt-1 truncate">
              {sel.hip ? `HIP ${sel.hip}` : ''}
              {sel.hip && sel.gaiaId ? ' · ' : ''}
              {sel.gaiaId ? `Gaia DR3 ${sel.gaiaId}` : ''}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => setSelectedObject(null)}
          className="text-slate-400 hover:text-slate-200 p-0.5 shrink-0 cursor-pointer"
          aria-label="Close inspector"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Interactive 3D Preview for Solar System Bodies, Planetary Moons & 3D GLB Models */}
      {(sel.glbUrl || sel.hipsPlanetId || sel.kind === 'planet' || sel.kind === 'moon' || sel.kind === 'sun') && (
        <ModelViewer3D
          glbUrl={sel.glbUrl}
          planetId={
            !sel.glbUrl
              ? (sel.hipsPlanetId ?? (sel.kind === 'planet' || sel.kind === 'moon' || sel.kind === 'sun' ? (sel.id as SolarBodyId) : undefined))
              : undefined
          }
          nightMode={nightMode}
        />
      )}

      {/* Real ZTF DSO Image Preview when available */}
      {sel.dsoImage && (
        <div className="relative w-full h-[132px] border-b border-white/8 bg-black overflow-hidden">
          <img
            src={sel.dsoImage}
            alt={sel.name}
            className="w-full h-full object-contain"
            style={nightMode ? { filter: 'sepia(1) hue-rotate(-50deg) saturate(4)' } : undefined}
          />
          <div className="absolute bottom-1.5 right-2 text-[9px] font-mono uppercase tracking-wider text-slate-400/80">
            ZTF Sky Survey
          </div>
        </div>
      )}

      {/* Telemetry Table */}
      <div className="px-4 py-1.5 divide-y divide-white/6">
        {rows.map((r) => (
          <div key={r.label} className="py-1 flex items-baseline justify-between gap-3">
            <span className="text-[11px] text-slate-400 shrink-0">{r.label}</span>
            <span className="text-[11px] font-mono tabular-nums text-slate-100 text-right truncate">
              {r.value}
            </span>
          </div>
        ))}
      </div>

      {/* Rise / Transit / Set Strip */}
      {rts && (
        <div className="px-4 py-2 border-t border-white/8 grid grid-cols-3 gap-2 text-center">
          <div>
            <div className="text-[10px] text-slate-500 uppercase tracking-wider">Rise</div>
            <div className="text-[11px] font-mono tabular-nums text-slate-200 mt-0.5">
              {rts.riseTime}
            </div>
          </div>
          <div className="border-x border-white/8">
            <div className="text-[10px] text-slate-500 uppercase tracking-wider">Transit</div>
            <div className="text-[11px] font-mono tabular-nums text-slate-200 mt-0.5">
              {rts.transitTime}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500 uppercase tracking-wider">Set</div>
            <div className="text-[11px] font-mono tabular-nums text-slate-200 mt-0.5">
              {rts.setTime}
            </div>
          </div>
        </div>
      )}

      {sel.notes && (
        <p className="px-4 py-2 border-t border-white/8 text-[11px] leading-snug text-slate-400">
          {sel.notes}
        </p>
      )}

      {/* Primary Action */}
      <div className="px-4 py-2.5 border-t border-white/8">
        <button
          type="button"
          onClick={() => onCenterTrack(sel)}
          className={`w-full h-8 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
            tracking
              ? 'bg-sky-500/25 text-sky-200 border border-sky-400/40'
              : 'bg-white/8 hover:bg-white/14 text-slate-100'
          }`}
        >
          <Crosshair className="w-3.5 h-3.5" />
          {tracking ? 'Tracking Target' : 'Center & Track'}
        </button>
      </div>
    </aside>
  );
};
