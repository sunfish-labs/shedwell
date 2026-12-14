import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// BASE is the path the app is served from (GitHub Pages serves it under /<repo>/).
const base = process.env.BASE ?? '/';

export default defineConfig({
  base,
  plugins: [
    svelte(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Shedwell — jazz practice band',
        short_name: 'Shedwell',
        description: 'Chord charts with a generated piano, bass and drums band for practicing jazz.',
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'any',
        background_color: '#121826',
        theme_color: '#121826',
        categories: ['music', 'education'],
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // App shell and the 27 instrument samples (~1.4 MB) are precached when the worker installs,
        // in the background, so playback works offline after the first visit.
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest,mp3}'],
        clientsClaim: true,
        skipWaiting: true,
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.includes('/samples/'),
            handler: 'CacheFirst',
            options: { cacheName: 'samples', expiration: { maxEntries: 60 } },
          },
        ],
      },
    }),
  ],
  test: {
    include: ['src/**/*.test.ts'],
  },
});
