import { BOOKS, findBook, vid } from './books.ts';
import { fold, HEB } from './fold.ts';
import { parseRefs, type Range } from './refs.ts';

export interface Query {
  match: string;            // FTS5 expression, '' if there is nothing to look for
  terms: { text: string; prefix: boolean }[]; // folded, for marking hits
  strongs: number[];
  morph: { strong: number; like: string }[];
  scope: Range[];
}
const SCOPES: Record<string, [number, number]> = {
  at: [1, 39], ot: [1, 39], nt: [40, 66], tora: [1, 5], torah: [1, 5], mose: [1, 5], pentateuch: [1, 5], evangelien: [40, 43], gospels: [40, 43],
  paulus: [45, 57], paul: [45, 57], propheten: [23, 39], prophets: [23, 39], weisheit: [18, 22], wisdom: [18, 22], briefe: [45, 65], letters: [45, 65], geschichte: [6, 17], history: [6, 17],
};
export function parseScope(s: string): Range[] {
  const k = SCOPES[s.toLowerCase()];
  if (k) return [{ start: vid(k[0], 0, 0), end: vid(k[1], 999, 999) }];
  const m = s.match(/^(\D+)-(\D+)$/), a = m && findBook(m[1]), z = m && findBook(m[2]);
  if (a && z) return [{ start: vid(a.n, 0, 0), end: vid(z.n, 999, 999) }];
  const b = findBook(s);
  return b ? [{ start: vid(b.n, 0, 0), end: vid(b.n, 999, 999) }] : parseRefs(s);
}
const strongInt = (s: string) => +s.slice(1) + (/^h/i.test(s) ? HEB : 0);

/**
 * liebe gott        both words            "eingeborene sohn"   exact phrase
 * liebe | gnade     either                -gesetz              without
 * gnad*             beginning             ~3 glaube werke      at most 3 words apart
 * G26  H2617        original word         G25@V-A              original word with a grammatical form
 * in:nt  in:röm  in:"Joh 1-3"             where to look
 */
export function parseQuery(input: string): Query {
  const q: Query = { match: '', terms: [], strongs: [], morph: [], scope: [] };
  let src = input.normalize('NFC').replace(/[“”„«»]/g, '"');
  src = src.replace(/\bin:(?:"([^"]*)"|(\S+))/gi, (_, a, b) => { q.scope.push(...parseScope(a ?? b)); return ' '; });
  let near = 0;
  src = src.replace(/(?:^|\s)~(\d+)(?=\s|$)/, (_, n) => { near = +n; return ' '; });
  const groups: string[][] = [[]], nots: string[] = [], nearTerms: string[] = [];
  let joinOr = false;
  for (const m of src.matchAll(/(-)?(?:"([^"]*)"?|(\S+))/g)) {
    const [, minus, phrase, word] = m;
    if (word === '|' || word === 'OR' || word === 'ODER') { joinOr = true; continue; }
    if (word === 'AND' || word === 'UND') continue;
    let e = '';
    const sm = word?.match(/^([gh]\d{1,5})(?:@(\S+))?$/i);
    if (sm) {
      const s = strongInt(sm[1]);
      if (sm[2]) { q.morph.push({ strong: s, like: sm[2].toUpperCase().replace(/[%_]/g, '').replace(/\?/g, '_').replace(/\*/g, '%') + '%' }); if (!minus) q.strongs.push(s); }
      else if (!minus) q.strongs.push(s);
      e = `s:${(s >= HEB ? 'h' + (s - HEB) : 'g' + s)}`;
    } else {
      const raw = fold(phrase ?? word), prefix = phrase === undefined && /\*$/.test(raw);
      const ws = raw.match(/[\p{L}\p{N}]+/gu); if (!ws) continue;
      e = `t:"${ws.join(' ')}"${prefix ? '*' : ''}`;
      if (!minus) { q.terms.push({ text: ws.join(' '), prefix }); nearTerms.push(`"${ws.join(' ')}"${prefix ? '*' : ''}`); }
    }
    if (minus) nots.push(e);
    else if (joinOr) groups.at(-1)!.push(e);
    else if (groups.at(-1)!.length) groups.push([e]);
    else groups.at(-1)!.push(e);
    joinOr = false;
  }
  const pos = near && nearTerms.length > 1 ? [`t:NEAR(${nearTerms.join(' ')}, ${near})`, ...groups.flat().filter((e) => e.startsWith('s:'))] : groups.filter((g) => g.length).map((g) => (g.length > 1 ? `(${g.join(' OR ')})` : g[0]));
  if (pos.length) q.match = pos.join(' AND ') + nots.map((n) => ` NOT ${n}`).join('');
  return q;
}

/** Marks where the terms of a query stand in a verse: [start, end] pairs on the original text. */
export function findHits(text: string, terms: Query['terms']): [number, number][] {
  if (!terms.length) return [];
  const words: { s: number; e: number; f: string }[] = [];
  for (const m of text.matchAll(/[\p{L}\p{M}\p{N}]+/gu)) for (const f of fold(m[0]).split(' ')) words.push({ s: m.index, e: m.index + m[0].length, f: f.normalize('NFD').replace(/\p{M}/gu, '') });
  const out: [number, number][] = [];
  for (const t of terms) {
    const ws = t.text.split(' ');
    for (let i = 0; i + ws.length <= words.length; i++)
      if (ws.every((w, k) => (t.prefix && k === ws.length - 1 ? words[i + k].f.startsWith(w) : words[i + k].f === w))) out.push([words[i].s, words[i + ws.length - 1].e]);
  }
  return out.sort((a, b) => a[0] - b[0]);
}
export const bookRange = (n: number): Range => ({ start: vid(n, 0, 0), end: vid(n, 999, 999) });
export const TESTAMENTS = { ot: BOOKS.slice(0, 39), nt: BOOKS.slice(39) };
