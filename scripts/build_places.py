#!/usr/bin/env python3
"""Build the place names (cities, towns, villages, districts, hamlets) for the BergFuchs map.

Source: Wikidata (CC0) via the public SPARQL endpoint, queried once at build time in
1-degree cells (cached in --cache, so a re-run does not query again). The app only
reads the result from its own origin.

Which items count as a place:
  * every municipality (subclass of Q15284; in Germany "Gemeinde in Deutschland"),
    also across the border, so the map does not end at it
  * Ortsteile (subclass of Q253019), villages, hamlets and the other settlement
    classes in DIRECT_CLASSES; administrative districts ("Stadtbezirk"), deserted
    villages (Wüstung) and camps are left out

Kind, from the most important to the least:
  city     municipality with at least 100 000 inhabitants
  town     municipality with town rights (subclass of Q515/Q3957) or 20 000 inhabitants
  village  other municipality, former municipality, Ortsteil or village
  suburb   residential quarter of a town
  hamlet   Weiler, Wohnplatz, Hofschaft and similar

Output in public/data/places/<name>/:
  * major.json   all cities and towns (the map names them when zoomed far out)
  * 10/<x>/<y>.json villages, districts and hamlets per zoom-10 tile (about 25 km);
                 the map only needs them when zoomed in, and Bavaria alone has tens of
                 thousands of hamlets, so the tiles are smaller than those of the label points
  * index.json   counts, attribution and the list of tiles

Usage:
  python3 scripts/build_places.py --area scripts/data/germany.geojson --name de
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import pathlib
import re
import shutil
import time

import shapely
from shapely.geometry import Point, shape
from shapely.prepared import prep

from build_pois import LOCAL_QUERY, ROOT, haversine, local_names, parse_point, sparql, tile_of, to_km

KINDS = ("city", "town", "village", "suburb", "hamlet")
MAJOR_KINDS = ("city", "town")
TILE_ZOOM = 10
KIND_ORDER = {kind: i for i, kind in enumerate(KINDS)}

# Direct classes (P31) of settlements that are not municipalities -> kind.
DIRECT_CLASSES = {
    "Q532": "village",       # Dorf
    "Q1493533": "village",   # Pfarrdorf
    "Q19730508": "village",  # ehemalige Gemeinde
    "Q123705": "suburb",     # Wohnviertel
    "Q2983893": "suburb",    # Siedlungsteil
    "Q2282602": "suburb",    # Wohnsiedlung
    "Q627236": "suburb",     # Arbeitersiedlung
    "Q5084": "hamlet",       # Weiler
    "Q4632675": "hamlet",    # Wohnplatz
    "Q1669338": "hamlet",    # Ortslage
    "Q3257686": "hamlet",    # Örtlichkeit
    "Q1623243": "hamlet",    # Hofschaft
    "Q1484611": "hamlet",    # Bauerschaft
    "Q486972": "hamlet",     # Siedlung (only as a direct class: its subclasses include regions and camps)
}
# Roots reached with P279*: municipality, Ortsteil, city, town.
ROOTS = {"Q15284": "municipality", "Q253019": "ortsteil", "Q515": "city", "Q3957": "city"}
# An item with one of these direct classes is no place to label.
DROP_CLASSES = {
    "Q350895",   # Wüstung
    "Q152081",   # Konzentrationslager
    "Q1326028",  # Lager
    "Q5996900",  # Internierungslager
    "Q1070290",  # Kriegsgefangenenlager
    "Q628505",   # Arbeitslager
    "Q88205",    # römisches Militärlager
    "Q839954",   # archäologische Stätte
    "Q22969563",  # Bodendenkmal (in Bayern oft zugleich "Siedlung")
    "Q1015644",  # Burgstall
    "Q19285917",  # Höhensiedlung
    "Q106492558",  # Siedlung vorgeschichtlicher Zeitstellung
    "Q106505070",  # Siedlung frühgeschichtlicher Zeitstellung
    "Q34023",    # Hügelgrab
    "Q744099",   # Wallburg
}
# How far beyond the area a kind is still worth labelling (km).
AREA_BUFFER_KM = {"city": 60, "town": 30, "village": 15, "suburb": 10, "hamlet": 10}
CITY_POPULATION = 100_000
TOWN_POPULATION = 20_000
# Abroad the class tree calls even small communes "city": there, inhabitants alone decide.
FOREIGN_TOWN_POPULATION = 10_000
# Former municipalities without an end date (P576) in Wikidata, e.g. Altona.
FORMER_MUNICIPALITY = {"Q19730508", "Q142153480"}
# A city or town this close to a bigger one is a district or an old town merged into it (Śródmieście in Stettin).
SAME_SPOT_KM = 0.5
# Items of the same name within this distance are one place (municipality and its main village).
SAME_NAME_KM = 3.0

QUERY = """
SELECT ?item ?itemLabel ?coord ?cls ?root ?pop ?links ?dissolved WHERE {{
  SERVICE wikibase:box {{
    ?item wdt:P625 ?coord .
    bd:serviceParam wikibase:cornerSouthWest "Point({w} {s})"^^geo:wktLiteral .
    bd:serviceParam wikibase:cornerNorthEast "Point({e} {n})"^^geo:wktLiteral .
  }}
  {{ ?item wdt:P31 ?cls . VALUES ?cls {{ {direct} }} }}
  UNION
  {{ ?item wdt:P31 ?cls . ?cls wdt:P279* ?root . VALUES ?root {{ {roots} }} }}
  ?item wikibase:sitelinks ?links .
  OPTIONAL {{ ?item wdt:P1082 ?pop . }}
  OPTIONAL {{ ?item wdt:P576 ?dissolved . }}
  SERVICE wikibase:label {{ bd:serviceParam wikibase:language "de,mul,en". }}
}}
"""

# Direct classes of every item of a cell that the query above found, to drop camps and deserted villages.
CLASSES_QUERY = """
SELECT ?item ?cls WHERE {{
  SERVICE wikibase:box {{
    ?item wdt:P625 ?coord .
    bd:serviceParam wikibase:cornerSouthWest "Point({w} {s})"^^geo:wktLiteral .
    bd:serviceParam wikibase:cornerNorthEast "Point({e} {n})"^^geo:wktLiteral .
  }}
  ?item wdt:P31 ?cls . VALUES ?cls {{ {drop} }}
}}
"""


def fetch_cells(area_km, bounds, cache: pathlib.Path, cached_only: bool) -> tuple[list, set[str], dict[str, str]]:
    """Rows of the place query, the items to drop and the names of items without a German label, per 1° cell (cached).

    The list of items to drop is cached apart, per set of DROP_CLASSES: a change of that set only
    repeats the small query, not the large one.
    """
    cache.mkdir(parents=True, exist_ok=True)
    direct = " ".join(f"wd:{q}" for q in DIRECT_CLASSES)
    roots = " ".join(f"wd:{q}" for q in ROOTS)
    drop = " ".join(f"wd:{q}" for q in sorted(DROP_CLASSES))
    drop_key = hashlib.sha1(drop.encode()).hexdigest()[:8]
    buffered = prep(area_km.buffer(max(AREA_BUFFER_KM.values())))
    west, south, east, north = bounds
    rows: list = []
    dropped: set[str] = set()
    local: dict[str, str] = {}
    match = (f"{{ ?item wdt:P31 ?cls . VALUES ?cls {{ {direct} }} }} UNION "
             f"{{ ?item wdt:P31 ?cls . ?cls wdt:P279* ?root . VALUES ?root {{ {roots} }} }}")
    cells = [(s, w) for s in range(math.floor(south), math.ceil(north)) for w in range(math.floor(west), math.ceil(east))]
    for i, (s, w) in enumerate(cells, 1):
        cell = shapely.geometry.box(w, s, w + 1, s + 1).segmentize(0.05)
        if not buffered.intersects(to_km(cell)):
            continue
        path = cache / f"{s}_{w}.json"
        drop_path = cache / f"drop-{drop_key}_{s}_{w}.json"
        if path.exists():
            part = json.loads(path.read_text(encoding="utf-8"))["rows"]
        elif cached_only:
            continue
        else:
            started = time.time()
            part = sparql(QUERY.format(s=s, w=w, n=s + 1, e=w + 1, direct=direct, roots=roots))
            path.write_text(json.dumps({"rows": part}, ensure_ascii=False), encoding="utf-8")
            print(f"  Zelle {s}/{w} ({i}/{len(cells)}): {len(part)} Zeilen, {time.time() - started:.0f} s", flush=True)
            time.sleep(2)
        if drop_path.exists():
            drop_part = json.loads(drop_path.read_text(encoding="utf-8"))
        elif cached_only:
            raise SystemExit(f"Ausschlussliste für Zelle {s}/{w} fehlt im Cache")
        else:
            drop_part = sorted({r["item"]["value"].rsplit("/", 1)[-1]
                                for r in sparql(CLASSES_QUERY.format(s=s, w=w, n=s + 1, e=w + 1, drop=drop))})
            drop_path.write_text(json.dumps(drop_part), encoding="utf-8")
            time.sleep(0.5)
        local_path = cache / f"local_{s}_{w}.json"
        if local_path.exists():
            local_part = json.loads(local_path.read_text(encoding="utf-8"))
        elif cached_only:
            raise SystemExit(f"Namen in der Landessprache für Zelle {s}/{w} fehlen im Cache")
        else:
            local_part = local_names(sparql(LOCAL_QUERY.format(s=s, w=w, n=s + 1, e=w + 1, match=match)))
            local_path.write_text(json.dumps(local_part, ensure_ascii=False), encoding="utf-8")
            time.sleep(0.5)
        rows.extend(part)
        dropped.update(drop_part)
        local.update(local_part)
    return rows, dropped, local


STREET = re.compile(r"(straße|strasse|weg|damm|allee|platz|chaussee|ring)\b", re.IGNORECASE)


def is_record_name(name: str) -> bool:
    """Names of inventory entries, not places.

    "Bodendenkmal in X, #D-1-...", monument ensembles with house numbers ("Wohnanlage Gorkistraße 28/70,
    ..."), numbered entries ("Hof 2", "Gesamtanlage 111") and Zurich's "Kreis 4".
    """
    if "#" in name or name.startswith(("Bodendenkmal", "Baudenkmal")):
        return True
    if re.search(r"\d", name) and ("," in name or ";" in name or STREET.search(name)):
        return True
    return re.fullmatch(r"\S+ \d+[A-Za-z]?", name) is not None


def display_name(label: str) -> str:
    """Wikidata labels of small places sometimes carry a disambiguation: "Winkel (Siebeneick)" -> "Winkel".

    Also "Stadtbezirk Mitte von Stettin" -> "Mitte", "Esbjerg Kommune" -> "Esbjerg", and the municipalities of
    Slovenia and Austria: "Stadtgemeinde Ljubljana", "Gemeinde Bled", "Občina Ig" -> "Ljubljana", "Bled", "Ig", so
    that they merge with the settlement of the same name (SAME_NAME_KM) instead of standing beside it.
    """
    name = re.sub(r"\s*\([^)]*\)$", "", label).strip()
    district = re.fullmatch(r"Stadtbezirk (.+?)(?: von .+)?", name)
    if district:
        name = district.group(1)
    name = re.sub(r"^(?:(?:Stadt|Markt)?gemeinde|Gemeinde|(?:Mestna )?[Oo]bčina) (?=\S)", "", name)
    return re.sub(r" [Kk]ommune$", "", name)


def classify(item: dict) -> str | None:
    roots, classes, pop = item["roots"], item["classes"], item["pop"]
    municipality = "municipality" in roots and not item["dissolved"] and not classes & FORMER_MUNICIPALITY
    if item["label"].startswith("Stadtbezirk "):
        # An administrative district of a city, even where Wikidata files it as a municipality (Poland).
        return "suburb"
    if municipality:
        if pop >= CITY_POPULATION:
            return "city"
        town = ("city" in roots and item["german"]) or pop >= (TOWN_POPULATION if item["german"] else FOREIGN_TOWN_POPULATION)
        return "town" if town else "village"
    kinds = [DIRECT_CLASSES[c] for c in classes if c in DIRECT_CLASSES]
    # Ortsteile, former municipalities and former towns (Barmen, Elberfeld) are villages or districts now.
    if roots & {"ortsteil", "municipality", "city"}:
        kinds.append("village")
    return min(kinds, key=KIND_ORDER.__getitem__) if kinds else None


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--area", type=pathlib.Path, nargs="+", required=True, help="GeoJSON files; their union is the area")
    parser.add_argument("--name", required=True)
    parser.add_argument("--cache", type=pathlib.Path, default=ROOT / ".cache" / "wikidata-places")
    parser.add_argument("--town-rights", type=pathlib.Path, default=ROOT / "scripts" / "data" / "germany.geojson",
                        help="area where Wikidata's town classes mean town rights (elsewhere inhabitants decide)")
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
    rights = json.loads(args.town_rights.read_text(encoding="utf-8"))
    germany = prep(shapely.union_all([shape(f["geometry"]) for f in (rights["features"] if rights.get("type") == "FeatureCollection" else [rights])]))

    rows, drop, local = fetch_cells(area_km, bounds, args.cache, args.cached_only)
    print(f"Wikidata: {len(rows)} Zeilen, {len(drop)} ausgeschlossen", flush=True)
    if args.fetch_only:
        return

    items: dict[str, dict] = {}
    for row in rows:
        qid = row["item"]["value"].rsplit("/", 1)[-1]
        if qid in drop:
            continue
        label = local.get(qid, row["itemLabel"]["value"])
        if label == qid or is_record_name(label):
            continue
        lat, lon = parse_point(row["coord"]["value"])
        item = items.setdefault(qid, {
            "id": qid, "name": display_name(label), "label": label, "lat": lat, "lon": lon, "classes": set(), "roots": set(),
            "pop": 0, "links": int(row["links"]["value"]), "dissolved": False, "german": germany.contains(Point(lon, lat)),
        })
        item["classes"].add(row["cls"]["value"].rsplit("/", 1)[-1])
        if "root" in row:
            item["roots"].add(ROOTS[row["root"]["value"].rsplit("/", 1)[-1]])
        if "pop" in row:
            try:
                item["pop"] = max(item["pop"], round(float(row["pop"]["value"])))
            except ValueError:
                pass
        if "dissolved" in row:
            item["dissolved"] = True

    places: list[dict] = []
    for item in items.values():
        kind = classify(item)
        if kind is None or not item["name"]:
            continue
        if not inside[kind].intersects(to_km(Point(item["lon"], item["lat"]))):
            continue
        place = {"id": f"wd:{item['id']}", "name": item["name"], "lat": round(item["lat"], 4), "lon": round(item["lon"], 4), "kind": kind}
        if item["pop"] > 0:
            place["pop"] = item["pop"]
        if item["links"] > 0:
            place["links"] = item["links"]
        places.append(place)

    # One label per place: a municipality and the Ortsteil of the same name are one point on the map.
    def importance(place: dict) -> tuple:
        return (KIND_ORDER[place["kind"]], -place.get("pop", 0), -place.get("links", 0), place["id"])

    # A city or town on the spot of a bigger one becomes a village (shown only when zoomed in).
    major = sorted((p for p in places if p["kind"] in MAJOR_KINDS), key=importance)
    demoted = 0
    for i, place in enumerate(major):
        if any(haversine(place, bigger) < SAME_SPOT_KM * 1000 for bigger in major[:i] if bigger["kind"] in MAJOR_KINDS):
            place["kind"] = "village"
            demoted += 1

    result: list[dict] = []
    grid: dict[tuple[int, int], list[dict]] = {}
    duplicates = 0
    for place in sorted(places, key=importance):
        cell = (math.floor(place["lat"] / 0.05), math.floor(place["lon"] / 0.08))
        key = place["name"].casefold()
        neighbours = [o for dy in (-1, 0, 1) for dx in (-1, 0, 1) for o in grid.get((cell[0] + dy, cell[1] + dx), [])]
        if any(o["name"].casefold() == key and haversine(place, o) < SAME_NAME_KM * 1000 for o in neighbours):
            duplicates += 1
            continue
        grid.setdefault(cell, []).append(place)
        result.append(place)

    out_dir = ROOT / "public" / "data" / "places" / args.name
    shutil.rmtree(out_dir, ignore_errors=True)
    out_dir.mkdir(parents=True)

    def write_list(path: pathlib.Path, entries: list[dict]) -> None:
        path.write_text("[\n" + ",\n".join(json.dumps(e, ensure_ascii=False, separators=(",", ":")) for e in entries) + "\n]\n",
                        encoding="utf-8")

    write_list(out_dir / "major.json", [place for place in result if place["kind"] in MAJOR_KINDS])
    tiles: dict[tuple[int, int], list[dict]] = {}
    for place in result:
        if place["kind"] not in MAJOR_KINDS:
            tiles.setdefault(tile_of(place["lat"], place["lon"], TILE_ZOOM), []).append(place)
    for (x, y), entries in tiles.items():
        path = out_dir / str(TILE_ZOOM) / str(x) / f"{y}.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        entries.sort(key=importance)
        write_list(path, entries)
    counts = {kind: sum(1 for p in result if p["kind"] == kind) for kind in KINDS}
    index = {
        "name": args.name,
        "tileZoom": TILE_ZOOM,
        "generated": time.strftime("%Y-%m-%d"),
        "count": len(result),
        "kinds": counts,
        "attribution": ["Wikidata (CC0)"],
        "major": "major.json",
        "tiles": sorted([x, y, len(entries)] for (x, y), entries in tiles.items()),
    }
    (out_dir / "index.json").write_text(json.dumps(index, ensure_ascii=False) + "\n", encoding="utf-8")
    size = sum(p.stat().st_size for p in out_dir.rglob("*.json"))
    largest = max((p.stat().st_size for p in (out_dir / str(TILE_ZOOM)).rglob("*.json")), default=0)
    print(f"{out_dir.relative_to(ROOT)}: {len(result)} Orte {counts}, {len(tiles)} Kacheln, {size / 1e6:.1f} MB "
          f"(major.json {(out_dir / 'major.json').stat().st_size / 1e3:.0f} kB, größte Kachel {largest / 1e3:.0f} kB), "
          f"{duplicates} Dubletten, {demoted} herabgestuft", flush=True)


if __name__ == "__main__":
    main()
