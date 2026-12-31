import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const web = fileURLToPath(new URL('./src/web', import.meta.url));
// `npm run dev` serves the API here; Vite proxies to it so the app and the API
// share an origin, as they do behind Tailscale Serve.
// The Host stays as the browser sent it: writes are only taken from the app's own address (SPEC §4).
const api = { target: `http://127.0.0.1:${process.env.PORT ?? 3000}`, changeOrigin: false };

export default defineConfig({
  root: web,
  publicDir: 'public',
  resolve: { alias: { '@': web } },
  // Shown under More, to tell which build a phone is running.
  define: { __BUILD_TIME__: JSON.stringify(new Date().toISOString()) },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
      manifest: {
        name: 'Fermentation Log',
        short_name: 'Ferment',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#f4f2ee',
        theme_color: '#0b0b0c',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // `autoUpdate` with an injected script doesn't set these, and a new version would
        // wait until the app is closed everywhere. Nothing reloads by itself; the next start is new.
        // A page still running the old version is safe: its script is one file it has already
        // loaded, and its unsent writes are in IndexedDB, which no worker touches. Keep it so:
        // a script loaded later (`import()`) would be gone from the cache by then.
        skipWaiting: true,
        clientsClaim: true,
        // The app shell (SPEC §8.5). API reads are kept by the app itself
        // (src/web/lib/query.ts); photos never change, so they are cached here.
        navigateFallback: '/index.html',
        // Shows reminders and opens the batch on a tap (SPEC §9).
        importScripts: ['/push-sw.js'],
        navigateFallbackDenylist: [/^\/api\//, /^\/media\//, /^\/healthz/],
        // Fonts: the latin files up front; other subsets once a name needs them.
        globPatterns: ['**/*.{js,css,html,png,svg,webmanifest}', '**/*-latin-[0-9]*.woff2'],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.endsWith('.woff2'),
            handler: 'CacheFirst',
            options: { cacheName: 'fonts', cacheableResponse: { statuses: [200] } },
          },
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/media/'),
            handler: 'CacheFirst',
            options: { cacheName: 'media', expiration: { maxEntries: 500 }, cacheableResponse: { statuses: [200] } },
          },
        ],
      },
    }),
  ],
  build: { outDir: '../../dist/web', emptyOutDir: true },
  server: {
    proxy: { '/api': api, '/media': api },
  },
});
