import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

// The desktop app brings the databases itself, so its build leaves the web copies in public/data out
const web = (mode) => mode !== 'app';

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [svelte()],
  clearScreen: false,
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@sqlite.org/sqlite-wasm'] },
  publicDir: web(mode) ? 'public' : false,
  build: { target: 'es2022', chunkSizeWarningLimit: 900, outDir: web(mode) ? 'dist' : 'dist-app' },
  server: { port: 1446, strictPort: true, watch: { ignored: ['**/src-tauri/**', '**/data/**'] } },
  preview: { port: 1447, strictPort: true },
}));
