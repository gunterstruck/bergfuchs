#!/usr/bin/env python3
"""Builds the example tour of the tour flight from OpenStreetMap data.

The round walk "Partnachklamm und Graseck" near Garmisch-Partenkirchen: from the ski stadium to the
pay booth of the gorge, through the gorge to the reservoir at its upper end, up to Graseck, down to
the Klammhaus and back to the stadium. The line is computed here, as the shortest way over OSM paths
and roads through these places; a way walked once costs half as much again the second time, so the
round takes another way back where one is about as short. Nothing is taken from another tour.

Input: an OSM extract (XML) of the area, for example from the OSM API (read once):
    https://api.openstreetmap.org/api/0.6/map?bbox=11.104,47.455,11.134,47.487
Output: public/data/demo/partnachklamm-osm.gpx (name and line only, no times, no metadata).

Data: © OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright). The line is
derived from OSM and stays under ODbL.

Run: python3 -I scripts/build_demo_tour.py area.osm public/data/demo/partnachklamm-osm.gpx
"""
import heapq
import math
import sys
import xml.etree.ElementTree as ET

NAME = 'Partnachklamm und Graseck'

# The places of the round, by OSM element, in walking order (back to the first at the end).
STOPS = [
    ('node', 3030449108, 'Skistadion (Information am Olympia-Skistadion)'),
    ('way', 123691066, 'Kassenhaus Partnachklamm'),
    ('node', 13338838662, 'Der Partnach-Stausee (Tafel am oberen Ende der Klamm)'),
    ('node', 4924980428, 'Das Graseck'),
    ('node', 3030449104, 'Klammhaus'),
]

WALKABLE = {
    'footway', 'path', 'track', 'steps', 'pedestrian', 'bridleway', 'cycleway', 'service',
    'residential', 'unclassified', 'living_street', 'tertiary', 'road',
}
# Paths are preferred to roads a little.
COST = {'service': 1.3, 'residential': 1.3, 'unclassified': 1.3, 'tertiary': 1.6, 'road': 1.3}
REUSE = 1.5
SNAP_LIMIT = 120  # metres from a place to the nearest walkable point


def metres(a, b):
    lat = math.radians((a[0] + b[0]) / 2)
    dy = (a[0] - b[0]) * 111_320
    dx = (a[1] - b[1]) * 111_320 * math.cos(lat)
    return math.hypot(dx, dy)


def tags(element):
    return {t.get('k'): t.get('v') for t in element.findall('tag')}


def walkable(t):
    if t.get('highway') not in WALKABLE:
        return False
    if t.get('foot') in ('no',) or (t.get('access') in ('private', 'no') and t.get('foot') not in ('yes', 'designated', 'permissive')):
        return False
    return True


def main(source, target):
    root = ET.parse(source).getroot()
    nodes = {int(n.get('id')): (float(n.get('lat')), float(n.get('lon'))) for n in root.iter('node')}
    ways = {int(w.get('id')): w for w in root.iter('way')}
    graph = {}
    for way in ways.values():
        t = tags(way)
        if not walkable(t):
            continue
        refs = [int(nd.get('ref')) for nd in way.findall('nd')]
        factor = COST.get(t['highway'], 1.0)
        for a, b in zip(refs, refs[1:]):
            if a in nodes and b in nodes:
                d = metres(nodes[a], nodes[b]) * factor
                graph.setdefault(a, []).append((b, d))
                graph.setdefault(b, []).append((a, d))

    def place(kind, ident):
        if kind == 'node':
            return nodes[ident]
        refs = [int(nd.get('ref')) for nd in ways[ident].findall('nd') if int(nd.get('ref')) in nodes]
        return (sum(nodes[r][0] for r in refs) / len(refs), sum(nodes[r][1] for r in refs) / len(refs))

    def snap(point):
        best = min(graph, key=lambda n: metres(nodes[n], point))
        distance = metres(nodes[best], point)
        if distance > SNAP_LIMIT:
            raise SystemExit(f'Kein Weg näher als {SNAP_LIMIT} m an {point}')
        return best, distance

    used = set()

    def route(start, goal):
        queue = [(0.0, start)]
        best = {start: 0.0}
        previous = {}
        while queue:
            cost, node = heapq.heappop(queue)
            if node == goal:
                break
            if cost > best[node]:
                continue
            for other, d in graph[node]:
                step = d * (REUSE if (min(node, other), max(node, other)) in used else 1.0)
                if cost + step < best.get(other, math.inf):
                    best[other] = cost + step
                    previous[other] = node
                    heapq.heappush(queue, (cost + step, other))
        if goal not in previous and goal != start:
            raise SystemExit(f'Kein Weg von {start} nach {goal}')
        path = [goal]
        while path[-1] != start:
            path.append(previous[path[-1]])
        path.reverse()
        for a, b in zip(path, path[1:]):
            used.add((min(a, b), max(a, b)))
        return path

    snapped = []
    for kind, ident, label in STOPS:
        node, distance = snap(place(kind, ident))
        snapped.append(node)
        print(f'{label}: Wegpunkt {node}, {distance:.0f} m entfernt')
    line = [snapped[0]]
    for a, b in zip(snapped, snapped[1:] + snapped[:1]):
        leg = route(a, b)
        print(f'  Abschnitt {len(leg)} Punkte, {sum(metres(nodes[p], nodes[q]) for p, q in zip(leg, leg[1:])) / 1000:.2f} km')
        line.extend(leg[1:])
    length = sum(metres(nodes[a], nodes[b]) for a, b in zip(line, line[1:]))
    print(f'Runde: {len(line)} Punkte, {length / 1000:.2f} km')

    points = '\n'.join(f'<trkpt lat="{nodes[n][0]:.6f}" lon="{nodes[n][1]:.6f}"></trkpt>' for n in line)
    with open(target, 'w', encoding='utf-8') as out:
        out.write(
            '<?xml version="1.0" encoding="UTF-8"?>\n'
            '<!-- Weg aus OpenStreetMap-Daten berechnet (scripts/build_demo_tour.py). '
            '© OpenStreetMap-Mitwirkende, ODbL 1.0, https://www.openstreetmap.org/copyright -->\n'
            '<gpx version="1.1" creator="BergFuchs" xmlns="http://www.topografix.com/GPX/1/1">\n'
            f' <trk><name>{NAME}</name><trkseg>\n{points}\n </trkseg></trk>\n</gpx>\n'
        )


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
