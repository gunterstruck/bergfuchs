import { describe, expect, it } from 'vitest';
import { appleUrl, coordinateText, geoUri, googleUrl, iosVersion, naviLinks, platformOf, type NaviTarget } from './navHandoff';

// Made-up destinations: the Zugspitze and a car park near Garmisch.
const zugspitze: NaviTarget = { lat: 47.421111, lon: 10.985278, name: 'Zugspitze' };
const start: NaviTarget = { lat: 47.4917, lon: 11.0955, name: 'Runde (Kramer) & Co' };

const ANDROID = 'Mozilla/5.0 (Linux; Android 15; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Mobile Safari/537.36';
const IPHONE_26 = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
const IPHONE_17 = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPAD_DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36';

describe('navigation handoff', () => {
  it('knows the platform and the iOS version', () => {
    expect(platformOf(ANDROID)).toBe('android');
    expect(platformOf(IPHONE_26)).toBe('apple');
    expect(platformOf(IPAD_DESKTOP)).toBe('apple');
    expect(platformOf(WINDOWS)).toBe('other');
    expect(iosVersion(IPHONE_26)).toBeCloseTo(18.06);
    expect(iosVersion(IPHONE_17)).toBeCloseTo(17.05);
    expect(iosVersion(IPAD_DESKTOP)).toBeNull();
  });

  it('puts only the destination into the links, about a metre exact', () => {
    expect(coordinateText(zugspitze)).toBe('47.42111, 10.98528');
    expect(googleUrl(zugspitze, 'bike')).toBe('https://www.google.com/maps/dir/?api=1&destination=47.42111%2C10.98528&travelmode=bicycling');
    expect(googleUrl(zugspitze, 'foot')).toContain('travelmode=walking');
    for (const url of [googleUrl(zugspitze, 'bike'), appleUrl(zugspitze, 'bike', IPHONE_26)]) {
      expect(url).not.toMatch(/origin|source|saddr|Zugspitze/);
    }
  });

  it('uses the unified Apple link from iOS 18.4 and the classic one before', () => {
    expect(appleUrl(zugspitze, 'bike', IPHONE_26)).toBe('https://maps.apple.com/directions?destination=47.42111%2C10.98528&mode=cycling');
    expect(appleUrl(zugspitze, 'foot', IPAD_DESKTOP)).toContain('mode=walking');
    expect(appleUrl(zugspitze, 'foot', IPHONE_17)).toBe('https://maps.apple.com/?daddr=47.42111%2C10.98528&dirflg=w');
    expect(appleUrl(zugspitze, 'bike', IPHONE_17)).toBe('https://maps.apple.com/?daddr=47.42111%2C10.98528');
  });

  it('writes a geo: link with a clean name for Android', () => {
    expect(geoUri(start)).toBe('geo:47.49170,11.09550?q=47.49170,11.09550(Runde%20Kramer%20%26%20Co)');
    expect(geoUri({ ...start, name: '  ' })).toContain('(Ziel)');
  });

  it('offers what fits the device, the best first', () => {
    expect(naviLinks(zugspitze, 'bike', 'android', ANDROID).map((link) => link.id)).toEqual(['choose', 'google']);
    expect(naviLinks(zugspitze, 'bike', 'apple', IPHONE_26).map((link) => link.id)).toEqual(['apple', 'google']);
    expect(naviLinks(zugspitze, 'bike', 'other', WINDOWS).map((link) => link.id)).toEqual(['google']);
    const choose = naviLinks(zugspitze, 'foot', 'android', ANDROID)[0];
    expect(choose.external).toBe(false);
    expect(choose.href.startsWith('geo:')).toBe(true);
    expect(naviLinks(zugspitze, 'bike', 'apple', IPHONE_17)[0].detail).toContain('Rad wählst du');
  });
});
