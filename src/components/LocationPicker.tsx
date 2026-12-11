/**
 * Observer Location Picker Modal:
 *  - Browser Geolocation button
 *  - Fuzzy search across 500+ global cities & observatories
 *  - Manual latitude / longitude input
 *  - Interactive procedural SVG world map (click anywhere to drop observer pin)
 */
import React, { useEffect, useMemo, useState } from 'react';
import { X, Navigation, Search, MapPin } from 'lucide-react';
import { useSkyStore } from '../store/useSkyStore';
import type { CityRecord } from '../types/catalog';
import { FlatMapPicker } from './FlatMapPicker';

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

  useEffect(() => {
    setLatInput(observer.lat.toFixed(4));
    setLngInput(observer.lng.toFixed(4));
  }, [observer.lat, observer.lng]);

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

  const handleMapPick = (lat: number, lng: number) => {
    setLatInput(lat.toFixed(4));
    setLngInput(lng.toFixed(4));
    setObserver({
      name: `Site ${Math.abs(lat).toFixed(1)}°${lat >= 0 ? 'N' : 'S'} ${Math.abs(lng).toFixed(1)}°${lng >= 0 ? 'E' : 'W'}`,
      country: 'Map Pin',
      lat,
      lng,
      tz: 'UTC',
    });
  };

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

        {/* Flat Interactive Map (Google-Maps-style slippy tiles) */}
        <div className="px-5 pt-4 pb-3 border-b border-white/8">
          <FlatMapPicker
            lat={observer.lat}
            lng={observer.lng}
            nightMode={nightMode}
            onPick={handleMapPick}
          />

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
