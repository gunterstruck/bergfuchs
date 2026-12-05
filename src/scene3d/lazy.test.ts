import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ABOUT_MARKUP } from '../app/about';
import { APP_MARKUP } from '../app/markup';

const src = new URL('../', import.meta.url);

function sources(dir: URL): { path: string; text: string }[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return sources(new URL(`${entry.name}/`, dir));
    if (!/\.ts$/.test(entry.name) || entry.name.endsWith('.test.ts')) return [];
    const url = new URL(entry.name, dir);
    return [{ path: url.pathname.slice(src.pathname.length), text: readFileSync(url, 'utf8') }];
  });
}

describe('3D landscape stays out of the app until it is opened', () => {
  const files = sources(src);

  it('imports three.js only in src/scene3d', () => {
    const users = files.filter((file) => /from 'three'/.test(file.text)).map((file) => file.path);
    expect(users.length).toBeGreaterThan(0);
    for (const path of users) expect(path).toMatch(/^scene3d\//);
  });

  it('loads the view with a dynamic import only', () => {
    for (const file of files.filter((f) => !f.path.startsWith('scene3d/'))) {
      expect(file.text).not.toMatch(/^import[^;]*from '\.{1,2}\/(?:.*\/)?scene3d\//m);
    }
    const main = files.find((file) => file.path === 'main.ts')!;
    expect(main.text).toContain("import('./scene3d/tourFlight')");
    expect(main.text).toContain("import('./scene3d/videoLab')");
  });

  it('opens the video lab only by its address, not from the menu', () => {
    const main = files.find((file) => file.path === 'main.ts')!;
    expect(main.text).toContain("params.get('labor') === 'video'");
    expect(APP_MARKUP).not.toContain('labor=video');
    expect(ABOUT_MARKUP).not.toContain('labor=video');
  });

  it('is offered under the desk demo, for loaded tours, and explained in the info window', () => {
    expect(APP_MARKUP).toContain('id="flight-demo"');
    expect(ABOUT_MARKUP).toContain('Der Tourflug in 3D (Vorschau)');
  });
});
