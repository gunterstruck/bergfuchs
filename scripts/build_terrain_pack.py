#!/usr/bin/env python3
"""Build a self-hosted BergFuchs terrain pack from Mapterhorn terrarium tiles.

Output: public/data/terrain/<name>/{z}/{x}/{y}.dem plus manifest.json.

.dem format (manifest "format": "bergfuchs-dem-v2", "encoding": "gzip-varint-zigzag-planar"):
  gzip( varint(zigzag(r)) for each of the 256 x 256 heights, row by row )
  r = h - p with the planar prediction p = left + up - upleft
  (first row: p = left, first column: p = up, first pixel: p = 0); heights in whole metres.
  About 30 % smaller than v1 (Int16 row deltas), which the app still reads.

Mapterhorn serves 512 px tiles. A 512 px tile at zoom z-1 has the same ground
resolution as four 256 px tiles at zoom z, so tiles are split, not resampled.

Requires Python 3.10+, Pillow (WebP), NumPy, Shapely and mapbox-vector-tile. Usage:

  # Germany: z12 up to 20 km beyond the border, z10 up to 100 km, z8 up to 180 km
  python3 scripts/build_terrain_pack.py --area scripts/data/germany.geojson --name de \
      --level 12:20 --level 10:100 --level 8:180

  # A circle around a point (radius per level)
  python3 scripts/build_terrain_pack.py --point 47.49,11.10 --name garmisch \
      --level 12:20 --level 10:55 --level 8:150

Each --level is ZOOM:KM (buffer around the area, or radius around the point).
The run can be resumed: parent tiles whose output already exists are skipped.
Attribution is derived from Mapterhorn's per-source coverage map, so the
manifest names every dataset whose coverage touches the pack.

This one-off extraction is the only time BergFuchs contacts the terrain host;
the app only reads the pack from its own origin.
"""

from __future__ import annotations

import argparse
import gzip
import io
import json
import math
import pathlib
import sys
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed

import mapbox_vector_tile
import numpy as np
import shapely
from PIL import Image
from shapely.geometry import Point, box, shape
from shapely.prepared import prep

SOURCE = "https://tiles.mapterhorn.com/{z}/{x}/{y}.webp"
COVERAGE = "https://single-archive-tiles.mapterhorn.com/coverage/{z}/{x}/{y}.mvt"
SOURCE_LIST = "https://download.mapterhorn.com/attribution.json"
COVERAGE_ZOOM = 8
ROOT = pathlib.Path(__file__).resolve().parent.parent
TERRAIN_ROOT = ROOT / "public" / "data" / "terrain"
TILE = 256
USER_AGENT = "bergfuchs-terrain-pack/2.0"

# Sinusoidal-like projection to kilometres, accurate enough for buffers of a few 100 km.
LON0 = 10.5


def to_km(geometry):
    return shapely.transform(geometry, lambda c: np.column_stack((
        (c[:, 0] - LON0) * 111.32 * np.cos(np.radians(c[:, 1])),
        c[:, 1] * 110.574,
    )))


def lonlat_to_tile(lon: float, lat: float, z: int) -> tuple[float, float]:
    n = 2**z
    x = (lon + 180.0) / 360.0 * n
    y = (1.0 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2.0 * n
    return x, y


def tile_lat(y: float, z: int) -> float:
    return math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / 2**z))))


def tile_box(z: int, x: int, y: int):
    n = 2**z
    return box(x / n * 360 - 180, tile_lat(y + 1, z), (x + 1) / n * 360 - 180, tile_lat(y, z))


def tiles_in(area_km, bounds: tuple[float, float, float, float], z: int) -> set[tuple[int, int]]:
    """All tiles of zoom z that intersect the (projected) area."""
    west, south, east, north = bounds
    x0, y0 = (int(v) for v in lonlat_to_tile(west, north, z))
    x1, y1 = (int(v) for v in lonlat_to_tile(east, south, z))
    prepared = prep(area_km)
    found = set()
    for x in range(x0, x1 + 1):
        for y in range(y0, y1 + 1):
            if prepared.intersects(to_km(tile_box(z, x, y).segmentize(0.02))):
                found.add((x, y))
    return found


def fetch(url: str, retries: int = 5) -> bytes | None:
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=60) as resp:
                return resp.read()
        except urllib.error.HTTPError as error:
            if error.code == 404:
                return None
            if attempt == retries - 1:
                raise
        except Exception:  # noqa: BLE001 - retry any network error
            if attempt == retries - 1:
                raise
        time.sleep(2**attempt)
    raise RuntimeError("unreachable")


def decode_terrarium(rgb: np.ndarray) -> np.ndarray:
    r = rgb[..., 0].astype(np.float64)
    g = rgb[..., 1].astype(np.float64)
    b = rgb[..., 2].astype(np.float64)
    return r * 256.0 + g + b / 256.0 - 32768.0


def varint(values: np.ndarray) -> bytes:
    """Unsigned LEB128 of every value (vectorised)."""
    u = values.astype(np.uint64)
    n = np.ones(u.shape, np.int64)
    for bits in (7, 14, 21, 28):
        n += u >= (1 << bits)
    starts = np.concatenate(([0], np.cumsum(n)[:-1]))
    out = np.empty(int(n.sum()), np.uint8)
    for k in range(5):
        mask = n > k
        if not mask.any():
            break
        byte = (u[mask] >> np.uint64(7 * k)) & np.uint64(0x7F)
        more = (n[mask] > k + 1).astype(np.uint64) << np.uint64(7)
        out[starts[mask] + k] = (byte | more).astype(np.uint8)
    return out.tobytes()


def encode_dem(heights: np.ndarray) -> bytes:
    h = np.clip(np.rint(heights), -32768, 32767).astype(np.int64)
    p = np.zeros_like(h)
    p[0, 1:] = h[0, :-1]
    p[1:, 0] = h[:-1, 0]
    p[1:, 1:] = h[1:, :-1] + h[:-1, 1:] - h[:-1, :-1]
    r = (h - p).ravel()
    zigzag = (r << 1) ^ (r >> 63)
    return gzip.compress(varint(zigzag), compresslevel=9, mtime=0)


def coverage_sources(area_km, bounds: tuple[float, float, float, float]) -> list[str]:
    """Mapterhorn source ids whose coverage polygons touch the area."""
    sources: set[str] = set()
    tiles = tiles_in(area_km, bounds, COVERAGE_ZOOM)
    n = 2**COVERAGE_ZOOM
    prepared = prep(area_km)
    for x, y in sorted(tiles):
        data = fetch(COVERAGE.format(z=COVERAGE_ZOOM, x=x, y=y))
        if not data:
            continue
        layer = mapbox_vector_tile.decode(data, default_options={"y_coord_down": True}).get("coverage")
        if not layer:
            continue
        extent = layer.get("extent", 4096)
        for feature in layer["features"]:
            source = feature["properties"].get("source")
            if not source or source in sources:
                continue
            geometry = shape(feature["geometry"])
            lonlat = shapely.transform(geometry, lambda c: np.column_stack((
                (x + c[:, 0] / extent) / n * 360 - 180,
                np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * (y + c[:, 1] / extent) / n)))),
            )))
            if prepared.intersects(to_km(lonlat.buffer(0))):
                sources.add(source)
    return sorted(sources)


def attribution_for(sources: list[str]) -> list[dict]:
    entries = {entry["source"]: entry for entry in json.loads(fetch(SOURCE_LIST))}
    result = [{"text": "© Mapterhorn", "url": "https://mapterhorn.com/attribution/"}]
    for source in sources:
        entry = entries.get(source)
        if not entry:
            continue
        result.append({
            "text": f"{entry['producer']}: {entry['name']} ({entry['license']})",
            "url": entry.get("website") or f"https://mapterhorn.com/attribution/#{source}",
            "source": source,
        })
    return result


def runs(xs: list[int]) -> list[list[int]]:
    """[1,2,3,7,8] -> [[1,3],[7,8]]"""
    result: list[list[int]] = []
    for x in sorted(xs):
        if result and x == result[-1][1] + 1:
            result[-1][1] = x
        else:
            result.append([x, x])
    return result


def build(name: str, area, levels: list[tuple[int, float]], workers: int) -> None:
    out_dir = TERRAIN_ROOT / name
    out_dir.mkdir(parents=True, exist_ok=True)
    area_km = to_km(area)
    lock = threading.Lock()
    manifest_levels = []
    largest = None
    largest_bounds = None

    for z, km in levels:
        buffered = area_km.buffer(km, resolution=8)
        margin_lat = km / 110.574 + 0.2
        margin_lon = km / (111.32 * math.cos(math.radians(min(80.0, area.bounds[3] + margin_lat)))) + 0.2
        west, south, east, north = area.bounds
        bounds = (west - margin_lon, south - margin_lat, east + margin_lon, north + margin_lat)
        if largest is None or buffered.area > largest.area:
            largest, largest_bounds = buffered, bounds
        wanted = tiles_in(buffered, bounds, z)
        parents: dict[tuple[int, int], list[tuple[int, int]]] = {}
        for x, y in wanted:
            parents.setdefault((x // 2, y // 2), []).append((x, y))
        todo = {
            parent: children for parent, children in parents.items()
            if not all((out_dir / str(z) / str(x) / f"{y}.dem").exists() for x, y in children)
        }
        print(f"z{z} (+{km:g} km): {len(wanted)} Kacheln, {len(parents)} Quellkacheln z{z - 1}, davon {len(todo)} zu laden", flush=True)
        done = 0
        missing: list[tuple[int, int]] = []

        def work(parent: tuple[int, int], children: list[tuple[int, int]]) -> None:
            sx, sy = parent
            data = fetch(SOURCE.format(z=z - 1, x=sx, y=sy))
            if data is None:
                with lock:
                    missing.extend(children)
                return
            img = Image.open(io.BytesIO(data)).convert("RGB")
            if img.size != (2 * TILE, 2 * TILE):
                raise ValueError(f"unexpected tile size {img.size}")
            heights = decode_terrarium(np.asarray(img))
            for x, y in children:
                qx, qy = x - sx * 2, y - sy * 2
                sub = heights[qy * TILE:(qy + 1) * TILE, qx * TILE:(qx + 1) * TILE]
                path = out_dir / str(z) / str(x) / f"{y}.dem"
                path.parent.mkdir(parents=True, exist_ok=True)
                tmp = path.with_suffix(".tmp")
                tmp.write_bytes(encode_dem(sub))
                tmp.replace(path)

        started = time.time()
        with ThreadPoolExecutor(max_workers=workers) as pool:
            futures = [pool.submit(work, parent, children) for parent, children in todo.items()]
            for future in as_completed(futures):
                future.result()
                done += 1
                if done % 100 == 0 or done == len(futures):
                    rate = done / max(1e-6, time.time() - started)
                    print(f"  z{z}: {done}/{len(futures)} ({rate:.1f}/s)", flush=True)

        present = sorted(t for t in wanted if t not in set(missing))
        rows: dict[str, list[list[int]]] = {}
        for y in sorted({t[1] for t in present}):
            rows[str(y)] = runs([t[0] for t in present if t[1] == y])
        level_bytes = sum((out_dir / str(z) / str(x) / f"{y}.dem").stat().st_size for x, y in present)
        manifest_levels.append({
            "z": z,
            "bufferKm": km,
            "minX": min(t[0] for t in present), "maxX": max(t[0] for t in present),
            "minY": min(t[1] for t in present), "maxY": max(t[1] for t in present),
            "rows": rows,
            "tiles": len(present),
            "bytes": level_bytes,
        })
        print(f"  z{z}: {len(present)} Kacheln, {level_bytes / 1e6:.1f} MB", flush=True)

    print("Quellen aus der Mapterhorn-Abdeckungskarte ...", flush=True)
    sources = coverage_sources(largest, largest_bounds)
    centroid = area.centroid
    total = sum(level["bytes"] for level in manifest_levels)
    count = sum(level["tiles"] for level in manifest_levels)
    manifest = {
        "name": name,
        "format": "bergfuchs-dem-v2",
        "encoding": "gzip-varint-zigzag-planar",
        "tileSize": TILE,
        "center": {"lat": round(centroid.y, 4), "lon": round(centroid.x, 4)},
        "levels": sorted(manifest_levels, key=lambda level: -level["z"]),
        "source": "Mapterhorn terrarium tiles (tiles.mapterhorn.com), extracted once",
        "extracted": time.strftime("%Y-%m-%d"),
        "sources": sources,
        "attribution": attribution_for(sources),
        "totalBytes": total,
        "tileCount": count,
    }
    (out_dir / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"Paket {name}: {count} Kacheln, {total / 1e6:.1f} MB, {len(sources)} Quellen", flush=True)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    where = parser.add_mutually_exclusive_group(required=True)
    where.add_argument("--area", type=pathlib.Path, nargs="+", help="GeoJSON files with the area (Polygon/MultiPolygon); their union counts")
    where.add_argument("--point", help="LAT,LON")
    parser.add_argument("--name", required=True)
    parser.add_argument("--level", action="append", required=True, help="ZOOM:KM")
    parser.add_argument("--workers", type=int, default=6)
    args = parser.parse_args()
    levels = [(int(item.split(":")[0]), float(item.split(":")[1])) for item in args.level]
    if args.area:
        features = []
        for path in args.area:
            data = json.loads(path.read_text(encoding="utf-8"))
            features += data["features"] if data.get("type") == "FeatureCollection" else [data]
        area = shapely.union_all([shape(feature["geometry"]) for feature in features])
    else:
        lat, lon = (float(v) for v in args.point.split(","))
        area = Point(lon, lat)
    build(args.name, area, levels, args.workers)


if __name__ == "__main__":
    main()
