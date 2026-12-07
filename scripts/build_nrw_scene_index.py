#!/usr/bin/env python3
"""Cache the first level of the two public NRW scene trees, without their geometry."""
from concurrent.futures import ThreadPoolExecutor
import gzip
import json
from pathlib import Path
from urllib.error import URLError
from urllib.request import urlopen

BASE = 'https://www.gis.nrw.de/geobasis'
SCENES = {'aerial': '3D_mesh', 'buildings': 'LOD2'}
OUT = Path(__file__).resolve().parents[1] / 'public/data/nrw/scene-roots.json'


def read(url):
    for attempt in range(3):
        try:
            with urlopen(url, timeout=20) as response:
                data = response.read()
            return json.loads(gzip.decompress(data) if data.startswith(b'\x1f\x8b') else data)
        except URLError:
            if attempt == 2:
                raise


def index(scene):
    layer = f'{BASE}/{scene}/SceneServer/layers/0'
    source = read(f'{layer}?f=json')
    assert source['spatialReference']['wkid'] == 25832
    size = source['nodePages']['nodesPerPage']
    root = source['nodePages'].get('rootIndex', 0)

    def page(number):
        return {node['index']: node for node in read(f'{layer}/nodepages/{number}?f=json')['nodes']}

    root_node = page(root // size)[root]
    children = root_node.get('children', [])
    page_ids = sorted({child // size for child in children})
    with ThreadPoolExecutor(6) as pool:
        pages = dict(zip(page_ids, pool.map(page, page_ids)))
    nodes = [pages[child // size][child] for child in children] or [root_node]
    return {
        'version': source['version'],
        'nodes': [
            {key: node[key] for key in ('index', 'obb', 'children', 'mesh') if key in node}
            for node in nodes
        ],
    }


if __name__ == '__main__':
    result = {key: index(scene) for key, scene in SCENES.items()}
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps(result, separators=(',', ':')) + '\n')
    print(f'{OUT.stat().st_size:,} bytes of scene index')
