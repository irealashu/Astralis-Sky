/**
 * Observer Location Picker Modal:
 *  - Browser Geolocation button
 *  - Fuzzy search across 500+ global cities & observatories
 *  - Manual latitude / longitude input
 *  - Interactive procedural SVG world map (click anywhere to drop observer pin)
 */
import React, { useMemo, useState } from 'react';
import { X, Navigation, Search, MapPin } from 'lucide-react';
import { useSkyStore } from '../store/useSkyStore';
import type { CityRecord } from '../types/catalog';

// Minimalist procedural equirectangular SVG continent outlines (0..360 x 0..180, original simplified geometry)
const CONTINENT_PATHS = [
  // North America
  'M 18,32 L 54,22 L 82,28 L 96,42 L 106,52 L 96,68 L 88,78 L 80,82 L 72,72 L 60,64 L 46,56 L 34,44 Z',
  // Greenland
  'M 122,12 L 148,10 L 154,24 L 138,32 L 126,24 Z',
  // South America
  'M 98,84 L 116,84 L 134,98 L 128,120 L 116,142 L 108,154 L 102,140 L 100,114 L 94,96 Z',
  // Europe
  'M 170,28 L 194,20 L 218,24 L 222,42 L 204,48 L 188,52 L 172,48 L 166,38 Z',
  // Africa
  'M 164,56 L 196,54 L 218,62 L 230,80 L 224,104 L 208,128 L 196,132 L 188,112 L 176,94 L 160,78 Z',
  // Asia
  'M 218,22 L 274,18 L 326,26 L 336,42 L 314,62 L 296,76 L 280,84 L 266,74 L 254,82 L 238,72 L 222,60 L 214,44 Z',
  // Japan / Maritime SE Asia
  'M 314,50 L 322,46 L 324,58 L 316,60 Z',
  'M 284,88 L 314,92 L 310,98 L 282,96 Z',
  // Australia & NZ
  'M 294,106 L 326,104 L 336,120 L 326,136 L 302,134 L 292,122 Z',
  'M 344,132 L 352,136 L 348,146 L 340,142 Z',
];

export const LocationPicker: React.FC = () => {
  const open = useSkyStore((s) => s.locationModalOpen);
  const setPanelOpen = useSkyStore((s) => s.setPanelOpen);
  const observer = useSkyStore((s) => s.observer);
  const setObserver = useSkyStore((s) => s.setObserver);
  const cities = useSkyStore((s) => s.cities);
  const nightMode = useSkyStore((s) => s.nightMode);

  const [query, setQuery] = useState('');
  const [latInput, setLatInput] = useState(observer.lat.toFixed(4));
  const [lngInput, setLngInput] = useState(observer.lng.toFixed(4));
  const [geoMsg, setGeoMsg] = useState<string | null>(null);

  const filteredCities = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return cities.slice(0, 18);
    return cities
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.country.toLowerCase().includes(q)
      )
      .slice(0, 24);
  }, [cities, query]);

  if (!open) return null;

  const selectCity = (city: CityRecord) => {
    setObserver(city);
    setLatInput(city.lat.toFixed(4));
    setLngInput(city.lng.toFixed(4));
    setGeoMsg(null);
    setPanelOpen('locationModalOpen', false);
  };

  const applyManual = (e: React.FormEvent) => {
    e.preventDefault();
    const lat = parseFloat(latInput);
    const lng = parseFloat(lngInput);
    if (Number.isNaN(lat) || Number.isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      setGeoMsg('Enter valid coordinates (Lat −90..90, Lng −180..180).');
      return;
    }
    setObserver({
      name: `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lng).toFixed(2)}°${lng >= 0 ? 'E' : 'W'}`,
      country: 'Custom Site',
      lat,
      lng,
      tz: 'UTC',
    });
    setGeoMsg(null);
    setPanelOpen('locationModalOpen', false);
  };

  const handleGeolocate = () => {
    if (!navigator.geolocation) {
      setGeoMsg('Geolocation is unavailable in this browser.');
      return;
    }
    setGeoMsg('Detecting coordinates…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(4));
        const lng = Number(pos.coords.longitude.toFixed(4));
        setLatInput(String(lat));
        setLngInput(String(lng));
        setObserver({
          name: 'Current Location',
          country: 'Browser GPS',
          lat,
          lng,
          tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        });
        setGeoMsg(null);
        setPanelOpen('locationModalOpen', false);
      },
      () => {
        setGeoMsg('Location permission declined. Select a city or click the map.');
      },
      { timeout: 8000 }
    );
  };

  const handleMapClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    const lng = Number(((nx * 360) - 180).toFixed(3));
    const lat = Number((90 - ny * 180).toFixed(3));
    setLatInput(String(lat));
    setLngInput(String(lng));
    setObserver({
      name: `Site ${Math.abs(lat).toFixed(1)}°${lat >= 0 ? 'N' : 'S'} ${Math.abs(lng).toFixed(1)}°${lng >= 0 ? 'E' : 'W'}`,
      country: 'Map Pin',
      lat,
      lng,
      tz: 'UTC',
    });
  };

  const pinX = observer.lng + 180;
  const pinY = 90 - observer.lat;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65"
      onClick={() => setPanelOpen('locationModalOpen', false)}
    >
      <div
        className={`w-full max-w-xl rounded-xl border shadow-2xl overflow-hidden ${
          nightMode
            ? 'bg-[#120406] border-red-900/60'
            : 'bg-[#070b14] border-white/12'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-white/8 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Observer Location</h2>
            <p className="text-[11px] text-slate-400">
              Sets your local horizon, sidereal time, twilight, and rise/transit/set calculations.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPanelOpen('locationModalOpen', false)}
            className="text-slate-400 hover:text-slate-200 p-1 cursor-pointer"
            aria-label="Close Location Picker"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Procedural Interactive World Map */}
        <div className="px-5 pt-4 pb-3 border-b border-white/8">
          <svg
            viewBox="0 0 360 180"
            onClick={handleMapClick}
            className="w-full h-44 rounded-lg border border-white/10 bg-[#050811] cursor-crosshair block"
          >
            {/* Graticule lines */}
            {[30, 60, 90, 120, 150].map((y) => (
              <line
                key={`lat-${y}`}
                x1={0}
                y1={y}
                x2={360}
                y2={y}
                stroke={y === 90 ? 'rgba(148,163,184,0.22)' : 'rgba(148,163,184,0.08)'}
                strokeWidth={0.5}
              />
            ))}
            {[60, 120, 180, 240, 300].map((x) => (
              <line
                key={`lng-${x}`}
                x1={x}
                y1={0}
                x2={x}
                y2={180}
                stroke={x === 180 ? 'rgba(148,163,184,0.20)' : 'rgba(148,163,184,0.08)'}
                strokeWidth={0.5}
              />
            ))}

            {/* Procedural simplified continents */}
            {CONTINENT_PATHS.map((d, i) => (
              <path
                key={i}
                d={d}
                fill={nightMode ? 'rgba(127,29,29,0.36)' : 'rgba(51,65,85,0.45)'}
                stroke={nightMode ? 'rgba(248,113,113,0.35)' : 'rgba(148,163,184,0.28)'}
                strokeWidth={0.6}
              />
            ))}

            {/* Observer reticle pin */}
            <line x1={pinX - 8} y1={pinY} x2={pinX + 8} y2={pinY} stroke="#38bdf8" strokeWidth={0.8} />
            <line x1={pinX} y1={pinY - 8} x2={pinX} y2={pinY + 8} stroke="#38bdf8" strokeWidth={0.8} />
            <circle cx={pinX} cy={pinY} r={3.2} fill="#38bdf8" stroke="#070b14" strokeWidth={1} />
          </svg>

          {/* Manual Lat/Lng + Geolocation */}
          <form onSubmit={applyManual} className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleGeolocate}
              className="h-8 px-3 rounded-lg bg-sky-500/18 hover:bg-sky-500/28 text-sky-200 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Navigation className="w-3.5 h-3.5" />
              Use My Location
            </button>

            <div className="flex items-center gap-1.5 ml-auto">
              <label className="text-[11px] text-slate-400">Lat</label>
              <input
                type="text"
                value={latInput}
                onChange={(e) => setLatInput(e.target.value)}
                className="w-20 h-8 px-2 rounded-lg bg-white/5 border border-white/10 text-xs font-mono text-slate-100 focus:outline-none focus:border-sky-400/50"
              />
              <label className="text-[11px] text-slate-400 ml-1">Lng</label>
              <input
                type="text"
                value={lngInput}
                onChange={(e) => setLngInput(e.target.value)}
                className="w-20 h-8 px-2 rounded-lg bg-white/5 border border-white/10 text-xs font-mono text-slate-100 focus:outline-none focus:border-sky-400/50"
              />
              <button
                type="submit"
                className="h-8 px-3 rounded-lg bg-white/10 hover:bg-white/16 text-xs font-medium text-slate-100 cursor-pointer"
              >
                Set
              </button>
            </div>
          </form>
          {geoMsg && <p className="text-[11px] text-amber-300 mt-2">{geoMsg}</p>}
        </div>

        {/* City & Observatory Search */}
        <div className="px-5 py-3.5">
          <div className="flex items-center gap-2 px-3 h-8 rounded-lg bg-white/5 border border-white/10 mb-2.5">
            <Search className="w-3.5 h-3.5 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${cities.length} world cities & observatories…`}
              className="w-full bg-transparent text-xs text-slate-100 placeholder-slate-500 focus:outline-none"
            />
          </div>

          <div className="max-h-44 overflow-y-auto divide-y divide-white/6">
            {filteredCities.map((c) => {
              const active =
                Math.abs(c.lat - observer.lat) < 0.01 && Math.abs(c.lng - observer.lng) < 0.01;
              return (
                <button
                  key={`${c.name}-${c.country}-${c.lat}`}
                  type="button"
                  onClick={() => selectCity(c)}
                  className={`w-full py-2 px-2 flex items-center justify-between text-left transition-colors rounded cursor-pointer ${
                    active ? 'bg-sky-500/15 text-sky-200' : 'hover:bg-white/5 text-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <MapPin className="w-3 h-3 text-slate-500 shrink-0" />
                    <span className="text-xs font-medium truncate">{c.name}</span>
                    <span className="text-[11px] text-slate-400 truncate">{c.country}</span>
                  </div>
                  <span className="text-[10px] font-mono tabular-nums text-slate-500 shrink-0 ml-2">
                    {c.lat.toFixed(2)}°, {c.lng.toFixed(2)}°
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
