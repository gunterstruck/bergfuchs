import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import poiIndex from './public/data/pois/de/index.json' with { type: 'json' };

export default defineConfig({
  // Change the URL even for a cached index when the bundled dataset changes.
  define: { __POI_VERSION__: JSON.stringify(`${poiIndex.generated}-${poiIndex.count}`) },
  // three.js for the 3D landscape is one lazy chunk of some 540 KB (136 KB packed), loaded only when it is opened.
  build: {
    chunkSizeWarningLimit: 600,
    rolldownOptions: {
      output: {
        // Everything with three.js in it (tour flight, video lab) is named scene3d-…: left out of
        // the precache below and cached only when it is first opened.
        chunkFileNames: (chunk) =>
          chunk.moduleIds.some((id) => /[\\/]node_modules[\\/]three[\\/]|[\\/]src[\\/]scene3d[\\/]/.test(id))
            ? 'assets/scene3d-[name]-[hash].js'
            : 'assets/[name]-[hash].js',
      },
    },
  },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/*', 'data/*.json', 'images/intro-alpen.jpg', 'images/einstieg-*.webp'],
      manifest: {
        name: 'BergFuchs – Berge erkennen',
        short_name: 'BergFuchs',
        description: 'Gratlinie und Gipfelnamen lokal über dem Kamerabild.',
        theme_color: '#0d9488',
        background_color: '#f8fafc',
        display: 'standalone',
        // Both orientations: the FOV refers to the long side and alignment is stored per orientation.
        orientation: 'any',
        start_url: '/',
        scope: '/',
        // Android: GPX files can be shared to the installed app (public/share-target-sw.js takes them).
        share_target: {
          action: '/teilen',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: {
            files: [{ name: 'gpx', accept: ['.gpx', 'application/gpx+xml', 'application/xml', 'text/xml', 'application/octet-stream'] }],
          },
        },
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/icon-maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        cleanupOutdatedCaches: true,
        importScripts: ['share-target-sw.js'],
        clientsClaim: true,
        skipWaiting: true,
        // The announcements on the tour (some 150 KB) are kept from the start: on the way there is often no network.
        globPatterns: ['**/*.{js,css,html,svg,png,json}', 'audio/kurs/*.mp3'],
        // Terrain and label tiles are large: cached when first used (or via "offline speichern"), not at install.
        // The 3D landscape (three.js, some hundred KB) only for those who open it: cached then, not at install.
        globIgnores: ['data/terrain/**', 'data/pois/**', 'data/places/**', 'data/landscape/**', 'data/nrw/**', 'assets/scene3d-*', 'assets/draco_*', 'assets/tourFlight-*', 'assets/videoLab-*'],
        // The legal pages and the license texts are pages of their own, never the app shell.
        navigateFallbackDenylist: [/^\/(datenschutz|lizenz)(\.html)?$/, /^\/lizenzen-software\.txt$/],
        runtimeCaching: [
          {
            // Manifest and label index: fresh when online, cached for offline use.
            urlPattern: ({ url }) => url.pathname.startsWith('/data/') && /\/(manifest|index)\.json$/.test(url.pathname),
            handler: 'NetworkFirst',
            options: { cacheName: 'bergfuchs-index-v1', networkTimeoutSeconds: 4 },
          },
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/data/terrain/') && url.pathname.endsWith('.dem'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'bergfuchs-terrain-v2',
              expiration: { maxEntries: 2500, maxAgeSeconds: 180 * 24 * 3600 },
            },
          },
          {
            urlPattern: ({ url }) => /^\/assets\/(scene3d|tourFlight|videoLab)-/.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: 'bergfuchs-3d-v1', expiration: { maxEntries: 12, maxAgeSeconds: 180 * 24 * 3600 } },
          },
          {
            // Keep the compressed NRW files for a selected route. Only nearby tiles are decoded.
            urlPattern: ({ url }) => url.hostname === 'www.gis.nrw.de' && /^\/geobasis\/(3D_mesh|LOD2)\/SceneServer\/layers\/0\/nodes\/\d+\/(geometries|textures)\/\d+$/.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: 'bergfuchs-nrw-v1', expiration: { maxEntries: 1000, maxAgeSeconds: 7 * 24 * 3600, purgeOnQuotaError: true } },
          },
          {
            urlPattern: ({ url }) => url.hostname === 'www.wmts.nrw.de' && url.pathname.startsWith('/geobasis/wmts_nw_dop/tiles/nw_dop/'),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'bergfuchs-nrw-orthophoto-v1', expiration: { maxEntries: 220, maxAgeSeconds: 7 * 24 * 3600, purgeOnQuotaError: true } },
          },
          {
            urlPattern: ({ url }) => url.hostname === 'tiles.versatiles.org' && /^\/tiles\/osm-vector\/\d+\/\d+\/\d+$/.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'bergfuchs-osm-vector-v1',
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 300, maxAgeSeconds: 7 * 24 * 3600, purgeOnQuotaError: true },
            },
          },
          {
            // Aerial images „Damals und heute“: kept once opened (about 1.3 MB per place).
            urlPattern: ({ url }) => url.pathname.startsWith('/data/history/') && url.pathname.endsWith('.webp'),
            handler: 'CacheFirst',
            options: { cacheName: 'bergfuchs-history-v1', expiration: { maxEntries: 20 } },
          },
          {
            // The example tour of the tour flight: kept once opened.
            urlPattern: ({ url }) => url.pathname.startsWith('/data/demo/'),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'bergfuchs-demo-v1', expiration: { maxEntries: 10 } },
          },
          {
            // Land cover and details of the tour flight's landscape: kept once a tour there was opened.
            urlPattern: ({ url }) => url.pathname.startsWith('/data/landscape/') && !url.pathname.endsWith('/manifest.json'),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'bergfuchs-landscape-v1', expiration: { maxEntries: 400 } },
          },
          {
            // An explicit retry should also replace a stale response in the offline cache.
            urlPattern: ({ url, request }) => url.pathname.startsWith('/data/pois/') && request.cache === 'reload',
            handler: 'NetworkFirst',
            options: { cacheName: 'bergfuchs-pois-v1', expiration: { maxEntries: 300 } },
          },
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/data/pois/'),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'bergfuchs-pois-v1', expiration: { maxEntries: 300 } },
          },
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/data/places/'),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'bergfuchs-places-v1', expiration: { maxEntries: 300 } },
          },
        ],
      }
    })
  ]
});
