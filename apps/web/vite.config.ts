import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const here = path.dirname(fileURLToPath(import.meta.url));

// SINGLE_FILE=1: build per il file HTML unico condivisibile (asset inline come data URI).
const single = process.env.SINGLE_FILE === '1';

export default defineConfig({
  base: single ? './' : '/',
  build: single
    ? { assetsInlineLimit: 100_000_000, cssCodeSplit: false, outDir: 'dist-single', emptyOutDir: true }
    : {},
  plugins: [react()],
  resolve: {
    alias: {
      '@core': path.resolve(here, '../../packages/core/src'),
      '@fonts': path.resolve(here, '../../packages/core/assets/fonts'),
    },
  },
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api': 'http://localhost:8787',
    },
  },
});
