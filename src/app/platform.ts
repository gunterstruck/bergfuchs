/** iPhone or iPad (iPadOS reports itself as a Mac, but with touch). */
export function isIos(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

/** Started from the home screen (installed web app) rather than in the browser. */
export function isStandalone(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/**
 * What the browser must offer: DecompressionStream for the terrain tiles and the language level of
 * the build (Safari 16.4, Chrome 111). Returns a message if it does not.
 */
export function unsupportedBrowser(): string | null {
  if (typeof DecompressionStream === 'undefined') {
    return isIos()
      ? 'Dein iPhone braucht mindestens iOS 16.4. Bitte aktualisiere es unter Einstellungen → Allgemein → Softwareupdate.'
      : 'Dieser Browser ist zu alt für BergFuchs. Bitte aktualisiere ihn (Chrome, Safari, Firefox oder Edge).';
  }
  return null;
}

/** Android: there an installed BergFuchs can receive files through "Teilen". */
export function isAndroid(): boolean {
  return /Android/i.test(navigator.userAgent);
}
