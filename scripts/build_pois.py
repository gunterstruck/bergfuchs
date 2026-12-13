#!/usr/bin/env python3
"""Build the label points (peaks, hills, towers, castles) for a BergFuchs terrain area.

Sources:
  * Wikidata (CC0) via the public SPARQL endpoint, queried once at build time
    in 1-degree cells (cached in --cache, so a re-run does not query again)
  * optionally an existing OpenStreetMap extract (ODbL) to merge in

Per point, using the area's terrain pack (bergfuchs-dem-v1/v2):
  * peaks and hills are moved to the highest terrain within 200 m, because
    Wikidata coordinates are often rounded; the label then sits on the summit
  * relief = summit height minus the lowest terrain within 2 km; it decides
    from how far a summit is labelled and ranks labels against each other
  * missing elevations are sampled from the pack; for towers and buildings the
    structure height (P2048) is added to the ground height

Output: public/data/pois/<name>/index.json plus one JSON file per zoom-8 tile
(public/data/pois/<name>/8/<x>/<y>.json), so the app only loads the
surroundings of the observer.

Usage:
  python3 scripts/build_pois.py --area scripts/data/germany.geojson --name de \
      --merge-osm scripts/data/garmisch-osm.json --extra scripts/data/extra-pois.json
"""

from __future__ import annotations

import argparse
import gzip
import json
import math
import pathlib
import time
import urllib.parse
import urllib.request

import numpy as np
import shapely
from shapely.geometry import Point, shape
from shapely.prepared import prep

ROOT = pathlib.Path(__file__).resolve().parent.parent
ENDPOINT = "https://query.wikidata.org/sparql"
TILE_ZOOM = 8

# Wikidata class -> (kind, minimum structure height in metres; 0 = keep without height)
CLASSES = {
    "Q8502": ("peak", 0),        # Berg
    "Q207326": ("peak", 0),      # Berggipfel
    "Q54050": ("hill", 0),       # Hügel
    "Q1440300": ("tower", 0),    # Aussichtsturm
    "Q1798641": ("tower", 0),    # Sendeturm
    "Q11166728": ("tower", 0),   # Fernsehturm
    "Q190157": ("tower", 0),     # Sendeanlage
    "Q12518": ("tower", 50),     # Turm (nur hohe)
    "Q11303": ("building", 80),  # Wolkenkratzer
    "Q18142": ("building", 80),  # Hochhaus
    "Q23413": ("castle", 0),     # Burg
    "Q17715832": ("castle", 0),  # Burgruine
}
MAX_STRUCTURE_HEIGHT = 400
KIND_PRIORITY = {"peak": 0, "hill": 1, "tower": 2, "building": 3, "castle": 4}
# How far beyond the area a kind is still worth labelling (km); peaks: the Alps seen from Bavaria.
AREA_BUFFER_KM = {"peak": 80, "hill": 20, "tower": 25, "building": 15, "castle": 12}
# Peaks and hills that barely rise above their surroundings and have no Wikipedia article are noise.
MIN_RELIEF_WITHOUT_ARTICLE = 25
SNAP_RADIUS_M = 200
RELIEF_RADIUS_M = 2000

QUERY = """
SELECT ?item ?itemLabel ?coord ?ele ?height ?cls ?links WHERE {{
  SERVICE wikibase:box {{
    ?item wdt:P625 ?coord .
    bd:serviceParam wikibase:cornerSouthWest "Point({w} {s})"^^geo:wktLiteral .
    bd:serviceParam wikibase:cornerNorthEast "Point({e} {n})"^^geo:wktLiteral .
  }}
  ?item wdt:P31/wdt:P279* ?cls . VALUES ?cls {{ {classes} }}
  FILTER NOT EXISTS {{ ?item wdt:P576 ?dissolved . }}
  ?item wikibase:sitelinks ?links .
  OPTIONAL {{ ?item wdt:P2044 ?ele . }}
  OPTIONAL {{ ?item wdt:P2048 ?height . }}
  SERVICE wikibase:label {{ bd:serviceParam wikibase:language "de,en". }}
}}
"""

# German Wikipedia article titles of all items in a cell (for a direct link in the app).
DEWIKI_QUERY = """
SELECT ?item ?title WHERE {{
  SERVICE wikibase:box {{
    ?item wdt:P625 ?coord .
    bd:serviceParam wikibase:cornerSouthWest "Point({w} {s})"^^geo:wktLiteral .
    bd:serviceParam wikibase:cornerNorthEast "Point({e} {n})"^^geo:wktLiteral .
  }}
  ?article schema:about ?item ; schema:isPartOf <https://de.wikipedia.org/> ; schema:name ?title .
}}
"""

# Names of items without a German label: the label for all languages (mul) or the one in an official
# language of the item's country (Italian in Italy, Slovene in Slovenia, French or Italian in Switzerland).
# Without either, the main query falls back to English as before.
LOCAL_QUERY = """
SELECT ?item ?mul ?code ?local WHERE {{
  SERVICE wikibase:box {{
    ?item wdt:P625 ?coord .
    bd:serviceParam wikibase:cornerSouthWest "Point({w} {s})"^^geo:wktLiteral .
    bd:serviceParam wikibase:cornerNorthEast "Point({e} {n})"^^geo:wktLiteral .
  }}
  {match}
  FILTER NOT EXISTS {{ ?item rdfs:label ?de . FILTER(LANG(?de) = "de") }}
  OPTIONAL {{ ?item rdfs:label ?mul . FILTER(LANG(?mul) = "mul") }}
  OPTIONAL {{
    ?item wdt:P17 ?country . ?country wdt:P37 ?language . ?language wdt:P424 ?code .
    ?item rdfs:label ?local . FILTER(LANG(?local) = ?code)
  }}
}}
"""
# Where a country has several official languages, the first of these that has a label wins.
LOCAL_ORDER = ["it", "fr", "rm", "sl", "hr", "hu", "cs", "sk", "pl", "nl", "lb", "da", "sv"]

LON0 = 10.5


def to_km(geometry):
    return shapely.transform(geometry, lambda c: np.column_stack((
        (c[:, 0] - LON0) * 111.32 * np.cos(np.radians(c[:, 1])),
        c[:, 1] * 110.574,
    )))


def sparql(query: str) -> list[dict]:
    url = ENDPOINT + "?" + urllib.parse.urlencode({"query": query})
    req = urllib.request.Request(url, headers={
        "Accept": "application/sparql-results+json",
        "User-Agent": "bergfuchs-data-build/2.0",
    })
    for attempt in range(5):
        try:
            with urllib.request.urlopen(req, timeout=120) as resp:
                # strict=False: a few labels carry raw control characters.
                return json.loads(resp.read().decode("utf-8"), strict=False)["results"]["bindings"]
        except Exception:  # noqa: BLE001
            if attempt == 4:
                raise
            time.sleep(10 * (attempt + 1))
    return []


class TerrainPack:
    """Reads bergfuchs-dem-v1 and -v2 packs (bilinear heights, windows for min/max)."""

    def __init__(self, directory: pathlib.Path):
        self.dir = directory
        self.manifest = json.loads((directory / "manifest.json").read_text(encoding="utf-8"))
        self.size = self.manifest["tileSize"]
        self.v2 = self.manifest.get("encoding") == "gzip-varint-zigzag-planar"
        self.cache: dict[tuple[int, int, int], np.ndarray | None] = {}

    def _decode(self, payload: bytes) -> np.ndarray:
        raw = np.frombuffer(gzip.decompress(payload), dtype=np.uint8)
        if not self.v2:
            return np.cumsum(raw.view("<i2").reshape(self.size, self.size).astype(np.int32), axis=1)
        ends = np.flatnonzero(raw < 0x80)
        starts = np.concatenate(([0], ends[:-1] + 1))
        values = np.zeros(len(ends), np.int64)
        for k in range(5):
            idx = starts + k
            mask = idx <= ends
            if not mask.any():
                break
            values[mask] |= (raw[idx[mask]].astype(np.int64) & 0x7F) << (7 * k)
        residual = (values >> 1) ^ -(values & 1)
        # The planar prediction is the 2-D difference operator, so its inverse is a double cumulative sum.
        return np.cumsum(np.cumsum(residual.reshape(self.size, self.size), axis=0), axis=1).astype(np.int32)

    def tile(self, z: int, x: int, y: int) -> np.ndarray | None:
        key = (z, x, y)
        if key not in self.cache:
            if len(self.cache) > 3000:
                self.cache.clear()
            path = self.dir / str(z) / str(x) / f"{y}.dem"
            self.cache[key] = self._decode(path.read_bytes()) if path.exists() else None
        return self.cache[key]

    def pixel_coords(self, lat: float, lon: float, z: int) -> tuple[float, float]:
        n = 2**z * self.size
        px = (lon + 180) / 360 * n - 0.5
        py = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n - 0.5
        return px, py

    def window(self, z: int, cx: int, cy: int, radius: int) -> np.ndarray | None:
        """Global pixel window [cx-r, cx+r] x [cy-r, cy+r] at zoom z, or None if a tile is missing."""
        s = self.size
        x0, x1, y0, y1 = cx - radius, cx + radius, cy - radius, cy + radius
        out = np.empty((y1 - y0 + 1, x1 - x0 + 1), np.int32)
        for ty in range(y0 // s, y1 // s + 1):
            for tx in range(x0 // s, x1 // s + 1):
                tile = self.tile(z, tx, ty)
                if tile is None:
                    return None
                gx0, gx1 = max(x0, tx * s), min(x1, tx * s + s - 1)
                gy0, gy1 = max(y0, ty * s), min(y1, ty * s + s - 1)
                out[gy0 - y0:gy1 - y0 + 1, gx0 - x0:gx1 - x0 + 1] = tile[gy0 - ty * s:gy1 - ty * s + 1, gx0 - tx * s:gx1 - tx * s + 1]
        return out

    def level_mpp(self, z: int, lat: float) -> float:
        return 156543.03392 * math.cos(math.radians(lat)) / (2**z * self.size / 256)

    def levels(self) -> list[int]:
        return sorted((level["z"] for level in self.manifest["levels"]), reverse=True)

    def height(self, lat: float, lon: float) -> float | None:
        for z in self.levels():
            px, py = self.pixel_coords(lat, lon, z)
            x0, y0 = math.floor(px), math.floor(py)
            win = self.window(z, x0, y0, 1)
            if win is None:
                continue
            fx, fy = px - x0, py - y0
            a, b, c, d = win[1, 1], win[1, 2], win[2, 1], win[2, 2]
            top = a * (1 - fx) + b * fx
            bottom = c * (1 - fx) + d * fx
            return float(top * (1 - fy) + bottom * fy)
        return None

    def summit(self, lat: float, lon: float, radius_m: float) -> tuple[float, float, float] | None:
        """Highest pixel within the radius on the finest level: (lat, lon, height)."""
        for z in self.levels():
            mpp = self.level_mpp(z, lat)
            r = max(1, round(radius_m / mpp))
            px, py = self.pixel_coords(lat, lon, z)
            cx, cy = round(px), round(py)
            win = self.window(z, cx, cy, r)
            if win is None:
                continue
            yy, xx = np.mgrid[-r:r + 1, -r:r + 1]
            masked = np.where(xx**2 + yy**2 <= r * r, win, -32768)
            iy, ix = np.unravel_index(int(np.argmax(masked)), masked.shape)
            gx, gy = cx - r + ix + 0.5, cy - r + iy + 0.5
            n = 2**z * self.size
            out_lon = gx / n * 360 - 180
            out_lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * gy / n))))
            return out_lat, out_lon, float(masked[iy, ix])
        return None

    def lowest_within(self, lat: float, lon: float, radius_m: float) -> float | None:
        """Lowest terrain within the radius, on the level closest to ~100 m pixels."""
        candidates = sorted(self.levels(), key=lambda z: abs(self.level_mpp(z, lat) - 100))
        for z in candidates:
            mpp = self.level_mpp(z, lat)
            r = max(1, round(radius_m / mpp))
            px, py = self.pixel_coords(lat, lon, z)
            win = self.window(z, round(px), round(py), r)
            if win is None:
                continue
            yy, xx = np.mgrid[-r:r + 1, -r:r + 1]
            return float(np.where(xx**2 + yy**2 <= r * r, win, 32767).min())
        return None


def haversine(a: dict, b: dict) -> float:
    p1, p2 = math.radians(a["lat"]), math.radians(b["lat"])
    dp, dl = p2 - p1, math.radians(b["lon"] - a["lon"])
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * 6_371_000 * math.asin(math.sqrt(h))


def parse_point(wkt: str) -> tuple[float, float]:
    lon, lat = wkt.removeprefix("Point(").removesuffix(")").split()
    return float(lat), float(lon)


def local_names(rows: list[dict]) -> list[list[str]]:
    """[qid, name] from the rows of LOCAL_QUERY: the label for all languages, else the country's language."""
    labels: dict[str, dict[str, str]] = {}
    for row in rows:
        qid = row["item"]["value"].rsplit("/", 1)[-1]
        found = labels.setdefault(qid, {})
        if "mul" in row:
            found["mul"] = row["mul"]["value"]
        if "local" in row and "code" in row:
            found.setdefault(row["code"]["value"], row["local"]["value"])
    result = []
    for qid, found in sorted(labels.items()):
        order = ["mul", *LOCAL_ORDER, *sorted(found)]
        name = next((found[code] for code in order if code in found), None)
        if name:
            result.append([qid, name])
    return result


def tile_of(lat: float, lon: float, z: int = TILE_ZOOM) -> tuple[int, int]:
    n = 2**z
    x = int((lon + 180) / 360 * n)
    y = int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
    return x, y


def fetch_cells(area_km, bounds, cache: pathlib.Path, cached_only: bool = False, dewiki: bool = False, local: bool = False) -> list:
    """Queries Wikidata per 1° cell (cached). dewiki: German article titles as [qid, title] instead of the points;
    local: names of the items without a German label as [qid, name] (LOCAL_QUERY)."""
    cache.mkdir(parents=True, exist_ok=True)
    classes = " ".join(f"wd:{q}" for q in CLASSES)
    buffered = prep(area_km.buffer(max(AREA_BUFFER_KM.values())))
    west, south, east, north = bounds
    rows: list = []
    cells = [(s, w) for s in range(math.floor(south), math.ceil(north)) for w in range(math.floor(west), math.ceil(east))]
    for i, (s, w) in enumerate(cells, 1):
        cell = shapely.geometry.box(w, s, w + 1, s + 1).segmentize(0.05)
        if not buffered.intersects(to_km(cell)):
            continue
        path = cache / f"{'dewiki_' if dewiki else 'local_' if local else ''}{s}_{w}.json"
        if path.exists():
            part = json.loads(path.read_text(encoding="utf-8"))
        elif cached_only:
            continue
        else:
            started = time.time()
            if dewiki:
                part = [[r["item"]["value"].rsplit("/", 1)[-1], r["title"]["value"]]
                        for r in sparql(DEWIKI_QUERY.format(s=s, w=w, n=s + 1, e=w + 1))]
            elif local:
                match = f"?item wdt:P31/wdt:P279* ?cls . VALUES ?cls {{ {classes} }}"
                part = local_names(sparql(LOCAL_QUERY.format(s=s, w=w, n=s + 1, e=w + 1, match=match)))
            else:
                part = sparql(QUERY.format(s=s, w=w, n=s + 1, e=w + 1, classes=classes))
            path.write_text(json.dumps(part, ensure_ascii=False), encoding="utf-8")
            print(f"  Zelle {s}/{w} ({i}/{len(cells)}): {len(part)} Zeilen, {time.time() - started:.0f} s", flush=True)
            time.sleep(2)
        rows.extend(part)
    return rows


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--area", type=pathlib.Path, nargs="+", required=True, help="GeoJSON files; their union is the area")
    parser.add_argument("--name", required=True)
    parser.add_argument("--terrain", help="terrain pack name (default: --name)")
    parser.add_argument("--merge-osm", type=pathlib.Path)
    parser.add_argument("--extra", type=pathlib.Path, help="hand-curated points missing from Wikidata and OSM")
    parser.add_argument("--cache", type=pathlib.Path, default=ROOT / ".cache" / "wikidata")
    parser.add_argument("--fetch-only", action="store_true", help="only fill the Wikidata cache")
    parser.add_argument("--cached-only", action="store_true", help="use the cached cells, query nothing")
    args = parser.parse_args()

    features = []
    for path in args.area:
        data = json.loads(path.read_text(encoding="utf-8"))
        features += data["features"] if data.get("type") == "FeatureCollection" else [data]
    area = shapely.union_all([shape(feature["geometry"]) for feature in features])
    area_km = to_km(area)
    max_buffer = max(AREA_BUFFER_KM.values())
    west, south, east, north = area.bounds
    margin_lat = max_buffer / 110.574
    margin_lon = max_buffer / (111.32 * math.cos(math.radians(north + margin_lat)))
    bounds = (west - margin_lon, south - margin_lat, east + margin_lon, north + margin_lat)
    inside = {kind: prep(area_km.buffer(km)) for kind, km in AREA_BUFFER_KM.items()}

    rows = fetch_cells(area_km, bounds, args.cache, args.cached_only)
    print(f"Wikidata: {len(rows)} Zeilen", flush=True)
    articles = dict(fetch_cells(area_km, bounds, args.cache, args.cached_only, dewiki=True))
    print(f"Wikipedia (de): {len(articles)} Artikel im Gebiet", flush=True)
    local = dict(fetch_cells(area_km, bounds, args.cache, args.cached_only, local=True))
    print(f"Ohne deutschen Namen: {len(local)} Objekte mit Namen in der Landessprache", flush=True)
    if args.fetch_only:
        return
    terrain = TerrainPack(ROOT / "public" / "data" / "terrain" / (args.terrain or args.name))

    items: dict[str, dict] = {}
    for row in rows:
        qid = row["item"]["value"].rsplit("/", 1)[-1]
        name = local.get(qid, row["itemLabel"]["value"])
        if name == qid:
            continue
        kind, min_height = CLASSES[row["cls"]["value"].rsplit("/", 1)[-1]]
        lat, lon = parse_point(row["coord"]["value"])
        entry = items.setdefault(qid, {
            "id": f"wd:{qid}", "name": name, "lat": lat, "lon": lon, "kinds": {},
            "source": "wikidata", "links": int(row["links"]["value"]),
            # Neither a German nor an English label: named only by LOCAL_QUERY (until 0.85 left out).
            "unlabelled": row["itemLabel"]["value"] == qid,
        })
        if qid in articles:
            entry["wiki"] = articles[qid]
        entry["kinds"][kind] = min(min_height, entry["kinds"].get(kind, min_height))
        if "ele" in row:
            try:
                entry["wdEle"] = float(row["ele"]["value"])
            except ValueError:
                pass
        if "height" in row:
            try:
                height = float(row["height"]["value"])
            except ValueError:
                height = 0
            if 0 < height <= MAX_STRUCTURE_HEIGHT:
                entry["height"] = max(height, entry.get("height", 0))

    for qid in list(items):
        entry = items[qid]
        allowed = [k for k, minimum in entry.pop("kinds").items() if minimum == 0 or entry.get("height", 0) >= minimum]
        if not allowed:
            del items[qid]
            continue
        entry["kind"] = min(allowed, key=KIND_PRIORITY.__getitem__)
        if not inside[entry["kind"]].intersects(to_km(Point(entry["lon"], entry["lat"]))):
            del items[qid]

    merged: list[dict] = []
    if args.merge_osm:
        for peak in json.loads(args.merge_osm.read_text(encoding="utf-8")):
            entry = {
                "id": f"osm:{peak['id']}", "name": peak["name"], "lat": peak["lat"], "lon": peak["lon"],
                "ele": peak["ele"], "kind": "peak", "source": "osm", "eleSource": "osm",
            }
            # OSM summits are precise: no snapping, but the same relief measure as for Wikidata.
            summit = terrain.summit(peak["lat"], peak["lon"], 60)
            low = terrain.lowest_within(peak["lat"], peak["lon"], RELIEF_RADIUS_M)
            if summit is not None and low is not None:
                entry["relief"] = round(max(0.0, summit[2] - low))
            merged.append(entry)
    if args.extra:
        # Hand-curated points (local names that neither Wikidata nor OSM list as a summit). The summit
        # and its height come from the terrain pack, searched within `snap` metres of the given point.
        for extra in json.loads(args.extra.read_text(encoding="utf-8")):
            summit = terrain.summit(extra["lat"], extra["lon"], extra.get("snap", SNAP_RADIUS_M))
            if summit is None:
                raise SystemExit(f"Keine Höhendaten für {extra['name']}")
            lat, lon, ground = summit
            low = terrain.lowest_within(lat, lon, RELIEF_RADIUS_M)
            merged.append({
                "id": f"local:{extra['id']}", "name": extra["name"], "lat": round(lat, 5), "lon": round(lon, 5),
                "ele": round(ground), "kind": extra["kind"], "source": "local", "eleSource": "dem",
                "relief": round(max(0.0, ground - low)) if low is not None else 0, "note": extra["note"],
            })

    print(f"Verarbeite {len(items)} Wikidata-Objekte ...", flush=True)
    dropped = 0
    # Process in tile order so the terrain cache stays warm.
    for entry in sorted(items.values(), key=lambda item: (tile_of(item["lat"], item["lon"], 10), item["name"])):
        summit_like = entry["kind"] in ("peak", "hill")
        if summit_like:
            snapped = terrain.summit(entry["lat"], entry["lon"], SNAP_RADIUS_M)
            if snapped is None:
                continue
            entry["lat"], entry["lon"], ground = snapped
            low = terrain.lowest_within(entry["lat"], entry["lon"], RELIEF_RADIUS_M)
            relief = max(0.0, ground - low) if low is not None else 0.0
            if relief < MIN_RELIEF_WITHOUT_ARTICLE and entry["links"] == 0:
                dropped += 1
                continue
            entry["relief"] = round(relief)
        else:
            ground = terrain.height(entry["lat"], entry["lon"])
            if ground is None:
                continue
        entry["lat"], entry["lon"] = round(entry["lat"], 5), round(entry["lon"], 5)
        if entry["kind"] in ("tower", "building"):
            entry["ele"] = round(ground + entry.get("height", 0))
            entry["eleSource"] = "dem+height" if "height" in entry else "dem"
        elif "wdEle" in entry and 0 < entry["wdEle"] < 9000 and abs(entry["wdEle"] - ground) < 150:
            entry["ele"] = round(entry["wdEle"])
            entry["eleSource"] = "wikidata"
        else:
            entry["ele"] = round(ground)
            entry["eleSource"] = "dem"
        entry.pop("wdEle", None)
        entry.pop("height", None)
        if not entry["links"]:
            entry.pop("links")
        merged.append(entry)

    # Duplicates: the same summit in the OSM extract (400 m), two Wikidata items of one kind (120 m) or
    # of the same name (300 m). Peak and hill count as one kind: Wikidata often has both for one summit.
    def family(kind: str) -> str:
        return "summit" if kind in ("peak", "hill") else kind

    def duplicate_distance(entry: dict, other: dict) -> float:
        if other["source"] in ("osm", "local") and family(entry["kind"]) == "summit":
            return 400
        if family(other["kind"]) != family(entry["kind"]):
            return 0
        return 300 if other["name"] == entry["name"] else 120

    result: list[dict] = []
    grid: dict[tuple[int, int], list[dict]] = {}
    # Items without a German or English label come last: next to a known summit they are mostly a rock tower or a
    # second item for it (Koflerturm by the Viererspitze), and they must not push it out.
    for entry in sorted(merged, key=lambda item: (item["source"] not in ("local", "osm"), item.get("unlabelled", False),
                                                  -item.get("relief", 0), -item.get("links", 0))):
        cell = (round(entry["lat"] * 100), round(entry["lon"] * 60))
        neighbours = [o for dy in (-1, 0, 1) for dx in (-1, 0, 1) for o in grid.get((cell[0] + dy, cell[1] + dx), [])]
        duplicate = next((other for other in neighbours if haversine(entry, other) < duplicate_distance(entry, other)), None)
        if duplicate is not None:
            # Keep how well known the summit is, even if the OSM point wins.
            if entry.get("links", 0) > duplicate.get("links", 0):
                duplicate["links"] = entry["links"]
            if "wiki" in entry and "wiki" not in duplicate:
                duplicate["wiki"] = entry["wiki"]
            continue
        grid.setdefault(cell, []).append(entry)
        result.append(entry)

    out_dir = ROOT / "public" / "data" / "pois" / args.name
    tiles: dict[tuple[int, int], list[dict]] = {}
    for entry in result:
        entry.pop("unlabelled", None)
        tiles.setdefault(tile_of(entry["lat"], entry["lon"]), []).append(entry)
    for (x, y), entries in tiles.items():
        path = out_dir / str(TILE_ZOOM) / str(x) / f"{y}.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        entries.sort(key=lambda item: (KIND_PRIORITY[item["kind"]], -item.get("relief", 0), item["name"]))
        path.write_text("[\n" + ",\n".join(json.dumps(e, ensure_ascii=False) for e in entries) + "\n]\n", encoding="utf-8")
    counts: dict[str, int] = {}
    for entry in result:
        counts[entry["kind"]] = counts.get(entry["kind"], 0) + 1
    attribution = ["Wikidata (CC0)"]
    if args.merge_osm:
        attribution.insert(0, "© OpenStreetMap-Mitwirkende, ODbL")
    index = {
        "name": args.name,
        "tileZoom": TILE_ZOOM,
        "generated": time.strftime("%Y-%m-%d"),
        "count": len(result),
        "kinds": counts,
        "attribution": attribution,
        "tiles": sorted([x, y, len(entries)] for (x, y), entries in tiles.items()),
    }
    (out_dir / "index.json").write_text(json.dumps(index, ensure_ascii=False) + "\n", encoding="utf-8")
    size = sum(p.stat().st_size for p in out_dir.rglob("*.json"))
    print(f"{out_dir.relative_to(ROOT)}: {len(result)} Ziele {counts}, {len(tiles)} Kacheln, {size / 1e6:.1f} MB, verworfen {dropped}", flush=True)


if __name__ == "__main__":
    main()
