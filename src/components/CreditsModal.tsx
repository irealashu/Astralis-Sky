/**
 * Scientific Data Attribution & Open-Source Credits Modal.
 */
import React from 'react';
import { X } from 'lucide-react';
import { useSkyStore } from '../store/useSkyStore';

export const CreditsModal: React.FC = () => {
  const open = useSkyStore((s) => s.creditsModalOpen);
  const setPanelOpen = useSkyStore((s) => s.setPanelOpen);
  const catalogSource = useSkyStore((s) => s.catalogSource);
  const starsLoaded = useSkyStore((s) => s.starsLoaded);
  const nightMode = useSkyStore((s) => s.nightMode);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65"
      onClick={() => setPanelOpen('creditsModalOpen', false)}
    >
      <div
        className={`w-full max-w-lg rounded-xl border shadow-2xl overflow-hidden ${
          nightMode
            ? 'bg-[#120406] border-red-900/60'
            : 'bg-[#070b14] border-white/12'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-white/8 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-100">Credits &amp; Data Attribution</h2>
          <button
            type="button"
            onClick={() => setPanelOpen('creditsModalOpen', false)}
            className="text-slate-400 hover:text-slate-200 p-1 cursor-pointer"
            aria-label="Close Credits"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-4 text-xs leading-relaxed text-slate-300 max-h-[75vh] overflow-y-auto">
          <div>
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Active Star Catalog
            </h3>
            <p className="text-slate-200 font-mono text-[11px]">
              {catalogSource} · {starsLoaded.toLocaleString()} stars loaded
            </p>
          </div>

          <div className="border-t border-white/8 pt-3.5 space-y-2.5">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Open Scientific Datasets
            </h3>
            <p>
              <strong className="text-slate-100">ESA Gaia Data Release 3 (DR3)</strong> — Data from
              the European Space Agency mission Gaia (DPAC), licensed under{' '}
              <span className="font-mono text-[11px] text-slate-200">CC-BY 3.0 IGO</span>{' '}
              (cdn.gea.esac.esa.int).
            </p>
            <p>
              <strong className="text-slate-100">Hipparcos &amp; HYG Database</strong> — Bright
              naked-eye astrometry, proper names, and Bayer/Flamsteed designations (CC-BY-SA /
              Public Domain).
            </p>
            <p>
              <strong className="text-slate-100">IAU Constellations &amp; Messier Catalog</strong> —
              Official IAU constellation designations and 110 Messier deep-sky coordinates (Public
              Domain).
            </p>
          </div>

          <div className="border-t border-white/8 pt-3.5 space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Procedural Visuals &amp; Open-Source Stack
            </h3>
            <p className="text-slate-400">
              All sky atmosphere scattering, Milky Way dust lanes, horizon silhouettes, star Airy
              sprites, lunar phases, planetary discs, and geometric constellation figures are
              generated 100% procedurally via custom GLSL shaders, Canvas 2D, and original SVG
              paths. Zero copyrighted textures or third-party planetarium assets are used.
            </p>
            <p className="text-slate-400">
              Built with Three.js (MIT), React (MIT), TypeScript (Apache-2.0), Zustand (MIT),
              Tailwind CSS (MIT), Lucide Icons (ISC), and SIL-OFL fonts (Plus Jakarta Sans &amp;
              JetBrains Mono).
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
