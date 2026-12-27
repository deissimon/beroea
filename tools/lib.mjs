import { readFileSync, readdirSync, rmSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { inflateSync } from 'node:zlib';
import { BOOKS, findBook, vid } from '../src/lib/bible/books.ts';

export const ROOT = join(import.meta.dirname, '..');
export const RAW = join(ROOT, 'data/raw');
export const DIST = join(ROOT, 'data/dist');
export const read = (p, enc = 'utf8') => readFileSync(join(RAW, p), enc);
export const lines = (p) => read(p).replace(/^\uFEFF/, '').split(/\r?\n/);
export const STEP = new Map(BOOKS.map((b) => [b.code, b.n]));
export const OSIS = new Map(BOOKS.map((b) => [b.osis, b.n]));

/** "Gen.1.1", "Bible:Gen.1.1", "1Kgs.2.3" → vid, or 0 */
export function osisVid(s) {
  const m = s.replace(/^Bible:/, '').match(/^([1-3]?[A-Za-z]+)\.(\d+)(?:\.(\d+))?/);
  if (!m) return 0;
  const b = OSIS.get(m[1]) ?? STEP.get(m[1].toUpperCase()) ?? findBook(m[1])?.n;
  return b ? vid(b, +m[2], m[3] ? +m[3] : 0) : 0;
}

export function openOut(name) {
  mkdirSync(DIST, { recursive: true });
  const p = join(DIST, name);
  for (const s of ['', '-journal', '-wal', '-shm']) rmSync(p + s, { force: true });
  const db = new DatabaseSync(p);
  db.exec('PRAGMA page_size=8192; PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF; BEGIN');
  return db;
}
export function finish(db) {
  db.exec("COMMIT; ANALYZE; VACUUM; PRAGMA journal_mode=DELETE;");
  db.close();
}

const SKIP = /^(id|ide|h|toc\d|mt\d?|cl|r|mr|sr|ip|is\d?|ili\d?|im|imi|ib|iex|iot|io\d?|rem|sts|usfm|periph)$/;
const HEAD = /^(s\d?|ms\d?|d|sp|qa)$/;
const CHAR = /^\+?(w|add|nd|wj|qs|it|bd|bdit|sc|tl|k|bk|wh|qac|sig|sls|em|no|sup|pn|rq|fv)$/;

/**
 * Reads one USFM book. Calls emit({c, v, text, tags, breaks, heads, notes, red, added}) per verse.
 * tags is a flat list: gap since the previous tag's end, length, Strong's number.
 */
export function parseUsfm(src, emit) {
  let c = 0, cur = null, pendB = [], pendH = [], mode = 'skip', head = null, note = null, noteOn = false, inNote = false, inX = false;
  let strong = null, wStart = 0, red = -1, add = -1;
  const flush = () => {
    if (cur && cur.text.trim()) {
      cur.text = cur.text.trimEnd();
      emit(cur);
    }
    cur = null;
  };
  const start = (v, sub = '') => { flush(); cur = { c, v, sub, text: '', tags: [], breaks: [], heads: [], notes: [], red: [], added: [], last: 0 }; };
  const put = (t) => {
    if (t.includes('¶')) { t = t.replace(/¶\s*/g, ''); pendB.push('p'); }
    t = t.replace(/\s+/g, ' ');
    if (!cur) return;
    if (t.startsWith(' ') && (!cur.text || cur.text.endsWith(' '))) t = t.slice(1);
    if (!t) return;
    if (t.trim()) {
      for (const b of pendB) cur.breaks.push([cur.text.length, b]);
      for (const h of pendH) cur.heads.push([cur.text.length, ...h]);
      pendB = []; pendH = [];
    }
    cur.text += t;
  };
  for (const m of src.matchAll(/\\(\+?[a-z]+\d?)(?:(\*)|[ \r\n]?)|[^\\]+/g)) {
    const [raw, mk, close] = m;
    if (mk === undefined) {
      if (inX) continue;
      if (inNote) { if (noteOn) note += raw; continue; }
      if (mode === 'c') { c = parseInt(raw); mode = 'skip'; continue; }
      if (mode === 'v') {
        const k = raw.match(/^\s*(\d+)([a-z]?)\S*\s*/);
        start(+k[1], k[2]); mode = 'text'; put(raw.slice(k[0].length)); continue;
      }
      const plain = strong !== null ? raw.split('|')[0] : raw;
      if (strong !== null) { const a = raw.match(/strong="([^"]+)"/); if (a) strong = a[1]; }
      if (head) { head[1] += plain.replace(/\s+/g, ' '); continue; }
      if (mode === 'text') put(plain);
      continue;
    }
    const k = mk.replace('+', '');
    if (k === 'f') { if (close) { inNote = false; if (cur && note.trim()) cur.notes.push([cur.text.length, note.replace(/\s+/g, ' ').trim()]); } else { inNote = true; noteOn = false; note = ''; } continue; }
    if (k === 'x') { inX = !close; continue; }
    if (inX) continue;
    if (inNote) { if (/^(ft|fq|fqa|fk|fl|it|bk|wh|w)$/.test(k)) noteOn = true; else if (k === 'fr') noteOn = false; continue; }
    if (k === 'w') {
      if (!close) { strong = ''; wStart = cur?.text.length ?? 0; }
      else {
        if (strong && cur && !head && cur.text.length > wStart) {
          for (const s of strong.split(/[ ,]+/)) cur.tags.push([wStart, cur.text.length - wStart, s]);
        }
        strong = null;
      }
      continue;
    }
    if (CHAR.test(mk)) {
      if (cur && !head) {
        if (k === 'wj') { if (!close) red = cur.text.length; else if (red >= 0) { cur.red.push([red, cur.text.length]); red = -1; } }
        if (k === 'add') { if (!close) add = cur.text.length; else if (add >= 0) { cur.added.push([add, cur.text.length]); add = -1; } }
      }
      continue;
    }
    if (close) continue;
    // Block markers
    if (head) { if (head[1].trim()) { head[1] = head[1].trim(); if (head[0] === 'title') { start(0); put(head[1]); flush(); } else pendH.push(head); } head = null; }
    if (k === 'c') { flush(); mode = 'c'; pendB = []; }
    else if (k === 'v') mode = 'v';
    else if (SKIP.test(k)) mode = cur ? 'skipto' : 'skip';
    else if (HEAD.test(k)) head = [k === 'd' && !cur ? 'title' : k, ''];
    else { pendB.push(k); if (cur) mode = 'text'; }
  }
  flush();
}

/**
 * SWORD Bibles (zText): calls emit(vid, markup) for one testament.
 * The file has one slot per verse and no numbers, so the number of verses in each chapter of the KJV must be known.
 * @param chapters [[book, chapter, verses], …] in order
 */
export function swordBible(base, testament, chapters, emit) {
  const f = (x) => readFileSync(join(RAW, 'sword', base, testament + x)), at = f('.bzs'), idx = f('.bzv'), dat = f('.bzz'), cache = new Map();
  const slot = (i) => {
    const b = idx.readUInt32LE(i * 10), o = idx.readUInt32LE(i * 10 + 4), n = idx.readUInt16LE(i * 10 + 8); if (!n) return '';
    if (!cache.has(b)) { const p = at.readUInt32LE(b * 12); cache.set(b, inflateSync(dat.subarray(p, p + at.readUInt32LE(b * 12 + 4)))); }
    return cache.get(b).subarray(o, o + n).toString('utf8');
  };
  let i = 2, book = 0; // two slots for the module and the testament, then one for every book and every chapter
  for (const [b, c, n] of chapters) { if (b !== book) { book = b; i++; } i++; for (let v = 1; v <= n; v++) { const t = slot(i++); if (t) emit(b * 1e6 + c * 1e3 + v, t); } }
  if (i * 10 !== idx.length) throw new Error(`${base}: ${idx.length / 10} slots, expected ${i}`);
}

/** SWORD dictionaries: compressed (zLD) and plain (RawLD). */
export function swordDict(base, compressed, enc = 'utf8') {
  const f = (x) => readFileSync(join(RAW, 'sword', base + x));
  const idx = f('.idx'), dat = f('.dat'), out = [];
  if (!compressed) {
    for (let i = 0; i + 6 <= idx.length; i += 6) {
      const r = dat.subarray(idx.readUInt32LE(i), idx.readUInt32LE(i) + idx.readUInt16LE(i + 4));
      const nl = r.indexOf(10);
      out.push([r.subarray(0, nl).toString(enc).trim(), r.subarray(nl + 1).toString(enc)]);
    }
    return out;
  }
  const zdx = f('.zdx'), zdt = f('.zdt'), cache = new Map();
  for (let i = 0; i + 8 <= idx.length; i += 8) {
    const o = idx.readUInt32LE(i), r = dat.subarray(o, o + idx.readUInt32LE(i + 4));
    const nl = r.indexOf(10);
    if (nl < 0 || r.length < nl + 9) continue;
    const blk = r.readUInt32LE(nl + 1), e = r.readUInt32LE(nl + 5);
    if (!cache.has(blk)) { const p = zdx.readUInt32LE(blk * 8); cache.set(blk, inflateSync(zdt.subarray(p, p + zdx.readUInt32LE(blk * 8 + 4)))); }
    const b = cache.get(blk), eo = b.readUInt32LE(4 + e * 8);
    out.push([r.subarray(0, nl).toString(enc).replace(/\\?\r?$/, '').trim(), b.subarray(eo, eo + b.readUInt32LE(8 + e * 8)).toString(enc).replace(/\0+$/, '')]);
  }
  return out;
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß', laquo: '«', raquo: '»', bdquo: '„', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', sbquo: '‚', ndash: '–', mdash: '—', hellip: '…', eacute: 'é', egrave: 'è', agrave: 'à', ecirc: 'ê', euml: 'ë', sect: '§', acute: '´', copy: '©', dagger: '†', frac12: '½' };
export const unent = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&([a-z]+\d*);/gi, (m, n) => ENT[n] ?? m);
export const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Turns the markup of any source into a tiny safe subset: b i br p and <a data-r="start-end"> / <a data-k="KEY">.
 * Everything else is dropped and all text is escaped, so the app can show the result as it is.
 */
export function cleanHtml(src, { refOf = () => null, keyOf = () => null } = {}) {
  let out = ''; const stack = [];
  for (const m of src.matchAll(/<(\/)?([a-zA-Z][\w]*)([^>]*)>|[^<]+|</g)) {
    if (!m[2]) { out += esc(unent(m[0])); continue; }
    const t = m[2].toLowerCase(), attr = m[3];
    if (m[1]) {
      const i = stack.findLastIndex((x) => x[0] === t);
      if (i >= 0) for (const x of stack.splice(i).reverse()) out += x[1];
      continue;
    }
    if (t === 'br' || t === 'lb') { out += '<br>'; continue; }
    if (attr.endsWith('/')) continue;
    const open = (a, z) => { out += a; stack.push([t, z]); };
    if (t === 'p') open('<p>', '</p>');
    else if (t === 'b' || t === 'title' || t === 'head') open('<b>', '</b>');
    else if (t === 'i' || t === 'em' || t === 'foreign') open('<i>', '</i>');
    else if (t === 'ref' || t === 'scripref' || t === 'strong' || t === 'a') {
      const r = refOf(attr, t), k = r ? null : keyOf(attr, t);
      if (r) open(`<a data-r="${r}">`, '</a>'); else if (k) open(`<a data-k="${esc(k)}">`, '</a>'); else open('', '');
    } else open('', '');
  }
  for (const x of stack.reverse()) out += x[1];
  return out.replace(/(<br>\s*){3,}/g, '<br><br>').replace(/\s+/g, ' ').trim();
}
export const usfmFiles = (id) => readdirSync(join(RAW, 'ebible', id)).filter((f) => f.endsWith('.usfm')).sort();
