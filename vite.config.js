import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// Web: live app → dist/, demo → dist/demo/ (VITE_DEMO=1).
// Android: VITE_ROLE = shop | manager, OUT_DIR=build/<role>, no service worker.
const DEMO = !!process.env.VITE_DEMO;
const ROLE = process.env.VITE_ROLE || '';

export default defineConfig({
  base: './',
  define: { 'import.meta.env.VITE_DEMO': JSON.stringify(DEMO ? '1' : ''), 'import.meta.env.VITE_ROLE': JSON.stringify(ROLE), 'import.meta.env.VITE_VIDEO': JSON.stringify(process.env.VITE_VIDEO ? '1' : ''), 'import.meta.env.VITE_BUILD': JSON.stringify(process.env.VERSION_CODE || '0'), 'import.meta.env.VITE_VERSION': JSON.stringify(`1.0.${process.env.VERSION_CODE || '0'}`) },
  plugins: [
    react(),
    VitePWA({
      disable: !!ROLE,
      registerType: 'autoUpdate',
      includeAssets: ['app-apple-touch.png'],
      manifest: {
        id: DEMO ? 'o2stock-demo' : 'o2stock',
        name: DEMO ? 'Capital O2 Daily Sales Returns — Demo' : 'Capital O2 Daily Sales Returns',
        short_name: DEMO ? 'O2 Demo' : 'O2 Returns',
        description: 'Capital O2 Natural Health — sales, stock and reorder alerts for every shop',
        theme_color: '#1a431e',
        background_color: '#1a431e',
        display: 'standalone',
        start_url: './',
        scope: './',
        icons: [
          { src: 'app-icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'app-icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'app-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,jpg,woff2}'],
        globIgnores: DEMO ? [] : ['demo/**'],
        navigateFallbackDenylist: DEMO ? [] : [/\/demo\//],
        runtimeCaching: [{ urlPattern: /supabase\.co\//, handler: 'NetworkOnly' }],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        navigateFallback: 'index.html',
      },
    }),
  ],
  build: { outDir: process.env.OUT_DIR || (DEMO ? 'dist/demo' : 'dist'), emptyOutDir: !DEMO, chunkSizeWarningLimit: 1500 },
});
