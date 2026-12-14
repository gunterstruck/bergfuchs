import { describe, expect, it } from 'vitest';
import { VIDEO_SETTINGS, WIDE_VIDEO_SETTINGS } from '../video/encode';
import { FILM_FILE_NAME, VIDEO_FILE_NAME, videoTitle } from './flightVideo';

describe('tour flight as a video', () => {
  it('names the file the same for every tour: no place, no date, no tour name', () => {
    expect(VIDEO_FILE_NAME).toBe('bergfuchs-tourflug.mp4');
    expect(FILM_FILE_NAME).toBe('bergfuchs-film.mp4');
  });

  it('shows the tour name in the title only when wanted', () => {
    expect(videoTitle('Runde zur Alm', 6_340, true)).toEqual({ title: 'Runde zur Alm', subtitle: 'Tourflug · 6,3 km' });
    const without = videoTitle('Runde zur Alm', 6_340, false);
    expect(without).toEqual({ title: 'Tourflug', subtitle: 'BergFuchs · 6,3 km' });
    expect(JSON.stringify(without)).not.toContain('Alm');
  });

  it('names the memory film as such and includes the tour date when provided', () => {
    expect(videoTitle('Runde zur Alm', 6_340, true, 'Erinnerungsfilm')).toEqual({ title: 'Runde zur Alm', subtitle: 'Erinnerungsfilm · 6,3 km' });
    expect(videoTitle('Runde zur Alm', 6_340, false, 'Erinnerungsfilm')).toEqual({ title: 'Erinnerungsfilm', subtitle: 'BergFuchs · 6,3 km' });
    expect(videoTitle('Runde zur Alm', 6_340, true, 'Erinnerungsfilm', '12. Juli 2026')).toEqual({
      title: 'Runde zur Alm',
      subtitle: 'Erinnerungsfilm · 12. Juli 2026 · 6,3 km',
    });
    expect(videoTitle('Runde zur Alm', 6_340, false, 'Erinnerungsfilm', '12. Juli 2026')).toEqual({
      title: 'Erinnerungsfilm',
      subtitle: 'BergFuchs · 12. Juli 2026 · 6,3 km',
    });
  });

  it('makes the landscape video as the portrait one, only turned', () => {
    expect([VIDEO_SETTINGS.width, VIDEO_SETTINGS.height]).toEqual([720, 1280]);
    expect(WIDE_VIDEO_SETTINGS).toEqual({ ...VIDEO_SETTINGS, width: 1280, height: 720 });
  });
});
