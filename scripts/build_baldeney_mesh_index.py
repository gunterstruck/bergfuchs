#!/usr/bin/env python3
"""Index a small patch of Geobasis NRW's public I3S mesh. No geometry is downloaded."""
from concurrent.futures import ThreadPoolExecutor
import gzip
import json
from pathlib import Path
from urllib.request import urlopen

LAYER = 'https://www.gis.nrw.de/geobasis/3D_mesh/SceneServer/layers/0'
# Baldeneysee, 51.405° N, 7.03° E in EPSG:25832.
EAST, NORTH = 362_979, 5_696_705
RADIUS = 1_550
TARGET_HALF = 850
OUT = Path(__file__).resolve().parents[1] / 'public/data/demo/baldeney-mesh.json'


def read(suffix):
    with urlopen(f'{LAYER}{suffix}', timeout=20) as response:
        raw = response.read()
        return json.loads(gzip.decompress(raw) if raw.startswith(b'\x1f\x8b') else raw)


def load_page(page):
    return {entry['index']: entry for entry in read(f'/nodepages/{page}?f=json')['nodes']}


def overlaps(entry):
    box = entry['obb']
    x, y = box['center'][:2]
    # The published boxes around this area are axis-aligned. For any rotated box use its full radius.
    a, b = box['halfSize'][:2]
    if box['quaternion'] != [0, 0, 0, 1]:
        a = b = (a * a + b * b) ** 0.5
    return abs(EAST - x) <= RADIUS + a and abs(NORTH - y) <= RADIUS + b


def main():
    layer = read('?f=json')
    assert layer['spatialReference']['wkid'] == 25832
    settings = layer['nodePages']
    size = settings['nodesPerPage']
    wanted = [settings['rootIndex']]
    pages = {}
    selected = []
    with ThreadPoolExecutor(4) as pool:
        while wanted:
            missing = sorted({index // size for index in wanted} - pages.keys())
            pages.update(zip(missing, pool.map(load_page, missing)))
            following = []
            for index in wanted:
                entry = pages[index // size][index]
                if not overlaps(entry):
                    continue
                mesh, children = entry.get('mesh'), entry.get('children', [])
                if mesh and (max(entry['obb']['halfSize'][:2]) <= TARGET_HALF or not children):
                    assert mesh['geometry']['definition'] == 0
                    selected.append({
                        'origin': entry['obb']['center'],
                        'geometry': mesh['geometry']['resource'],
                        'texture': mesh['material']['resource'],
                        'vertices': mesh['geometry']['vertexCount'],
                    })
                else:
                    following.extend(children)
            wanted = following
    if not selected:
        raise RuntimeError('Kein Mesh für den Baldeneysee gefunden.')
    OUT.write_text(json.dumps({'version': layer['version'], 'tiles': selected}, separators=(',', ':')) + '\n')
    print(f'{len(selected)} Kacheln, {sum(t["vertices"] for t in selected):,} Punkte; {len(pages)} Metadatenseiten')


if __name__ == '__main__':
    main()
