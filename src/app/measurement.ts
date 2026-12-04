import { fileStamp, shareOrDownload } from './shareFile';

/** Local measurement export for the phase-0 campaign: JSON with pose data and one frame. Nothing is uploaded. */
export async function exportMeasurement(data: Record<string, unknown>, frameSource: CanvasImageSource | null, sourceWidth: number, sourceHeight: number): Promise<'shared' | 'downloaded'> {
  let frame: string | null = null;
  if (frameSource && sourceWidth > 0 && sourceHeight > 0) {
    const scale = Math.min(1, 1600 / Math.max(sourceWidth, sourceHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(sourceWidth * scale);
    canvas.height = Math.round(sourceHeight * scale);
    canvas.getContext('2d')!.drawImage(frameSource, 0, 0, canvas.width, canvas.height);
    frame = canvas.toDataURL('image/jpeg', 0.85);
  }
  const now = new Date();
  const json = JSON.stringify({ app: 'BergFuchs', version: '0.2', time: now.toISOString(), ...data, frame }, null, 2);
  const file = new File([json], `bergfuchs-messpunkt-${fileStamp(now)}.json`, { type: 'application/json' });
  return (await shareOrDownload(file, 'BergFuchs Messpunkt')) === 'downloaded' ? 'downloaded' : 'shared';
}
