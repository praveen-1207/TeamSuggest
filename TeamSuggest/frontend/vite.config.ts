/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Same-origin in dev: the refresh cookie (SameSite=Lax) works without any CORS setup.
    proxy: { '/api': { target: process.env.VITE_DEV_API_TARGET ?? 'http://127.0.0.1:8000', changeOrigin: false } },
  },
  // assetsInlineLimit 0: never inline fonts/images as data: URIs, so the production CSP can stay strict (font-src 'self').
  build: { chunkSizeWarningLimit: 600, assetsInlineLimit: 0 },
  test: { environment: 'jsdom', globals: true, setupFiles: ['./src/test/setup.ts', './src/test/mocks.ts'], css: false },
});
