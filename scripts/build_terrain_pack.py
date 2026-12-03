#!/usr/bin/env python3
"""Build a self-hosted BergFuchs terrain pack from Mapterhorn terrarium tiles.

Output: public/data/terrain/<name>/{z}/{x}/{y}.dem plus manifest.json.

.dem format (little endian):
  gzip( Int16[256*256] ) where each row is delta encoded:
  v[0] = h[0], v[i] = h[i] - h[i-1]  (heights in whole metres)

Mapterhorn serves 512 px tiles. A 512 px tile at zoom z-1 has the same ground
resolution as four 256 px tiles at zoom z, so tiles are split, not resampled.

Requires Python 3.10+, Pillow (WebP) and NumPy. Usage:

  python3 scripts/build_terrain_pack.py            # Garmisch default
  python3 scripts/build_terrain_pack.py --name ruhr-sued --lat 51.385 --lon 7.10 \
      --level 12:16 --level 10:45
  python3 scripts/build_terrain_pack.py --lat 47.49 --lon 11.10 --name garmisch \
      --level 12:20 --level 10:55 --level 8:150

Each --level is ZOOM:RADIUS_KM. This one-off extraction is the only time
BergFuchs contacts a third-party terrain host; the app only reads the pack
from its own origin.
"""

from __future__ import annotations

import argparse
import gzip
import io
import json
import math
import pathlib
import sys
import time
import urllib.request

import numpy as np
from PIL import Image

SOURCE = "https://tiles.mapterhorn.com/{z}/{x}/{y}.webp"
ROOT = pathlib.Path(__file__).resolve().parent.parent
TERRAIN_ROOT = ROOT / "public" / "data" / "terrain"
TILE = 256

ATTRIBUTION = [
    {
        "text": "© Mapterhorn",
        "url": "https://mapterhorn.com/attribution",
    },
    {
        "text": "Datenquelle: Bayerische Vermessungsverwaltung – www.geodaten.bayern.de (DGM1, CC BY 4.0)",
        "url": "https://geodaten.bayern.de/opengeodata/",
        "region": "garmisch",
    },
    {
        "text": "DGM Österreich 10 m: geoland.at / data.gv.at (CC BY 4.0)",
        "url": "https://www.data.gv.at/",
        "region": "garmisch",
    },
    {
        "text": "DGM1 NRW: Land NRW (2026), Datenlizenz Deutschland – Zero – Version 2.0",
        "url": "https://www.opengeodata.nrw.de/produkte/geobasis/hm/",
        "region": "ruhr-sued",
    },
    {
        "text": "Copernicus WorldDEM-30 © DLR e.V. 2010–2014 und © Airbus Defence and Space GmbH 2014–2018, bereitgestellt unter COPERNICUS von der Europäischen Union und der ESA; alle Rechte vorbehalten. Die für das Copernicus-Programm verantwortlichen Organisationen haften nicht für die Nutzung.",
        "url": "https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM",
    },
]


def lonlat_to_tile(lon: float, lat: float, z: int) -> tuple[float, float]:
    n = 2**z
    x = (lon + 180.0) / 360.0 * n
    lat_r = math.radians(lat)
    y = (1.0 - math.asinh(math.tan(lat_r)) / math.pi) / 2.0 * n
    return x, y


def tile_range(lat: float, lon: float, radius_km: float, z: int) -> tuple[int, int, int, int]:
    dlat = radius_km / 111.32
    dlon = radius_km / (111.32 * math.cos(math.radians(lat)))
    x0, y0 = lonlat_to_tile(lon - dlon, lat + dlat, z)
    x1, y1 = lonlat_to_tile(lon + dlon, lat - dlat, z)
    return int(x0), int(x1), int(y0), int(y1)


def fetch(url: str, retries: int = 4) -> bytes:
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "bergfuchs-terrain-pack/1.0"})
            with urllib.request.urlopen(req, timeout=60) as resp:
                return resp.read()
        except Exception as error:  # noqa: BLE001 - retry any network error
            if attempt == retries - 1:
                raise
            print(f"  retry {url}: {error}", file=sys.stderr)
            time.sleep(2**attempt)
    raise RuntimeError("unreachable")


def decode_terrarium(rgb: np.ndarray) -> np.ndarray:
    r = rgb[..., 0].astype(np.float64)
    g = rgb[..., 1].astype(np.float64)
    b = rgb[..., 2].astype(np.float64)
    return r * 256.0 + g + b / 256.0 - 32768.0


def encode_dem(heights: np.ndarray) -> bytes:
    h = np.clip(np.rint(heights), -32768, 32767).astype(np.int32)
    delta = h.copy()
    delta[:, 1:] = h[:, 1:] - h[:, :-1]
    return gzip.compress(delta.astype("<i2").tobytes(), compresslevel=9, mtime=0)


def build(lat: float, lon: float, name: str, levels: list[tuple[int, float]]) -> None:
    OUT = TERRAIN_ROOT / name
    OUT.mkdir(parents=True, exist_ok=True)
    manifest_levels = []
    total = 0
    count = 0
    for z, radius in levels:
        x0, x1, y0, y1 = tile_range(lat, lon, radius, z)
        # Align to the 2x2 blocks of the parent 512 px source tile.
        sx0, sx1, sy0, sy1 = x0 // 2, x1 // 2, y0 // 2, y1 // 2
        print(f"z{z}: source z{z - 1} x {sx0}..{sx1} y {sy0}..{sy1}")
        level_bytes = 0
        for sx in range(sx0, sx1 + 1):
            for sy in range(sy0, sy1 + 1):
                data = fetch(SOURCE.format(z=z - 1, x=sx, y=sy))
                img = Image.open(io.BytesIO(data)).convert("RGB")
                if img.size != (512, 512):
                    raise ValueError(f"unexpected tile size {img.size}")
                heights = decode_terrarium(np.asarray(img))
                for qx in range(2):
                    for qy in range(2):
                        sub = heights[qy * TILE:(qy + 1) * TILE, qx * TILE:(qx + 1) * TILE]
                        tx, ty = sx * 2 + qx, sy * 2 + qy
                        path = OUT / str(z) / str(tx) / f"{ty}.dem"
                        path.parent.mkdir(parents=True, exist_ok=True)
                        blob = encode_dem(sub)
                        path.write_bytes(blob)
                        level_bytes += len(blob)
                        count += 1
        manifest_levels.append({
            "z": z,
            "minX": sx0 * 2, "maxX": sx1 * 2 + 1,
            "minY": sy0 * 2, "maxY": sy1 * 2 + 1,
            "bytes": level_bytes,
        })
        total += level_bytes
        print(f"  z{z}: {level_bytes / 1e6:.2f} MB")

    attribution = [a for a in ATTRIBUTION if a.get("region") in (None, name)]
    manifest = {
        "name": name,
        "format": "bergfuchs-dem-v1",
        "encoding": "gzip-int16le-rowdelta",
        "tileSize": TILE,
        "center": {"lat": lat, "lon": lon},
        "levels": sorted(manifest_levels, key=lambda level: -level["z"]),
        "source": "Mapterhorn terrarium tiles (tiles.mapterhorn.com), extracted once",
        "extracted": time.strftime("%Y-%m-%d"),
        "attribution": attribution,
        "totalBytes": total,
        "tileCount": count,
    }
    (OUT / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Paket: {count} Kacheln, {total / 1e6:.2f} MB")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--lat", type=float, default=47.4917)
    parser.add_argument("--lon", type=float, default=11.0955)
    parser.add_argument("--name", default="garmisch")
    parser.add_argument("--level", action="append", default=None, help="ZOOM:RADIUS_KM")
    args = parser.parse_args()
    raw_levels = args.level or ["12:20", "10:55", "8:150"]
    levels = [(int(item.split(":")[0]), float(item.split(":")[1])) for item in raw_levels]
    build(args.lat, args.lon, args.name, levels)


if __name__ == "__main__":
    main()
