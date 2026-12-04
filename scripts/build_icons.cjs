/**
 * Renders the PNG app icons from the two SVG sources in public/icons.
 *
 *   node scripts/build_icons.cjs
 *
 * Needs Playwright with Chromium (`npm i -g playwright && npx playwright install chromium`).
 *
 * - icon-192/512: rounded square with transparent corners (browsers, install dialogs)
 * - icon-maskable-192/512: full bleed, motif inside the 80 % safe circle (Android launchers)
 * - apple-touch-icon: 180 × 180, full bleed and opaque. iOS rounds the corners itself and
 *   would fill transparent corners with black.
 * - favicon-32: PNG fallback for browsers without SVG favicons
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const dir = path.join(__dirname, '..', 'public', 'icons');
const source = (name) => fs.readFileSync(path.join(dir, name), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
const rounded = source('bergfuchs.svg');
const square = rounded.replace(/<rect width="100" height="100" rx="22"/, '<rect width="100" height="100"');
const maskable = source('icon-maskable.svg');
if (square === rounded) throw new Error('bergfuchs.svg: background rect not found');

const jobs = [
  ['icon-192.png', rounded, 192, false],
  ['icon-512.png', rounded, 512, false],
  ['icon-maskable-192.png', maskable, 192, true],
  ['icon-maskable-512.png', maskable, 512, true],
  ['apple-touch-icon.png', square, 180, true],
  ['favicon-32.png', rounded, 32, false],
];

(async () => {
  const browser = await chromium.launch();
  for (const [name, svg, size, opaque] of jobs) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    await page.setContent(`<!doctype html><style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
    await page.screenshot({ path: path.join(dir, name), omitBackground: !opaque, clip: { x: 0, y: 0, width: size, height: size } });
    await page.close();
    console.log(`${name} ${size}×${size}${opaque ? ' opaque' : ''}`);
  }
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
