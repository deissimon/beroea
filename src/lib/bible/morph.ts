import type { Lang } from './books.ts';
// Decodes the two code systems in the data: OSHB-style for Hebrew ("HVqp3ms"), Robinson-style for Greek ("V-AAI-3S").
type T = Record<string, [string, string]>; // code: [de, en]
const H_POS: T = { A: ['Adjektiv', 'adjective'], C: ['Konjunktion', 'conjunction'], D: ['Adverb', 'adverb'], N: ['Nomen', 'noun'], P: ['Pronomen', 'pronoun'], R: ['Präposition', 'preposition'], S: ['Suffix', 'suffix'], T: ['Partikel', 'particle'], V: ['Verb', 'verb'] };
const H_SUB: Record<string, T> = {
  A: { a: ['', ''], c: ['Grundzahl', 'cardinal number'], g: ['Volksname', 'gentilic'], o: ['Ordnungszahl', 'ordinal number'] },
  N: { c: ['', ''], g: ['Volksname', 'gentilic'], p: ['Eigenname', 'proper name'], t: ['Titel', 'title'] },
  P: { d: ['Demonstrativ', 'demonstrative'], f: ['Indefinit', 'indefinite'], i: ['Interrogativ', 'interrogative'], p: ['Personal', 'personal'], r: ['Relativ', 'relative'] },
  T: { a: ['Bejahung', 'affirmation'], d: ['Artikel', 'definite article'], e: ['Ermahnung', 'exhortation'], i: ['Fragepartikel', 'interrogative'], j: ['Ausruf', 'interjection'], m: ['Demonstrativ', 'demonstrative'], n: ['Verneinung', 'negative'], o: ['Objektzeichen', 'object marker'], r: ['Relativ', 'relative'], c: ['Bedingung', 'conditional'] },
  S: { d: ['Richtungs-He', 'directional he'], h: ['paragogisches He', 'paragogic he'], n: ['paragogisches Nun', 'paragogic nun'], p: ['Pronominalsuffix', 'pronominal suffix'] },
  R: { d: ['mit Artikel', 'with article'] },
  C: { c: ['', ''], q: ['', ''], w: ['', ''] },
};
const s = (x: string): [string, string] => [x, x];
const STEM: T = { q: s('Qal'), N: s('Nifal'), p: s('Piel'), P: s('Pual'), h: s('Hifil'), H: s('Hofal'), t: s('Hitpael'), o: s('Polel'), O: s('Polal'), r: s('Hitpolel'), m: s('Poel'), M: s('Poal'), k: s('Palel'), K: s('Pulal'), Q: s('Qal passiv'), l: s('Pilpel'), L: s('Polpal'), f: s('Hitpalpel'), D: s('Nitpael'), j: s('Pealal'), i: s('Pilel'), u: s('Hotpaal'), c: s('Tifil'), v: s('Hischtafel'), w: s('Nitpalel'), y: s('Nitpoel'), z: s('Hitpoel') };
const A_STEM: T = { q: s('Peal'), Q: s('Peil'), u: s('Hitpeel'), N: s('Nifal'), p: s('Pael'), P: s('Itpaal'), M: s('Hitpaal'), a: s('Afel'), h: s('Hafel'), s: s('Safel'), e: s('Schafel'), H: s('Hofal'), i: s('Itpeel'), t: s('Hischtafel'), v: s('Ischtafel'), w: s('Hitafel'), o: s('Polel'), z: s('Itpoel'), r: s('Hitpolel'), f: s('Hitpalpel'), b: s('Hefal'), c: s('Tifel'), m: s('Poel'), l: s('Palpel'), L: s('Itpalpel'), O: s('Itpolel'), G: s('Ittafal') };
const CONJ: T = { p: ['Perfekt', 'perfect'], q: ['Perfekt consecutivum', 'consecutive perfect'], i: ['Imperfekt', 'imperfect'], w: ['Imperfekt consecutivum', 'consecutive imperfect'], u: ['Imperfekt mit Waw', 'conjunctive imperfect'], h: ['Kohortativ', 'cohortative'], j: ['Jussiv', 'jussive'], v: ['Imperativ', 'imperative'], r: ['Partizip', 'participle'], s: ['Partizip passiv', 'passive participle'], a: ['Infinitiv absolutus', 'infinitive absolute'], c: ['Infinitiv constructus', 'infinitive construct'], o: ['Perfekt mit Waw', 'conjunctive perfect'] };
const GEN: T = { m: ['maskulin', 'masculine'], f: ['feminin', 'feminine'], n: ['neutrum', 'neuter'], c: ['beide Geschlechter', 'common'], b: ['beide Geschlechter', 'common'] };
const NUM: T = { s: ['Singular', 'singular'], p: ['Plural', 'plural'], d: ['Dual', 'dual'] };
const STATE: T = { a: ['absolutus', 'absolute'], c: ['constructus', 'construct'], d: ['determiniert', 'determined'] };

function hebrewPart(p: string, i: 0 | 1, aram: boolean): string {
  const out: string[] = []; const pos = p[0]; const add = (t: T | undefined, c?: string) => { const x = c && t?.[c]?.[i]; if (x) out.push(x); };
  add(H_POS, pos);
  let r = p.slice(1);
  if (pos === 'V') {
    add(aram ? A_STEM : STEM, r[0]); add(CONJ, r[1]);
    const conj = r[1]; r = r.slice(2);
    if (/^[123]/.test(r)) { out.push(`${r[0]}. Person`.replace(/(\d)\. Person/, (_, n) => (i ? ['1st', '2nd', '3rd'][n - 1] + ' person' : `${n}. Person`))); r = r.slice(1); }
    add(GEN, r[0]); add(NUM, r[1]); if ('rsca'.includes(conj)) add(STATE, r[2]);
    return out.join(' ');
  }
  if (H_SUB[pos]?.[r[0]]) { add(H_SUB[pos], r[0]); r = r.slice(1); }
  if (/^[123]/.test(r)) { out.push(i ? ['1st', '2nd', '3rd'][+r[0] - 1] + ' person' : `${r[0]}. Person`); r = r.slice(1); }
  add(GEN, r[0]); add(NUM, r[1]); add(STATE, r[2]);
  return out.join(' ');
}

const G_POS: T = { N: ['Nomen', 'noun'], A: ['Adjektiv', 'adjective'], T: ['Artikel', 'article'], V: ['Verb', 'verb'], P: ['Personalpronomen', 'personal pronoun'], R: ['Relativpronomen', 'relative pronoun'], C: ['Reziprokpronomen', 'reciprocal pronoun'], D: ['Demonstrativpronomen', 'demonstrative pronoun'], K: ['Korrelativpronomen', 'correlative pronoun'], I: ['Fragepronomen', 'interrogative pronoun'], X: ['Indefinitpronomen', 'indefinite pronoun'], Q: ['Korrelativ-/Fragepronomen', 'correlative or interrogative pronoun'], F: ['Reflexivpronomen', 'reflexive pronoun'], S: ['Possessivpronomen', 'possessive pronoun'], ADV: ['Adverb', 'adverb'], CONJ: ['Konjunktion', 'conjunction'], COND: ['Bedingungspartikel', 'conditional'], PRT: ['Partikel', 'particle'], PREP: ['Präposition', 'preposition'], INJ: ['Ausruf', 'interjection'], ARAM: ['aramäisch', 'Aramaic'], HEB: ['hebräisch', 'Hebrew'] };
const TENSE: T = { P: ['Präsens', 'present'], I: ['Imperfekt', 'imperfect'], F: ['Futur', 'future'], A: ['Aorist', 'aorist'], R: ['Perfekt', 'perfect'], L: ['Plusquamperfekt', 'pluperfect'] };
const VOICE: T = { A: ['Aktiv', 'active'], M: ['Medium', 'middle'], P: ['Passiv', 'passive'], E: ['Medium/Passiv', 'middle or passive'], D: ['Medium (Deponens)', 'middle deponent'], O: ['Passiv (Deponens)', 'passive deponent'], N: ['Medium/Passiv (Deponens)', 'middle/passive deponent'], Q: ['unpersönlich aktiv', 'impersonal active'], X: ['', ''] };
const MOOD: T = { I: ['Indikativ', 'indicative'], S: ['Konjunktiv', 'subjunctive'], O: ['Optativ', 'optative'], M: ['Imperativ', 'imperative'], N: ['Infinitiv', 'infinitive'], P: ['Partizip', 'participle'], R: ['Partizip (Imperativ)', 'participle (imperative)'] };
const CASE: T = { N: ['Nominativ', 'nominative'], G: ['Genitiv', 'genitive'], D: ['Dativ', 'dative'], A: ['Akkusativ', 'accusative'], V: ['Vokativ', 'vocative'] };
const EXTRA: T = { C: ['Komparativ', 'comparative'], S: ['Superlativ', 'superlative'], N: ['verneinend', 'negative'], I: ['fragend', 'interrogative'], P: ['Person', 'person'], L: ['Ort', 'place'], T: ['Titel', 'title'], G: ['Volksname', 'gentilic'], LG: ['Volksname', 'gentilic'], PG: ['Volksname', 'gentilic'], K: ['mit Krasis', 'with crasis'], ABB: ['Abkürzung', 'abbreviation'], ATT: ['attisch', 'Attic'] };
const cng = (x: string, i: 0 | 1, out: string[]) => { for (const [t, c] of [[CASE, x[0]], [NUM, x[1]?.toLowerCase()], [GEN, x[2]?.toLowerCase()]] as [T, string | undefined][]) { const v = c && t[c]?.[i]; if (v) out.push(v); } };

export function describeMorph(code: string, lang: Lang): string {
  const i = lang === 'de' ? 0 : 1;
  if (!code) return '';
  if (/^[HA][A-Z]/.test(code) && !code.includes('-') && !(code in G_POS)) {
    const aram = code[0] === 'A';
    return code.slice(1).split(/[\/\\]/).map((p) => hebrewPart(p.replace(/^[HA](?=[A-Z])/, ''), i, aram)).filter(Boolean).join(' + ');
  }
  const [pos, ...rest] = code.split('-'); const out: string[] = [G_POS[pos]?.[i] ?? pos];
  if (pos === 'V' && rest[0]) {
    const t = rest[0].replace(/^2/, ''); if (rest[0][0] === '2') out.push('2.');
    for (const [tab, c] of [[TENSE, t[0]], [VOICE, t[1]], [MOOD, t[2]]] as [T, string][]) if (tab[c]?.[i]) out.push(tab[c][i]);
    const p = rest[1]; if (p) { if (/^\d/.test(p)) { out.push(i ? ['1st', '2nd', '3rd'][+p[0] - 1] + ' person' : `${p[0]}. Person`); if (NUM[p[1]?.toLowerCase()]) out.push(NUM[p[1].toLowerCase()][i]); } else cng(p, i, out); }
    return out.join(' ');
  }
  for (const x of rest) {
    if (/^[123]?[NGDAV][SP][MFN]?$/.test(x)) { if (/^\d/.test(x)) out.push(i ? ['1st', '2nd', '3rd'][+x[0] - 1] + ' person' : `${x[0]}. Person`); cng(x.replace(/^\d/, ''), i, out); }
    else if (/^\d[SP][NGDAV][SP][MFN]$/.test(x)) { out.push(i ? ['1st', '2nd', '3rd'][+x[0] - 1] + ' person' : `${x[0]}. Person`); cng(x.slice(2), i, out); }
    else if (NUM[x.toLowerCase()] && !EXTRA[x]) out.push(NUM[x.toLowerCase()][i]);
    else if (EXTRA[x]) out.push(EXTRA[x][i]);
    else if (/^(NUI|LI|OI|PRI)$/.test(x)) out.push(i ? 'indeclinable' : 'unveränderlich');
  }
  return out.filter(Boolean).join(' ');
}
