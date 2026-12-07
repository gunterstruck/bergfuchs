#!/usr/bin/env python3
"""Pack the CityGML façades and roofs for the Baldeneysee aerial view. Requires Shapely 2.1."""
from array import array
from concurrent.futures import ThreadPoolExecutor
import gzip
from pathlib import Path
import struct
import sys
from urllib.request import urlopen
import xml.etree.ElementTree as ET

from shapely import constrained_delaunay_triangles, Polygon

from build_baldeney_mesh_index import EAST, NORTH, RADIUS

SOURCE = 'https://www.opengeodata.nrw.de/produkte/geobasis/3dg/lod2_gml/lod2_gml/'
OUT = Path(__file__).resolve().parents[1] / 'public/data/demo/baldeney-buildings.bin'
NS = {'gml': 'http://www.opengis.net/gml', 'bldg': 'http://www.opengis.net/citygml/building/1.0'}


def rings(polygon):
    for boundary in polygon:
        positions = boundary.find('gml:LinearRing/gml:posList', NS)
        if positions is not None:
            values = list(map(float, positions.text.split()))
            yield list(zip(values[::3], values[1::3], values[2::3]))


def triangles(polygon):
    contours = list(rings(polygon))
    if not contours or len(contours[0]) < 4:
        return
    shell = contours[0]
    # Project onto the coordinate plane with the largest signed area, including vertical walls.
    planes = ((0, 1), (1, 2), (2, 0))
    origin = shell[0]
    areas = [
        sum((p[i] - origin[i]) * (q[j] - origin[j]) - (q[i] - origin[i]) * (p[j] - origin[j])
            for p, q in zip(shell, shell[1:]))
        for i, j in planes
    ]
    axis = max(range(3), key=lambda k: abs(areas[k]))
    if abs(areas[axis]) < 1e-6:
        return
    i, j = planes[axis]
    projected = [[(point[i], point[j]) for point in ring] for ring in contours]
    shape = Polygon(projected[0], projected[1:])
    if not shape.is_valid:
        return
    vertices = {xy: xyz for ring, flat in zip(contours, projected) for xyz, xy in zip(ring, flat)}
    for triangle in constrained_delaunay_triangles(shape).geoms:
        coords = list(triangle.exterior.coords)[:3]
        if triangle.exterior.is_ccw != (areas[axis] > 0):
            coords.reverse()
        yield from (vertices[xy] for xy in coords)


def load_tile(tile, cache):
    x, y = tile
    name = f'LoD2_32_{x}_{y}_1_NW.gml'
    path = cache / name if cache else None
    if path and path.exists():
        return ET.parse(path).getroot()
    with urlopen(SOURCE + name, timeout=60) as response:
        if not path:
            return ET.parse(response).getroot()
        path.write_bytes(response.read())
    return ET.parse(path).getroot()


def main(cache):
    roofs, walls = array('h'), array('h')
    seen = set()
    buildings = 0
    tiles = [
        (x, y)
        for x in range((EAST - RADIUS) // 1_000, (EAST + RADIUS) // 1_000 + 1)
        for y in range((NORTH - RADIUS) // 1_000, (NORTH + RADIUS) // 1_000 + 1)
    ]
    with ThreadPoolExecutor(4) as pool:
        for root in pool.map(lambda tile: load_tile(tile, cache), tiles):
            for building in root.findall('.//bldg:Building', NS):
                building_id = building.attrib[f'{{{NS["gml"]}}}id']
                if building_id in seen:
                    continue
                seen.add(building_id)
                surfaces = list(building.findall('.//bldg:RoofSurface//gml:Polygon', NS))
                if not surfaces:
                    continue
                points = [p for polygon in surfaces for ring in rings(polygon) for p in ring]
                if not points or not any(abs(x - EAST) <= RADIUS and abs(y - NORTH) <= RADIUS for x, y, _ in points):
                    continue
                before = len(roofs) + len(walls)
                for target, polygons in (
                    (roofs, surfaces),
                    (walls, building.findall('.//bldg:WallSurface//gml:Polygon', NS)),
                ):
                    for polygon in polygons:
                        for x, y, z in triangles(polygon):
                            target.extend((round((x - EAST) * 10), round((y - NORTH) * 10), round(z * 10)))
                buildings += len(roofs) + len(walls) > before
    if not buildings:
        raise RuntimeError('No LoD2 buildings found in the Baldeneysee patch.')
    # BLD1 header, UTM origin (m), building count, roof vertex count, then roof and wall XYZ (dm).
    if sys.byteorder != 'little':
        roofs.byteswap()
        walls.byteswap()
    header = struct.pack('<4siiII', b'BLD1', EAST, NORTH, buildings, len(roofs) // 3)
    OUT.write_bytes(gzip.compress(header + roofs.tobytes() + walls.tobytes(), mtime=0))
    print(f'{buildings:,} buildings, {(len(roofs) + len(walls)) // 9:,} triangles, {OUT.stat().st_size:,} bytes')


if __name__ == '__main__':
    cache_dir = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    if cache_dir:
        cache_dir.mkdir(parents=True, exist_ok=True)
    main(cache_dir)
