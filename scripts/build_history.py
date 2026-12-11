#!/usr/bin/env python3
"""Aerial images for „Damals und heute“: check each image's licence in the Land's own service, then
cut the place from the service and store it as WebP. Everything comes from
public/data/history/places.json; the check date there is updated after a successful check.

    python3 scripts/build_history.py           # check all licences, build missing images
    python3 scripts/build_history.py --check   # only check (exit 1 when a service changed)
    python3 scripts/build_history.py --force   # check, then rebuild every image

A check fails when the service no longer contains the recorded licence sentence word for word or
no longer offers the layer. Then the image stays out until someone reads the new terms.
Needs Pillow with WebP support.
"""
from datetime import date
from io import BytesIO
import html
import json
from pathlib import Path
import re
import sys
from urllib.parse import urlencode
from urllib.request import urlopen

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
PLACES = ROOT / 'public/data/history/places.json'
QUALITY = 72
# Share of transparent pixels (no flight that year) above which an image is refused.
MAX_GAP = 0.005


def fetch(url, timeout=180):
    with urlopen(url, timeout=timeout) as response:
        return response.read()


def flat(text):
    return re.sub(r'\s+', ' ', html.unescape(text)).strip()


def capabilities(service, cache):
    if service not in cache:
        xml = fetch(f'{service}?{urlencode({"SERVICE": "WMS", "REQUEST": "GetCapabilities"})}', 60).decode('utf-8')
        fees = ' '.join(flat(m) for m in re.findall(r'<Fees>(.*?)</Fees>', xml, re.S))
        layers = set(re.findall(r'<Name>(.*?)</Name>', xml))
        cache[service] = (fees, layers)
    return cache[service]


def check(image, cache):
    fees, layers = capabilities(image['service'], cache)
    problems = []
    if image['layer'] not in layers:
        problems.append(f'Ebene {image["layer"]} fehlt im Dienst')
    if flat(image['serviceText']) not in fees:
        problems.append('Lizenzsatz steht so nicht mehr im Dienst')
    return problems


def build(place, image):
    south, west, north, east = (place['bbox'][k] for k in ('south', 'west', 'north', 'east'))
    width, height = place['size']
    query = {
        'SERVICE': 'WMS', 'VERSION': '1.3.0', 'REQUEST': 'GetMap', 'LAYERS': image['layer'], 'STYLES': '',
        # WMS 1.3.0 with EPSG:4326: latitude first. The pixels then stand linear in latitude and longitude.
        'CRS': 'EPSG:4326', 'BBOX': f'{south},{west},{north},{east}',
        'WIDTH': width, 'HEIGHT': height, 'FORMAT': 'image/png', 'TRANSPARENT': 'TRUE',
    }
    picture = Image.open(BytesIO(fetch(f'{image["service"]}?{urlencode(query)}')))
    picture.load()
    if picture.size != (width, height):
        raise SystemExit(f'{image["file"]}: Dienst liefert {picture.size}, erwartet {(width, height)}')
    if picture.mode in ('RGBA', 'LA'):
        alpha = picture.getchannel('A').histogram()
        gap = sum(alpha[:128]) / (width * height)
        if gap > MAX_GAP:
            raise SystemExit(f'{image["file"]}: {gap:.1%} ohne Bild – der Jahrgang deckt den Ausschnitt nicht ab')
    out = ROOT / 'public' / image['file'].lstrip('/')
    out.parent.mkdir(parents=True, exist_ok=True)
    picture.convert('RGB').save(out, 'WEBP', quality=QUALITY, method=6)
    print(f'  {image["file"]}: {width}×{height}, {out.stat().st_size // 1024} KB')


def main():
    only_check = '--check' in sys.argv
    force = '--force' in sys.argv
    data = json.loads(PLACES.read_text(encoding='utf-8'))
    cache = {}
    failed = False
    for place in data['places']:
        for image in place['images']:
            problems = check(image, cache)
            label = f'{place["name"]} {image["year"]}'
            if problems:
                failed = True
                print(f'✗ {label}: ' + '; '.join(problems))
                continue
            print(f'✓ {label}: {image["licence"]["id"]}, Quellenvermerk „{image["attribution"]}“')
            image['checked'] = date.today().isoformat()
            if only_check:
                continue
            if force or not (ROOT / 'public' / image['file'].lstrip('/')).exists():
                build(place, image)
    PLACES.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    if failed:
        raise SystemExit('Mindestens ein Dienst hat seine Angaben geändert: Bedingungen neu lesen, places.json anpassen.')


if __name__ == '__main__':
    main()
