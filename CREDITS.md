# Credits & Scientific Data Attribution

Astralis Sky is built exclusively with open-source software, 100% procedural visuals, and public-domain / permissively licensed astronomical catalogs.

## Astronomical Datasets

- **ESA Gaia Data Release 3 (Gaia DR3)**
  - Source: European Space Agency (ESA) Gaia Archive (`https://gea.esac.esa.int/` and `https://cdn.gea.esac.esa.int/?prefix=Gaia/`)
  - License: CC-BY 3.0 IGO (ESA / Gaia DPAC)
  - Attribution: This work has made use of data from the European Space Agency (ESA) mission Gaia, processed by the Gaia Data Processing and Analysis Consortium (DPAC).

- **Hipparcos & HYG Stellar Database**
  - Source: ESA Hipparcos Main Catalogue & David Nash's HYG Database
  - License: Public Domain / CC-BY-SA 4.0
  - Used for bright naked-eye stars (magnitude < 3.0, which saturate Gaia sensors), proper names, and Bayer/Flamsteed designations.

- **IAU Constellation Lines & Designations**
  - Source: International Astronomical Union (IAU)
  - License: Public Domain

- **Messier Deep-Sky Catalog (M1–M110)**
  - Source: Charles Messier / Public Domain astronomical compilations (NGC/IC cross-references)
  - License: Public Domain

- **Solar System Ephemeris**
  - Computed from first principles using public-domain NASA/JPL J2000.0 Keplerian mean orbital elements and secular rates.

## Open-Source Software & Typography

- **Three.js** — MIT License (WebGL2 rendering engine)
- **React & React DOM** — MIT License
- **Zustand** — MIT License
- **Tailwind CSS** — MIT License
- **Lucide Icons** — ISC License
- **Plus Jakarta Sans & JetBrains Mono** — SIL Open Font License 1.1

All atmosphere scattering shaders, Milky Way bands, star sprites, horizon silhouettes, lunar phases, planetary discs, and geometric constellation figures are generated 100% procedurally in GLSL, Canvas 2D, and SVG.
