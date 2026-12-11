/**
 * Flat Google-Maps-Style Interactive Slippy Map (Web Mercator z/x/y tiles).
 *  - Crisp dark cartography (CartoDB Dark Matter @2x tiles) with cities, borders, and roads
 *  - Drag to pan, wheel or +/- buttons to zoom (z=2 world .. z=13 city)
 *  - Click anywhere to drop a Google-Maps-style location pin at exact (lat, lng)
 */
import React, { useEffect, useRef, useState } from 'react';
import { Plus, Minus } from 'lucide-react';

interface FlatMapPickerProps {
  lat: number;
  lng: number;
  nightMode: boolean;
  onPick: (lat: number, lng: number) => void;
}

const TILE_SIZE = 256;
const MIN_ZOOM = 2;
const MAX_ZOOM = 13;

function clampLat(lat: number): number {
  return Math.max(-85.0511, Math.min(85.0511, lat));
}

function wrapLng(lng: number): number {
  let x = ((lng + 180) % 360 + 360) % 360 - 180;
  if (x === -180 && lng > 0) x = 180;
  return x;
}

/** Convert (lat, lng) to global Web Mercator pixel coordinates at integer/float zoom z */
function latLngToWorldPx(lat: number, lng: number, z: number): { x: number; y: number } {
  const scale = TILE_SIZE * Math.pow(2, z);
  const x = ((lng + 180) / 360) * scale;
  const sinLat = Math.sin((clampLat(lat) * Math.PI) / 180);
  const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return { x, y };
}

/** Convert global Web Mercator pixel coordinates back to (lat, lng) */
function worldPxToLatLng(x: number, y: number, z: number): { lat: number; lng: number } {
  const scale = TILE_SIZE * Math.pow(2, z);
  const lng = wrapLng((x / scale) * 360 - 180);
  const n = Math.PI - (2 * Math.PI * y) / scale;
  const lat = clampLat((180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))));
  return {
    lat: Number(lat.toFixed(4)),
    lng: Number(lng.toFixed(4)),
  };
}

export const FlatMapPicker: React.FC<FlatMapPickerProps> = ({
  lat,
  lng,
  nightMode,
  onPick,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 536, h: 220 });
  const [center, setCenter] = useState({ lat, lng });
  const [zoom, setZoom] = useState(5);

  const dragRef = useRef<{
    active: boolean;
    downX: number;
    downY: number;
    startCenterPx: { x: number; y: number };
    travel: number;
  } | null>(null);

  // Re-center map when observer prop changes (e.g. selecting a city or clicking "Use My Location")
  useEffect(() => {
    setCenter({ lat, lng });
  }, [lat, lng]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({ w: rect.width, h: rect.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const centerPx = latLngToWorldPx(center.lat, center.lng, zoom);
  const pinPx = latLngToWorldPx(lat, lng, zoom);
  const numTiles = Math.pow(2, zoom);

  // Compute visible tile grid
  const topLeftX = centerPx.x - size.w / 2;
  const topLeftY = centerPx.y - size.h / 2;
  const minTx = Math.floor(topLeftX / TILE_SIZE);
  const maxTx = Math.floor((topLeftX + size.w) / TILE_SIZE);
  const minTy = Math.max(0, Math.floor(topLeftY / TILE_SIZE));
  const maxTy = Math.min(numTiles - 1, Math.floor((topLeftY + size.h) / TILE_SIZE));

  const tiles: Array<{ key: string; url: string; left: number; top: number }> = [];
  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      const wrappedTx = ((tx % numTiles) + numTiles) % numTiles;
      tiles.push({
        key: `${zoom}-${tx}-${ty}`,
        url: `https://tile.openstreetmap.org/${zoom}/${wrappedTx}/${ty}.png`,
        left: tx * TILE_SIZE - topLeftX,
        top: ty * TILE_SIZE - topLeftY,
      });
    }
  }

  // Pin screen position (wrapped to closest copy of the world horizontally)
  const worldW = numTiles * TILE_SIZE;
  let pinScreenX = pinPx.x - topLeftX;
  while (pinScreenX < -worldW / 2) pinScreenX += worldW;
  while (pinScreenX > size.w + worldW / 2) pinScreenX -= worldW;
  const pinScreenY = pinPx.y - topLeftY;

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      downX: e.clientX,
      downY: e.clientY,
      startCenterPx: latLngToWorldPx(center.lat, center.lng, zoom),
      travel: 0,
    };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || !d.active) return;
    const dx = e.clientX - d.downX;
    const dy = e.clientY - d.downY;
    d.travel = Math.max(d.travel, Math.hypot(dx, dy));
    const next = worldPxToLatLng(d.startCenterPx.x - dx, d.startCenterPx.y - dy, zoom);
    setCenter(next);
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d) return;
    const wasClick = d.active && d.travel < 6;
    dragRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }

    if (wasClick && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const clickWorldX = topLeftX + (e.clientX - rect.left);
      const clickWorldY = topLeftY + (e.clientY - rect.top);
      const picked = worldPxToLatLng(clickWorldX, clickWorldY, zoom);
      onPick(picked.lat, picked.lng);
    }
  };

  const onWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const step = e.deltaY < 0 ? 1 : -1;
    setZoom((z) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z + step)));
  };

  return (
    <div
      ref={containerRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onWheel={onWheel}
      className="relative w-full h-[220px] rounded-lg border border-white/12 bg-[#090d16] overflow-hidden select-none cursor-grab active:cursor-grabbing"
    >
      {/* Flat Web Mercator Map Tiles (OpenStreetMap styled for dark observatory UI) */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          filter: nightMode
            ? 'invert(100%) sepia(100%) hue-rotate(-50deg) saturate(3.2) brightness(65%)'
            : 'invert(96%) hue-rotate(180deg) brightness(88%) contrast(94%) saturate(80%)',
        }}
      >
        {tiles.map((t) => (
          <img
            key={t.key}
            src={t.url}
            alt=""
            draggable={false}
            width={TILE_SIZE}
            height={TILE_SIZE}
            style={{
              position: 'absolute',
              left: `${Math.round(t.left)}px`,
              top: `${Math.round(t.top)}px`,
              width: `${TILE_SIZE}px`,
              height: `${TILE_SIZE}px`,
            }}
          />
        ))}
      </div>

      {/* Crisp Google-Maps-Style Teardrop Location Pin */}
      <div
        className="absolute pointer-events-none"
        style={{
          left: `${pinScreenX}px`,
          top: `${pinScreenY}px`,
          transform: 'translate(-50%, -100%)',
        }}
      >
        <svg width="26" height="34" viewBox="0 0 26 34" className="drop-shadow-[0_3px_6px_rgba(0,0,0,0.85)]">
          <path
            d="M13 1C6.4 1 1 6.4 1 13c0 8.8 12 20 12 20s12-11.2 12-20C25 6.4 19.6 1 13 1z"
            fill="#ef4444"
            stroke="#ffffff"
            strokeWidth="1.6"
          />
          <circle cx="13" cy="12.5" r="4.2" fill="#ffffff" />
        </svg>
      </div>

      {/* Zoom +/- Controls */}
      <div
        className="absolute top-2.5 right-2.5 flex flex-col rounded-md border border-white/15 bg-[#070b14]/90 overflow-hidden shadow-lg"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(MAX_ZOOM, z + 1))}
          className="w-7 h-7 flex items-center justify-center text-slate-200 hover:bg-white/10 cursor-pointer"
          aria-label="Zoom in map"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
        <div className="h-px bg-white/12" />
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(MIN_ZOOM, z - 1))}
          className="w-7 h-7 flex items-center justify-center text-slate-200 hover:bg-white/10 cursor-pointer"
          aria-label="Zoom out map"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Subtle Map Hint & Attribution */}
      <div className="absolute bottom-1.5 left-2 px-1.5 py-0.5 rounded bg-black/65 text-[10px] font-mono text-slate-300 pointer-events-none">
        Drag to pan · Click to drop pin
      </div>
      <div className="absolute bottom-1.5 right-2 px-1.5 py-0.5 rounded bg-black/65 text-[9px] font-mono text-slate-400 pointer-events-none">
        © OpenStreetMap
      </div>
    </div>
  );
};
