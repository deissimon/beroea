// Everything the app asks the databases. The same SQL runs in rusqlite, SQLite WASM and the tests.
import type { Driver, Param } from './db/types.ts';
import { unvid, vid } from './bible/books.ts';
import { parseQuery, type Query } from './bible/search.ts';
import type { Range } from './bible/refs.ts';
import { fold, HEB } from './bible/fold.ts';

const TR = 1e8, ART = 10_000_000;
export interface Translation { id: number; code: string; name: string; lang: string; year: string; tagged: number; license: string; source: string }
export interface Fmt { /** verse number in the edition's own counting */ o?: string; b?: [number, string][]; h?: [number, string, string][]; n?: [number, string][]; j?: [number, number][]; a?: [number, number][] }
export interface Verse { tr: number; id: number; text: string; tags: [number, number, number][]; fmt: Fmt }
export interface Word { id: number; w: string; tl: string; gl: string; strong: number; sense: string; morph: string; pre: string | null; ed: string | null; de?: string | null }
export interface Lex { id: string; strong: number; lemma: string; tl: string; pos: string; gloss: string; de: string | null; def: string; n: number }
export interface Entity { id: number; kind: string; name: string; de: string | null; key: string; brief: string | null; body: string; rel: any; strongs: string; n: number; lat: number | null; lon: number | null; sure: number | null; type: string | null }
export interface Work { id: number; code: string; kind: string; name: string; author: string; year: number; lang: string; license: string; source: string; n: number }
export interface Note { id: number; work: number; a: number; z: number; text: string }

const verse = (r: any): Verse => {
  const tags: Verse['tags'] = [];
  if (r.tags) { const f = JSON.parse(r.tags) as number[]; let p = 0; for (let i = 0; i < f.length; i += 3) { const s = p + f[i]; tags.push([s, s + f[i + 1], f[i + 2]]); p = s + f[i + 1]; } }
  return { tr: Math.floor(r.id / TR), id: r.id % TR, text: r.text, tags, fmt: r.fmt ? JSON.parse(r.fmt) : {} };
};
const marks = (n: number) => Array(n).fill('?').join(',');
const like = (s: string) => s.replace(/[\\%_]/g, '\\$&');

export const makeQueries = (d: Driver) => {
  const core = <T = any>(sql: string, ...p: Param[]) => d.query<T>('core', sql, p);
  const lib = async <T = any>(sql: string, ...p: Param[]): Promise<T[]> => (d.hasLibrary ? d.query<T>('library', sql, p) : []);
  let worksP: Promise<Work[]> | undefined;
  const q = {
    translations: () => core<Translation>('SELECT * FROM translation ORDER BY id'),
    sources: () => core<{ name: string; license: string; url: string; what: string }>('SELECT * FROM source'),
    works: () => (worksP ??= lib<Work>('SELECT * FROM work ORDER BY id')),

    async verses(tr: number, r: Range): Promise<Verse[]> {
      return (await core('SELECT * FROM verse WHERE id BETWEEN ? AND ? ORDER BY id', tr * TR + r.start, tr * TR + r.end)).map(verse);
    },
    /** One verse in every translation. */
    async compare(id: number, trs: number[]): Promise<Verse[]> {
      return (await core(`SELECT * FROM verse WHERE id IN (${marks(trs.length)})`, ...trs.map((t) => t * TR + id))).map(verse).sort((a, b) => trs.indexOf(a.tr) - trs.indexOf(b.tr));
    },
    async versesById(tr: number, ids: number[]): Promise<Verse[]> {
      const out: Verse[] = [];
      for (let i = 0; i < ids.length; i += 400) { const part = ids.slice(i, i + 400); out.push(...(await core(`SELECT * FROM verse WHERE id IN (${marks(part.length)}) ORDER BY id`, ...part.map((x) => tr * TR + x))).map(verse)); }
      return out;
    },
    words: (r: Range) => core<Word>('SELECT w.*, l.de FROM word w LEFT JOIN lex l ON l.strong = w.strong AND l.main = 1 WHERE w.id BETWEEN ? AND ? ORDER BY w.id', r.start * 100, r.end * 100 + 99),

    chapterSizes: async () => new Map((await core<{ c: number; n: number }>(`SELECT (id - ${TR}) / 1000 * 1000 c, sum(length(text)) n FROM verse WHERE id < ${2 * TR} GROUP BY c`)).map((r) => [r.c, r.n])),

    // ── Search ──
    async search(input: string, tr: number, extra: Range[] = [], limit = 200, offset = 0) {
      const pq: Query = parseQuery(input);
      const scope = extra.length ? extra : pq.scope;
      if (!pq.match) return { query: pq, total: 0, verses: [] as Verse[], books: [] as { b: number; n: number }[] };
      const rs = (scope.length ? scope : [{ start: 0, end: TR - 1 }]);
      const where = `fts MATCH ? AND (${rs.map(() => 'rowid BETWEEN ? AND ?').join(' OR ')})`;
      const p: Param[] = [pq.match, ...rs.flatMap((r) => [tr * TR + r.start, tr * TR + r.end])];
      let cond = where;
      for (const m of pq.morph) {
        // Hebrew codes carry one letter for the language in front
        cond += ' AND rowid - ? IN (SELECT DISTINCT id / 100 FROM word WHERE strong = ? AND upper(morph) LIKE ?)';
        p.push(tr * TR, m.strong, (m.strong >= HEB ? '%' : '') + m.like);
      }
      const books = await core<{ b: number; n: number }>(`SELECT (rowid - ${tr * TR}) / 1000000 b, count(*) n FROM fts WHERE ${cond} GROUP BY b ORDER BY b`, ...p);
      const rows = await core(`SELECT v.* FROM (SELECT rowid r FROM fts WHERE ${cond} ORDER BY rowid LIMIT ? OFFSET ?) JOIN verse v ON v.id = r ORDER BY v.id`, ...p, limit, offset);
      return { query: pq, total: books.reduce((a, x) => a + x.n, 0), verses: rows.map(verse), books };
    },
    async searchLibrary(input: string, limit = 60) {
      const pq = parseQuery(input);
      const terms = pq.terms.map((t) => `"${t.text}"${t.prefix ? '*' : ''}`).join(' AND ');
      if (!terms || !d.hasLibrary) return { query: pq, notes: [] as (Note & { snip: string })[], articles: [] as any[] };
      const rows = await lib<{ rowid: number }>('SELECT rowid FROM fts WHERE fts MATCH ? ORDER BY bm25(fts, 8.0, 1.0) LIMIT ?', terms, limit);
      const nid = rows.filter((r) => r.rowid < ART).map((r) => r.rowid), aid = rows.filter((r) => r.rowid > ART).map((r) => r.rowid - ART);
      const by = <T extends { id: number }>(xs: T[], ids: number[]) => xs.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
      const notes = nid.length ? by(await lib<Note>(`SELECT * FROM note WHERE id IN (${marks(nid.length)})`, ...nid), nid) : [];
      const articles = aid.length ? by(await lib(`SELECT * FROM article WHERE id IN (${marks(aid.length)})`, ...aid), aid) : [];
      return { query: pq, notes: notes.map((n) => ({ ...n, snip: snippet(n.text, pq.terms.map((t) => t.text)) })), articles: articles.map((a: any) => ({ ...a, snip: snippet(a.html.replace(/<[^>]+>/g, ' ').replace(/&\w+;/g, ' '), pq.terms.map((t) => t.text)) })) };
    },

    // ── Words ──
    lex: (strong: number) => core<Lex>('SELECT * FROM lex WHERE strong = ? ORDER BY main DESC, id', strong),
    lsj: async (id: string) => (await lib<{ html: string }>('SELECT html FROM lsj WHERE id IN (?, ?) ORDER BY id LIMIT 1', id, id.slice(0, 5)))[0]?.html,
    renderings: (strong: number, tr: number) => core<{ form: string; n: number }>('SELECT form, n FROM rendering WHERE strong = ? AND tr = ? ORDER BY n DESC', strong, tr),
    async wordStats(strong: number) {
      const books = await core<{ b: number; n: number }>('SELECT id / 100000000 b, count(*) n FROM word WHERE strong = ? GROUP BY b ORDER BY b', strong);
      const forms = await core<{ w: string; morph: string; n: number }>('SELECT w, morph, count(*) n FROM word WHERE strong = ? GROUP BY w, morph ORDER BY n DESC LIMIT 40', strong);
      return { total: books.reduce((a, x) => a + x.n, 0), books, forms };
    },
    async occurrences(strong: number, tr: number, limit = 100, offset = 0) {
      const ids = (await core<{ v: number }>('SELECT DISTINCT id / 100 v FROM word WHERE strong = ? ORDER BY v LIMIT ? OFFSET ?', strong, limit, offset)).map((r) => r.v);
      return q.versesById(tr, ids);
    },
    /** Lemmas by gloss (either language), transliteration or original spelling. */
    async findLemmas(s: string, limit = 12): Promise<Lex[]> {
      const k = s.trim().normalize('NFC'); if (!k) return [];
      const m = k.match(/^([gh])0*(\d+)$/i);
      if (m) return core<Lex>('SELECT * FROM lex WHERE strong = ? AND main = 1 LIMIT ?', +m[2] + (/h/i.test(m[1]) ? HEB : 0), limit);
      const f = like(k);
      return core<Lex>(`SELECT * FROM lex WHERE n > 0 AND main = 1 AND (lemma = ? OR tl LIKE ? ESCAPE '\\' OR gloss LIKE ? ESCAPE '\\' OR de LIKE ? ESCAPE '\\' OR de LIKE ? ESCAPE '\\')
        ORDER BY (de LIKE ? ESCAPE '\\') + (gloss = ?) + (gloss = 'to ' || ?) DESC, n DESC LIMIT ?`, k, f + '%', '%' + f + '%', f + '%', '%, ' + f + '%', f + '%', k, k, limit);
    },
    /** Words that share a verse with this one more often than chance would have it. */
    async companions(strong: number, limit = 16) {
      const heb = strong >= HEB;
      return core<{ strong: number; c: number; n: number; lemma: string; gloss: string; de: string; score: number }>(`
        WITH v AS MATERIALIZED (SELECT DISTINCT id / 100 v FROM word WHERE strong = ?1 LIMIT 3000),
        c AS (SELECT w.strong s, count(DISTINCT w.id / 100) c FROM v JOIN word w ON w.id BETWEEN v.v * 100 AND v.v * 100 + 99 WHERE w.strong <> ?1 GROUP BY 1 HAVING c > 2)
        SELECT l.strong, c.c, l.n, l.lemma, l.gloss, l.de, 1.0 * c.c * c.c / l.n score FROM c JOIN lex l ON l.strong = c.s AND l.main = 1 WHERE l.n > 2 AND l.n < ?2 ORDER BY score DESC LIMIT ?3`, strong, heb ? 4000 : 1500, limit);
    },

    // ── A passage ──
    async xrefs(r: Range, limit = 40) {
      return core<{ src: number; a: number; z: number; votes: number }>('SELECT * FROM xref WHERE src BETWEEN ? AND ? ORDER BY votes DESC LIMIT ?', r.start, r.end, limit);
    },
    entitiesIn: async (r: Range) => (await core<Entity & { first: number }>('SELECT e.*, min(v.vid) first FROM ent_verse v JOIN entity e ON e.id = v.ent WHERE v.vid BETWEEN ? AND ? GROUP BY e.id ORDER BY e.kind, first, e.n DESC', r.start, r.end)).map(ent),
    notes: (r: Range, work?: number) => lib<Note>(`SELECT * FROM note WHERE a <= ? AND z >= ? AND a >= ? ${work ? 'AND work = ' + Math.floor(work) : ''} ORDER BY work, a`, r.end, r.start, Math.floor(r.start / 1000) * 1000),
    bookIntros: (b: number) => lib<Note>('SELECT * FROM note WHERE a = ? ORDER BY work', vid(b, 0, 0)),
    /** Everything in the library that quotes or mentions the passage, though written about something else. */
    async citations(r: Range, limit = 60) {
      const rows = await lib<{ src: number; k: number }>('SELECT src, count(*) k FROM cite WHERE vid BETWEEN ? AND ? GROUP BY src LIMIT 4000', r.start, r.end);
      const aid = rows.filter((x) => x.src > ART).map((x) => x.src - ART), nid = rows.filter((x) => x.src < ART).map((x) => x.src);
      const articles = aid.length ? await lib<{ id: number; work: number; key: string; title: string }>(`SELECT id, work, key, title FROM article WHERE id IN (${marks(Math.min(aid.length, 900))}) ORDER BY work, title`, ...aid.slice(0, 900)) : [];
      const notes = nid.length ? await lib<Note>(`SELECT * FROM note WHERE id IN (${marks(Math.min(nid.length, 900))}) AND NOT (a <= ? AND z >= ?) ORDER BY work, a LIMIT ?`, ...nid.slice(0, 900), r.end, r.start, limit) : [];
      return { articles, notes };
    },
    /** The distinctive words of a passage: frequent here, rare elsewhere. */
    async keyWords(r: Range, limit = 12) {
      return core<{ strong: number; c: number; n: number; lemma: string; tl: string; gloss: string; de: string }>('SELECT w.strong, count(DISTINCT w.id) c, l.n, l.lemma, l.tl, l.gloss, l.de FROM word w JOIN lex l ON l.strong = w.strong AND l.main = 1 WHERE w.id BETWEEN ? AND ? AND l.n > 0 AND l.pos NOT LIKE \'%:T%\' AND l.pos NOT LIKE \'%PREP%\' AND l.pos NOT LIKE \'%CONJ%\' AND l.pos NOT LIKE \'%:P%\' GROUP BY w.strong ORDER BY 1.0 * count(DISTINCT w.id) / (l.n + 20) DESC LIMIT ?', r.start * 100, r.end * 100 + 99, limit);
    },
    /** Other passages that share the most rare words with this one. */
    async similar(r: Range, limit = 12) {
      const ws = (await core<{ strong: number; n: number }>('SELECT DISTINCT w.strong, l.n FROM word w JOIN lex l ON l.strong = w.strong AND l.main = 1 WHERE w.id BETWEEN ? AND ? AND l.n BETWEEN 2 AND 600', r.start * 100, r.end * 100 + 99)).slice(0, 60);
      if (!ws.length) return [];
      const rows = await core<{ v: number; strong: number }>(`SELECT DISTINCT id / 100 v, strong FROM word WHERE strong IN (${marks(ws.length)})`, ...ws.map((w) => w.strong));
      const w = new Map(ws.map((x) => [x.strong, Math.log(20000 / x.n)])), score = new Map<number, { s: number; k: number[] }>();
      for (const x of rows) { if (x.v >= r.start && x.v <= r.end) continue; const e = score.get(x.v) ?? { s: 0, k: [] }; e.s += w.get(x.strong)!; e.k.push(x.strong); score.set(x.v, e); }
      return [...score].filter(([, e]) => e.k.length > 1).sort((a, b) => b[1].s - a[1].s).slice(0, limit).map(([v, e]) => ({ vid: v, strongs: e.k, score: e.s }));
    },

    // ── People, places, topics ──
    async entity(id: number): Promise<Entity | undefined> { return (await core<Entity>('SELECT * FROM entity WHERE id = ?', id)).map(ent)[0]; },
    entitiesById: async (ids: number[]) => (ids.length ? (await core<Entity>(`SELECT * FROM entity WHERE id IN (${marks(ids.length)})`, ...ids)).map(ent).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)) : []),
    entityVerses: async (id: number) => (await core<{ vid: number }>('SELECT vid FROM ent_verse WHERE ent = ? ORDER BY vid', id)).map((r) => r.vid),
    async findEntities(s: string, limit = 10): Promise<Entity[]> {
      const k = like(s.trim()); if (!k) return [];
      return (await core<Entity>(`SELECT * FROM entity WHERE name LIKE ? ESCAPE '\\' OR de LIKE ? ESCAPE '\\' ORDER BY (name = ? COLLATE NOCASE OR de = ? COLLATE NOCASE) DESC, n DESC LIMIT ?`, k + '%', k + '%', s.trim(), s.trim(), limit)).map(ent);
    },
    places: async () => (await core<Entity>("SELECT id, kind, name, de, key, brief, '' body, '{}' rel, '' strongs, n, lat, lon, sure, type FROM entity WHERE lat IS NOT NULL ORDER BY n DESC")).map(ent),
    findArticles: (s: string, limit = 12) => lib<{ id: number; work: number; key: string; title: string }>(`SELECT id, work, key, title FROM article WHERE title LIKE ? ESCAPE '\\' ORDER BY title = ? COLLATE NOCASE DESC, length(title), work LIMIT ?`, like(s.trim()) + '%', s.trim(), limit),
    articlesNamed: (s: string) => lib<{ id: number; work: number; key: string; title: string; html: string }>('SELECT * FROM article WHERE title = ? COLLATE NOCASE OR title LIKE ? ORDER BY work', s, s + ' (%'),
    article: async (id: number) => (await lib<{ id: number; work: number; key: string; title: string; html: string }>('SELECT * FROM article WHERE id = ?', id))[0],
    articleByKey: async (work: number, key: string) => (await lib<{ id: number; work: number; key: string; title: string; html: string }>('SELECT * FROM article WHERE work = ? AND (key = ? COLLATE NOCASE OR title = ? COLLATE NOCASE) LIMIT 1', work, key, key))[0],
    articleIndex: (work: number, prefix: string, limit = 300) => lib<{ id: number; title: string }>(`SELECT id, title FROM article WHERE work = ? AND title LIKE ? ESCAPE '\\' ORDER BY title COLLATE NOCASE LIMIT ?`, work, like(prefix) + '%', limit),
  };
  return q;
};
export type Queries = ReturnType<typeof makeQueries>;
const ent = <T extends Entity>(e: T): T => ({ ...e, rel: e.rel ? JSON.parse(e.rel as unknown as string) : {} });

export function snippet(text: string, terms: string[], size = 220): string {
  const f = fold(text); let at = f.length === text.length ? terms.map((t) => f.indexOf(t)).filter((i) => i >= 0).sort((a, b) => a - b)[0] ?? 0 : Math.max(0, ...terms.map((t) => text.toLowerCase().indexOf(t)));
  const s = Math.max(0, at - 70), from = s ? text.indexOf(' ', s) + 1 : 0;
  return (from ? '… ' : '') + text.slice(from, from + size).replace(/\s+/g, ' ').trim() + (from + size < text.length ? ' …' : '');
}
export const chapterRange = (id: number): Range => { const { b, c } = unvid(id); return { start: vid(b, c, 0), end: vid(b, c, 999) }; };
