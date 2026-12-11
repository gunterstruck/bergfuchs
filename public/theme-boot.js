/*
 * Sets the colour world („Farbwelt“) before the first paint, so nothing flickers.
 * Same rule as src/app/theme.ts: a stored "sand", "mint" or "nacht" wins; without one, the old
 * choice "dark" (until 0.33) counts as "nacht", anything else as the standard "sand".
 * A plain script file on purpose: the CSP allows no inline scripts, and as a blocking script in
 * <head> of the app and of the legal pages it still runs before anything is drawn.
 */
(function () {
  var COLORS = { sand: '#F6F1E7', mint: '#F4FAF8', nacht: '#0A1F1A' };
  var world = 'sand';
  try {
    var stored = localStorage.getItem('bergfuchs_theme');
    if (stored === 'sand' || stored === 'mint' || stored === 'nacht') world = stored;
    else if (localStorage.getItem('bergfuchs.theme.v1') === 'dark') world = 'nacht';
  } catch (e) { /* storage blocked: the standard */ }
  var root = document.documentElement;
  root.setAttribute('data-theme', world);
  root.classList.toggle('dark', world === 'nacht');
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', COLORS[world]);
})();
