#!/usr/bin/env python3
"""Builds the landscape layers of the tour flight for Germany and the Alpine countries, in cells.

The cells are the Web Mercator tiles of zoom 10 (some 25 km across) under the terrain of
public/data/terrain/de (its fine level and 20 km around it). Per cell, served from the app's own
origin so that no third party sees where a tour lies:

1. Land cover from ESA WorldCover 2021 (10 m, CC BY 4.0): one class per pixel, 2048 x 2048 pixels
   per cell (the pixels of zoom 13, some 12 m), class code as grey, lossless WebP:
   `landcover/10/{x}/{y}.webp`.
2. The main details from OpenStreetMap (ODbL 1.0): rivers, streams and canals, lakes and wide
   rivers, main roads (motorway to tertiary), railways, all bridges, and the buildings that stand
   out in a landscape (churches and chapels, castles, towers, mountain huts, windmills). A compact
   binary file per cell, gzip-packed: `osm/base/10/{x}/{y}.det` (format below). Only geometry and
   the few tags needed for drawing; no names, no ids, no mappers, no times.

Streets, tracks, paths and all buildings are left out for now: for the whole area they would come
to well over a gigabyte. They can follow as further layers of their own (`osm/{layer}/...`),
listed in the manifest, without rewriting these files.

Format of a .det file (after gunzip). Unsigned varints (LEB128); coordinates as signed varints
(zigzag), in units of 1e-5 degree:
    "BFD" 0x01, origin lon, origin lat (signed: the cell's south-west corner)
    then sections until the end: layer id, byte length of the rest of the section, count,
    the entries. A reader skips sections it does not know.
    A line is: number of points, then per point the difference in lon and lat to the point
    before (the first point of a section to the origin; the chain runs on through the section).
    Rings are written without their closing point.
    1 water line   kind (0 river or canal, 1 stream), width in dm, line
    2 water area   number of rings (outer first, then holes), the rings as lines
    3 road         kind (0 main road), width in dm, line
    4 railway      width in dm, line
    5 bridge       kind (0 main road, 1 street, 2 track, 3 path, 4 railway), width in dm, line
    6 building     height in dm, kind (0 house, 1 church, 2 hut), ring

Inputs:
- WorldCover map tiles (GeoTIFF, 3 x 3 degrees), e.g. ESA_WorldCover_10m_2021_v200_N51E009_Map.tif
  from https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ (read once).
- An OSM extract of Germany (PBF, read once), first narrowed with osmium-tool to what is drawn:
    osmium tags-filter germany-latest.osm.pbf w/waterway=river,stream,canal,riverbank \\
      wr/natural=water wr/water wr/waterway=riverbank \\
      w/highway=motorway,trunk,primary,secondary,tertiary,motorway_link,trunk_link,primary_link,secondary_link,tertiary_link \\
      w/railway=rail,narrow_gauge,light_rail,tram,subway w/bridge \\
      wr/building=church,chapel,cathedral,castle,tower,hut,cabin,windmill,mosque,synagogue,temple,shrine \\
      wr/amenity=place_of_worship wr/historic=castle wr/tourism=alpine_hut,wilderness_hut \\
      wr/man_made=tower,windmill,watermill -o de-filtered.osm.pbf

Run (three steps; the manifest lists what the first two wrote and keeps the areas of full detail):
    python3 -I scripts/build_landscape_de.py landcover --terrain public/data/terrain/de/manifest.json \\
        --worldcover wc/*.tif --out public/data/landscape
    python3 -I scripts/build_landscape_de.py details --terrain public/data/terrain/de/manifest.json \\
        --osm de-filtered.osm.pbf --out public/data/landscape
    python3 -I scripts/build_landscape_de.py manifest --osm-date 2026-12-05 --out public/data/landscape

To add an area to an existing build (0.85: Austria, Switzerland, Liechtenstein, Slovenia, northern
Italy), build the terrain pack for it first, then add only the new land cover cells and rewrite the
detail cells that touch the new area, from an extract that covers them on both sides of borders:
    python3 -I scripts/build_landscape_de.py landcover ... --skip-existing
    python3 -I scripts/build_landscape_de.py details ... --osm alps-filtered.osm.pbf \\
        --within scripts/data/alpen.geojson

Needs numpy, Pillow (with WebP), pyosmium and shapely. The output stays under the licences of its
sources: land cover CC BY 4.0 (ESA WorldCover), details ODbL 1.0 (© OpenStreetMap contributors).
See public/data/README.md.
"""
import argparse
import datetime
import gzip
import io
import json
import math
import os
import sys
from multiprocessing import Pool

import numpy as np
import osmium
import shapely
import shapely.geometry
import shapely.prepared
from PIL import Image

# The tables and the WorldCover reader of the build for one area (scripts/build_landscape.py).
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_landscape as one  # noqa: E402

FORMAT = 'bergfuchs-landscape-v2'
CELL_ZOOM = 10
PIXEL_ZOOM = 13
TILE = 256
CELL_PIXELS = TILE * 2 ** (PIXEL_ZOOM - CELL_ZOOM)
UNITS = 1e5
SIMPLIFY_METRES = 1.5
BUILDING_SIMPLIFY_METRES = 0.4
# Lines and lakes are cut a little beyond each cell, so that neighbouring cells meet without a gap.
MARGIN = 0.0005
METRES_PER_DEGREE = 111_320.0
MAGIC = b'BFD\x01'
WATER, WATER_AREA, ROAD, RAIL, BRIDGE, BUILDING = 1, 2, 3, 4, 5, 6
LAYERS = ['water', 'waterAreas', 'roads', 'rail', 'bridges', 'buildings']
BASE = {
    'id': 'base',
    'url': 'osm/base/{z}/{x}/{y}.det',
    'layers': LAYERS,
    'content': 'Flüsse, Bäche, Kanäle, Seen, Hauptstraßen, Bahnstrecken, alle Brücken, Kirchen, Kapellen, Burgen, Türme, Hütten und Mühlen',
}
MAIN_ROADS = {k for k, (kind, _) in one.ROADS.items() if kind == 0}
RAILWAYS = {**one.RAILWAYS, 'subway': 4}
IMPORTANT = {'church', 'chapel', 'cathedral', 'castle', 'tower', 'windmill', 'mosque', 'synagogue', 'temple', 'shrine'}
HUTS = {'alpine_hut', 'wilderness_hut'}
MASTS = {'lattice', 'guyed_mast', 'dish', 'dome'}


# ---------------------------------------------------------------- cells


def cell_box(x, y, zoom=CELL_ZOOM):
    """West, south, east, north of a tile in degrees."""
    n = 2 ** zoom

    def lat(row):
        return math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * row / n))))

    return x / n * 360 - 180, lat(y + 1), (x + 1) / n * 360 - 180, lat(y)


def cell_x(lon, zoom=CELL_ZOOM):
    return int(math.floor((lon + 180) / 360 * 2 ** zoom))


def cell_y(lat, zoom=CELL_ZOOM):
    return int(math.floor((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * 2 ** zoom))


def terrain_cells(path):
    """The cells under the finest level of the terrain (its rows of tiles, with their buffer)."""
    with open(path) as file:
        manifest = json.load(file)
    level = max(manifest['levels'], key=lambda level: level['z'])
    shift = level['z'] - CELL_ZOOM
    cells = set()
    for y, runs in level['rows'].items():
        for x0, x1 in runs:
            for x in range(x0, x1 + 1):
                cells.add((x >> shift, int(y) >> shift))
    return cells


def cells_within(cells, paths, km):
    """The cells that come within km of the areas in the GeoJSON files (the new countries and their border strip)."""
    features = []
    for path in paths:
        with open(path) as file:
            data = json.load(file)
        features += data['features'] if data.get('type') == 'FeatureCollection' else [data]
    lon0 = 10.5

    def to_km(geometry):
        return shapely.transform(geometry, lambda c: np.column_stack((
            (c[:, 0] - lon0) * 111.32 * np.cos(np.radians(c[:, 1])), c[:, 1] * 110.574)))

    area = shapely.prepared.prep(to_km(shapely.union_all([shapely.geometry.shape(f['geometry']) for f in features])).buffer(km))
    return {cell for cell in cells if area.intersects(to_km(shapely.geometry.box(*cell_box(*cell)).segmentize(0.02)))}


def rows_of(cells):
    """Cells as rows of runs, as the terrain manifest writes them: {"y": [[x0, x1], ...]}."""
    rows = {}
    for x, y in sorted(cells, key=lambda c: (c[1], c[0])):
        runs = rows.setdefault(str(y), [])
        if runs and runs[-1][1] == x - 1:
            runs[-1][1] = x
        else:
            runs.append([x, x])
    return rows


# ---------------------------------------------------------------- land cover

_sources = []


def _open_sources(paths):
    global _sources
    _sources = [one.GeoTiff(path) for path in paths]


def landcover_cell(job):
    x, y, out = job
    n = 2 ** PIXEL_ZOOM
    per = CELL_PIXELS // TILE
    centre = (np.arange(CELL_PIXELS) + 0.5) / TILE
    lons1 = (x * per + centre) / n * 360 - 180
    lats1 = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * (y * per + centre) / n))))
    west, south, east, north = cell_box(x, y)
    classes = np.zeros((CELL_PIXELS, CELL_PIXELS), dtype=np.uint8)
    for source in _sources:
        s_west, s_south, s_east, s_north = source.bounds()
        if s_west >= east or s_east <= west or s_south >= north or s_north <= south:
            continue
        lons = np.broadcast_to(lons1[None, :], classes.shape)
        lats = np.broadcast_to(lats1[:, None], classes.shape)
        classes = np.where(classes == 0, source.sample(lons, lats), classes)
    if not classes.any():
        return x, y, 0, {}
    codes, numbers = np.unique(classes, return_counts=True)
    buffer = io.BytesIO()
    # Grey in all three channels; lossless, so the codes come back exactly.
    Image.fromarray(classes, 'L').convert('RGB').save(buffer, format='WEBP', lossless=True, quality=100, method=4)
    path = os.path.join(out, 'landcover', str(CELL_ZOOM), str(x), f'{y}.webp')
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as file:
        file.write(buffer.getvalue())
    return x, y, len(buffer.getvalue()), {int(c): int(k) for c, k in zip(codes, numbers)}


def build_landcover(args):
    cells = sorted(terrain_cells(args.terrain), key=lambda c: (c[1], c[0]))
    if args.skip_existing:
        # WorldCover is global: a cell built before already holds the land cover across the border.
        cells = [(x, y) for x, y in cells
                 if not os.path.exists(os.path.join(args.out, 'landcover', str(CELL_ZOOM), str(x), f'{y}.webp'))]
    jobs = [(x, y, args.out) for x, y in cells]
    total = 0
    counts = {}
    done = 0
    with Pool(args.jobs, initializer=_open_sources, initargs=(args.worldcover,)) as pool:
        for x, y, size, classes in pool.imap(landcover_cell, jobs, chunksize=4):
            done += 1
            total += size
            for code, number in classes.items():
                counts[code] = counts.get(code, 0) + number
            if not size:
                print(f'cell {x}/{y}: no land cover', file=sys.stderr)
            if done % 50 == 0:
                print(f'{done}/{len(jobs)} cells, {total / 2**20:.1f} MB', file=sys.stderr)
    print(f'land cover: {len(jobs)} cells, {total / 2**20:.1f} MB, classes {dict(sorted(counts.items()))}', file=sys.stderr)


# ---------------------------------------------------------------- details


def varints(values):
    """Unsigned LEB128 of an array of non-negative integers, at numpy speed."""
    v = np.asarray(values, dtype=np.uint64)
    if not v.size:
        return b''
    sizes = np.ones(v.shape, dtype=np.int64)
    for bits in (7, 14, 21, 28, 35, 42, 49, 56, 63):
        sizes += v >= np.uint64(1 << bits)
    ends = np.cumsum(sizes)
    starts = ends - sizes
    out = np.zeros(int(ends[-1]), dtype=np.uint8)
    for k in range(int(sizes.max())):
        here = sizes > k
        byte = (v[here] >> np.uint64(7 * k)) & np.uint64(0x7F)
        more = (sizes[here] > k + 1).astype(np.uint64) << np.uint64(7)
        out[starts[here] + k] = (byte | more).astype(np.uint8)
    return out.tobytes()


def zigzag(values):
    v = np.asarray(values, dtype=np.int64)
    return ((v << 1) ^ (v >> 63)).astype(np.uint64)


class Cell:
    """The entries of one cell, per layer, as varint-ready numbers."""

    def __init__(self, x, y, zoom=CELL_ZOOM):
        west, south, _, _ = cell_box(x, y, zoom)
        self.origin = (math.floor(west * UNITS), math.floor(south * UNITS))
        self.parts = {layer: [] for layer in range(1, 7)}
        self.counts = {layer: 0 for layer in range(1, 7)}
        self.last = {layer: (0, 0) for layer in range(1, 7)}

    def add(self, layer, head, lines):
        """One entry: its head (unsigned numbers), then lines of (lon, lat) points."""
        encoded = []
        last = self.last[layer]
        for points in lines:
            q = np.rint(np.asarray(points, dtype=np.float64) * UNITS).astype(np.int64)
            q[:, 0] -= self.origin[0]
            q[:, 1] -= self.origin[1]
            # Without repeated points.
            keep = np.ones(len(q), dtype=bool)
            keep[1:] = np.any(q[1:] != q[:-1], axis=1)
            q = q[keep]
            encoded.append(q)
        if any(len(q) < 2 for q in encoded):
            return False
        numbers = [np.asarray(head, dtype=np.uint64)]
        for q in encoded:
            deltas = np.diff(np.vstack([np.asarray(last, dtype=np.int64)[None, :], q]), axis=0)
            numbers += [np.asarray([len(q)], dtype=np.uint64), zigzag(deltas.ravel())]
            last = (int(q[-1, 0]), int(q[-1, 1]))
        self.parts[layer].append(np.concatenate(numbers))
        self.last[layer] = last
        self.counts[layer] += 1
        return True

    def encode(self):
        out = bytearray(MAGIC)
        out += varints(zigzag(self.origin))
        for layer in range(1, 7):
            if not self.counts[layer]:
                continue
            body = varints([self.counts[layer]]) + varints(np.concatenate(self.parts[layer]))
            out += varints([layer, len(body)]) + body
        return bytes(out)


def simplify(points, metres, closed=False):
    """Douglas–Peucker in metres (lon scaled by the cosine of the latitude)."""
    a = np.asarray(points, dtype=np.float64)
    if len(a) <= 2:
        return a
    k = math.cos(math.radians(float(a[:, 1].mean())))
    scaled = np.column_stack([a[:, 0] * k, a[:, 1]])
    try:
        geometry = shapely.LinearRing(scaled) if closed else shapely.LineString(scaled)
        result = np.asarray(shapely.simplify(geometry, metres / METRES_PER_DEGREE, preserve_topology=False).coords)
    except (ValueError, shapely.errors.GEOSException):
        return np.zeros((0, 2))
    if not len(result):
        return result
    result[:, 0] /= k
    return result


class Details:
    """Reads the OSM extract once and sorts what is drawn into the cells."""

    def __init__(self, cells, zoom=CELL_ZOOM, margin=MARGIN):
        self.zoom = zoom
        self.margin = margin
        self.wanted = cells
        self.cells = {}
        self.skipped = 0

    def cell(self, x, y):
        if (x, y) not in self.cells:
            self.cells[(x, y)] = Cell(x, y, self.zoom)
        return self.cells[(x, y)]

    def candidates(self, a):
        west, south = a.min(axis=0)
        east, north = a.max(axis=0)
        xs = range(cell_x(west - self.margin, self.zoom), cell_x(east + self.margin, self.zoom) + 1)
        ys = range(cell_y(north + self.margin, self.zoom), cell_y(south - self.margin, self.zoom) + 1)
        return [(x, y) for y in ys for x in xs if (x, y) in self.wanted]

    def home(self, lon, lat):
        """The cell a point lies in, if it is one of those built."""
        cell = (cell_x(lon, self.zoom), cell_y(lat, self.zoom))
        return cell if cell in self.wanted else None

    def line(self, layer, head, points):
        """A line, cut into the cells it passes through (each a little beyond its edges)."""
        a = simplify(points, SIMPLIFY_METRES)
        if len(a) < 2:
            return
        cells = self.candidates(a)
        if len(cells) == 1:
            west, south, east, north = cell_box(*cells[0], self.zoom)
            lo, hi = a.min(axis=0), a.max(axis=0)
            if lo[0] >= west - self.margin and hi[0] <= east + self.margin and lo[1] >= south - self.margin and hi[1] <= north + self.margin:
                self.cell(*cells[0]).add(layer, head, [a])
                return
        geometry = shapely.LineString(a)
        for x, y in cells:
            west, south, east, north = cell_box(x, y, self.zoom)
            part = shapely.clip_by_rect(geometry, west - self.margin, south - self.margin, east + self.margin, north + self.margin)
            for piece in getattr(part, 'geoms', [part]):
                if piece.is_empty or piece.geom_type != 'LineString':
                    continue
                coords = np.asarray(piece.coords)
                if len(coords) >= 2:
                    self.cell(x, y).add(layer, head, [coords])

    def area(self, rings):
        """A lake or a wide river: whole in its cell, or cut into the cells it covers."""
        outer = simplify(rings[0], SIMPLIFY_METRES, closed=True)
        if len(outer) < 4:
            return
        holes = [h for h in (simplify(r, SIMPLIFY_METRES, closed=True) for r in rings[1:]) if len(h) >= 4]
        cells = self.candidates(outer)
        if not cells:
            return
        if len(cells) == 1:
            west, south, east, north = cell_box(*cells[0], self.zoom)
            lo, hi = outer.min(axis=0), outer.max(axis=0)
            if lo[0] >= west - self.margin and hi[0] <= east + self.margin and lo[1] >= south - self.margin and hi[1] <= north + self.margin:
                self.cell(*cells[0]).add(WATER_AREA, [1 + len(holes)], [outer[:-1]] + [h[:-1] for h in holes])
                return
        try:
            polygon = shapely.Polygon(outer, holes)
            if not polygon.is_valid:
                polygon = shapely.make_valid(polygon)
        except (ValueError, shapely.errors.GEOSException):
            self.skipped += 1
            return
        for x, y in cells:
            west, south, east, north = cell_box(x, y, self.zoom)
            try:
                part = shapely.clip_by_rect(polygon, west - self.margin, south - self.margin, east + self.margin, north + self.margin)
            except shapely.errors.GEOSException:
                self.skipped += 1
                continue
            for piece in getattr(part, 'geoms', [part]):
                if piece.is_empty or piece.geom_type != 'Polygon':
                    continue
                kept = [np.asarray(piece.exterior.coords)[:-1]] + [np.asarray(r.coords)[:-1] for r in piece.interiors]
                kept = [kept[0]] + [r for r in kept[1:] if len(r) >= 3]
                if len(kept[0]) >= 3:
                    self.cell(x, y).add(WATER_AREA, [len(kept)], kept)

    def building(self, tags, ring):
        a = simplify(ring, BUILDING_SIMPLIFY_METRES, closed=True)
        if len(a) < 4:
            return
        a = a[:-1]
        centre = a.mean(axis=0)
        cell = self.home(centre[0], centre[1])
        if not cell:
            return
        height = max(2.0, min(important_height(tags), 170.0))
        self.cell(*cell).add(BUILDING, [round(height * 10), building_kind(tags)], [a])

    def bridge(self, kind, width, points):
        a = simplify(points, SIMPLIFY_METRES)
        if len(a) < 2:
            return
        middle = a[len(a) // 2] if len(a) > 2 else a.mean(axis=0)
        cell = self.home(middle[0], middle[1])
        if cell:
            self.cell(*cell).add(BRIDGE, [kind, round(width * 10)], [a])


def width_of(tags, default, cap):
    """The tagged width if it is a sensible one, else the usual one for the kind (m)."""
    tagged = one.number(tags.get('width'))
    return min(tagged, cap) if tagged and tagged >= 0.5 else default


def underground(tags):
    return tags.get('tunnel') in one.UNDERGROUND or tags.get('location') == 'underground' or tags.get('layer', '0').startswith('-') or tags.get('covered') == 'yes'


def is_water_area(tags):
    return tags.get('natural') == 'water' or tags.get('waterway') == 'riverbank' or tags.get('landuse') in ('reservoir', 'basin')


def is_important(tags):
    building = tags.get('building')
    has_building = building is not None and building != 'no'
    if building in IMPORTANT:
        return True
    if has_building and (tags.get('amenity') == 'place_of_worship' or tags.get('historic') == 'castle' or tags.get('tourism') in HUTS):
        return True
    if tags.get('man_made') in ('tower', 'windmill', 'watermill'):
        return tags.get('tower:construction') not in MASTS and tags.get('tower:type') not in ('lighting',)
    return False


def important_height(tags):
    tagged = one.number(tags.get('height')) or one.number(tags.get('building:height'))
    if tagged or one.number(tags.get('building:levels')):
        return one.building_height(tags)
    building = tags.get('building', 'yes')
    if tags.get('man_made') == 'tower' or building == 'tower':
        return 22.0
    if tags.get('man_made') == 'windmill' or building == 'windmill':
        return 14.0
    if tags.get('historic') == 'castle' or building == 'castle':
        return 14.0
    if tags.get('tourism') in HUTS:
        return 8.0
    if building in ('mosque', 'synagogue', 'temple'):
        return 14.0
    if building == 'shrine':
        return 4.0
    return one.building_height(tags)


def building_kind(tags):
    if tags.get('tourism') in HUTS or tags.get('building') in ('hut', 'cabin'):
        return 2
    if tags.get('building') in ('church', 'chapel', 'cathedral') or tags.get('amenity') == 'place_of_worship':
        return 1
    return 0


def read_details(path, details):
    processor = osmium.FileProcessor(path).with_locations().with_areas()
    seen = 0
    for obj in processor:
        seen += 1
        if seen % 1_000_000 == 0:
            print(f'{seen // 1_000_000} M objects, {len(details.cells)} cells', file=sys.stderr)
        if obj.is_area():
            tags = obj.tags
            water = is_water_area(tags) and not underground(tags)
            building = not water and is_important(tags) and not underground(tags)
            if not (water or building):
                continue
            try:
                for outer in obj.outer_rings():
                    ring = [(n.lon, n.lat) for n in outer]
                    if water:
                        holes = [[(n.lon, n.lat) for n in inner] for inner in obj.inner_rings(outer)]
                        details.area([ring] + holes)
                    else:
                        details.building(tags, ring)
            except osmium.InvalidLocationError:
                details.skipped += 1
            continue
        if not obj.is_way():
            continue
        tags = obj.tags
        if underground(tags) or tags.get('area') == 'yes':
            continue
        waterway = tags.get('waterway')
        highway = tags.get('highway')
        railway = tags.get('railway')
        bridge = tags.get('bridge') in one.BRIDGES
        if not (waterway in ('river', 'canal', 'stream') or highway or railway in RAILWAYS):
            continue
        try:
            points = [(n.lon, n.lat) for n in obj.nodes]
        except osmium.InvalidLocationError:
            details.skipped += 1
            continue
        if len(points) < 2:
            continue
        if waterway in ('river', 'canal', 'stream'):
            width = width_of(tags, one.WATER_LINES[waterway], 60)
            details.line(WATER, [0 if waterway != 'stream' else 1, round(width * 10)], points)
        elif bridge and highway in one.ROADS:
            kind, width = one.ROADS[highway]
            details.bridge(kind, width_of(tags, width, 30), points)
        elif bridge and railway in RAILWAYS:
            details.bridge(4, RAILWAYS[railway], points)
        elif highway in MAIN_ROADS:
            details.line(ROAD, [0, round(width_of(tags, one.ROADS[highway][1], 30) * 10)], points)
        elif railway in RAILWAYS:
            details.line(RAIL, [round(RAILWAYS[railway] * 10)], points)
    return seen


def build_details(args):
    cells = terrain_cells(args.terrain)
    if args.within:
        # Only the cells near these areas are written again, so the OSM file must hold everything in them,
        # on both sides of a border (an extract cut by a box around the cells, not by a country's outline).
        cells = cells_within(cells, args.within, args.within_km)
        print(f'details: {len(cells)} cells within {args.within_km:g} km of {", ".join(args.within)}', file=sys.stderr)
    details = Details(cells)
    seen = read_details(args.osm, details)
    total = 0
    counts = {layer: 0 for layer in range(1, 7)}
    for (x, y), cell in sorted(details.cells.items()):
        data = gzip.compress(cell.encode(), 9, mtime=0)
        path = os.path.join(args.out, 'osm', 'base', str(CELL_ZOOM), str(x), f'{y}.det')
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'wb') as file:
            file.write(data)
        total += len(data)
        for layer, number in cell.counts.items():
            counts[layer] += number
    named = {LAYERS[layer - 1]: number for layer, number in counts.items()}
    print(f'details: {seen} objects read, {len(details.cells)} cells, {total / 2**20:.1f} MB, {named}, {details.skipped} left out', file=sys.stderr)


# ---------------------------------------------------------------- manifest


def cells_in(folder, suffix):
    cells = set()
    if not os.path.isdir(folder):
        return cells
    for x in os.listdir(folder):
        for name in os.listdir(os.path.join(folder, x)):
            if name.endswith(suffix):
                cells.add((int(x), int(name[: -len(suffix)])))
    return cells


def build_manifest(args):
    path = os.path.join(args.out, 'manifest.json')
    areas = []
    if os.path.exists(path):
        with open(path) as file:
            areas = json.load(file).get('areas', [])
    cover = cells_in(os.path.join(args.out, 'landcover', str(CELL_ZOOM)), '.webp')
    base = cells_in(os.path.join(args.out, 'osm', 'base', str(CELL_ZOOM)), '.det')
    manifest = {
        'format': FORMAT,
        'built': datetime.date.today().isoformat(),
        'landcover': {
            'url': 'landcover/{z}/{x}/{y}.webp',
            'zoom': CELL_ZOOM,
            'pixelZoom': PIXEL_ZOOM,
            'size': CELL_PIXELS,
            'cells': rows_of(cover),
            'source': 'ESA WorldCover 10 m 2021 v200',
            'classes': {str(k): v for k, v in one.WORLDCOVER_CLASSES.items()},
        },
        'details': [{**BASE, 'zoom': CELL_ZOOM, 'cells': rows_of(base), 'date': args.osm_date, 'source': args.osm_source}],
        'areas': areas,
        'attribution': one.ATTRIBUTION,
    }
    with open(path, 'w') as file:
        json.dump(manifest, file, ensure_ascii=False, indent=1)
    print(f'manifest: {len(cover)} land cover cells, {len(base)} detail cells, areas {[a["id"] for a in areas]}', file=sys.stderr)


def main():
    parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    steps = parser.add_subparsers(dest='step', required=True)
    cover = steps.add_parser('landcover')
    cover.add_argument('--terrain', required=True)
    cover.add_argument('--worldcover', nargs='+', required=True)
    cover.add_argument('--jobs', type=int, default=os.cpu_count() or 2)
    cover.add_argument('--skip-existing', action='store_true', help='keep cells that are already there')
    cover.add_argument('--out', required=True)
    details = steps.add_parser('details')
    details.add_argument('--terrain', required=True)
    details.add_argument('--osm', required=True)
    details.add_argument('--within', nargs='+', help='only the cells near the areas in these GeoJSON files')
    details.add_argument('--within-km', type=float, default=20.0)
    details.add_argument('--out', required=True)
    manifest = steps.add_parser('manifest')
    manifest.add_argument('--osm-date', required=True)
    manifest.add_argument('--osm-source', default='OpenStreetMap, Auszug Deutschland (download.openstreetmap.fr)')
    manifest.add_argument('--out', required=True)
    args = parser.parse_args()
    {'landcover': build_landcover, 'details': build_details, 'manifest': build_manifest}[args.step](args)


if __name__ == '__main__':
    main()
