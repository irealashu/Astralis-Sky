#!/usr/bin/env python3
"""
Extract open-licensed astronomical assets, 3D models, textures, skycultures,
landscapes, Milky Way survey, meteor showers, and star/DSO catalogs from
Stellarium Plus APK into Astralis-Sky's public/ directory.
"""
import json
import math
import os
import struct
import sys
import zipfile
from compression import zstd

APK_PATH = r"C:\Users\ASHUTOSH SINGH\.gemini\antigravity\brain\844f6f4a-203c-4cf7-9f27-5da1ba8ec0c4\scratch\stellarium\base.apk"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUB = os.path.join(ROOT, "public")
STELL_DIR = os.path.join(PUB, "assets", "stellarium")
DATA_DIR = os.path.join(PUB, "data")


def parse_eph(raw: bytes, tag: bytes):
    idx = raw.find(tag)
    if idx < 0:
        return None
    vals = struct.unpack_from("<7I", raw, idx + 8)
    row_sz, ncols, nrows = vals[4], vals[5], vals[6]
    cols = []
    for c in range(ncols):
        off = idx + 8 + 28 + c * 20
        name = raw[off : off + 4].rstrip(b"\x00").decode("ascii", errors="replace")
        dtype = chr(raw[off + 4])
        u1, u2, foff, fsz = struct.unpack_from("<HHII", raw, off + 8)
        cols.append((name, dtype, foff, fsz))
    data_start = idx + 8 + 28 + ncols * 20
    uncomp_sz, comp_sz = struct.unpack_from("<II", raw, data_start)
    dec = zstd.decompress(raw[data_start + 8 : data_start + 8 + comp_sz])
    return cols, nrows, dec


def extract_eph_columns(cols, nrows, dec):
    out = {}
    for name, dt, foff, fsz in cols:
        chunk = dec[foff * nrows : (foff + fsz) * nrows]
        if dt == "s":
            # Fixed-width null-terminated strings stored sequentially per row
            vals = []
            for r in range(nrows):
                s = chunk[r * fsz : (r + 1) * fsz].split(b"\x00", 1)[0].decode("utf-8", errors="replace")
                vals.append(s)
            out[name] = vals
        else:
            # Byte-transposed numeric array
            buf = bytearray(nrows * fsz)
            for b in range(fsz):
                buf[b::fsz] = chunk[b * nrows : (b + 1) * nrows]
            out[name] = struct.unpack("<" + dt * nrows, buf)
    return out


def write_bytes(rel_path: str, data: bytes):
    full = os.path.join(PUB, rel_path)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    with open(full, "wb") as f:
        f.write(data)


def main():
    if not os.path.exists(APK_PATH):
        print(f"ERROR: APK not found at {APK_PATH}", file=sys.stderr)
        sys.exit(1)

    with zipfile.ZipFile(APK_PATH, "r") as z:
        names = set(z.namelist())

        # 1. Extract Solar System Object HiPS Norder0 tiles (12 tiles each)
        sso_targets = {
            "sun": "v1",
            "moon": "v2",
            "moon-normal": "v2",
            "mercury": "v1",
            "venus": "v1",
            "mars": "v1",
            "jupiter": "v1",
            "saturn": "v1",
            "uranus": "v1",
            "neptune": "v1",
        }
        sso_count = 0
        for body, ver in sso_targets.items():
            # Discover actual version dir if different
            prefix = f"assets/data/surveys/sso/{body}/"
            tiles = [n for n in names if n.startswith(prefix) and "/Norder0/Dir0/Npix" in n and n.endswith(".webp")]
            for t in tiles:
                fname = os.path.basename(t)  # Npix0.webp..Npix11.webp
                write_bytes(f"assets/stellarium/planets/{body}/{fname}", z.read(t))
                sso_count += 1
        print(f"Extracted {sso_count} planetary HiPS Norder0 tiles across {len(sso_targets)} bodies.")

        # 2. Extract planetary textures (rings, corona, halo, atmosphere)
        tex_files = [
            "corona.jpg",
            "halo.png",
            "mars_atmosphere.png",
            "saturn_rings.png",
            "saturn_rings_backface.png",
            "earth_shadow.png",
        ]
        for tf in tex_files:
            src = f"assets/data/textures/{tf}"
            if src in names:
                write_bytes(f"assets/stellarium/textures/{tf}", z.read(src))
        print(f"Extracted {len(tex_files)} planetary effect textures.")

        # 3. Extract Milky Way HiPS Norder0 tiles
        mw_tiles = [n for n in names if n.startswith("assets/data/surveys/milkyway/") and "/Norder0/Dir0/Npix" in n and n.endswith(".webp")]
        for t in mw_tiles:
            write_bytes(f"assets/stellarium/milkyway/{os.path.basename(t)}", z.read(t))
        print(f"Extracted {len(mw_tiles)} Milky Way HiPS Norder0 tiles.")

        # 4. Extract 360-degree Observatory Landscapes (guereins, champagne_castle, ocean)
        landscapes = ["guereins", "champagne_castle", "ocean"]
        ls_count = 0
        for ls in landscapes:
            prefix = f"assets/data/landscapes/{ls}/Norder0/Dir0/"
            tiles = [n for n in names if n.startswith(prefix) and n.endswith(".webp")]
            for t in tiles:
                write_bytes(f"assets/stellarium/landscapes/{ls}/{os.path.basename(t)}", z.read(t))
                ls_count += 1
        print(f"Extracted {ls_count} landscape HiPS Norder0 tiles for {landscapes}.")

        # 5. Extract 3D .glb models (dwarf planets, spacecraft, asteroids, comet)
        models = [
            "Earth.glb",
            "Pluto.glb",
            "1_Ceres.glb",
            "4_Vesta.glb",
            "101955_Bennu.glb",
            "ISS.glb",
            "HST.glb",
            "jwst.glb",
            "voyager.glb",
            "comet.glb",
        ]
        m_count = 0
        for m in models:
            src = f"assets/data/models/{m}"
            if src in names:
                write_bytes(f"assets/stellarium/models/{m}", z.read(src))
                m_count += 1
        print(f"Extracted {m_count} 3D GLB models.")

        # 6. Extract DSO real ZTF images
        for img in ["m27.webp", "m57.webp", "m82.webp"]:
            src = f"assets/data/dso_images/{img}"
            if src in names:
                write_bytes(f"assets/stellarium/dso/{img}", z.read(src))
        print("Extracted 3 ZTF DSO images (M27, M57, M82).")

        # 7. Decode ALL Stellarium stars (minimal = bright naked-eye stars + base = fainter stars)
        star_files = [
            n for n in names
            if (n.startswith("assets/data/stars/minimal/") or n.startswith("assets/data/stars/base/"))
            and n.endswith(".eph")
        ]
        hip_lookup = {}
        for sf in star_files:
            res = parse_eph(z.read(sf), b"STAR")
            if not res:
                continue
            cols, nrows, dec = res
            data = extract_eph_columns(cols, nrows, dec)
            hips = data["hip"]
            ras = data["ra"]
            des = data["de"]
            vmags = data["vmag"]
            for i in range(nrows):
                h = hips[i]
                if h > 0:
                    hip_lookup[h] = (ras[i], des[i], vmags[i])
        print(f"Decoded {len(hip_lookup)} unique Hipparcos stars from Stellarium base catalog.")

        # 8. Extract Western constellation illustrations & build constellation_art.json with exact 3-star spherical anchors
        sc = json.loads(z.read("assets/data/skycultures/western/index.json").decode("utf-8"))
        art_entries = []
        img_extracted = 0
        missing_anchors = 0
        for con in sc["constellations"]:
            img = con.get("image")
            if not img:
                continue
            rel_img = img["file"]  # e.g. illustrations/aquila.webp
            apk_img = f"assets/data/skycultures/western/{rel_img}"
            if apk_img not in names:
                continue
            out_fname = os.path.basename(rel_img)
            write_bytes(f"assets/stellarium/constellations/{out_fname}", z.read(apk_img))
            img_extracted += 1

            anchors_out = []
            ok = True
            for a in img["anchors"]:
                h = a["hip"]
                if h not in hip_lookup:
                    ok = False
                    missing_anchors += 1
                    break
                ra_rad, dec_rad, _ = hip_lookup[h]
                anchors_out.append({
                    "px": a["pos"][0],
                    "py": a["pos"][1],
                    "hip": h,
                    "raHours": round((ra_rad * 12.0 / math.pi) % 24.0, 6),
                    "decDeg": round(dec_rad * 180.0 / math.pi, 6),
                })
            if ok and len(anchors_out) == 3:
                art_entries.append({
                    "iau": con.get("iau", ""),
                    "name": con.get("common_name", {}).get("native", con.get("iau", "")),
                    "english": con.get("common_name", {}).get("english", ""),
                    "image": f"./assets/stellarium/constellations/{out_fname}",
                    "width": img["size"][0],
                    "height": img["size"][1],
                    "anchors": anchors_out,
                })

        with open(os.path.join(DATA_DIR, "constellation_art.json"), "w", encoding="utf-8") as f:
            json.dump(art_entries, f, separators=(",", ":"))
        print(f"Extracted {img_extracted} constellation paintings; built {len(art_entries)} anchored art entries (missing anchors: {missing_anchors}).")

        # 9. Extract Meteor Showers database
        ms_raw = json.loads(z.read("assets/data/meteor-showers.json").decode("utf-8"))
        showers_out = []
        for sh in ms_raw.get("showers", []):
            md = sh.get("model_data", {})
            if "ra" not in md or "dec" not in md:
                continue
            showers_out.append({
                "code": sh.get("iau_code", ""),
                "name": sh.get("designation", ""),
                "start": md.get("start", ""),
                "peak": md.get("peak", ""),
                "finish": md.get("finish", ""),
                "raHours": round((md["ra"] / 15.0) % 24.0, 4),
                "decDeg": round(md["dec"], 4),
                "zhr": md.get("zhr", 10),
                "speedKms": round(md.get("speed", 35.0), 1),
                "parent": md.get("parent_obj", ""),
            })
        with open(os.path.join(DATA_DIR, "meteor_showers.json"), "w", encoding="utf-8") as f:
            json.dump(showers_out, f, indent=2)
        print(f"Wrote {len(showers_out)} meteor showers to public/data/meteor_showers.json.")

        # 10. Decode Stellarium DSO catalog -> enrich with bright NGC/IC/Caldwell objects (idempotent: keep original 110 Messier)
        with open(os.path.join(DATA_DIR, "dso_messier.json"), "r", encoding="utf-8") as f:
            existing_all = json.load(f)
        existing_messier = [d for d in existing_all if d.get("id", "").startswith("M") and d["id"][1:].isdigit()]
        messier_ids = {d["id"].replace(" ", "").upper() for d in existing_messier}
        # Attach real ZTF image paths to M27, M57, M82
        ztf_map = {
            "M27": "./assets/stellarium/dso/m27.webp",
            "M57": "./assets/stellarium/dso/m57.webp",
            "M82": "./assets/stellarium/dso/m82.webp",
        }
        for d in existing_messier:
            key = d["id"].replace(" ", "").upper()
            if key in ztf_map:
                d["image"] = ztf_map[key]

        dso_type_map = {
            "G": "Galaxy",
            "GPair": "Galaxy Pair",
            "GTrpl": "Galaxy Triplet",
            "GGroup": "Galaxy Group",
            "OpC": "Open Cluster",
            "GlC": "Globular Cluster",
            "Cl+N": "Cluster + Nebula",
            "PN": "Planetary Nebula",
            "HII": "H-II Nebula",
            "Neb": "Emission Nebula",
            "RN": "Reflection Nebula",
            "SNR": "Supernova Remnant",
            "DN": "Dark Nebula",
            "Ast": "Asterism",
        }

        dso_files = [n for n in names if n.startswith("assets/data/dsos/base/") and n.endswith(".eph")]
        extra_dsos = []
        seen_ids = set(messier_ids)
        for df in dso_files:
            res = parse_eph(z.read(df), b"DSO ")
            if not res:
                continue
            cols, nrows, dec = res
            data = extract_eph_columns(cols, nrows, dec)
            for i in range(nrows):
                vmag = data["vmag"][i]
                if math.isnan(vmag) or vmag <= 0 or vmag > 10.8:
                    continue
                ids_str = data["ids"][i]
                parts = [p.strip() for p in ids_str.split("|") if p.strip()]
                if not parts:
                    continue

                # Skip if already in Messier list
                is_messier = any(p.startswith("M ") and p.replace(" ", "").upper() in messier_ids for p in parts)
                if is_messier:
                    continue

                common_name = next((p[5:].strip() for p in parts if p.startswith("NAME ")), "")
                ngc = next((p for p in parts if p.startswith("NGC ") or p.startswith("IC ") or p.startswith("C ")), "")
                primary_id = ngc or parts[0]
                key = primary_id.replace(" ", "").upper()
                if key in seen_ids:
                    continue

                # Prioritize named DSOs, Caldwell, or bright NGC/IC (mag <= 10.2)
                if not common_name and vmag > 9.8:
                    continue

                seen_ids.add(key)
                ra_rad = data["ra"][i]
                dec_rad = data["de"][i]
                if math.isnan(ra_rad) or math.isnan(dec_rad):
                    continue
                ra_h = (ra_rad * 12.0 / math.pi) % 24.0
                dec_d = dec_rad * 180.0 / math.pi

                smax_rad = data["smax"][i]
                smax_arcmin = (smax_rad * 180.0 / math.pi) * 60.0 if not math.isnan(smax_rad) and smax_rad > 0 else 4.0
                dist_pc = data["dist"][i]
                dist_kly = (dist_pc * 3.26156 / 1000.0) if not math.isnan(dist_pc) and dist_pc > 0 else 5.0
                dist_ly = dist_kly * 1000.0

                cos_d = math.cos(dec_rad)
                x = dist_ly * cos_d * math.cos(ra_rad)
                y = dist_ly * math.sin(dec_rad)
                z_c = -dist_ly * cos_d * math.sin(ra_rad)

                raw_type = data["type"][i].strip()
                morph = data["morp"][i].strip()
                pretty_type = dso_type_map.get(raw_type, "Deep Sky Object")

                extra_dsos.append({
                    "id": primary_id,
                    "ngc": ngc or primary_id,
                    "name": common_name or primary_id,
                    "type": pretty_type,
                    "con": "",
                    "ra": round(ra_h, 5),
                    "dec": round(dec_d, 5),
                    "mag": round(float(vmag), 2),
                    "sizeArcmin": round(max(1.0, min(300.0, float(smax_arcmin))), 1),
                    "distKly": round(float(dist_kly), 2),
                    "x": round(x, 2),
                    "y": round(y, 2),
                    "z": round(z_c, 2),
                    "notes": f"Morphology: {morph}" if morph else f"{pretty_type} from Stellarium DSO catalog.",
                })

        # Sort extra DSOs by brightness and keep top 350 so JSON stays fast and snappy
        extra_dsos.sort(key=lambda d: (0 if d["name"] != d["id"] else 1, d["mag"]))
        combined_dsos = existing_messier + extra_dsos[:350]
        with open(os.path.join(DATA_DIR, "dso_messier.json"), "w", encoding="utf-8") as f:
            json.dump(combined_dsos, f, separators=(",", ":"))
        print(f"Enriched dso_messier.json: {len(existing_messier)} Messier + {min(350, len(extra_dsos))} bright NGC/IC/Caldwell = {len(combined_dsos)} total DSOs.")


if __name__ == "__main__":
    main()
