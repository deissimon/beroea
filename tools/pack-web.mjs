// Compresses the databases into parts for a static web host (GitHub Pages allows 100 MB per file).
import { createReadStream, createWriteStream, mkdirSync, rmSync, statSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { createGzip } from 'node:zlib';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
const ROOT = join(import.meta.dirname, '..'), OUT = join(ROOT, 'public/data'), MAX = 48e6;
mkdirSync(OUT, { recursive: true });
const manifest = {};
await Promise.all(['core', 'library'].map(async (name) => {
  const src = join(ROOT, 'data/dist', name + '.db'); if (!existsSync(src)) return;
  const h = createHash('sha256'), parts = []; let out = null, size = 0, packed = 0;
  const gz = createReadStream(src).on('data', (d) => h.update(d)).pipe(createGzip({ level: 6 }));
  for await (const chunk of gz) {
    if (!out || size + chunk.length > MAX) { if (out) await new Promise((r) => out.end(r)); const f = `${name}.${parts.length}.bin`; parts.push(f); out = createWriteStream(join(OUT, f)); size = 0; }
    size += chunk.length; packed += chunk.length;
    if (!out.write(chunk)) await new Promise((r) => out.once('drain', r));
  }
  await new Promise((r) => out.end(r));
  manifest[name] = { version: h.digest('hex').slice(0, 12), bytes: statSync(src).size, packed, parts };
}));
writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 1));
console.log(manifest);
