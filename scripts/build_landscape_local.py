#!/usr/bin/env python3
"""Build optional roads and buildings of the tour-flight pilots from a regional OSM PBF."""
import argparse
import gzip
import json
from pathlib import Path

import osmium

from build_landscape_de import (
    BUILDING, ROAD, Details, cell_box, cell_x, cell_y, is_important, one, rows_of, underground, width_of,
)

ZOOM = 13


def pilot_cells(boxes):
    result = set()
    for west, south, east, north in boxes:
        for x in range(cell_x(west, ZOOM), cell_x(east, ZOOM) + 1):
            for y in range(cell_y(north, ZOOM), cell_y(south, ZOOM) + 1):
                result.add((x, y))
    return result


def collect(source, details):
    bounds = [cell_box(x, y, ZOOM) for x, y in details.wanted]
    west, south = min(b[0] for b in bounds), min(b[1] for b in bounds)
    east, north = max(b[2] for b in bounds), max(b[3] for b in bounds)
    # The source supplies nodes and multipolygons. Only selected geometry reaches the output.
    processor = osmium.FileProcessor(str(source)).with_locations().with_areas()
    processor.with_filter(osmium.filter.EntityFilter(osmium.osm.WAY | osmium.osm.AREA))
    processor.with_filter(osmium.filter.KeyFilter('highway', 'building'))
    for obj in processor:
        tags = obj.tags
        if underground(tags):
            continue
        try:
            if obj.is_area():
                if tags.get('building') in (None, 'no') or is_important(tags):
                    continue
                for outer in obj.outer_rings():
                    first = outer[0]
                    if west <= first.lon <= east and south <= first.lat <= north:
                        details.building(tags, [(n.lon, n.lat) for n in outer])
            else:
                road = one.ROADS.get(tags.get('highway'))
                if not road or not road[0] or tags.get('area') == 'yes' or tags.get('bridge') in one.BRIDGES:
                    continue
                points = [(n.lon, n.lat) for n in obj.nodes]
                if len(points) < 2:
                    continue
                xs, ys = zip(*points)
                if max(xs) < west or min(xs) > east or max(ys) < south or min(ys) > north:
                    continue
                kind, width = road
                details.line(ROAD, [kind, round(width_of(tags, width, 30) * 10)], points)
        except osmium.InvalidLocationError:
            details.skipped += 1


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--osm', type=Path, required=True)
    parser.add_argument('--bbox', type=float, nargs=4, action='append', required=True, metavar=('WEST', 'SOUTH', 'EAST', 'NORTH'))
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--source', required=True)
    args = parser.parse_args()
    for west, south, east, north in args.bbox:
        if not (-180 <= west < east <= 180 and -85 <= south < north <= 85):
            parser.error('Ungültiger Ausschnitt')
    wanted = pilot_cells(args.bbox)
    with osmium.io.Reader(str(args.osm)) as reader:
        date = reader.header().get('osmosis_replication_timestamp')
    details = Details(wanted, zoom=ZOOM, margin=0)
    collect(args.osm, details)
    if not details.cells:
        parser.error('Keine Geometrien in den ausgewählten Ausschnitten gefunden')
    total = 0
    roads = 0
    buildings = 0
    for x, y in sorted(wanted):
        cell = details.cell(x, y)
        data = gzip.compress(cell.encode(), 9, mtime=0)
        path = args.out / str(ZOOM) / str(x) / f'{y}.det'
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        total += len(data)
        roads += cell.counts[ROAD]
        buildings += cell.counts[BUILDING]
    manifest = {
        'format': 'bergfuchs-local-details-v1',
        'zoom': ZOOM,
        'cells': rows_of(wanted),
        'date': date,
        'source': args.source,
        'attribution': '© OpenStreetMap-Mitwirkende (ODbL 1.0)',
    }
    (args.out / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'{len(wanted)} Kacheln · {total:,} Bytes · {roads:,} Wege · {buildings:,} Gebäude · {details.skipped} ungültige Objekte')


if __name__ == '__main__':
    main()
