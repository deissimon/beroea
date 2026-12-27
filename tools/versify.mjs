// Verse numbers of the Septuagint and the Vulgate → the numbering used here (that of the KJV).
// STEPBible's table lists thousands of single rules, each with conditions such as "Psalm 9 has a verse 39".
// A rule counts only when all its conditions hold for the Bible at hand.
import { lines, STEP } from './lib.mjs';
import { vid } from '../src/lib/bible/books.ts';

const MOVES = /^(Renumber verse|Keep verse|Concatenation|DividedPrev verse|Renumber title|Psalm title)\*?$/;
let rules;
function load() {
  if (rules) return rules; rules = []; let on = false;
  for (const l of lines('step/TVTMS.txt')) {
    if (l.startsWith('#DataStart(Expanded)')) { on = true; continue; } if (l.startsWith('#DataEnd(Expanded)')) break; if (!on) continue;
    const f = l.split('\t'); if (!f[3] || !MOVES.test(f[3].trim())) continue;
    rules.push({ type: f[0].trim(), src: f[1].trim(), std: f[2].trim(), keep: f[3].startsWith('Keep'), tests: (f[8] ?? '').split('&').map((x) => x.trim()).filter(Boolean) });
  }
  return rules;
}
const REF = /^([1-9A-Za-z]{3})\.(\d+):(\d+|Title)(\.\d+)?(![a-z])?/;
const refOf = (s) => { const m = s.match(REF), b = m && STEP.get(m[1].toUpperCase()); return b ? { id: vid(b, +m[2], m[3] === 'Title' ? 0 : +m[3]), sub: m[4], part: m[5] } : null; };

/**
 * @param size Map vid → length of the verse text, in the Bible's own numbering
 * @param loose list of { type, chapters }: chapters that this edition divides in its own way. There the rules of that tradition
 *   count without their conditions. Which chapters gain from it was found with versify-check.mjs.
 */
export function versify(size, loose) {
  const last = new Map(); for (const id of size.keys()) { const c = Math.floor(id / 1000); last.set(c, Math.max(last.get(c) ?? 0, id % 1000)); }
  const len = (s) => { const m = s.trim().match(/^(.*?)(?:\s*\*\s*([\d.]+))?$/), r = refOf(m[1]); return r && size.has(r.id) ? size.get(r.id) * (m[2] ? +m[2] : 1) : NaN; };
  const known = new Map();
  const holds = (t) => {
    if (known.has(t)) return known.get(t);
    let ok = false; const cmp = t.match(/^([^<>=]+)([<>])([^<>=]+)$/), eq = t.match(/^(\S+?)\s*=\s*(\w+)$/);
    if (cmp) { const a = len(cmp[1]), b = len(cmp[3]); ok = cmp[2] === '<' ? a < b : a > b; }
    else if (eq && /TextBeforeV1$/.test(eq[1])) ok = eq[2] === 'NotExist'; // both texts count the psalm titles as verses
    else if (eq) { const r = refOf(eq[1]), there = !!r && !r.sub && size.has(r.id); ok = eq[2] === 'Exist' ? there : eq[2] === 'NotExist' ? !there : eq[2] === 'Last' ? there && last.get(Math.floor(r.id / 1000)) === r.id % 1000 : false; }
    known.set(t, ok); return ok;
  };
  const to = new Map(), seen = new Set();
  for (const r of load()) {
    const s = refOf(r.src), d = refOf(r.std); if (!s || !d || s.sub || (s.part && s.part !== '!a') || !size.has(s.id) || to.has(s.id)) continue;
    if (r.tests.every(holds)) to.set(s.id, d.id);
  }
  for (const { type, chapters } of loose ?? []) for (const r of load()) {
    if (!r.type.split('+').includes(type)) continue;
    const s = refOf(r.src), d = refOf(r.std); if (!s || !d || s.sub || (s.part && s.part !== '!a') || !size.has(s.id) || !chapters.has(Math.floor(s.id / 1000))) continue;
    if (!seen.has(s.id)) { seen.add(s.id); to.set(s.id, d.id); }
  }
  return to;
}
