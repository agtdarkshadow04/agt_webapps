import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // The logo, fonts and their licences are the core's, served at their own addresses.
  publicDir: resolve(import.meta.dirname, '../../core/public'),
  build: {
    outDir: 'dist',
    // An inlined icon would be a data: address, which the security policy refuses.
    assetsInlineLimit: 0,
    sourcemap: true,
    rolldownOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        admin: resolve(import.meta.dirname, 'admin.html'),
      },
    },
  },
  worker: {
    format: 'es',
  },
  server: {
    // `npm run dev` serves the UI; the API comes from `npm run dev:server` on port 8083.
    proxy: {
      '/api': 'http://localhost:8083',
    },
  },
});
