#!/usr/bin/env python3
"""Builds the landscape layers of the tour flight: land cover, water, ways, bridges and buildings.

Two kinds of data, both read once here and served from the app's own origin (no third party sees
where a tour lies):

1. Land cover from ESA WorldCover 2021 (10 m, CC BY 4.0): one class per pixel (forest, shrubs,
   grass, fields, built-up, bare rock, snow and ice, water, wetland, moss). Written as Web Mercator
   tiles of class codes, 256 x 256, 8-bit grey PNG: `landcover/{z}/{x}/{y}.png`.
2. Details from OpenStreetMap (ODbL 1.0) for one area: rivers and streams, lakes, roads and paths,
   railways, bridges and buildings with a height. Written as `osm/{area}.json`. Only geometry and
   the few tags needed for drawing; no names of mappers, no times, no ids.

Inputs:
- WorldCover map tiles (GeoTIFF, 3 x 3 degrees), e.g. ESA_WorldCover_10m_2021_v200_N45E009_Map.tif
  from https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ (read once).
- OSM map data (XML) of the area, e.g. from the OSM API in a few cells (read once):
  https://api.openstreetmap.org/api/0.6/map?bbox=west,south,east,north

Run:
    python3 -I scripts/build_landscape.py --worldcover N45E009.tif --osm cell_*.osm \\
        --area partnachklamm --osm-bbox 11.079,47.438,11.159,47.505 \\
        --cover-bbox 10.96,47.36,11.28,47.58 --out public/data/landscape

The output stays under the licences of its sources: land cover CC BY 4.0 (ESA WorldCover),
details ODbL 1.0 (© OpenStreetMap contributors). See public/data/README.md.
"""
import argparse
import datetime
import io
import json
import math
import os
import struct
import sys
import xml.etree.ElementTree as ET
import zlib

import numpy as np
from PIL import Image

FORMAT = 'bergfuchs-landscape-v1'
COVER_ZOOM = 13
TILE = 256
WORLDCOVER_CLASSES = {
    10: 'Wald', 20: 'Gebüsch', 30: 'Grasland', 40: 'Acker', 50: 'bebaut', 60: 'kahl oder spärlich bewachsen',
    70: 'Schnee und Eis', 80: 'Wasser', 90: 'Feuchtgebiet', 95: 'Mangroven', 100: 'Moose und Flechten',
}
ATTRIBUTION = [
    'Landbedeckung: © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium (CC BY 4.0)',
    'Gewässer, Wege, Brücken und Gebäude: © OpenStreetMap-Mitwirkende (ODbL 1.0)',
]

# ---------------------------------------------------------------- WorldCover (GeoTIFF, own reader)


class GeoTiff:
    """A tiled, Deflate-compressed, 8-bit GeoTIFF in degrees (as WorldCover writes it). Reads tiles on demand."""

    def __init__(self, path):
        self.file = open(path, 'rb')
        head = self.file.read(8)
        if head[:4] not in (b'II*\x00', b'MM\x00*'):
            raise ValueError(f'{path}: no classic TIFF')
        self.order = '<' if head[:2] == b'II' else '>'
        tags = self._ifd(struct.unpack(self.order + 'I', head[4:8])[0])
        if tags[259][0] not in (8, 32946) or tags[258][0] != 8 or tags.get(317, [1])[0] != 1:
            raise ValueError(f'{path}: expected 8-bit Deflate without predictor')
        self.width, self.height = tags[256][0], tags[257][0]
        self.tile_w, self.tile_h = tags[322][0], tags[323][0]
        self.offsets, self.counts = tags[324], tags[325]
        scale, tie = tags[33550], tags[33922]
        self.dx, self.dy = scale[0], scale[1]
        self.west, self.north = tie[3] - tie[0] * self.dx, tie[4] + tie[1] * self.dy
        self.across = math.ceil(self.width / self.tile_w)
        self.cache = {}

    def _ifd(self, offset):
        sizes = {1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 11: 4, 12: 8, 16: 8}
        formats = {1: 'B', 3: 'H', 4: 'I', 12: 'd', 16: 'Q'}
        self.file.seek(offset)
        count = struct.unpack(self.order + 'H', self.file.read(2))[0]
        tags = {}
        for _ in range(count):
            tag, kind, n = struct.unpack(self.order + 'HHI', self.file.read(8))
            raw = self.file.read(4)
            size = sizes.get(kind, 1) * n
            if kind not in formats:
                continue
            if size > 4:
                back = self.file.tell()
                self.file.seek(struct.unpack(self.order + 'I', raw)[0])
                raw = self.file.read(size)
                self.file.seek(back)
            tags[tag] = list(struct.unpack(self.order + formats[kind] * n, raw[:size]))
        return tags

    def tile(self, index):
        if index not in self.cache:
            self.file.seek(self.offsets[index])
            data = zlib.decompress(self.file.read(self.counts[index]))
            self.cache[index] = np.frombuffer(data, dtype=np.uint8).reshape(self.tile_h, self.tile_w)
        return self.cache[index]

    def covers(self, lon, lat):
        return self.west <= lon < self.west + self.width * self.dx and self.north - self.height * self.dy < lat <= self.north

    def sample(self, lons, lats):
        """Class codes at the points (nearest pixel); 0 outside this file."""
        cols = np.floor((lons - self.west) / self.dx).astype(np.int64)
        rows = np.floor((self.north - lats) / self.dy).astype(np.int64)
        out = np.zeros(lons.shape, dtype=np.uint8)
        inside = (cols >= 0) & (cols < self.width) & (rows >= 0) & (rows < self.height)
        tiles = (rows // self.tile_h) * self.across + cols // self.tile_w
        for index in np.unique(tiles[inside]):
            mask = inside & (tiles == index)
            out[mask] = self.tile(int(index))[rows[mask] % self.tile_h, cols[mask] % self.tile_w]
        return out


def tile_range(bbox, zoom):
    west, south, east, north = bbox
    n = 2 ** zoom

    def x(lon):
        return int((lon + 180) / 360 * n)

    def y(lat):
        return int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)

    return range(x(west), x(east) + 1), range(y(north), y(south) + 1)


def build_landcover(sources, bbox, out):
    """Class tiles at COVER_ZOOM over `bbox`; returns the tile list and counts per class."""
    n = 2 ** COVER_ZOOM
    xs, ys = tile_range(bbox, COVER_ZOOM)
    centre = (np.arange(TILE) + 0.5) / TILE
    tiles = []
    counts = {}
    for x in xs:
        for y in ys:
            lons = np.broadcast_to(((x + centre) / n * 360 - 180)[None, :], (TILE, TILE))
            lats = np.broadcast_to(np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * (y + centre) / n))))[:, None], (TILE, TILE))
            classes = np.zeros((TILE, TILE), dtype=np.uint8)
            for source in sources:
                found = source.sample(lons, lats)
                classes = np.where(classes == 0, found, classes)
            if not classes.any():
                continue
            for code, number in zip(*np.unique(classes, return_counts=True)):
                counts[int(code)] = counts.get(int(code), 0) + int(number)
            path = os.path.join(out, 'landcover', str(COVER_ZOOM), str(x), f'{y}.png')
            os.makedirs(os.path.dirname(path), exist_ok=True)
            buffer = io.BytesIO()
            Image.fromarray(classes, 'L').save(buffer, format='PNG', optimize=True)
            with open(path, 'wb') as file:
                file.write(buffer.getvalue())
            tiles.append([x, y])
    return tiles, counts


# ---------------------------------------------------------------- OpenStreetMap


def read_osm(paths):
    """Nodes (id -> (lon, lat)), ways (id -> (node ids, tags)) and multipolygon relations of several extracts."""
    nodes, ways, relations = {}, {}, {}
    for path in paths:
        for _, element in ET.iterparse(path):
            if element.tag == 'node':
                nodes[element.get('id')] = (float(element.get('lon')), float(element.get('lat')))
            elif element.tag == 'way':
                ways[element.get('id')] = ([nd.get('ref') for nd in element.findall('nd')], {t.get('k'): t.get('v') for t in element.findall('tag')})
            elif element.tag == 'relation':
                tags = {t.get('k'): t.get('v') for t in element.findall('tag')}
                if tags.get('type') == 'multipolygon':
                    members = [(m.get('ref'), m.get('role')) for m in element.findall('member') if m.get('type') == 'way']
                    relations[element.get('id')] = (members, tags)
            else:
                continue
            element.clear()
    return nodes, ways, relations


def number(text):
    try:
        value = float(str(text).replace(',', '.').split()[0].rstrip('m'))
        return value if math.isfinite(value) else None
    except (ValueError, IndexError):
        return None


WATER_LINES = {'river': 10, 'canal': 6, 'stream': 2.5, 'brook': 2, 'ditch': 1.2, 'drain': 1.2}
ROADS = {
    'motorway': (0, 12), 'trunk': (0, 10), 'primary': (0, 8), 'secondary': (0, 7), 'tertiary': (0, 6.5),
    'motorway_link': (0, 6), 'trunk_link': (0, 6), 'primary_link': (0, 6), 'secondary_link': (0, 5.5),
    'unclassified': (1, 5), 'residential': (1, 5), 'living_street': (1, 4.5), 'pedestrian': (1, 4),
    'service': (1, 3.5), 'track': (2, 3), 'path': (3, 1.5), 'footway': (3, 1.5), 'bridleway': (3, 1.5),
    'cycleway': (3, 2), 'steps': (3, 1.5),
}
RAILWAYS = {'rail': 5, 'narrow_gauge': 4, 'light_rail': 4, 'funicular': 3, 'tram': 3}
BRIDGES = {'yes', 'viaduct', 'boardwalk', 'covered', 'cantilever', 'movable', 'trestle', 'aqueduct', 'suspension'}
UNDERGROUND = {'yes', 'culvert', 'building_passage', 'covered'}
# Building kinds for the colours: 0 house, 1 church, 2 wooden hut or barn, 3 industry and trade.
CHURCHES = {'church', 'chapel', 'cathedral', 'religious'}
WOODEN = {'shed', 'hut', 'cabin', 'barn', 'farm_auxiliary', 'stable', 'cowshed', 'sty', 'garage', 'garages', 'carport', 'roof', 'boathouse'}
TRADE = {'industrial', 'warehouse', 'commercial', 'retail', 'supermarket', 'service', 'transportation', 'train_station', 'parking', 'hangar'}
LOW = {'shed', 'hut', 'garage', 'garages', 'carport', 'roof', 'cabin', 'kiosk', 'service', 'boathouse', 'sty'}
TALL = {'apartments', 'hotel', 'dormitory', 'hospital', 'school', 'university', 'public', 'civic', 'office'}


def building_height(tags):
    kind = tags.get('building', 'yes')
    height = number(tags.get('height')) or number(tags.get('building:height'))
    if height:
        return max(2.0, min(height, 120.0))
    levels = number(tags.get('building:levels'))
    if levels:
        roof = number(tags.get('roof:levels')) or 0
        return min(3.0 * levels + 2.5 * roof + 2.0, 120.0)
    if kind == 'cathedral':
        return 25.0
    if kind == 'church':
        return 16.0
    if kind == 'chapel':
        return 8.0
    if kind in LOW:
        return 3.5
    if kind in {'barn', 'farm_auxiliary', 'stable', 'cowshed'}:
        return 7.0
    if kind in TRADE:
        return 8.0
    if kind in TALL:
        return 12.0
    return 8.5


def building_kind(tags):
    kind = tags.get('building', 'yes')
    if kind in CHURCHES or tags.get('amenity') == 'place_of_worship':
        return 1
    if kind in WOODEN:
        return 2
    if kind in TRADE:
        return 3
    return 0


def join_rings(segments):
    """Closed rings from way pieces (lists of node ids), joined end to end; open leftovers are dropped."""
    rings = []
    pieces = [list(s) for s in segments if len(s) >= 2]
    while pieces:
        ring = pieces.pop()
        changed = True
        while ring[0] != ring[-1] and changed:
            changed = False
            for i, piece in enumerate(pieces):
                if piece[0] == ring[-1]:
                    ring += piece[1:]
                elif piece[-1] == ring[-1]:
                    ring += piece[-2::-1]
                elif piece[-1] == ring[0]:
                    ring = piece[:-1] + ring
                elif piece[0] == ring[0]:
                    ring = piece[:0:-1] + ring
                else:
                    continue
                pieces.pop(i)
                changed = True
                break
        if ring[0] == ring[-1] and len(ring) >= 4:
            rings.append(ring)
    return rings


class Encoder:
    """Coordinates as whole millionths of a degree relative to the area's south-west corner, then differences."""

    def __init__(self, origin):
        self.lon0, self.lat0 = origin

    def line(self, points):
        out = []
        last = (0, 0)
        for lon, lat in points:
            x = round((lon - self.lon0) * 1e6)
            y = round((lat - self.lat0) * 1e6)
            if out and (x, y) == last:
                continue
            out += [x - last[0], y - last[1]]
            last = (x, y)
        return out


def clip_line(points, box):
    """The runs of a line with at least one end of each segment inside `box` (lon/lat)."""
    west, south, east, north = box

    def inside(p):
        return west <= p[0] <= east and south <= p[1] <= north

    runs, run = [], []
    for i, point in enumerate(points):
        keep = inside(point) or (i > 0 and inside(points[i - 1])) or (i + 1 < len(points) and inside(points[i + 1]))
        if keep:
            run.append(point)
        elif run:
            runs.append(run)
            run = []
    if run:
        runs.append(run)
    return [r for r in runs if len(r) >= 2]


def build_details(paths, bbox):
    nodes, ways, relations = read_osm(paths)
    margin = 0.004
    box = (bbox[0] - margin, bbox[1] - margin, bbox[2] + margin, bbox[3] + margin)
    encoder = Encoder((bbox[0], bbox[1]))
    out = {'water': [], 'waterAreas': [], 'roads': [], 'rail': [], 'bridges': [], 'buildings': []}

    def coords(ids):
        return [nodes[i] for i in ids if i in nodes]

    def centre_inside(points):
        lon = sum(p[0] for p in points) / len(points)
        lat = sum(p[1] for p in points) / len(points)
        return bbox[0] <= lon <= bbox[2] and bbox[1] <= lat <= bbox[3]

    in_relations = set()
    for members, tags in relations.values():
        water = tags.get('natural') == 'water' or tags.get('waterway') == 'riverbank' or tags.get('landuse') in ('reservoir', 'basin')
        building = 'building' in tags and tags['building'] != 'no'
        if not (water or building):
            continue
        outer = join_rings([ways[ref][0] for ref, role in members if ref in ways and role in ('outer', '')])
        inner = join_rings([ways[ref][0] for ref, role in members if ref in ways and role == 'inner'])
        for ref, _ in members:
            in_relations.add(ref)
        for ring in outer:
            points = coords(ring)
            if len(points) < 4 or not centre_inside(points):
                continue
            if water:
                out['waterAreas'].append([encoder.line(points)] + [encoder.line(coords(r)) for r in inner])
            else:
                out['buildings'].append([round(building_height(tags), 1), building_kind(tags), encoder.line(points)])

    for way_id, (ids, tags) in ways.items():
        points = coords(ids)
        if len(points) < 2:
            continue
        closed = ids[0] == ids[-1] and len(ids) >= 4
        underground = tags.get('tunnel') in UNDERGROUND or tags.get('location') == 'underground' or tags.get('layer', '0').startswith('-')
        if 'building' in tags and tags['building'] != 'no' and closed and way_id not in in_relations:
            if centre_inside(points) and not underground:
                out['buildings'].append([round(building_height(tags), 1), building_kind(tags), encoder.line(points)])
            continue
        if closed and (tags.get('natural') == 'water' or tags.get('waterway') == 'riverbank' or tags.get('landuse') in ('reservoir', 'basin')) and way_id not in in_relations:
            if centre_inside(points):
                out['waterAreas'].append([encoder.line(points)])
            continue
        if underground or tags.get('area') == 'yes':
            continue
        bridge = tags.get('bridge') in BRIDGES
        if tags.get('waterway') in WATER_LINES:
            width = number(tags.get('width')) or WATER_LINES[tags['waterway']]
            kind = 0 if tags['waterway'] in ('river', 'canal') else 1
            for run in clip_line(points, box):
                out['water'].append([kind, round(min(width, 60), 1), encoder.line(run)])
            continue
        highway = tags.get('highway')
        railway = tags.get('railway')
        if highway in ROADS:
            kind, width = ROADS[highway]
            width = number(tags.get('width')) or width
            target = 'bridges' if bridge else 'roads'
            for run in clip_line(points, box):
                out[target].append([kind, round(min(width, 30), 1), encoder.line(run)])
        elif railway in RAILWAYS:
            width = RAILWAYS[railway]
            for run in clip_line(points, box):
                if bridge:
                    out['bridges'].append([4, width, encoder.line(run)])
                else:
                    out['rail'].append([width, encoder.line(run)])
    return out


# ---------------------------------------------------------------- main


def parse_bbox(text):
    values = [float(v) for v in text.split(',')]
    if len(values) != 4 or not (values[0] < values[2] and values[1] < values[3]):
        raise argparse.ArgumentTypeError('bbox: west,south,east,north')
    return values


def main():
    parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    parser.add_argument('--worldcover', nargs='+', required=True)
    parser.add_argument('--osm', nargs='+', required=True)
    parser.add_argument('--area', required=True)
    parser.add_argument('--area-name', default='')
    parser.add_argument('--osm-bbox', type=parse_bbox, required=True)
    parser.add_argument('--cover-bbox', type=parse_bbox, required=True)
    parser.add_argument('--osm-date', default=datetime.date.today().isoformat())
    parser.add_argument('--out', required=True)
    args = parser.parse_args()

    sources = [GeoTiff(path) for path in args.worldcover]
    tiles, counts = build_landcover(sources, args.cover_bbox, args.out)
    details = build_details(args.osm, args.osm_bbox)
    os.makedirs(os.path.join(args.out, 'osm'), exist_ok=True)
    features = {'format': FORMAT, 'origin': args.osm_bbox[:2], 'scale': 1e-6, 'bbox': args.osm_bbox, 'date': args.osm_date, **details}
    with open(os.path.join(args.out, 'osm', f'{args.area}.json'), 'w') as file:
        json.dump(features, file, separators=(',', ':'))
    manifest = {
        'format': FORMAT,
        'built': datetime.date.today().isoformat(),
        'landcover': {
            'zoom': COVER_ZOOM,
            'url': 'landcover/{z}/{x}/{y}.png',
            'bbox': args.cover_bbox,
            'tiles': sorted(tiles),
            'source': 'ESA WorldCover 10 m 2021 v200',
            'classes': {str(k): v for k, v in WORLDCOVER_CLASSES.items()},
        },
        'areas': [{'id': args.area, 'name': args.area_name or args.area, 'bbox': args.osm_bbox, 'features': f'osm/{args.area}.json', 'date': args.osm_date}],
        'attribution': ATTRIBUTION,
    }
    with open(os.path.join(args.out, 'manifest.json'), 'w') as file:
        json.dump(manifest, file, ensure_ascii=False, indent=1)
    summary = {k: len(v) for k, v in details.items()}
    print(f'landcover: {len(tiles)} tiles, classes {dict(sorted(counts.items()))}', file=sys.stderr)
    print(f'details: {summary}', file=sys.stderr)


if __name__ == '__main__':
    main()
