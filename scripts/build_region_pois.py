#!/usr/bin/env python3
"""Build the label points (peaks, hills, towers, castles) of a BergFuchs region.

Sources:
  * Wikidata (CC0) via the public SPARQL endpoint, queried once at build time
  * optionally an existing OpenStreetMap extract (ODbL) to merge in

Missing elevations are sampled from the region's terrain pack. For towers and
masts the structure height (P2048) is added to the ground height, so the label
sits on the top of the structure.

Usage:
  python3 scripts/build_region_pois.py --region ruhr-sued --bbox 51.25,6.85,51.50,7.35
  python3 scripts/build_region_pois.py --region garmisch --bbox 47.18,10.62,47.80,11.58 \
      --merge-osm public/data/regions/garmisch-osm.json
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

ROOT = pathlib.Path(__file__).resolve().parent.parent
ENDPOINT = "https://query.wikidata.org/sparql"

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

QUERY = """
SELECT ?item ?itemLabel ?coord ?ele ?height ?cls WHERE {{
  SERVICE wikibase:box {{
    ?item wdt:P625 ?coord .
    bd:serviceParam wikibase:cornerSouthWest "Point({w} {s})"^^geo:wktLiteral .
    bd:serviceParam wikibase:cornerNorthEast "Point({e} {n})"^^geo:wktLiteral .
  }}
  ?item wdt:P31/wdt:P279* ?cls . VALUES ?cls {{ {classes} }}
  OPTIONAL {{ ?item wdt:P2044 ?ele . }}
  OPTIONAL {{ ?item wdt:P2048 ?height . }}
  SERVICE wikibase:label {{ bd:serviceParam wikibase:language "de,en". }}
}}
"""

KIND_PRIORITY = {"peak": 0, "hill": 1, "tower": 2, "building": 3, "castle": 4}


def sparql(query: str) -> list[dict]:
    url = ENDPOINT + "?" + urllib.parse.urlencode({"query": query})
    req = urllib.request.Request(url, headers={
        "Accept": "application/sparql-results+json",
        "User-Agent": "bergfuchs-data-build/1.0",
    })
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=120) as resp:
                return json.load(resp)["results"]["bindings"]
        except Exception:  # noqa: BLE001
            if attempt == 3:
                raise
            time.sleep(3 * (attempt + 1))
    return []


class TerrainPack:
    def __init__(self, directory: pathlib.Path):
        self.dir = directory
        self.manifest = json.loads((directory / "manifest.json").read_text(encoding="utf-8"))
        self.size = self.manifest["tileSize"]
        self.cache: dict[tuple[int, int, int], np.ndarray | None] = {}

    def tile(self, z: int, x: int, y: int) -> np.ndarray | None:
        key = (z, x, y)
        if key not in self.cache:
            path = self.dir / str(z) / str(x) / f"{y}.dem"
            if not path.exists():
                self.cache[key] = None
            else:
                raw = np.frombuffer(gzip.decompress(path.read_bytes()), dtype="<i2").reshape(self.size, self.size)
                self.cache[key] = np.cumsum(raw.astype(np.int32), axis=1)
        return self.cache[key]

    def height(self, lat: float, lon: float) -> float | None:
        for level in self.manifest["levels"]:
            z = level["z"]
            n = 2**z * self.size
            px = (lon + 180) / 360 * n - 0.5
            py = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n - 0.5
            x0, y0 = math.floor(px), math.floor(py)
            values = []
            for dy in (0, 1):
                for dx in (0, 1):
                    gx, gy = x0 + dx, y0 + dy
                    tile = self.tile(z, gx // self.size, gy // self.size)
                    if tile is None:
                        break
                    values.append(float(tile[gy % self.size, gx % self.size]))
            if len(values) == 4:
                fx, fy = px - x0, py - y0
                top = values[0] * (1 - fx) + values[1] * fx
                bottom = values[2] * (1 - fx) + values[3] * fx
                return top * (1 - fy) + bottom * fy
        return None


def haversine(a: dict, b: dict) -> float:
    p1, p2 = math.radians(a["lat"]), math.radians(b["lat"])
    dp, dl = p2 - p1, math.radians(b["lon"] - a["lon"])
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * 6_371_000 * math.asin(math.sqrt(h))


def parse_point(wkt: str) -> tuple[float, float]:
    lon, lat = wkt.removeprefix("Point(").removesuffix(")").split()
    return float(lat), float(lon)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--region", required=True)
    parser.add_argument("--bbox", required=True, help="south,west,north,east")
    parser.add_argument("--merge-osm", type=pathlib.Path)
    args = parser.parse_args()
    s, w, n, e = (float(v) for v in args.bbox.split(","))

    terrain = TerrainPack(ROOT / "public" / "data" / "terrain" / args.region)
    rows = sparql(QUERY.format(s=s, w=w, n=n, e=e, classes=" ".join(f"wd:{q}" for q in CLASSES)))

    items: dict[str, dict] = {}
    for row in rows:
        qid = row["item"]["value"].rsplit("/", 1)[-1]
        name = row["itemLabel"]["value"]
        if name == qid:
            continue
        kind, min_height = CLASSES[row["cls"]["value"].rsplit("/", 1)[-1]]
        lat, lon = parse_point(row["coord"]["value"])
        entry = items.setdefault(qid, {"id": f"wd:{qid}", "name": name, "lat": round(lat, 6), "lon": round(lon, 6), "kinds": {}, "source": "wikidata"})
        entry["kinds"][kind] = min(min_height, entry["kinds"].get(kind, min_height))
        if "ele" in row:
            entry["wdEle"] = float(row["ele"]["value"])
        if "height" in row:
            height = float(row["height"]["value"])
            if 0 < height <= MAX_STRUCTURE_HEIGHT:
                entry["height"] = max(height, entry.get("height", 0))

    for qid in list(items):
        entry = items[qid]
        allowed = [k for k, minimum in entry.pop("kinds").items() if minimum == 0 or entry.get("height", 0) >= minimum]
        if not allowed:
            del items[qid]
            continue
        entry["kind"] = min(allowed, key=KIND_PRIORITY.__getitem__)

    merged: list[dict] = []
    if args.merge_osm:
        for peak in json.loads(args.merge_osm.read_text(encoding="utf-8")):
            merged.append({
                "id": f"osm:{peak['id']}", "name": peak["name"], "lat": peak["lat"], "lon": peak["lon"],
                "ele": peak["ele"], "kind": "peak", "source": "osm", "eleSource": "osm",
                **({"prominence": peak["prominence"]} if "prominence" in peak else {}),
            })

    for entry in sorted(items.values(), key=lambda item: item["name"]):
        # Same summit already in the OSM extract (400 m) or a duplicate Wikidata item (120 m).
        if any(
            haversine(entry, other) < (400 if other["source"] == "osm" else 120)
            for other in merged
            if other["source"] == "osm" and entry["kind"] in ("peak", "hill") or other["kind"] == entry["kind"]
        ):
            continue
        ground = terrain.height(entry["lat"], entry["lon"])
        if entry["kind"] in ("tower", "building"):
            if ground is None:
                continue
            entry["ele"] = round(ground + entry.get("height", 0))
            entry["eleSource"] = "dem+height" if "height" in entry else "dem"
        elif "wdEle" in entry and entry["wdEle"] > 0:
            entry["ele"] = round(entry["wdEle"])
            entry["eleSource"] = "wikidata"
        elif ground is not None:
            entry["ele"] = round(ground)
            entry["eleSource"] = "dem"
        else:
            continue
        entry.pop("wdEle", None)
        entry.pop("height", None)
        merged.append(entry)

    out = ROOT / "public" / "data" / "regions" / f"{args.region}-pois.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    lines = ",\n".join("  " + json.dumps(item, ensure_ascii=False) for item in merged)
    out.write_text("[\n" + lines + "\n]\n", encoding="utf-8")
    counts: dict[str, int] = {}
    for item in merged:
        counts[item["kind"]] = counts.get(item["kind"], 0) + 1
    print(f"{out.relative_to(ROOT)}: {len(merged)} Punkte {counts}")


if __name__ == "__main__":
    main()
