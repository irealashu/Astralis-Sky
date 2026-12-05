/**
 * Minimal Tier-0 instant loading curtain.
 * Dismisses automatically as soon as the first 50,000 bright & nearby stars render (<1s).
 */
import React from 'react';
import { useSkyStore } from '../store/useSkyStore';

export const LoadingOverlay: React.FC = () => {
  const tier0Ready = useSkyStore((s) => s.tier0Ready);
  const starsLoaded = useSkyStore((s) => s.starsLoaded);

  if (tier0Ready) return null;

  const pct = Math.min(100, Math.round((starsLoaded / 50000) * 100));

  return (
    <div className="fixed inset-0 z-50 bg-[#04070e] flex flex-col items-center justify-center px-6">
      <img
        src="./assets/aistudio/astralis-logo.svg"
        alt="Astralis Sky"
        className="w-14 h-14 mb-5 opacity-95"
      />
      <h1 className="text-xl font-semibold tracking-tight text-slate-100 mb-1.5">
        Astralis Sky
      </h1>
      <p className="text-xs text-slate-400 mb-6">
        Initializing 1,000,000-star WebGL2 astrometry engine
      </p>

      <div className="w-60 h-1 rounded-full bg-white/10 overflow-hidden">
        <div
          className="h-full bg-sky-400 transition-all duration-200"
          style={{ width: `${Math.max(12, pct)}%` }}
        />
      </div>
    </div>
  );
};
