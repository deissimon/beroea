// Builds data/dist/core.db: Bibles, tagged originals, lexicon, cross references, people and places.
import { join } from 'node:path';
import { openOut, finish, read, lines, parseUsfm, swordBible, unent, usfmFiles, osisVid, STEP, cleanHtml } from './lib.mjs';
import { ancient } from './ancient.mjs';
import { germanName } from './names-de.mjs';
import { BOOKS, vid } from '../src/lib/bible/books.ts';
import { parseRefs } from '../src/lib/bible/refs.ts';
import { fold, strongToInt, HEB } from '../src/lib/bible/fold.ts';

const t0 = Date.now(), log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', ...a);
const db = openOut('core.db');
db.exec(`
CREATE TABLE translation(id INTEGER PRIMARY KEY, code TEXT, name TEXT, lang TEXT, year TEXT, tagged INT, license TEXT, source TEXT);
CREATE TABLE verse(id INTEGER PRIMARY KEY, text TEXT NOT NULL, tags TEXT, fmt TEXT);
CREATE VIRTUAL TABLE fts USING fts5(t, s, content='', tokenize="unicode61 remove_diacritics 2", prefix='2 3');
CREATE TABLE word(id INTEGER PRIMARY KEY, w TEXT, tl TEXT, gl TEXT, strong INT, sense TEXT, morph TEXT, pre TEXT, ed TEXT);
CREATE TABLE lex(id TEXT PRIMARY KEY, strong INT, lemma TEXT, tl TEXT, pos TEXT, gloss TEXT, de TEXT, def TEXT, n INT, main INT) WITHOUT ROWID;
CREATE TABLE rendering(strong INT, tr INT, form TEXT, n INT, PRIMARY KEY(strong, tr, n, form)) WITHOUT ROWID;
CREATE TABLE alias(old INT PRIMARY KEY, new INT);
CREATE TABLE xref(src INT, a INT, z INT, votes INT, PRIMARY KEY(src, votes, a, z)) WITHOUT ROWID;
CREATE TABLE entity(id INTEGER PRIMARY KEY, kind TEXT, name TEXT, de TEXT, key TEXT, brief TEXT, body TEXT, rel TEXT, strongs TEXT, n INT, lat REAL, lon REAL, sure INT, type TEXT);
CREATE TABLE ent_verse(vid INT, ent INT, PRIMARY KEY(vid, ent)) WITHOUT ROWID;
CREATE TABLE source(name TEXT, license TEXT, url TEXT, what TEXT);
`);

// ── Original texts ────────────────────────────────────────────────────────────
const insW = db.prepare('INSERT INTO word VALUES(?,?,?,?,?,?,?,?,?)');
const insV = db.prepare('INSERT INTO verse VALUES(?,?,?,?)');
const insF = db.prepare('INSERT INTO fts(rowid,t,s) VALUES(?,?,?)');
const insT = db.prepare('INSERT INTO translation VALUES(?,?,?,?,?,?,?,?)');
const EB = 'https://ebible.org/Scriptures/details.php?id=';
const PD = 'Public domain';
const TR = [
  // id, code, name, language, year, source folder, reliable Strong's tags in the source
  [1, 'LUT', 'Luther 1912', 'de', '1912', 'deu1912', true],
  [2, 'ELB', 'Elberfelder 1905', 'de', '1905', 'deuelo', false],
  [3, 'KW', 'Textbibel (Kautzsch/Weizsäcker)', 'de', '1899', 'deutkw', false],
  [10, 'BSB', 'Berean Standard Bible', 'en', '2023', 'engbsb', false],
  [11, 'KJV', 'King James Version', 'en', '1769', 'eng-kjv2006', true],
  [12, 'WEB', 'World English Bible', 'en', '2020', 'engwebp', false],
  [13, 'ASV', 'American Standard Version', 'en', '1901', 'eng-asv', false],
  [14, 'YLT', "Young's Literal Translation", 'en', '1898', 'engylt', false],
  [15, 'DBY', 'Darby Translation', 'en', '1890', 'engDBY', false],
];
const HEBREW = 20, GREEK = 21, LXX = 22, VULGATE = 23;
insT.run(HEBREW, 'HEB', 'Hebrew Old Testament (Leningrad)', 'he', '', 1, 'CC BY 4.0 STEPBible.org', 'https://github.com/STEPBible/STEPBible-Data');
insT.run(GREEK, 'GNT', 'Greek New Testament (TAGNT)', 'el', '', 1, 'CC BY 4.0 STEPBible.org', 'https://github.com/STEPBible/STEPBible-Data');

// Old numbers that only stand for another spelling of the same word (G3450 "my" → G1473 "I")
const spelling = new Map(), formOf = new Map(); // formOf: Greek word form → lemma → how often, from the New Testament
for (const f of ['TBESG', 'TBESH']) for (const l of lines(`step/${f}.txt`)) {
  const c = l.split('\t');
  if (/^[GH]\d{4,5}/.test(c[0]) && /= a (Spelling|Form) of\s*$/i.test(c[1] ?? '')) { const a = strongToInt(c[0]), b = strongToInt(c[2]); if (b && a !== b && a < HEB && b < HEB && !spelling.has(a)) spelling.set(a, b); }
}
const lemmaOf = (n) => { for (let i = 0; i < 4 && spelling.has(n); i++) n = spelling.get(n); return n; };
const hebToEng = new Map(), inVerse = new Map(), counts = new Map();
const note = (id, s) => { let x = inVerse.get(id); if (!x) inVerse.set(id, (x = new Set())); x.add(s); counts.set(s, (counts.get(s) ?? 0) + 1); };
let curV = 0, pos = 0, buf = [];
function flushOrig(tr) {
  if (!buf.length) return;
  let text = ''; const tags = []; let last = 0;
  for (const [w, s] of buf) {
    if (text && !text.endsWith('־')) text += ' ';
    if (s) { tags.push(text.length - last, w.length, s); last = text.length + w.length; }
    text += w;
  }
  insV.run(tr * 1e8 + curV, text, JSON.stringify(tags), null);
  insF.run(tr * 1e8 + curV, fold(text), buf.map((b) => tok(b[1])).join(' '));
  buf = [];
}
const tok = (n) => (n >= HEB ? 'h' + (n - HEB) : 'g' + n);
const enter = (id, tr) => { if (id !== curV) { flushOrig(tr); curV = id; pos = 0; } };

for (const part of ['Gen-Deu', 'Jos-Est', 'Job-Sng', 'Isa-Mal']) for (const l of lines(`step/TAHOT-${part}.txt`)) {
  const m = l.match(/^([1-3A-Z][A-Za-z]{2})\.(\d+)\.(\d+)(?:\((\d+)\.(\d+)\))?#(\d+)=(\S+)/);
  if (!m || m[7][0] === 'X') continue;
  const f = l.split('\t'), b = STEP.get(m[1].toUpperCase()), id = vid(b, +m[2], +m[3]);
  if (m[4]) hebToEng.set(vid(b, +m[4], +m[5]), id);
  enter(id, HEBREW);
  const main = f[4].match(/\{([^}]+)\}/)?.[1] ?? f[4].split(/[\/\\]/)[0];
  const strong = lemmaOf(strongToInt(main)), w = f[1].replace(/[\/\\]/g, '').trim();
  if (!w) continue; // written but not read, or the reverse
  const pre = f[4].split(/[\/\\]/).filter((x) => !x.startsWith('{')).join(' ');
  insW.run(id * 100 + ++pos, w, f[2].replace(/\//g, '').trim(), f[3].replace(/\/\s?/g, ' ').replace(/\s+/g, ' ').trim(), strong, main, f[5], pre || null, m[7] === 'L' ? null : m[7]);
  buf.push([w, strong]); note(id, strong);
  if (/H9006/.test(pre)) inVerse.get(id).add(HEB + 4480); // the prefixed form of "from"
}
flushOrig(HEBREW); curV = 0;
for (const part of ['Mat-Jhn', 'Act-Rev']) for (const l of lines(`step/TAGNT-${part}.txt`)) {
  const m = l.match(/^([1-3A-Z][A-Za-z]{2})\.(\d+)\.(\d+)[^#]*#(\d+)=(\S+)/);
  if (!m) continue;
  const f = l.split('\t'), id = vid(STEP.get(m[1].toUpperCase()), +m[2], +m[3]);
  enter(id, GREEK);
  const g = f[1].match(/^(.*?)\s*\((.*)\)\s*$/) ?? [, f[1], ''];
  const [sg, morph] = f[3].split(/\s*\+\s*/)[0].split('=');
  const strong = lemmaOf(strongToInt(sg)), inText = /n/i.test(m[5].replace(/\([^)]*\)/g, ''));
  const w = g[1].replace(/[¶]/g, '').normalize('NFC').trim();
  insW.run(id * 100 + ++pos, w, g[2], f[2].trim(), strong, sg, morph, null, m[5] === 'NKO' ? null : m[5]);
  if (inText) buf.push([w, strong]);
  const ff = fold(w).replace(/[^\p{L}]/gu, ''); let fo = formOf.get(ff); if (!fo) formOf.set(ff, (fo = new Map())); fo.set(strong, (fo.get(strong) ?? 0) + 1);
  note(id, strong);
}
flushOrig(GREEK);
db.exec('CREATE INDEX word_strong ON word(strong)');
log('originals', counts.size, 'lemmas');

// ── Lexicon ───────────────────────────────────────────────────────────────────
const stepRef = (attr) => {
  const s = attr.match(/=\s*['"]?([1-3A-Z][A-Za-z]{2})\.(\d+)\.(\d+)/);
  const b = s && STEP.get(s[1].toUpperCase());
  return b ? `${vid(b, +s[2], +s[3])}-${vid(b, +s[2], +s[3])}` : null;
};
const strongKey = (attr) => attr.match(/["']?([GH]\d{4}[A-Z]?)/)?.[1] ?? null;
const lexRows = new Map(), insA = db.prepare('INSERT OR IGNORE INTO alias VALUES(?,?)');
const senses = new Map(), forms = [];
for (const f of ['TBESG', 'TBESH']) for (const l of lines(`step/${f}.txt`)) {
  const c = l.split('\t');
  if (!/^[GH]\d{4,5}/.test(c[0]) || c.length < 7) continue;
  const id = c[1].match(/^[GH]\d+[A-Z]?/)?.[0]; if (!id) continue;
  const base = strongToInt(c[0]);
  senses.set(base, (senses.get(base) ?? 0) + 1);
  const to = strongToInt(c[2]); if (to && to !== base && (to < HEB) === (base < HEB) && !/Part of|Greek of|Hebrew of|Name|Aramaic of/i.test(c[1])) forms.push([base, to]);
  lexRows.set(id, [id, base, c[3].normalize('NFC'), c[4], c[5], c[6], cleanHtml((c[7] ?? '').replace(/__(\d+|[IVX]+|[a-z])\./g, '<br><b>$1.</b>'), { refOf: (a, t) => (t === 'ref' ? stepRef(a) : null), keyOf: strongKey }).replace(/^(<br>\s*)+/, '')]);
}
const alias = new Map();
for (const o of spelling.keys()) { alias.set(o, lemmaOf(o)); insA.run(o, lemmaOf(o)); }
for (const [o, n] of forms) if (!alias.has(o) && !counts.has(o) && counts.has(n)) { alias.set(o, n); insA.run(o, n); }
log('lexicon', lexRows.size, 'aliases', alias.size);

// ── Translations ──────────────────────────────────────────────────────────────
const agg = new Map(); let hit = 0, miss = 0;
const missBy = new Map();
function render(tr, strong, form) {
  const k = strong * 100 + tr, lc = form.toLowerCase();
  let a = agg.get(k); if (!a) agg.set(k, (a = new Map()));
  let e = a.get(lc); if (!e) a.set(lc, (e = { n: 0, v: new Map() }));
  e.n++; e.v.set(form, (e.v.get(form) ?? 0) + 1);
}

/** BSB: places the phrases of the official interlinear tables on the running text. */
const bsb = new Map();
{
  let id = 0;
  for (const l of lines('bsb_tables.tsv').slice(1)) {
    const f = l.split('\t');
    if (f[12]) { const r = parseRefs(f[12])[0]; if (r) id = r.start; }
    const s = f[10] ? +f[10] + HEB : f[11] ? +f[11] : 0;
    if (!id || !s) continue;
    if (!bsb.has(id)) bsb.set(id, []);
    bsb.get(id).push([+f[2], s, f[18] ?? '']);
  }
}
const plainQ = (s) => s.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').toLowerCase();
let bOk = 0, bNo = 0;
function alignBsb(id, text) {
  const list = bsb.get(id); if (!list) return [];
  const T = plainQ(text), out = []; let at = 0, carry = [];
  for (const [, s, raw] of list.sort((a, b) => a[0] - b[0])) {
    const p = plainQ(raw.replace(/<[^>]+>/g, '').replace(/[\[\]{}]/g, '')).replace(/\s+/g, ' ').trim().replace(/^[^\p{L}\d']+|[^\p{L}\d']+$/gu, '');
    if (p === 'vvv') { carry.push(s); continue; }
    if (!p) continue;
    let i = at - 1;
    do i = T.indexOf(p, i + 1); while (i >= 0 && (/[\p{L}\d]/u.test(T[i - 1] ?? '') || /[\p{L}\d]/u.test(T[i + p.length] ?? '')));
    if (i < 0) { bNo++; carry = []; continue; }
    bOk++;
    for (const x of [s, ...carry]) out.push([i, p.length, x]);
    carry = []; at = i + p.length;
  }
  return out;
}

for (const [tr, code, name, lang, year, dir, tagged] of TR) {
  const merged = new Map();
  for (const file of usfmFiles(dir)) {
    const bk = STEP.get(file.match(/\d+-([1-3A-Z]{3})/)?.[1]);
    if (!bk) continue;
    parseUsfm(read(join('ebible', dir, file)), (v) => {
      let id = vid(bk, v.c, v.v);
      if (code === 'KW') id = hebToEng.get(id) ?? id;
      let tags = [];
      if (tagged) for (const [o, len, s] of v.tags) tags.push([o, len, alias.get(strongToInt(s)) ?? strongToInt(s)]);
      else if (code === 'BSB') tags = alignBsb(id, v.text);
      const fmt = {};
      if (v.breaks.length) fmt.b = v.breaks;
      if (v.heads.length) fmt.h = v.heads;
      if (v.notes.length) fmt.n = v.notes;
      if (v.red.length) fmt.j = v.red;
      if (v.added.length) fmt.a = v.added;
      const old = merged.get(id);
      if (old) { old.text += ' ' + v.text; return; }
      merged.set(id, { text: v.text, tags, fmt });
    });
  }
  for (const [id, v] of merged) {
    // Neighbouring words with the same number are one rendering: "only begotten"
    const runs = [];
    for (const [o, len, s] of v.tags) {
      const r = runs.findLast((x) => x[2] === s);
      if (r && /^[\s-]*$/.test(v.text.slice(r[0] + r[1], o)) && o >= r[0] + r[1]) r[1] = o + len - r[0]; else runs.push([o, len, s]);
      if (tagged || code === 'BSB') { if (inVerse.get(id)?.has(s)) hit++; else { miss++; missBy.set(s, (missBy.get(s) ?? 0) + 1); } }
    }
    runs.sort((a, b) => a[0] - b[0]);
    const flat = []; let last = 0;
    for (const [o, len, s] of runs) { flat.push(o - last, len, s); last = o + len; render(tr, s, v.text.slice(o, o + len)); }
    insV.run(tr * 1e8 + id, v.text, flat.length ? JSON.stringify(flat) : null, Object.keys(v.fmt).length ? JSON.stringify(v.fmt) : null);
    insF.run(tr * 1e8 + id, fold(v.text), [...new Set(runs.map((r) => tok(r[2])))].join(' '));
  }
  const isT = tagged || code === 'BSB';
  insT.run(tr, code, name, lang, year, isT ? 1 : 0, PD, EB + dir);
  log(code, merged.size, 'verses', isT ? `tags found in the original verse: ${((hit / (hit + miss)) * 100).toFixed(1)}%` : '');
  if (isT && process.argv.includes('-v')) console.log([...missBy].sort((a, b) => b[1] - a[1]).slice(0, 12));
  hit = miss = 0; missBy.clear();
}
// Albrecht's New Testament with his notes. Its Psalms are left out: this source has lost their verse boundaries.
{
  const chapters = db.prepare('SELECT (id - 1100000000) / 1000 c, max(id % 1000) n FROM verse WHERE id BETWEEN 1140000000 AND 1199999999 GROUP BY c ORDER BY c').all().map((r) => [Math.floor(r.c / 1000), r.c % 1000, r.n]);
  const plain = (x) => unent(x.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' '); let n = 0, notes = 0; const out = [];
  swordBible('GerAlbrecht/modules/texts/ztext/geralbrecht', 'nt', chapters, (id, raw) => {
    let text = ''; const list = [];
    for (const part of raw.replace(/<title[^>]*>.*?<\/title>/gs, '').split(/(<note[^>]*>.*?<\/note>)/s)) {
      if (part.startsWith('<note')) { const x = plain(part).trim().replace(/(\d), (?=\d+:\d)/g, '$1; '); if (x) list.push([text.trimEnd().length, x]); continue; }
      const x = plain(part); text += text === '' || text.endsWith(' ') ? x.trimStart() : x;
    }
    text = text.replace(/ A\|\s*$/, '').replace('sein[3].', 'sein.').trim(); notes += list.length; // two slips of the source, John 10:39 and 1 Timothy 2:9
    // Verses that the oldest manuscripts lack: he leaves them out and quotes them in a note, which goes to the verse before
    if (!text) { const p = out.at(-1); for (const [, x] of list) p.list.push([p.text.length, x]); return; }
    out.push({ id, text, list });
  });
  for (const v of out) { n++; insV.run(4e8 + v.id, v.text, null, v.list.length ? JSON.stringify({ n: v.list }) : null); insF.run(4e8 + v.id, fold(v.text), ''); }
  insT.run(4, 'ALB', 'Albrecht, Neues Testament', 'de', '1926', 0, PD, 'https://www.crosswire.org/sword/modules/ModInfo.jsp?modName=GerAlbrecht'); log('ALB', n, 'verses', notes, 'notes');
}
// The Septuagint and the Vulgate, renumbered. Greek words get the lemma that the same form has in the New Testament.
{
  const inAny = db.prepare('SELECT 1 FROM verse WHERE id IN (?, ?, ?, ?)');
  for (const [tr, code, name, lang, dir] of [[LXX, 'LXX', 'Septuagint (Brenton)', 'el', 'grcbrent'], [VULGATE, 'VUL', 'Vulgate (Clementine 1598)', 'la', 'latVUC']]) {
    const { verses, extra } = ancient(code); let words = 0, linked = 0, placed = 0, left = extra.length;
    for (const [id, v] of verses) {
      if (!inAny.get(1e8 + id, 11e8 + id, HEBREW * 1e8 + id, GREEK * 1e8 + id)) { left++; continue; } // additions such as Psalm 151 or Daniel 13
      const flat = [], strongs = new Set(); let last = 0;
      if (code === 'LXX') for (const m of v.text.matchAll(/[\p{L}\p{M}]+/gu)) {
        words++; const f = formOf.get(fold(m[0])); if (!f) continue;
        let sum = 0, best = 0, n = 0; for (const [s, k] of f) { sum += k; if (k > n) { n = k; best = s; } }
        if (!best || n < sum * 0.7) continue; // the form belongs to more than one word
        linked++; flat.push(m.index - last, m[0].length, best); last = m.index + m[0].length; strongs.add(tok(best));
      }
      const fmt = {}; if (v.para) fmt.b = [[0, 'p']]; if (v.from) fmt.o = v.from;
      insV.run(tr * 1e8 + id, v.text, flat.length ? JSON.stringify(flat) : null, Object.keys(fmt).length ? JSON.stringify(fmt) : null);
      insF.run(tr * 1e8 + id, fold(v.text), [...strongs].join(' ')); placed++;
    }
    insT.run(tr, code, name, lang, '', code === 'LXX' ? 2 : 0, PD, EB + dir);
    log(code, placed, 'verses,', left, 'additions left out', words ? `${((linked / words) * 100).toFixed(1)}% of the words linked` : '');
  }
}
log(`BSB phrases placed: ${((bOk / (bOk + bNo)) * 100).toFixed(1)}%`);

// Renderings, and from Luther's own wording a German gloss for every lemma
const insR = db.prepare('INSERT INTO rendering VALUES(?,?,?,?)'), deGloss = new Map();
const STOP = new Set('der die das den dem des ein eine einen einem einer eines und er sie es ich du wir ihr ist war hat haben sein zu von in mit auf an daß so da nicht mich dich sich uns euch mir dir ihm ihn ihnen wird werden soll sollen will bin bist sind habe hast hatte hatten waren'.split(' '));
for (const [k, forms] of agg) {
  const strong = Math.floor(k / 100), tr = k % 100;
  const best = [...forms].map(([lc, e]) => [[...e.v].sort((a, b) => b[1] - a[1])[0][0], e.n, lc]).sort((a, b) => b[1] - a[1]);
  for (const [form, n] of best.slice(0, 60)) insR.run(strong, tr, form, n);
  if (tr === 1) {
    const good = best.filter((b) => !STOP.has(b[2]) && b[2].length > 1);
    const pick = (good.length && good[0][1] > best[0][1] * 0.15 ? good : best).filter((b, i, a) => b[1] >= a[0][1] * 0.2).slice(0, 3).map((b) => b[0]);
    deGloss.set(strong, pick.join(', '));
  }
}
const insL = db.prepare('INSERT INTO lex VALUES(?,?,?,?,?,?,?,?,?,?)');
// One entry stands for the lemma: the sense that the text uses most
const used = new Map(db.prepare('SELECT sense, count(*) n FROM word GROUP BY sense').all().map((r) => [r.sense, r.n])), head = new Map();
for (const r of lexRows.values()) if (!head.has(r[1]) || (used.get(r[0]) ?? 0) > (used.get(head.get(r[1])) ?? 0)) head.set(r[1], r[0]);
for (const r of lexRows.values()) insL.run(...r.slice(0, 6), deGloss.get(r[1]) ?? null, r[6], counts.get(r[1]) ?? 0, head.get(r[1]) === r[0] ? 1 : 0);
db.exec('CREATE INDEX lex_strong ON lex(strong, main)');

// ── Cross references ──────────────────────────────────────────────────────────
const insX = db.prepare('INSERT OR IGNORE INTO xref VALUES(?,?,?,?)'); let nx = 0;
for (const l of read('xref/cross_references.txt').split('\n').slice(1)) {
  const [a, b, n] = l.split('\t'); if (!b || +n < 1) continue;
  const [s, e] = b.split('-'), src = osisVid(a), x = osisVid(s), y = e ? osisVid(e) : x;
  if (src && x) { insX.run(src, x, Math.max(x, y), +n); nx++; }
}
log('cross references', nx);

// ── People and places ─────────────────────────────────────────────────────────
const insE = db.prepare('INSERT INTO entity VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)'), insEV = db.prepare('INSERT OR IGNORE INTO ent_verse VALUES(?,?)');
const geo = new Map(), modern = new Map();
for (const l of lines('geo/modern.jsonl')) if (l) { const m = JSON.parse(l); modern.set(m.id, m.friendly_id); }
for (const l of lines('geo/ancient.jsonl')) {
  if (!l) continue;
  const g = JSON.parse(l), x = JSON.parse(g.extra);
  const ids = (g.identifications ?? []).filter((i) => i.resolutions?.[0]?.lonlat).map((i) => ({ ll: i.resolutions[0].lonlat.split(',').map(Number), sure: Math.round((i.score?.time_total ?? 0) / 10), at: (i.description ?? '').replace(/<[^>]+>/g, '') })).sort((a, b) => b.sure - a.sure);
  geo.set(g.id, { name: g.friendly_id.replace(/ \d+$/, ''), type: g.types?.[0] ?? '', ids, refs: (x.osises ?? []).map(osisVid).filter(Boolean), key: g.linked_data?.s3b25cf?.id });
}
const geoByKey = new Map([...geo.values()].filter((g) => g.key).map((g) => [g.key, g]));
const ents = []; let kind = '', e = null;
for (const l of lines('step/TIPNR.txt')) {
  const h = l.match(/^\$=+\s*(PERSON|PLACE|OTHER)/);
  if (h) { kind = h[1].toLowerCase(); e = null; continue; }
  if (!kind) continue;
  const f = l.split('\t');
  const m = f[0].match(/^([^@–\s][^@]*)@([^=]+)=([GH]\d+[A-Z]?)?/);
  if (m) {
    ents.push((e = { kind, name: m[1].replace(/_/g, ' '), key: `${m[1]}@${m[2]}`, strongs: new Set(m[3] ? [m[3]] : []), refs: new Set(), brief: f[1], rel: { parents: f[2], siblings: f[3], partners: f[4], children: f[5], tribe: f[6] }, sum: f[7] ?? '', art: {} }));
    continue;
  }
  if (!e) continue;
  if (l.startsWith('–') && !/Total/.test(f[0])) {
    const s = f[2]?.match(/^[GH]\d+[A-Z]?/)?.[0]; if (s) e.strongs.add(s);
    for (const r of (f[4] ?? '').split(';')) { const v = osisVid(r.trim()); if (v) e.refs.add(v); }
  }
  const a = l.match(/^@(Briefest|Brief|Short|Article)=\s*(.*)/); if (a) e.art[a[1]] = a[2].trim();
}
const links = (s) => (s ?? '').split(/[,+]/).map((x) => x.trim().replace(/[()?~]/g, '')).filter((x) => /@/.test(x));
const keys = new Map(ents.map((x, i) => [x.key, i + 1]));
let n = 0, located = 0; const usedGeo = new Set();
// Places whose keys differ between the two datasets: same name and mostly the same verses
const geoByName = new Map();
for (const g of geo.values()) { if (!geoByName.has(g.name)) geoByName.set(g.name, []); geoByName.get(g.name).push(g); }
const sameByRefs = (x) => (geoByName.get(x.name) ?? []).find((g) => !usedGeo.has(g) && g.refs.filter((r) => x.refs.has(r)).length >= Math.min(g.refs.length, x.refs.size) * 0.5);
for (const x of ents) {
  n++;
  const g = x.kind === 'place' ? geoByKey.get(x.key) ?? geoByKey.get(x.key.replace(/-.*$/, '')) ?? sameByRefs(x) : null;
  if (g) { usedGeo.add(g); for (const r of g.refs) x.refs.add(r); }
  const rel = {};
  if (x.kind === 'person') for (const [k, v] of Object.entries(x.rel)) {
    if (k === 'tribe') { if (v?.trim() && !/[>#]/.test(v)) rel.tribe = v.trim(); continue; }
    const r = links(v).map((y) => keys.get(y)).filter(Boolean); if (r.length) rel[k] = r;
  }
  if (g?.ids.length) rel.sites = g.ids.slice(0, 5);
  const wordings = [...x.strongs].flatMap((s) => [...(agg.get(strongToInt(s) * 100 + 1)?.values() ?? [])].sort((p, q) => q.n - p.n).map((e) => [...e.v].sort((p, q) => q[1] - p[1])[0][0]));
  const de = germanName(x.name, x.kind, wordings);
  const site = g?.ids[0]; if (site) { located++; x.at = [site.ll[1], site.ll[0]]; }
  const body = cleanHtml(x.art.Article || x.art.Short || x.sum.replace(/^#/, ''), { refOf: (a, t) => (t === 'ref' ? stepRef(a) : null), keyOf: strongKey });
  insE.run(n, x.kind, x.name, de, x.key, x.art.Brief || x.brief || null, body, JSON.stringify(rel), [...x.strongs].join(' '), x.refs.size, site?.ll[1] ?? null, site?.ll[0] ?? null, site?.sure ?? null, g?.type ?? null);
  for (const r of x.refs) insEV.run(r, n);
}
for (const g of geo.values()) if (!usedGeo.has(g) && g.ids.length) {
  const s = g.ids[0];
  if (ents.some((x) => x.at && x.name === g.name && Math.abs(x.at[0] - s.ll[1]) + Math.abs(x.at[1] - s.ll[0]) < 0.3)) continue; // already there
  n++; located++;
  insE.run(n, 'place', g.name, germanName(g.name, 'place', []), g.key ?? null, null, '', JSON.stringify({ sites: g.ids.slice(0, 5) }), '', g.refs.length, s.ll[1], s.ll[0], s.sure, g.type);
  for (const r of g.refs) insEV.run(r, n);
}
db.exec('CREATE INDEX ent_verse_ent ON ent_verse(ent); CREATE INDEX entity_name ON entity(name COLLATE NOCASE); CREATE INDEX entity_de ON entity(de COLLATE NOCASE)');
log('entities', n, 'with coordinates', located);

for (const s of [
  ['STEPBible Data (TAHOT, TAGNT, TBESH, TBESG, TIPNR)', 'CC BY 4.0', 'https://github.com/STEPBible/STEPBible-Data', 'Tagged Hebrew and Greek, lexicons, proper names. Tyndale House, Cambridge.'],
  ['OpenBible.info cross references', 'CC BY 4.0', 'https://www.openbible.info/labs/cross-references/', 'Cross references with votes'],
  ['OpenBible.info Bible Geocoding Data', 'CC BY 4.0', 'https://github.com/openbibleinfo/Bible-Geocoding-Data', 'Coordinates of biblical places'],
  ['Berean Standard Bible and interlinear tables', PD, 'https://berean.bible', 'Text and word alignment'],
  ['eBible.org', PD, 'https://ebible.org', 'Bible texts'],
]) db.prepare('INSERT INTO source VALUES(?,?,?,?)').run(...s);
finish(db);
log('done');
