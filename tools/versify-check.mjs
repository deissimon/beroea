// Does a renumbered verse fit the original at its new place better than the verses next to it?
import { DatabaseSync } from 'node:sqlite'; import { join } from 'node:path'; import { DIST } from './lib.mjs'; import { ancient } from './ancient.mjs'; import { fold } from '../src/lib/bible/fold.ts'; import { BOOKS } from '../src/lib/bible/books.ts';
const db = new DatabaseSync(join(DIST, 'core.db'), { readOnly: true }), src = new Map();
for (const r of db.prepare('SELECT id / 100 v, strong FROM word WHERE strong > 0').all()) { if (!src.has(r.v)) src.set(r.v, new Set()); src.get(r.v).add(r.strong); }
for (const code of process.argv[2] ? [process.argv[2]] : ['LXX', 'VUL']) {
  const { verses } = ancient(code), W = new Map(), nw = new Map(), ns = new Map(), pair = new Map(); let total = 0;
  for (const [id, v] of verses) W.set(id, new Set((fold(v.text).match(/\p{L}{3,}/gu) ?? []).map((w) => w.slice(0, 5))));
  for (const [id, ws] of W) { const ss = src.get(id); if (!ss) continue; total++; for (const s of ss) ns.set(s, (ns.get(s) ?? 0) + 1); for (const w of ws) { nw.set(w, (nw.get(w) ?? 0) + 1); let m = pair.get(w); if (!m) pair.set(w, (m = new Map())); for (const s of ss) m.set(s, (m.get(s) ?? 0) + 1); } }
  // Each word adds how strongly its best partner in the verse belongs to it; its own verse is left out of the count
  const fit = (id, at) => { const ss = src.get(at); if (!ss) return -1; let sum = 0; const own = src.get(id); for (const w of W.get(id)) { let best = 0; const m = pair.get(w); for (const s of ss) { const c = (m?.get(s) ?? 0) - (own?.has(s) ? 1 : 0); if (c > 1) best = Math.max(best, (2 * c) / (nw.get(w) + ns.get(s))); } sum += best; } return sum / Math.sqrt(W.get(id).size + 3); };
  const books = new Map(), bad = [];
  for (const [id, v] of verses) {
    if (id % 1000 === 0 || !src.has(id) || !src.has(id - 1) || !src.has(id + 1) || W.get(id).size < 5) continue;
    const here = fit(id, id), ok = here >= fit(id, id - 1) && here >= fit(id, id + 1), k = Math.floor(id / 1e6), b = books.get(k) ?? books.set(k, { kept: [0, 0], moved: [0, 0] }).get(k), g = v.moved ? b.moved : b.kept; g[0] += ok; g[1]++;
    if (!ok) bad.push(id);
  }
  const sum = (g) => { let a = 0, n = 0; for (const b of books.values()) { a += b[g][0]; n += b[g][1]; } return `${((a / n) * 100).toFixed(1)}% of ${n}`; };
  console.log(`${code}: ${verses.size} verses; best place among its neighbours: same number ${sum('kept')}, renumbered ${sum('moved')}; without counterpart: ${[...verses.keys()].filter((i) => i % 1000 && !src.has(i)).length}`);
  const ch = new Map(); for (const i of bad) ch.set(Math.floor(i / 1000), (ch.get(Math.floor(i / 1000)) ?? 0) + 1);
  console.log('  weakest books:', [...books].map(([k, b]) => [BOOKS[k - 1]?.en ?? k, (b.kept[0] + b.moved[0]) / (b.kept[1] + b.moved[1])]).sort((a, b) => a[1] - b[1]).slice(0, 8).map(([n, x]) => `${n} ${(x * 100).toFixed(0)}%`).join(', '));
  console.log('  weakest chapters:', [...ch].sort((a, b) => b[1] - a[1]).slice(0, 16).map(([c, n]) => `${BOOKS[Math.floor(c / 1000) - 1].en} ${c % 1000} (${n})`).join(', '));
}
