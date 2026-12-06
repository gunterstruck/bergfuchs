import { describe, expect, it } from 'vitest';
import { VIDEO_FILE_NAME, videoTitle } from './flightVideo';

describe('tour flight as a video', () => {
  it('names the file the same for every tour: no place, no date, no tour name', () => {
    expect(VIDEO_FILE_NAME).toBe('bergfuchs-tourflug.mp4');
  });

  it('shows the tour name in the title only when wanted', () => {
    expect(videoTitle('Runde zur Alm', 6_340, true)).toEqual({ title: 'Runde zur Alm', subtitle: 'Tourflug · 6,3 km' });
    const without = videoTitle('Runde zur Alm', 6_340, false);
    expect(without).toEqual({ title: 'Tourflug', subtitle: 'BergFuchs · 6,3 km' });
    expect(JSON.stringify(without)).not.toContain('Alm');
  });
});
