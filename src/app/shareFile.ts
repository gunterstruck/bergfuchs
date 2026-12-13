/**
 * Hands a file to the system share sheet (AirDrop, messages, mail, files), or downloads it where
 * sharing files is not offered. Nothing is uploaded by the app itself.
 */
export async function shareOrDownload(file: File, title: string): Promise<'shared' | 'cancelled' | 'downloaded'> {
  if (canShareFiles(file)) {
    try {
      await navigator.share({ files: [file], title });
      return 'shared';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
    }
  }
  downloadFile(file);
  return 'downloaded';
}

/** Whether the share sheet takes this file. Some WebKit versions throw here: then it does not. */
export function canShareFiles(file: File, nav: Navigator = navigator): boolean {
  try {
    return typeof nav.canShare === 'function' && nav.canShare({ files: [file] });
  } catch {
    return false;
  }
}

/** Saves a file through the browser's download. */
export function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Date and time for file names, e.g. 20261204-153012. */
export function fileStamp(now = new Date()): string {
  return now.toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '-');
}

/** Shares the app link via the system share sheet, or copies it to the clipboard as fallback. */
export async function shareAppLink(
  url: string,
  title = 'BergFuchs',
  text = 'Berge erkennen und Touren in 3D erleben – direkt im Browser & ohne Konto.',
  nav: Navigator = navigator,
): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  if (typeof nav.share === 'function') {
    try {
      await nav.share({ title, text, url });
      return 'shared';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
    }
  }
  try {
    if (nav.clipboard?.writeText) {
      await nav.clipboard.writeText(url);
      return 'copied';
    }
  } catch {
    // Fall through to legacy copy fallback.
  }
  if (typeof document !== 'undefined') {
    const area = document.createElement('textarea');
    area.value = url;
    area.setAttribute('readonly', '');
    area.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
    document.body.append(area);
    area.select();
    const ok = document.execCommand?.('copy') ?? false;
    area.remove();
    if (ok) return 'copied';
  }
  return 'failed';
}
