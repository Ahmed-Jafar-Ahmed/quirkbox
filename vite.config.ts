import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  worker: { format: 'es' },
  plugins: [
    VitePWA({
      // New versions install immediately (skipWaiting) but never force-reload a puzzle in progress;
      // the fresh code is used from the next launch.
      registerType: 'prompt',
      injectRegister: false, // registered manually in src/main.ts
      includeAssets: ['icons/*.png', 'icons/*.svg'],
      manifest: {
        name: 'Quirkbox — puzzles with hidden rules',
        short_name: 'Quirkbox',
        description: 'Endless offline puzzles. No instructions: figure out the rules.',
        theme_color: '#0e1116',
        background_color: '#0e1116',
        display: 'standalone',
        orientation: 'portrait',
        start_url: './',
        scope: './',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,webmanifest}'],
        navigateFallback: 'index.html',
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  test: {
    environment: 'node',
    testTimeout: 60000,
  },
});
