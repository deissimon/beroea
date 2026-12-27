import type { Verse } from '../queries.ts';
/** A verse cut into runs that each have one look: where every tag, mark and note begins or ends. */
export interface Piece { t: string; s: string; red: boolean; add: boolean; hit: boolean; note: string | null; brk: string | null; head: [string, string][] }
export function pieces(v: Verse, hits: [number, number][] = [], strongs: number[] = []): Piece[] {
  const f = v.fmt, cuts = new Set([0, v.text.length]);
  for (const [a, z] of [...v.tags, ...(f.j ?? []), ...(f.a ?? []), ...hits]) { cuts.add(a); cuts.add(z); }
  for (const [a] of [...(f.n ?? []), ...(f.b ?? []), ...(f.h ?? [])]) cuts.add(Math.min(a, v.text.length));
  const at = [...cuts].sort((a, b) => a - b), out: Piece[] = [];
  const within = (l: number[][] | undefined, a: number) => !!l?.some(([s, e]) => a >= s && a < e);
  for (let i = 0; i < at.length; i++) {
    const a = at[i], z = at[i + 1] ?? a, last = i === at.length - 1;
    const s = last ? [] : v.tags.filter(([x, y]) => a >= x && a < y).map((x) => x[2]);
    const p: Piece = {
      t: v.text.slice(a, z), s: s.join(' '), red: within(f.j, a), add: within(f.a, a), hit: within(hits, a) || s.some((x) => strongs.includes(x)),
      note: f.n?.filter((n) => Math.min(n[0], v.text.length) === a).map((n) => n[1]).join(' ') || null,
      brk: last ? null : f.b?.filter((b) => b[0] === a).at(-1)?.[1] ?? null, head: last ? [] : (f.h ?? []).filter((h) => h[0] === a).map((h) => [h[1], h[2]]),
    };
    if (p.t || p.note) out.push(p);
  }
  return out;
}
