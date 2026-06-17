import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// duckdb-wasm ships its own worker bundles; Vite must not pre-bundle it or the
// internal worker asset paths break. See its Vite instantiation guide.
export default defineConfig({
  plugins: [react()],
  optimizeDeps: {
    exclude: ['@duckdb/duckdb-wasm'],
  },
  worker: {
    format: 'es',
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2000,
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
