# Astralis Sky — 1,000,000-Star WebGL2 Planetarium

An open-source, copyright-free interactive web planetarium rendering **1,000,000 nearest and brightest stars** at 60 FPS using Three.js (WebGL2), custom GLSL shaders, progressive binary Web Worker streaming, and pure TypeScript computational astronomy.

## Key Capabilities

- **1,000,000-Star Binary Pipeline**: Tightly packed 24-byte Little-Endian binary chunks (`stars_tier0.bin` through `stars_tier10.bin`) streamed in a background Web Worker (`starLoader.worker.ts`) directly into pre-allocated WebGL2 `BufferGeometry`.
- **Smooth Damped Planetarium Camera**: Observer-anchored sky dome with frame-rate-independent exponential damping, smooth FOV zoom (`100°` to `0.5°`), real-time procedural Rayleigh + Mie atmospheric scattering, Milky Way galactic glow, horizon silhouette, and cardinal markers.
- **Pure TypeScript Astronomy Engine**: Julian Date, GMST/LST, Equatorial ↔ Horizontal conversion with atmospheric refraction, continuous Keplerian Solar System positions + Lunar phases, and observer-specific Rise/Transit/Set calculations.
- **Instant Star Picking (<1 ms)**: Spatial angular sky index for clicking any star, planet, Moon, or Messier deep-sky object.
- **Sky Filters & Live H–R Diagram**: Naked Eye / Binoculars / Deep Gaia presets, magnitude cutoff, Bortle light pollution (1–9), distance filter, spectral class bitmask (`O B A F G K M`), star glow control, and a real-time 2D Canvas Hertzsprung–Russell diagram.
- **Night Vision & URL State Sync**: Red-light mode for dark-adapted viewing and automatic `?lat=&lng=&t=&fov=&obj=` URL synchronization.

## Building Real ESA Gaia DR3 Data

```bash
# Generate synthetic 1,000,000-star Milky Way local neighborhood
python3 scripts/build_catalog.py --synthetic --out public/data

# Ingest real ESA Gaia DR3 + HYG cross-match (requires numpy & requests)
pip install numpy requests
python3 scripts/build_catalog.py --gaia --out public/data
```

## Development

```bash
npm install
npm run dev
npm run build
```

See [CREDITS.md](./CREDITS.md) for ESA Gaia DR3, Hipparcos/HYG, IAU, and Messier attributions.
