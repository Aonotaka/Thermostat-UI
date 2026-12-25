import { join } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json' with { type: 'json' };
import { createApiHandler } from './server/api.ts';

/** Answers /api/* from the dev server: the mock, or THERMOSTAT_URL if set. */
function thermostatApi(): Plugin {
  return {
    name: 'thermostat-api',
    configureServer(server) {
      const handle = createApiHandler({
        thermostatUrl: process.env.THERMOSTAT_URL,
        mockStateFile: join(import.meta.dirname, '.mock-state.json'),
      });
      server.middlewares.use((req, res, next) => {
        handle(req, res).then((handled) => handled || next(), next);
      });
    },
  };
}

/** The hosted demo is a plain page: no service worker, and a search summary. */
function demoPage(): Plugin {
  const summary =
    'A phone-sized thermostat control for a condo, running on a pretend thermostat. Shows indoor temperature and humidity on a dial, with large plus and minus buttons, Off/Heat/Cool and fan speed toggles, a daily schedule and settings. A demo switch can simulate the thermostat going offline.';
  return {
    name: 'demo-page',
    transformIndexHtml: (html) =>
      html.replace('</title>', `</title>\n    <meta name="claude:search" content="${summary}" />`),
  };
}

export default defineConfig(({ mode }) => ({
  // Relative paths, so the build works from a sub-folder or the ESP32 itself.
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  // host: reachable from phones on the same Wi-Fi.
  server: { host: true, allowedHosts: ['.local', '.ts.net'] },
  plugins: [
    react(),
    tailwindcss(),
    thermostatApi(),
    mode === 'demo' && demoPage(),
    VitePWA({
      disable: mode === 'demo',
      registerType: 'autoUpdate',
      manifest: {
        id: './',
        name: 'Condo Thermostat',
        short_name: 'Thermostat',
        description: 'Temperature and fan control for our condo',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0e1316',
        theme_color: '#0e1316',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Only the app shell is cached. Readings always come from the network.
        globPatterns: ['**/*.{js,css,html,svg,png}'],
        navigateFallbackDenylist: [/\/api\//],
      },
    }),
  ],
}));
