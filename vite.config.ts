import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';

// NO SERVICE WORKER. vite-plugin-pwa used to live here with registerType:'autoUpdate',
// which precached index.html + the hashed JS bundle. The effect on production was that
// anyone who had ever loaded the site kept being served the OLD build from Cache Storage
// — deploys went out fine and the live URL still showed the previous version, forever.
// For a app whose whole value is "what's open near me RIGHT NOW", offline precaching buys
// nothing and cost us every shipped change. Do not reintroduce it without a kill switch.
// `src/main.tsx` actively unregisters any worker still installed on returning devices.
// In `vite` dev there is no serverless runtime, so /api/*.ts would be served as a module
// and crash the transform (Vite error overlay). Answer 404 instead: the client treats a
// non-OK response as "no data" and falls back, exactly as it does on a network error.
const devApi404: Plugin = {
  name: 'dev-api-404',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if (req.url && req.url.startsWith('/api/')) { res.statusCode = 404; res.end('{}'); return; }
      next();
    });
  },
};

export default defineConfig(() => {
  return {
    plugins: [
      devApi404,
      react(),
      tailwindcss(),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
