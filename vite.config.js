import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

// The desktop app brings the databases itself, so its build leaves the web copies in public/data out
const web = (mode) => mode !== 'app';

/** Writes sw.js with the list of all files of this build */
const offline = () => ({
  name: 'offline', apply: 'build',
  generateBundle(_, bundle) {
    const files = ['./', './icon.svg', './manifest.webmanifest', ...Object.keys(bundle).filter((f) => f !== 'index.html' && !f.endsWith('.map')).map((f) => './' + f)];
    const code = readFileSync(new URL('./tools/sw.js', import.meta.url), 'utf8');
    // index.html is part of the version too: it can change while every asset stays the same
    const version = createHash('sha256').update(files.join() + code + readFileSync(new URL('./index.html', import.meta.url))).digest('hex').slice(0, 12);
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: code.replace('__VERSION__', version).replace('__FILES__', JSON.stringify(files)) });
  },
});

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [svelte(), web(mode) && offline()],
  clearScreen: false,
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@sqlite.org/sqlite-wasm'] },
  publicDir: web(mode) ? 'public' : false,
  build: { target: 'es2022', chunkSizeWarningLimit: 900, outDir: web(mode) ? 'dist' : 'dist-app' },
  server: { port: 1446, strictPort: true, watch: { ignored: ['**/src-tauri/**', '**/data/**'] } },
  preview: { port: 1447, strictPort: true },
}));
