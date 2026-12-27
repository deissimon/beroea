import { BOOKS, ALL_NAMES, findBook, bookByNo, norm, unvid, vid, type Lang } from './books.ts';

/** An inclusive stretch of verses. A whole chapter ends at verse 999. */
export interface Range { start: number; end: number }

const DASH = '[-–—]';
// "3,16-18.20" · "3:16-18, 20" · "3" · "3-4" · "3,16-4,2" — German and English notation alike.
const PART = `\\d{1,3}(?:\\s?[:,.]\\s?\\d{1,3}[a-c]?)?`;

function parseNumbers(book: number, src: string): Range[] {
  const out: Range[] = [];
  const max = bookByNo(book)!.ch;
  let chapter = max === 1 ? 1 : 0;
  for (const seg of src.split(';')) {
    let s = seg.replace(/\s+/g, '').replace(/[a-c](?=$|[^a-z])/gi, '').replace(/(\d)ff?\b\.?/g, '$1+');
    if (!s) continue;
    let sepSeen = false;
    const cv = s.match(/^(\d+)[:,.](?=\d)/);
    if (cv && (max > 1 || cv[1] === '1')) { chapter = +cv[1]; s = s.slice(cv[0].length); sepSeen = true; }
    if (!sepSeen && max > 1) {
      // Whole chapters: "3" or "3-4"
      const m = s.match(new RegExp(`^(\\d+)(?:${DASH}(\\d+)(?:[:,.](\\d+))?)?`));
      if (!m) continue;
      chapter = +m[1];
      if (chapter < 1 || chapter > max) continue;
      const last = Math.min(m[2] ? +m[2] : chapter, max);
      out.push({ start: vid(book, chapter, 0), end: vid(book, last, m[3] ? +m[3] : 999) });
      continue;
    }
    if (chapter < 1 || chapter > max) continue;
    for (const item of s.split(/[.,]/)) {
      const m = item.match(new RegExp(`^(\\d+)(\\+)?(?:${DASH}(?:(\\d+):)?(\\d+))?$`));
      if (!m) {
        const nc = item.match(/^(\d+):(\d+)(?:[-–—](\d+))?$/); // "3:16, 4:2"
        if (nc && +nc[1] <= max) { chapter = +nc[1]; out.push({ start: vid(book, chapter, +nc[2]), end: vid(book, chapter, +(nc[3] ?? nc[2])) }); }
        continue;
      }
      const v = +m[1];
      const endC = m[3] ? Math.min(+m[3], max) : chapter;
      const end = m[2] ? vid(book, chapter, 999) : vid(book, endC, m[4] ? +m[4] : v);
      if (end >= vid(book, chapter, v)) out.push({ start: vid(book, chapter, v), end });
      if (m[3]) chapter = endC;
    }
  }
  return out;
}

/** Parses what a person types: "Joh 3,16", "1 cor 13", "ps 23; röm 8,28-30". Returns [] if it is not a reference. */
export function parseRefs(input: string): Range[] {
  const out: Range[] = [];
  let book = 0;
  // "3,16-4,2": turn the German second separator into ':' so that the comma stays a list sign elsewhere
  const src = input.trim().replace(new RegExp(`(\\d\\s?${DASH}\\s?\\d{1,3})\\s?,\\s?(\\d)`, 'g'), (m, a, b, off, all) =>
    /[:.]\s?\d+\s?[-–—]/.test(all.slice(Math.max(0, off - 4), off + 3)) ? m : `${a}:${b}`);
  for (const seg of src.split(';')) {
    const m = seg.trim().match(/^((?:[1-5]|i{1,3})?\.?\s?[a-zäöüß][a-zäöüß.\s]*?)?\.?\s*(\d.*)?$/i);
    if (!m || (!m[1] && !m[2])) return [];
    if (m[1]) {
      let name = m[1];
      let nums = m[2];
      const b = findBook(name);
      if (!b) return [];
      book = b.n;
      if (!nums) { out.push({ start: vid(book, 1, 0), end: vid(book, 1, 999) }); continue; }
      if (!/^\d[\d\s:,.\-–—+a-cf]*$/i.test(nums)) return [];
      const r = parseNumbers(book, nums);
      if (!r.length) return [];
      out.push(...r);
    } else {
      if (!book || !/^\d[\d\s:,.\-–—+a-cf]*$/i.test(m[2])) return [];
      out.push(...parseNumbers(book, m[2]));
    }
  }
  return out;
}

const names = [...new Set([...BOOKS.flatMap((b) => [b.en, b.de, b.abEn, b.abDe, b.osis, b.code]), ...BOOKS.flatMap((b) => b.alias).filter((a) => a.replace(/^\d/, '').length > 1)])]
  .filter((n) => !['is', 'am', 'so', 'he', 'de', 'es', 'co', 'an', 'off', 'la', 'je', 'da', 'ho', 'ja', 'ne', 'na', 'ti', 'song', 'pro', 'act', 'mar', 'pp', 'hi', 'ex', 're', 'jam', 'mal'].includes(n))
  .concat(['Ex', 'Is', 'Hi', 'Mal', 'Am', 'Act', 'Pro', 'Jam', 'Sol', 'Plm', 'Joh'])
  .map((n) => n.replace(/^(\d)\.?\s?/, '$1\\.?\\s?').replace(/ (?=\w)/g, '\\s'))
  .sort((a, b) => b.length - a.length);
const cap = (n: string) => n.replace(/^((?:\d\\\.\?\\s\?)?)([a-zäöü])/, (_, p, c) => p + `[${c}${c.toUpperCase()}]`);
const NUMS = `${PART}(?:\\s?${DASH}\\s?${PART})?(?:ff?\\b)?(?:(?:\\s?;\\s?\\d{1,3}\\s?[:,]\\s?|\\s?,\\s?|\\.)\\d{1,3}(?![\\d:.]?\\d*\\s?[A-Za-zäöü])(?:\\s?${DASH}\\s?${PART})?(?:ff?\\b)?)*`;
const FINDER = new RegExp(`(?<![\\p{L}\\d])(${names.map(cap).join('|')})\\.?\\s?(${NUMS})(?!\\d)`, 'gu');

export interface FoundRef extends Range { index: number; length: number }
/** Finds references inside running text (commentaries, notes, sermons). */
export function findRefs(text: string): FoundRef[] {
  const out: FoundRef[] = [];
  for (const m of text.matchAll(FINDER)) {
    const b = findBook(m[1]);
    if (!b) continue;
    const r = parseNumbers(b.n, m[2].replace(new RegExp(`(${DASH}\\d{1,3}),(\\d)`), '$1,$2'));
    if (r.length) out.push({ index: m.index, length: m[0].trimEnd().length, start: r[0].start, end: r[0].end });
  }
  return out;
}

/** Writes a range the way readers of that language do: "Joh 3,16–18" / "John 3:16–18". */
export function formatRef(start: number, end: number = start, lang: Lang = 'de', long = false): string {
  const a = unvid(start), z = unvid(end);
  const bk = bookByNo(a.b);
  if (!bk) return '';
  const name = lang === 'de' ? (long ? bk.de : bk.abDe) : long ? bk.en : bk.abEn;
  const sep = lang === 'de' ? ',' : ':';
  if (a.c === 0) return name;
  if (a.v === 0 && z.v === 999) return a.c === z.c ? `${name} ${a.c}` : `${name} ${a.c}–${z.c}`;
  const v = a.v || 1;
  if (start === end) return `${name} ${a.c}${sep}${v}`;
  if (z.v === 999) return `${name} ${a.c}${sep}${v}ff`;
  return a.c === z.c ? (v === z.v ? `${name} ${a.c}${sep}${v}` : `${name} ${a.c}${sep}${v}–${z.v}`) : `${name} ${a.c}${sep}${v}–${z.c}${sep}${z.v}`;
}

/** Book names that start with what has been typed so far. */
export function suggestBooks(q: string, lang: Lang) {
  const k = norm(q);
  if (!k) return [];
  return BOOKS.filter((b) => norm(b[lang]).startsWith(k) || norm(b[lang]).replace(/^\d/, '').startsWith(k) || ALL_NAMES.includes(k) && findBook(q) === b);
}
