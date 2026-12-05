/*
 * Android "Teilen → BergFuchs": the system hands the shared GPX file to this address as a form post.
 * The service worker takes it on the device, parks it in the cache and opens the start page, which
 * reads it from there. The file never reaches a server. Loaded by the generated service worker.
 */
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'POST' || url.origin !== self.location.origin || url.pathname !== '/teilen') return;
  event.respondWith((async () => {
    try {
      const form = await event.request.formData();
      const files = form.getAll('gpx').filter((value) => typeof value === 'object' && value !== null && 'size' in value);
      const cache = await caches.open('bergfuchs-geteilt-v1');
      const stamp = Date.now();
      await Promise.all(files.slice(0, 5).map((file, i) => cache.put(
        new Request(`/__geteilt/${stamp}-${i}`),
        new Response(file, { headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name || 'geteilt.gpx') } }),
      )));
      return Response.redirect('/?geteilt=1', 303);
    } catch {
      return Response.redirect('/?geteilt=fehler', 303);
    }
  })());
});
