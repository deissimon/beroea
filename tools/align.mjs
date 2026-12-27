// Links the words of an untagged translation to the original text.
// Three kinds of evidence: how tagged translations render the word anywhere, how they render it in this very verse,
// and what the untagged translation itself shows when all its verses are compared (expectation maximisation).
import { fold } from '../src/lib/bible/fold.ts';

const tokens = (t) => [...t.matchAll(/[\p{L}\p{M}\p{N}]+/gu)].map((m) => ({ a: m.index, z: m.index + m[0].length, w: fold(m[0]) }));
const stem = (w) => (w.length > 6 ? w.slice(0, 6) : w.length > 4 ? w.slice(0, w.length - 1) : w);

/**
 * @param verses  Map vid → text
 * @param source  Map vid → [strong, …] in the order of the original
 * @param pivots  [{ verses: Map vid → { text, tags: [start, length, strong][] } }] tagged translations in the same language
 * @returns Map vid → [start, length, strong][]
 */
export function align(verses, source, pivots, { rounds = 4, cut = 0.42 } = {}) {
  const ids = new Map(), id = (w) => { let n = ids.get(w); if (n === undefined) ids.set(w, (n = ids.size)); return n; };
  // Counts from the tagged translations: strong → stem → weight
  const prior = new Map();
  const bump = (m, s, w, n) => { let x = m.get(s); if (!x) m.set(s, (x = new Map())); x.set(w, (x.get(w) ?? 0) + n); };
  const here = new Map(); // vid → stem → set of strongs, in the pivots
  for (const p of pivots) for (const [v, { text, tags }] of p.verses) {
    if (!verses.has(v)) continue;
    let h = here.get(v); if (!h) here.set(v, (h = new Map()));
    for (const [o, len, s] of tags) for (const t of tokens(text.slice(o, o + len))) { const w = id(stem(t.w)); bump(prior, s, w, 1); if (!h.has(w)) h.set(w, new Map()); h.get(w).set(s, (h.get(w).get(s) ?? 0) + 1); }
  }
  const data = [];
  for (const [v, text] of verses) { const src = source.get(v); if (!src?.length) continue; const tk = tokens(text); data.push({ v, src, tk, w: tk.map((t) => id(stem(t.w))) }); }
  const freq = new Map(); for (const d of data) for (const w of d.w) freq.set(w, (freq.get(w) ?? 0) + 1);
  const total = data.reduce((a, d) => a + d.w.length, 0);
  let table = null;
  const norm = (m) => { const o = new Map(); for (const [s, x] of m) { let sum = 0; for (const n of x.values()) sum += n; o.set(s, { x, sum }); } return o; };
  const P = norm(prior);
  const prob = (s, w) => {
    const p = P.get(s), t = table?.get(s), pp = p ? (p.x.get(w) ?? 0) / (p.sum + 2) : 0, tt = t ? (t.x.get(w) ?? 0) / (t.sum + 2) : 0;
    if (!table && !p) return 1 / 5000; // nothing known yet: every pairing is equally likely
    // The first round stays open for wordings the pivots never use: "Jehova" where Luther has "HERR"
    return table ? (p ? 0.5 * pp + 0.5 * tt : tt) + 1e-7 : pp + 1e-3;
  };
  const score = (d, j) => {
    const w = d.w[j], out = new Float64Array(d.src.length + 1), h = here.get(d.v)?.get(w); let sum = 0;
    for (let i = 0; i < d.src.length; i++) {
      const gap = Math.abs(i / d.src.length - j / d.w.length); // originals and translations run roughly in parallel
      let q = prob(d.src[i], w) * Math.exp(-4 * gap);
      const k = h?.get(d.src[i]); if (k) q = q * 6 + 0.04 * k * Math.exp(-4 * gap);
      out[i] = q; sum += q;
    }
    // No counterpart: words that are common everywhere need more evidence
    out[d.src.length] = (table || prior.size ? 0.35 * (freq.get(w) / total) : 0) + 1e-6; sum += out[d.src.length];
    for (let i = 0; i < out.length; i++) out[i] /= sum;
    return out;
  };
  for (let r = 0; r < rounds; r++) {
    const next = new Map();
    for (const d of data) for (let j = 0; j < d.w.length; j++) { const q = score(d, j); for (let i = 0; i < d.src.length; i++) if (q[i] > 0.01) bump(next, d.src[i], d.w[j], q[i]); }
    table = norm(next);
  }
  const out = new Map();
  for (const d of data) {
    const tags = [];
    for (let j = 0; j < d.w.length; j++) {
      const q = score(d, j), by = new Map(); for (let i = 0; i < d.src.length; i++) by.set(d.src[i], (by.get(d.src[i]) ?? 0) + q[i]);
      let best = 0, bs = 0; for (const [s, x] of by) if (x > best) { best = x; bs = s; }
      if (best > cut) tags.push([d.tk[j].a, d.tk[j].z - d.tk[j].a, bs]);
    }
    out.set(d.v, tags);
  }
  return out;
}

/** Compares with a hand-tagged text, word by word. */
export function measure(texts, got, gold) {
  const n = { all: [0, 0, 0, 0], long: [0, 0, 0, 0] }; // same, other, extra, wanted
  const wrong = new Map();
  for (const [v, g] of gold) {
    const mine = got.get(v); if (!mine) continue;
    const mark = (tags) => { const m = new Map(); for (const [o, len, s] of tags) for (const t of tokens(texts.get(v).slice(o, o + len))) m.set(o + t.a, [s, t.w]); return m; };
    const a = mark(mine), b = mark(g);
    for (const [k, [s, w]] of a) { const r = b.get(k), i = !r ? 2 : r[0] === s ? 0 : 1; n.all[i]++; if (w.length > 3) n.long[i]++; if (i === 1) { const x = `${w}: ${s} for ${r[0]}`; wrong.set(x, (wrong.get(x) ?? 0) + 1); } }
    for (const [, w] of b.values()) { n.all[3]++; if (w.length > 3) n.long[3]++; }
  }
  const f = (x) => (x * 100).toFixed(1) + '%', say = ([s, o, x, w]) => `agrees ${f(s / (s + o))}, covers ${f(s / w)} (${x} extra)`;
  return { text: `${say(n.all)}; 4+ letters: ${say(n.long)}`, wrong: [...wrong].sort((x, y) => y[1] - x[1]).slice(0, 8).map((x) => x.join(' ×')).join(', ') };
}
