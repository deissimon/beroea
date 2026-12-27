// Builds data/dist/library.db: commentaries, dictionaries, topical indexes and the full LSJ entries.
import { openOut, finish, read, lines, swordDict, cleanHtml, osisVid, unent } from './lib.mjs';
import { STEP } from './lib.mjs';
import { vid } from '../src/lib/bible/books.ts';
import { parseRefs, findRefs } from '../src/lib/bible/refs.ts';
import { fold } from '../src/lib/bible/fold.ts';

const t0 = Date.now(), log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', ...a);
const db = openOut('library.db');
db.exec(`
CREATE TABLE work(id INTEGER PRIMARY KEY, code TEXT, kind TEXT, name TEXT, author TEXT, year INT, lang TEXT, license TEXT, source TEXT, n INT);
CREATE TABLE note(id INTEGER PRIMARY KEY, work INT, a INT, z INT, text TEXT);
CREATE TABLE article(id INTEGER PRIMARY KEY, work INT, key TEXT, title TEXT, html TEXT);
CREATE TABLE cite(vid INT, src INT, PRIMARY KEY(vid, src)) WITHOUT ROWID;
CREATE TABLE lsj(id TEXT PRIMARY KEY, html TEXT) WITHOUT ROWID;
CREATE VIRTUAL TABLE fts USING fts5(title, t, content='', tokenize="unicode61 remove_diacritics 2");
`);
// cite.src and fts.rowid: a note's id, or 10_000_000 + an article's id
const ART = 10_000_000, PD = 'Public domain';
const insWk = db.prepare('INSERT INTO work VALUES(?,?,?,?,?,?,?,?,?,?)'), insN = db.prepare('INSERT INTO note VALUES(?,?,?,?,?)');
const insF = db.prepare('INSERT INTO fts(rowid,title,t) VALUES(?,?,?)'), insC = db.prepare('INSERT OR IGNORE INTO cite VALUES(?,?)');
const insA = db.prepare('INSERT INTO article VALUES(?,?,?,?,?)');
const COMM = [
  [1, 'matthew-henry', 'Commentary on the Whole Bible', 'Matthew Henry', 1710, 'en'],
  [2, 'jamieson-fausset-brown', 'Commentary Critical and Explanatory', 'Jamieson, Fausset & Brown', 1871, 'en'],
  [3, 'keil-delitzsch', 'Commentary on the Old Testament', 'Keil & Delitzsch', 1866, 'en'],
  [4, 'calvincommentaries', "Calvin's Commentaries", 'John Calvin', 1564, 'en'],
  [5, 'john-gill', 'Exposition of the Entire Bible', 'John Gill', 1763, 'en'],
  [6, 'adam-clarke', 'Commentary on the Bible', 'Adam Clarke', 1831, 'en'],
  [7, 'barnes', 'Notes on the New Testament', 'Albert Barnes', 1832, 'en'],
  [8, 'pnt', "The People's New Testament", 'B. W. Johnson', 1891, 'en'],
  [9, 'geneva', 'Geneva Bible Notes', 'Geneva translators', 1599, 'en'],
  [10, 'scofield', 'Reference Notes', 'C. I. Scofield', 1917, 'en'],
  [11, 'luther', 'Commentary on Selected Passages', 'Martin Luther', 1535, 'en'],
  [12, 'tyndale', 'Tyndale Open Study Notes', 'Tyndale House Publishers', 2019, 'en'],
  [13, 'rieger', 'Kommentar', 'Carl Heinrich Rieger', 1828, 'de'],
  [14, 'mak', 'Kommentar', 'Matthias Ansorg', 2002, 'de'],
];
let id = 0, cites = 0;
const citeText = (text, src) => { const seen = new Set(); for (const r of findRefs(text)) if (r.end - r.start < 12) for (let v = r.start; v <= r.end; v++) if (!seen.has(v)) { seen.add(v); insC.run(v, src); cites++; } };
for (const [w, code, name, author, year, lang] of COMM) {
  const j = JSON.parse(read(`commentary/${code}.json`)); let n = 0;
  const put = (a, z, text) => {
    text = unent(text).replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{2,}/g, '\n').trim();
    if (!text) return;
    insN.run(++id, w, a, z, text); insF.run(id, '', fold(text)); citeText(text, id); n++;
  };
  for (const b of j.books) {
    const bk = STEP.get(b.id); if (!bk) continue;
    if (b.introduction) put(vid(bk, 0, 0), vid(bk, 0, 0), b.introduction);
    for (const { chapter: c } of b.chapters) {
      if (c.introduction) put(vid(bk, c.number, 0), vid(bk, c.number, 0), c.introduction);
      c.content.forEach((v, i) => {
        let text = v.content.join('\n'), a = vid(bk, c.number, v.number), z = 0;
        const m = text.match(/^(\d+):(\d+)(?:[a-c])?(?:\s?[-–]\s?(?:(\d+):)?(\d+)[a-c]?)?\s+/);
        if (code === 'tyndale' && m) { a = vid(bk, +m[1], +m[2]); z = m[4] ? vid(bk, m[3] ? +m[3] : +m[1], +m[4]) : a; text = text.slice(m[0].length); }
        else { const next = c.content[i + 1]; z = next ? Math.max(a, vid(bk, c.number, next.number - 1)) : vid(bk, c.number, 999); }
        put(a, z, text);
      });
    }
  }
  insWk.run(w, code, 'commentary', name, author, year, lang, code === 'tyndale' ? 'CC BY-SA 4.0' : PD, `https://bible.helloao.org/api/c/${code}/books.json`, n);
  log(code, n, 'notes', cites, 'citations');
}
db.exec('CREATE INDEX note_a ON note(a, z)');

const DICT = [
  [30, 'ISBE', 'International Standard Bible Encyclopedia', 'James Orr (ed.)', 1915, 'isbe/isbe', true, 'dictionary'],
  [31, 'Easton', "Easton's Bible Dictionary", 'M. G. Easton', 1897, 'easton/easton', true, 'dictionary'],
  [32, 'Smith', "Smith's Bible Dictionary", 'William Smith', 1884, 'smith/smith', false, 'dictionary'],
  [33, 'Nave', "Nave's Topical Bible", 'Orville J. Nave', 1896, 'nave/dict', true, 'topics'],
  [34, 'Torrey', "Torrey's New Topical Textbook", 'R. A. Torrey', 1897, 'torrey/torrey', false, 'topics'],
  [35, 'Hitchcock', 'Dictionary of Bible Names', 'Roswell D. Hitchcock', 1874, 'hitchcock/dict', true, 'dictionary'],
];
const title = (k) => (k === k.toUpperCase() ? k.toLowerCase().replace(/(^|[\s\-(;,/])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()) : k);
let aid = 0;
for (const [w, code, name, author, year, path, z, kind] of DICT) {
  let n = 0;
  for (const [key, raw] of swordDict(`${code}/modules/lexdict/${z ? 'zld' : 'rawld'}/${path}`, z, z ? 'utf8' : 'latin1')) {
    if (!key || !raw.trim()) continue;
    // <scripRef>De 4:5-14; 26:18</scripRef>: one link per passage
    const src = raw.replace(/<title>[^<]*<\/title>/, '').replace(/<scripRef(?:[^>]*)>([^<]*)<\/scripRef>/gi, (m, t) => {
      let bk = '';
      return t.split(';').map((s) => {
        const b = s.trim().match(/^([1-3]?\s?[A-Za-z]+)\.?\s+\d/); if (b) bk = b[1];
        const r = parseRefs((b ? s : `${bk} ${s}`).trim().replace(/\.\s/, ' '))[0];
        return r ? `<ref r="${r.start}-${r.end}">${s.trim()}</ref>` : s;
      }).join('; ');
    });
    const found = new Set();
    const html = cleanHtml(src, {
      refOf: (a) => {
        const r = a.match(/ r="(\d+)-(\d+)"/); const o = a.match(/osisRef="([^"]+)"/);
        let s = 0, e = 0;
        if (r) [s, e] = [+r[1], +r[2]];
        else if (o) { const [x, y] = o[1].split('-'); s = osisVid(x); e = y ? osisVid(y) : s; if (s && s % 1000 === 0) e = s + 999; }
        if (!s) return null;
        for (let v = s; v <= e && e - s < 60; v++) found.add(v);
        return `${s}-${Math.max(s, e)}`;
      },
      keyOf: (a) => a.match(/target="(?:\w+:)?([^"]+)"/)?.[1] ?? null,
    });
    insA.run(++aid, w, key, title(key), html); n++;
    insF.run(ART + aid, fold(title(key)), fold(html.replace(/<[^>]+>/g, ' ')));
    for (const v of found) insC.run(v, ART + aid);
  }
  insWk.run(w, code.toLowerCase(), kind, name, author, year, 'en', PD, `https://www.crosswire.org/sword/modules/ModInfo.jsp?modName=${code}`, n);
  log(code, n, 'articles');
}
db.exec('CREATE INDEX article_title ON article(title COLLATE NOCASE)');

let nl = 0; const insL = db.prepare('INSERT OR IGNORE INTO lsj VALUES(?,?)');
for (const l of lines('step/TFLSJ.txt')) {
  const c = l.split('\t'), k = c[1]?.match(/^G\d+[A-Z]?/)?.[0];
  if (!k || !/^G\d{4}/.test(c[0]) || !c[7] || /LSJ has no entry/.test(c[7])) continue;
  // The numbered sources behind each statement are long; keep the date, drop the pop-up text
  insL.run(k, cleanHtml(c[7].replace(/\[?<a href="javascript[^>]*>([^<]*)<\/a>\]?/g, (_, t) => ` [${t.replace('Refs ', '')}]`).replace(/<Level(\d)>/gi, '<br>').replace(/<\/Level\d>/gi, ' ').replace(/__(\w+)/g, '$1'))); nl++;
}
insWk.run(40, 'lsj', 'lexicon', 'Greek-English Lexicon (LSJ, formatted by STEPBible)', 'Liddell, Scott & Jones', 1940, 'en', 'CC BY 4.0', 'https://github.com/STEPBible/STEPBible-Data', nl);
log('LSJ', nl);
finish(db); log('done');
