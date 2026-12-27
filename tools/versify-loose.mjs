// Finds the chapters (in the Bible's own numbering) that fit the original better with the loose rules. Prints them for LOOSE in ancient.mjs.
import { DatabaseSync } from 'node:sqlite'; import { join } from 'node:path'; import { DIST } from './lib.mjs'; import { ancient } from './ancient.mjs'; import { versify } from './versify.mjs'; import { fold } from '../src/lib/bible/fold.ts';
const db = new DatabaseSync(join(DIST, 'core.db'), { readOnly: true }), src = new Map();
for (const r of db.prepare('SELECT id / 100 v, strong FROM word WHERE strong > 0').all()) { if (!src.has(r.v)) src.set(r.v, new Set()); src.get(r.v).add(r.strong); }
for (const [code, type] of [['LXX', 'Greek'], ['LXX', 'Greek2'], ['VUL', 'Latin']]) {
  const { own } = ancient(code, false), size = new Map([...own].map(([i, v]) => [i, v.text.length])), chapters = new Set([...own.keys()].map((i) => Math.floor(i / 1000)));
  const strict = versify(size), loose = versify(size, [{ type, chapters }]);
  const W = new Map([...own].map(([i, v]) => [i, new Set((fold(v.text).match(/\p{L}{3,}/gu) ?? []).map((w) => w.slice(0, 5)))])), nw = new Map(), ns = new Map(), pair = new Map();
  for (const [i, ws] of W) { const a = strict.get(i) ?? i, ss = src.get(a); if (!ss) continue; for (const s of ss) ns.set(s, (ns.get(s) ?? 0) + 1); for (const w of ws) { nw.set(w, (nw.get(w) ?? 0) + 1); let m = pair.get(w); if (!m) pair.set(w, (m = new Map())); for (const s of ss) m.set(s, (m.get(s) ?? 0) + 1); } }
  // The verse pairs of the strict numbering helped to build the counts, so its own share is taken out
  const fit = (i, at) => { const ss = src.get(at); if (!ss) return 0; const own1 = src.get(strict.get(i) ?? i); let sum = 0; for (const w of W.get(i)) { let b = 0; const m = pair.get(w); if (!m) continue; for (const s of ss) { const c = (m.get(s) ?? 0) - (own1?.has(s) ? 1 : 0); if (c > 1) b = Math.max(b, (2 * c) / (nw.get(w) + ns.get(s))); } sum += b; } return sum; };
  const gain = new Map(); for (const i of own.keys()) { const a = strict.get(i) ?? i, b = loose.get(i) ?? i; if (a === b) continue; const c = Math.floor(i / 1000), g = gain.get(c) ?? gain.set(c, [0, 0, 0]).get(c); g[0] += fit(i, a); g[1] += fit(i, b); g[2]++; }
  console.log(code, type, [...gain].filter(([, g]) => g[1] > g[0] * 1.15 && g[2] > 1).map(([c, g]) => `${c}(${g[2]}: ${g[0].toFixed(1)}→${g[1].toFixed(1)})`).join(' '));
}
