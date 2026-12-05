/*
 * Sets the light or dark style before the first paint, so nothing flickers.
 * Same rule as src/app/theme.ts: a stored choice "light" or "dark" wins,
 * otherwise ("auto" or nothing stored) BergFuchs follows the device.
 * A plain script on purpose: it runs in <head> of the app and of the legal pages.
 */
(function () {
  var KEY = 'bergfuchs.theme.v1';
  var media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function apply() {
    var choice = 'auto';
    try { choice = localStorage.getItem(KEY) || 'auto'; } catch (e) { /* storage blocked */ }
    var dark = choice === 'dark' || (choice !== 'light' && !!(media && media.matches));
    document.documentElement.classList.toggle('dark', dark);
  }
  apply();
  // "Automatisch" follows the device even while the page is open.
  if (media && media.addEventListener) media.addEventListener('change', apply);
})();
