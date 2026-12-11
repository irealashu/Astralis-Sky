/**
 * Restrained single-row floating observatory top bar:
 *  - Subtle brand mark on the left
 *  - Unified fuzzy search across 1M-star named catalog, Solar System, Messier DSOs & Constellations
 *    with quick-jump bookmarks inside the search dropdown
 *  - Filters drawer trigger and Credits trigger on the right
 */
import React, { useMemo, useRef, useState, useEffect } from 'react';
import { Search, SlidersHorizontal, Info, X, Sparkles } from 'lucide-react';
import { PLANETARY_MOONS } from '../astronomy/planetaryMoons';
import { model3DToSelectedObject, SPACECRAFT_3D_MODELS } from '../astronomy/spacecraftCatalog';
import { useSkyStore } from '../store/useSkyStore';
import type { SelectedObject } from '../types/catalog';

interface TopBarProps {
  onSelectAndFocus: (obj: SelectedObject) => void;
}

interface SearchHit {
  id: string;
  title: string;
  meta: string;
  tag: string;
  selection: SelectedObject;
}

const BOOKMARK_KEYS = [
  { label: 'Saturn (3D Rings)', query: 'Saturn' },
  { label: 'Jupiter (3D)', query: 'Jupiter' },
  { label: 'Moon (3D Phase)', query: 'Moon' },
  { label: 'JWST (3D Model)', query: 'James Webb Space Telescope' },
  { label: 'ISS (3D Model)', query: 'ISS (International Space Station)' },
  { label: 'Pluto (3D Model)', query: 'Pluto' },
  { label: 'M31 Andromeda', query: 'M31' },
  { label: 'M57 Ring Nebula', query: 'M57' },
];

export const TopBar: React.FC<TopBarProps> = ({ onSelectAndFocus }) => {
  const namedStars = useSkyStore((s) => s.namedStars);
  const dsos = useSkyStore((s) => s.dsos);
  const solarBodies = useSkyStore((s) => s.solarBodies);
  const constellations = useSkyStore((s) => s.constellations);
  const filterDrawerOpen = useSkyStore((s) => s.filterDrawerOpen);
  const setPanelOpen = useSkyStore((s) => s.setPanelOpen);
  const closeAllPanels = useSkyStore((s) => s.closeAllPanels);
  const nightMode = useSkyStore((s) => s.nightMode);

  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onDocPointer = (e: PointerEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setFocused(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === '/' || (e.key === 'k' && (e.metaKey || e.ctrlKey))) && document.activeElement !== inputRef.current) {
        e.preventDefault();
        closeAllPanels();
        inputRef.current?.focus();
        setFocused(true);
      } else if (e.key === 'Escape' && focused) {
        setFocused(false);
        inputRef.current?.blur();
      }
    };
    document.addEventListener('pointerdown', onDocPointer, true);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDocPointer, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [focused, closeAllPanels]);

  const results = useMemo<SearchHit[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const hits: Array<SearchHit & { score: number }> = [];

    const matchScore = (text: string) => {
      const lower = text.toLowerCase();
      if (lower === q) return 0;
      if (lower.startsWith(q)) return 1;
      if (lower.includes(q)) return 2;
      return 99;
    };

    for (const b of solarBodies) {
      const sc = matchScore(b.name);
      if (sc < 99) {
        hits.push({
          score: sc - 0.5,
          id: `sol-${b.id}`,
          title: b.name,
          meta: b.phaseName ?? `mag ${b.mag.toFixed(1)} · ${b.distAu.toFixed(2)} AU`,
          tag: b.category === 'star' ? 'Star' : b.category === 'moon' ? 'Moon' : 'Planet',
          selection: {
            kind: b.id === 'sun' ? 'sun' : b.id === 'moon' ? 'moon' : 'planet',
            id: b.id,
            name: b.name,
            subtitle: b.phaseName ?? `Solar System Planet · ${b.moonsCount} known moons`,
            raHours: b.raHours,
            decDeg: b.decDeg,
            distAu: b.distAu,
            distKm: b.distKm,
            appMag: b.mag,
            angularDiamArcsec: b.angularDiamArcsec,
            phaseFraction: b.phaseFraction,
            phaseName: b.phaseName,
            moonsCount: b.moonsCount,
            colorHex: b.color,
            notes: b.notes,
          },
        });
      }
    }

    for (const m of PLANETARY_MOONS) {
      const sc = Math.min(matchScore(m.name), matchScore(m.id), matchScore(`${m.name} ${m.parent}`));
      if (sc < 99) {
        const parentBody = solarBodies.find((b) => b.id === m.parent);
        const parentName = m.parent.charAt(0).toUpperCase() + m.parent.slice(1);
        hits.push({
          score: sc - 0.35,
          id: `pmoon-${m.id}`,
          title: m.name,
          meta: `Moon of ${parentName} · Ø ${m.diameterKm.toLocaleString()} km · mag ${m.appMag.toFixed(1)}`,
          tag: 'Moon',
          selection: {
            kind: 'moon',
            id: m.id,
            name: m.name,
            subtitle: `Moon of ${parentName} · ${m.periodDays < 0 ? 'Retrograde ' : ''}${Math.abs(m.periodDays).toFixed(2)}d orbit`,
            raHours: parentBody?.raHours ?? 0,
            decDeg: parentBody?.decDeg ?? 0,
            distAu: parentBody?.distAu,
            appMag: m.appMag,
            colorHex: m.color,
            glbUrl: m.glbUrl,
            hipsPlanetId: m.hipsId,
            parentBodyId: m.parent,
            notes: m.notes,
          },
        });
      }
    }

    for (const m of SPACECRAFT_3D_MODELS) {
      const sc = Math.min(matchScore(m.name), matchScore(m.id), matchScore(m.subtitle));
      if (sc < 99) {
        hits.push({
          score: sc - 0.3,
          id: `glb-${m.id}`,
          title: m.name,
          meta: m.subtitle,
          tag: '3D GLB',
          selection: model3DToSelectedObject(m),
        });
      }
    }

    for (const s of namedStars) {
      const sc = Math.min(
        matchScore(s.name),
        s.bayer ? matchScore(s.bayer) : 99,
        s.hip ? matchScore(`hip ${s.hip}`) : 99,
        s.gaiaId ? matchScore(s.gaiaId) : 99
      );
      if (sc < 99) {
        hits.push({
          score: sc + s.mag * 0.02,
          id: `star-${s.index}`,
          title: s.name,
          meta: `${s.spectral} · mag ${s.mag.toFixed(2)} · ${s.distLy.toFixed(1)} ly`,
          tag: s.con ?? 'Star',
          selection: {
            kind: 'star',
            id: s.gaiaId ? `gaia-${s.gaiaId}` : `star-${s.index}`,
            name: s.name,
            subtitle: [s.bayer, s.con].filter(Boolean).join(' · ') || 'Catalog Star',
            gaiaId: s.gaiaId,
            hip: s.hip,
            bayer: s.bayer,
            con: s.con,
            raHours: s.ra,
            decDeg: s.dec,
            distLy: s.distLy,
            appMag: s.mag,
            absMag: s.absMag,
            spectral: s.spectral,
            spectralIdx: s.spectralIdx,
            teffK: s.teffK,
            x: s.x,
            y: s.y,
            z: s.z,
            starIndex: s.index,
          },
        });
      }
    }

    for (const d of dsos) {
      const sc = Math.min(matchScore(d.id), matchScore(d.name), matchScore(d.ngc));
      if (sc < 99) {
        hits.push({
          score: sc + 0.3,
          id: `dso-${d.id}`,
          title: `${d.id} · ${d.name}`,
          meta: `${d.type} · mag ${d.mag.toFixed(1)} · ${d.con}`,
          tag: d.id.startsWith('M') ? 'Messier' : 'DSO',
          selection: {
            kind: 'dso',
            id: d.id,
            name: `${d.id} — ${d.name}`,
            subtitle: `${d.type} · ${d.ngc}`,
            con: d.con,
            raHours: d.ra,
            decDeg: d.dec,
            distLy: d.distKly * 1000,
            appMag: d.mag,
            dsoType: d.type,
            sizeArcmin: d.sizeArcmin,
            dsoImage: d.image,
            x: d.x,
            y: d.y,
            z: d.z,
            notes: d.notes,
          },
        });
      }
    }

    for (const c of constellations) {
      const sc = Math.min(matchScore(c.name), matchScore(c.abbr), matchScore(c.english));
      if (sc < 99) {
        hits.push({
          score: sc + 0.6,
          id: `con-${c.abbr}`,
          title: c.name,
          meta: `${c.english} · IAU Constellation (${c.abbr})`,
          tag: 'IAU',
          selection: {
            kind: 'star',
            id: `con-${c.abbr}`,
            name: c.name,
            subtitle: `${c.english} · IAU Constellation (${c.abbr})`,
            con: c.abbr,
            raHours: c.ra,
            decDeg: c.dec,
            appMag: 0,
          },
        });
      }
    }

    hits.sort((a, b) => a.score - b.score);
    return hits.slice(0, 10);
  }, [query, solarBodies, namedStars, dsos, constellations]);

  const jumpToBookmark = (term: string) => {
    const q = term.toLowerCase();
    const sol = solarBodies.find((b) => b.name.toLowerCase() === q);
    if (sol) {
      onSelectAndFocus({
        kind: sol.id === 'sun' ? 'sun' : sol.id === 'moon' ? 'moon' : 'planet',
        id: sol.id,
        name: sol.name,
        subtitle: sol.phaseName ?? `Solar System Planet · ${sol.moonsCount} known moons`,
        raHours: sol.raHours,
        decDeg: sol.decDeg,
        distAu: sol.distAu,
        distKm: sol.distKm,
        appMag: sol.mag,
        angularDiamArcsec: sol.angularDiamArcsec,
        phaseFraction: sol.phaseFraction,
        phaseName: sol.phaseName,
        moonsCount: sol.moonsCount,
        colorHex: sol.color,
        notes: sol.notes,
      });
      setFocused(false);
      setQuery('');
      return;
    }
    const model = SPACECRAFT_3D_MODELS.find((m) => m.name.toLowerCase() === q || m.id.toLowerCase() === q);
    if (model) {
      onSelectAndFocus(model3DToSelectedObject(model));
      setFocused(false);
      setQuery('');
      return;
    }
    const star = namedStars.find((s) => s.name.toLowerCase() === q);
    if (star) {
      onSelectAndFocus(
        {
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
        }
      );
      setFocused(false);
      setQuery('');
      return;
    }
    const dso = dsos.find((d) => d.id.toLowerCase() === q);
    if (dso) {
      onSelectAndFocus(
        {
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
          dsoImage: dso.image,
          x: dso.x,
          y: dso.y,
          z: dso.z,
          notes: dso.notes,
        }
      );
      setFocused(false);
      setQuery('');
    }
  };

  const handleChoose = (hit: SearchHit) => {
    onSelectAndFocus(hit.selection);
    setFocused(false);
    setQuery('');
  };

  return (
    <header
      className="fixed top-0 inset-x-0 z-30 pointer-events-none flex items-center justify-between px-4 sm:px-6 h-14"
      style={{
        background:
          'linear-gradient(180deg, rgba(4, 7, 14, 0.78) 0%, rgba(4, 7, 14, 0.25) 75%, rgba(4, 7, 14, 0) 100%)',
      }}
    >
      {/* Left: Quiet Observatory Brand Mark */}
      <div className="pointer-events-auto flex items-center gap-2.5 min-w-0">
        <img
          src="./assets/aistudio/astralis-logo.svg"
          alt="Astralis Sky"
          className="w-6 h-6 shrink-0 opacity-90"
        />
        <span
          className={`text-sm font-semibold tracking-tight whitespace-nowrap ${
            nightMode ? 'text-red-300' : 'text-slate-100'
          }`}
        >
          Astralis Sky
        </span>
      </div>

      {/* Center: Minimalist Fuzzy Search */}
      <div ref={wrapperRef} className="pointer-events-auto relative w-full max-w-md mx-4">
        <div
          className={`flex items-center gap-2 px-3 h-9 rounded-lg border transition-colors ${
            focused
              ? nightMode
                ? 'bg-[#120406]/95 border-red-500/45'
                : 'bg-[#080d18]/95 border-sky-400/40'
              : nightMode
                ? 'bg-[#110406]/82 border-red-900/40 hover:border-red-700/50'
                : 'bg-[#070b14]/82 border-white/10 hover:border-white/20'
          }`}
        >
          <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onFocus={() => {
              closeAllPanels();
              setFocused(true);
              setActiveIdx(0);
            }}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' && results.length > 0) {
                e.preventDefault();
                setActiveIdx((i) => (i + 1) % results.length);
              } else if (e.key === 'ArrowUp' && results.length > 0) {
                e.preventDefault();
                setActiveIdx((i) => (i - 1 + results.length) % results.length);
              } else if (e.key === 'Enter' && results[activeIdx]) {
                e.preventDefault();
                handleChoose(results[activeIdx]);
              }
            }}
            placeholder="Search stars, planets, 3D models (JWST, ISS, Pluto), DSOs…"
            className="w-full bg-transparent text-xs text-slate-100 placeholder-slate-400/80 focus:outline-none"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-slate-400 hover:text-slate-200 p-0.5 cursor-pointer"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : (
            <span className="hidden sm:inline text-[10px] font-mono text-slate-500">/</span>
          )}
        </div>

        {/* Clean unified dropdown sheet */}
        {focused && (
          <div
            className={`absolute left-0 right-0 top-11 rounded-lg border overflow-hidden shadow-2xl ${
              nightMode
                ? 'bg-[#120406]/96 border-red-900/50'
                : 'bg-[#070b14]/96 border-white/12'
            }`}
          >
            {query.trim() === '' ? (
              <div className="p-3">
                <div className="text-[10px] font-medium uppercase tracking-wider text-slate-400 mb-2">
                  Quick Destinations
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {BOOKMARK_KEYS.map((bm) => (
                    <button
                      key={bm.label}
                      type="button"
                      onClick={() => jumpToBookmark(bm.query)}
                      className="flex items-center gap-2 px-2.5 py-1.5 rounded text-left text-xs text-slate-200 hover:bg-white/6 transition-colors cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3 text-sky-400/80 shrink-0" />
                      <span className="truncate">{bm.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : results.length === 0 ? (
              <div className="px-4 py-5 text-xs text-slate-400 text-center">
                No matching celestial objects for “{query}”.
              </div>
            ) : (
              <div className="py-1 max-h-80 overflow-y-auto divide-y divide-white/5">
                {results.map((hit, i) => (
                  <button
                    key={hit.id}
                    type="button"
                    onMouseEnter={() => setActiveIdx(i)}
                    onClick={() => handleChoose(hit)}
                    className={`w-full px-3.5 py-2 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                      i === activeIdx ? 'bg-white/8' : 'hover:bg-white/5'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-100 truncate">{hit.title}</div>
                      <div className="text-[11px] text-slate-400 font-mono truncate">{hit.meta}</div>
                    </div>
                    <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 shrink-0">
                      {hit.tag}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right: Quiet Utility Triggers */}
      <div className="pointer-events-auto flex items-center gap-2">
        <button
          type="button"
          data-panel-trigger="filter"
          onClick={() => setPanelOpen('filterDrawerOpen', !filterDrawerOpen)}
          title="Sky Filters & H-R Diagram"
          className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
            filterDrawerOpen
              ? nightMode
                ? 'bg-red-900/50 border-red-500/50 text-red-100'
                : 'bg-sky-500/20 border-sky-400/40 text-sky-200'
              : 'bg-[#070b14]/86 border-white/10 text-slate-300 hover:text-white hover:border-white/20'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => setPanelOpen('creditsModalOpen', true)}
          title="Data Sources & Attribution"
          className="w-8 h-8 rounded-lg border border-white/10 bg-[#070b14]/86 text-slate-300 hover:text-white hover:border-white/20 flex items-center justify-center transition-colors cursor-pointer"
        >
          <Info className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
};
