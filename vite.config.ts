import { generateOrnamentThumbnails } from './scripts/ornament-thumbnails.mjs';
import { buildTraditionalCalligraphyCoverage } from './scripts/card-font-cmap.mjs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig({
  plugins: [
    {
      name: 'traditional-calligraphy-coverage',
      resolveId(id) {
        if (id === 'virtual:inkpoem-traditional-coverage') return '\0' + id;
      },
      load(id) {
        if (id !== '\0virtual:inkpoem-traditional-coverage') return;
        const coverage = buildTraditionalCalligraphyCoverage(path.resolve(__dirname, 'public/fonts/traditional-calligraphy'));
        return 'export default ' + JSON.stringify(coverage) + ';';
      },
    },
    {
      name: 'ornament-thumbnails',
      buildStart: generateOrnamentThumbnails,
      async handleHotUpdate({ file }) {
        if (file.endsWith('/src/ornaments/manifest.json') || /\/public\/ornaments\/[^/]+\.(png|webp|svg)$/i.test(file)) {
          await generateOrnamentThumbnails();
        }
      },
    },
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/react/') || id.includes('/node_modules/react-dom/') || id.includes('/node_modules/react-router')) {
            return 'react-vendor';
          }
          if (id.includes('/node_modules/lucide-react/') || id.includes('/node_modules/motion/')) {
            return 'ui-vendor';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    // HMR is disabled in AI Studio via DISABLE_HMR env var.
    // Do not modify; file watching is disabled to prevent flickering during agent edits.
    hmr: process.env.DISABLE_HMR !== 'true',
    proxy: {
      // Keep /s/:id as a Vite SPA page; proxy only its R2-backed images.
      '^/s/[A-Za-z0-9_-]{12}/(?:image\\.(?:png|jpg)|card\\.jpg|thumb\\.jpg)(?:\\?.*)?$': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: true,
      },
      '/api': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: true,
      },
    },
  },
});
