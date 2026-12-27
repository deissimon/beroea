// Hides the tags of a hand-tagged translation, computes them anew and compares.
import { DatabaseSync } from 'node:sqlite'; import { join } from 'node:path'; import { DIST } from './lib.mjs'; import { align, measure } from './align.mjs';
const db = new DatabaseSync(join(DIST, 'core.db'), { readOnly: true });
export const load = (tr) => new Map(db.prepare('SELECT id, text, tags FROM verse WHERE id BETWEEN ? AND ?').all(tr * 1e8, (tr + 1) * 1e8 - 1).map((r) => { const f = JSON.parse(r.tags ?? '[]'), tags = []; let p = 0; for (let i = 0; i < f.length; i += 3) { tags.push([p + f[i], f[i + 1], f[i + 2]]); p += f[i] + f[i + 1]; } return [r.id % 1e8, { text: r.text, tags }]; }));
const source = new Map(); for (const r of db.prepare('SELECT id/100 v, strong FROM word ORDER BY id').all()) { if (!source.has(r.v)) source.set(r.v, []); if (r.strong) source.get(r.v).push(r.strong); }
const T = { 1: load(1), 10: load(10), 11: load(11) }, texts = (m) => new Map([...m].map(([k, x]) => [k, x.text])), gold = (m) => new Map([...m].map(([k, x]) => [k, x.tags]));
for (const [name, t, piv] of [['KJV with BSB as pivot', 11, [10]], ['BSB with KJV as pivot', 10, [11]], ['Luther without any pivot', 1, []]].filter((_, i) => !process.argv[2] || +process.argv[2] === i)) {
  const t0 = Date.now(), got = align(texts(T[t]), source, piv.map((p) => ({ verses: T[p] })), { cut: +(process.argv[3] ?? 0.42), rounds: +(process.argv[4] ?? 4) });
  const m = measure(texts(T[t]), got, gold(T[t]));
  console.log(`${name}: ${m.text}\n   ${m.wrong} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
}
