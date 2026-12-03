import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/*', 'data/*.json', 'data/regions/*.json'],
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
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        globPatterns: ['**/*.{js,css,html,svg,png,json}'],
        // Terrain tiles are large: cached when first used, not at install.
        globIgnores: ['data/terrain/**'],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/data/terrain/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'bergfuchs-terrain-v1',
              expiration: { maxEntries: 400 },
            },
          },
        ],
      }
    })
  ]
});
