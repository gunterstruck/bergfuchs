#!/usr/bin/env python3
"""Build the star data for the BergFuchs sky: bright stars, star names, constellation lines.

Sources (downloaded once by hand, read here from --src; nothing is fetched at run time):
  * HYG star database v4.4 (hyg_v44.csv.gz), David Nash / astronexus,
    https://codeberg.org/astronexus/hyg, licence CC BY-SA 4.0. The star list built here
    is an adaptation and stays under CC BY-SA 4.0 (see public/lizenz.html).
  * d3-celestial (constellations.lines.json, constellations.json), (c) 2015 Olaf Frohn,
    https://github.com/ofrohn/d3-celestial, BSD 3-Clause licence. The lines follow the
    constellation charts of the IAU and Sky & Telescope; the German names come from there.

Kept:
  * stars down to magnitude 5.0 north of declination -45 deg (from Germany the southern
    sky below about -43 deg never rises), positions J2000 in degrees
  * names (German spelling) for the brightest stars and a few well-known fainter ones
  * constellation lines of every constellation with a part north of -45 deg
  * three asterisms drawn by BergFuchs itself: Großer Wagen, Sommerdreieck, Wintersechseck

Output: public/data/sky.json

Usage:
  python3 scripts/build_stars.py --src /path/to/downloads
"""
import argparse
import csv
import gzip
import io
import json
import math
import os

MAG_LIMIT = 5.0
DEC_LIMIT = -45.0

# German spellings of names that differ from the IAU form in HYG.
GERMAN = {
    'Vega': 'Wega', 'Altair': 'Atair', 'Betelgeuse': 'Beteigeuze', 'Arcturus': 'Arktur',
    'Capella': 'Kapella', 'Procyon': 'Prokyon', 'Castor': 'Kastor', 'Polaris': 'Polarstern', 'Phecda': 'Phekda',
}
# Named although fainter than NAME_MAG: the pole star, the stars of the Großer Wagen and a few more.
NAME_MAG = 2.1
ALSO_NAMED = {'Polaris', 'Mizar', 'Alcor', 'Merak', 'Megrez', 'Phecda', 'Algol', 'Albireo', 'Thuban', 'Vindemiatrix', 'Denebola', 'Pleione', 'Alcyone', 'Mira'}

# Asterisms as chains of Hipparcos numbers (the line is drawn through them in order).
ASTERISMS = [
    {'name': 'Großer Wagen', 'chains': [[54061, 53910, 58001, 59774, 54061], [59774, 62956, 65378, 67301]], 'lines': False},
    {'name': 'Sommerdreieck', 'chains': [[91262, 102098, 97649, 91262]], 'lines': True},
    {'name': 'Wintersechseck', 'chains': [[32349, 37279, 37826, 24608, 21421, 24436, 32349]], 'lines': True},
]


def r(value, digits=3):
    return round(value, digits)


def load_stars(path):
    with gzip.open(path, 'rt', encoding='utf-8') as handle:
        rows = list(csv.DictReader(handle))
    stars = []
    for row in rows:
        if row['id'] == '0' or not row['mag']:
            continue
        mag = float(row['mag'])
        dec = float(row['dec'])
        if mag > MAG_LIMIT or dec < DEC_LIMIT:
            continue
        ci = float(row['ci']) if row['ci'] else 0.6
        stars.append({
            'hip': int(row['hip']) if row['hip'] else None,
            'ra': float(row['ra']) * 15.0,
            'dec': dec,
            'mag': mag,
            'ci': ci,
            'proper': row['proper'],
            'con': row['con'],
        })
    stars.sort(key=lambda star: star['mag'])
    return stars


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--src', required=True, help='folder with hyg_v44.csv.gz, constellations.lines.json, constellations.json')
    parser.add_argument('--out', default=os.path.join(os.path.dirname(__file__), '..', 'public', 'data', 'sky.json'))
    args = parser.parse_args()

    stars = load_stars(os.path.join(args.src, 'hyg_v44.csv.gz'))
    by_hip = {star['hip']: i for i, star in enumerate(stars) if star['hip']}
    names = []
    for i, star in enumerate(stars):
        proper = star['proper']
        if proper and (star['mag'] <= NAME_MAG or proper in ALSO_NAMED):
            names.append([i, GERMAN.get(proper, proper)])

    with open(os.path.join(args.src, 'constellations.lines.json'), encoding='utf-8') as handle:
        lines = json.load(handle)['features']
    with open(os.path.join(args.src, 'constellations.json'), encoding='utf-8') as handle:
        meta = {}
        for feature in json.load(handle)['features']:
            # Serpens comes in two parts (head and tail), each with its own label.
            meta.setdefault(feature['id'], []).append(feature)
    constellations = []
    for feature in lines:
        cid = feature['id']
        chains = []
        for chain in feature['geometry']['coordinates']:
            if max(lat for _, lat in chain) < DEC_LIMIT:
                continue
            flat = []
            for lon, lat in chain:
                flat += [r(lon % 360.0), r(lat)]
            chains.append(flat)
        if not chains:
            continue
        info = meta[cid].pop(0) if len(meta[cid]) > 1 else meta[cid][0]
        lon, lat = info['geometry']['coordinates']
        constellations.append({
            'id': cid,
            'name': info['properties']['de'].replace(' ', ' '),
            'label': [r(lon % 360.0, 2), r(lat, 2)],
            'lines': chains,
        })

    asterisms = []
    for asterism in ASTERISMS:
        chains = [[by_hip[hip] for hip in chain] for chain in asterism['chains']]
        asterisms.append({'name': asterism['name'], 'chains': chains, 'lines': asterism['lines']})

    data = {
        'format': 'bergfuchs-sky-v1',
        'epoch': 'J2000',
        'magLimit': MAG_LIMIT,
        'decLimit': DEC_LIMIT,
        'attribution': [
            'Sterne: HYG-Datenbank v4.4, David Nash (astronexus), CC BY-SA 4.0, https://codeberg.org/astronexus/hyg – Auszug (bis 5,0 mag, nördlich von −45°), gerundet; dieser Auszug steht ebenfalls unter CC BY-SA 4.0.',
            'Sternbild-Linien und -Namen: d3-celestial, © 2015 Olaf Frohn, BSD-3-Clause, https://github.com/ofrohn/d3-celestial – nach den Sternbildkarten der IAU und von Sky & Telescope.',
        ],
        'stars': {
            'ra': [r(star['ra']) for star in stars],
            'dec': [r(star['dec']) for star in stars],
            'mag': [r(star['mag'], 2) for star in stars],
            'bv': [r(star['ci'], 2) for star in stars],
        },
        'names': names,
        'constellations': constellations,
        'asterisms': asterisms,
    }
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    text = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
    with open(args.out, 'w', encoding='utf-8') as handle:
        handle.write(text)
    packed = io.BytesIO()
    with gzip.GzipFile(fileobj=packed, mode='wb') as handle:
        handle.write(text.encode('utf-8'))
    print(f'{len(stars)} stars, {len(names)} names, {len(constellations)} constellations, '
          f'{sum(len(c["lines"]) for c in constellations)} lines -> {args.out} '
          f'({len(text) / 1024:.0f} KB, gzip {len(packed.getvalue()) / 1024:.0f} KB)')


if __name__ == '__main__':
    main()
