// The Greek Old Testament (Brenton's text) and the Clementine Vulgate, renumbered to the scheme used here.
import { join } from 'node:path'; import { read, usfmFiles, parseUsfm, STEP } from './lib.mjs'; import { versify } from './versify.mjs'; import { vid } from '../src/lib/bible/books.ts';
const TEXTS = { LXX: 'grcbrent', VUL: 'latVUC' };
// Chapters (book, chapter) where the edition differs from the one the table describes, found with versify-loose.mjs
export const LOOSE = {
  LXX: [{ type: 'Greek', chapters: new Set([2036, 2037, 2038, 4001, 24036, 24038]) }, { type: 'Greek2', chapters: new Set([24032]) }],
  VUL: [{ type: 'Latin', chapters: new Set([19015, 19055, 39004]) }],
};
// Brenton's order of the oracles in Jeremiah 25 and 30, read off the text: first verse, last verse, new place
const RUNS = {
  LXX: [[24025014, 24025014, 24049034], [24025015, 24025019, 24049035], [24025020, 24025020, 24049034], [24030001, 24030016, 24049007], [24030017, 24030021, 24049001], [24030023, 24030028, 24049028], [24030029, 24030033, 24049023]],
  VUL: [[19010001, 19010001, 19011000]],
};
/** Brenton prints Proverbs 30 and 31:1-9 inside chapter 24. */
function proverbs(c, v, sub) {
  if (c !== 24) return null;
  if (v === 22 && sub >= 'f') return [30, 'fghiklmnopqrst'.indexOf(sub) + 1];
  return v >= 54 ? [31, v - 53] : v >= 35 ? [30, v - 20] : null;
}
const BOOK = { DAG: 'DAN', ESG: 'EST' };
export function ancient(code, renumber = true, loose = LOOSE[code]) {
  const own = new Map(), fixed = new Map(), extra = [];
  for (const file of usfmFiles(TEXTS[code])) {
    const name = file.match(/\d+-([1-4A-Z]{3})/)?.[1], bk = STEP.get(BOOK[name] ?? name); if (!bk) continue;
    parseUsfm(read(join('ebible', TEXTS[code], file)), (v) => {
      const text = v.text.normalize('NFC').replace(/[\[\]]/g, '').replace(/\s+/g, ' ').trim(); if (!text) return;
      const p = code === 'LXX' && name === 'PRO' ? proverbs(v.c, v.v, v.sub) : null;
      if (p) { fixed.set(vid(bk, ...p), { text, from: `${v.c},${v.v}${v.sub}`, para: v.breaks.length > 0 }); return; }
      // Brenton prints Ezra and Nehemiah as one book of 23 chapters
      const id = code === 'LXX' && name === 'EZR' && v.c > 10 ? vid(bk + 1, v.c - 10, v.v) : vid(bk, v.c, v.v);
      const old = own.get(id); if (old) old.text += ' ' + text; else own.set(id, { text, para: v.breaks.length > 0 });
    });
  }
  const to = renumber ? versify(new Map([...own].map(([id, v]) => [id, v.text.length])), loose) : new Map(), verses = new Map();
  if (renumber) for (const [a, z, b] of RUNS[code]) for (let i = a; i <= z; i++) if (own.has(i)) to.set(i, b + i - a);
  const taken = new Set([...fixed.keys(), ...[...to].filter(([a, b]) => a !== b).map(([, b]) => b)]);
  let before = 0;
  for (const [id, v] of own) {
    // A verse without a rule whose number now belongs to another verse has no place in this numbering:
    // it is one of the additions, such as the song of the three men in Daniel 3
    // Elsewhere it is a single surplus verse, which stays with the one before it.
    const surplus = !to.has(id) && taken.has(id);
    if (surplus && Math.floor(id / 1000) === 27003) { extra.push(id); continue; }
    const at = surplus && before ? before : to.get(id) ?? id, old = verses.get(at), from = at === id ? null : `${Math.floor(id / 1000) % 1000},${id % 1000}`;
    if (old) { old.text += ' ' + v.text; if (from) { old.moved = true; old.from ??= from; } } else verses.set(at, { text: v.text, moved: at !== id, from, para: v.para });
    before = at;
  }
  for (const [at, v] of fixed) verses.set(at, { ...v, moved: true });
  return { verses: new Map([...verses].sort((a, b) => a[0] - b[0])), own, extra };
}
