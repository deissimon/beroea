// Downloads every upstream source into data/raw. Existing files are kept, so it is safe to re-run.
import { mkdirSync, existsSync, writeFileSync, statSync, renameSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';

const RAW = join(import.meta.dirname, '../data/raw');
const step = 'https://raw.githubusercontent.com/STEPBible/STEPBible-Data/master/';
const S = 'STEPBible.org CC BY.txt';
export const BIBLES = ['deu1912', 'deuelo', 'deutkw', 'eng-kjv2006', 'engwebp', 'engbsb', 'eng-asv', 'engylt', 'engDBY', 'grcbyz', 'grcbrent', 'latVUC'];
export const COMMENTARIES = ['matthew-henry', 'jamieson-fausset-brown', 'john-gill', 'adam-clarke', 'keil-delitzsch', 'calvincommentaries', 'barnes', 'scofield', 'geneva', 'luther', 'pnt', 'rieger', 'mak', 'tyndale'];
export const SWORD = ['ISBE', 'Easton', 'Smith', 'Nave', 'Torrey', 'Hitchcock', 'Rieger', 'MAK', 'Luther', 'CalvinCommentaries', 'GerAlbrecht'];

const files = [
  ...BIBLES.map((id) => [`ebible/${id}.zip`, `https://ebible.org/Scriptures/${id}_usfm.zip`]),
  ...COMMENTARIES.map((id) => [`commentary/${id}.json`, `https://bible.helloao.org/api/c/${id}/complete.json`]),
  ...SWORD.map((id) => [`sword/${id}.zip`, `https://www.crosswire.org/ftpmirror/pub/sword/packages/rawzip/${id}.zip`]),
  ['bsb_tables.tsv', 'https://bereanbible.com/bsb_tables.tsv'],
  ['xref.zip', 'https://a.openbible.info/data/cross-references.zip'],
  ...['ancient', 'modern', 'geometry', 'source'].map((n) => [`geo/${n}.jsonl`, `https://raw.githubusercontent.com/openbibleinfo/Bible-Geocoding-Data/main/data/${n}.jsonl`]),
  ['step/TBESG.txt', step + `Lexicons/TBESG - Translators Brief lexicon of Extended Strongs for Greek - ${S}`],
  ['step/TBESH.txt', step + `Lexicons/TBESH - Translators Brief lexicon of Extended Strongs for Hebrew - ${S}`],
  ['step/TFLSJ.txt', step + `Lexicons/TFLSJ  0-5624 - Translators Formatted full LSJ Bible lexicon - ${S}`],
  ['step/TEGMC.txt', step + `Morphology codes/TEGMC - Translators Expansion of Greek Morphhology Codes - ${S}`],
  ['step/TEHMC.txt', step + `Morphology codes/TEHMC - Translators Expansion of Hebrew Morphology Codes - ${S}`],
  ['step/TIPNR.txt', step + `Proper Nouns/TIPNR - Translators Individualised Proper Names with all References - ${S}`],
  ['step/TVTMS.txt', step + `Versification/TVTMS - Translators Versification Traditions with Methodology for Standardisation for Eng+Heb+Lat+Grk+Others - ${S}`],
  ...['Act-Rev', 'Mat-Jhn'].map((p) => [`step/TAGNT-${p}.txt`, step + `Translators Amalgamated OT+NT/TAGNT ${p} - Translators Amalgamated Greek NT - STEPBible.org CC-BY.txt`]),
  ...['Gen-Deu', 'Jos-Est', 'Job-Sng', 'Isa-Mal'].map((p) => [`step/TAHOT-${p}.txt`, step + `Translators Amalgamated OT+NT/TAHOT ${p} - Translators Amalgamated Hebrew OT - ${S}`]),
];

let failed = 0;
/** Servers are busy now and then: five more attempts, after 3 to 48 seconds. What is missing for good (404) fails at once. */
async function download(url) {
  for (let i = 0; ; i++) {
    let error, wait = true;
    try { const res = await fetch(encodeURI(url)); if (res.ok) return Buffer.from(await res.arrayBuffer()); error = new Error(`HTTP ${res.status} ${url}`); wait = res.status >= 500 || res.status === 429 || res.status === 408; }
    catch (e) { error = e; }
    if (!wait || i === 5) throw error;
    await new Promise((r) => setTimeout(r, 3000 * 2 ** i * (1 + Math.random() / 4)));
  }
}
async function get([rel, url]) {
  const out = join(RAW, rel);
  if (!existsSync(out)) {
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out + '.part', await download(url));
    renameSync(out + '.part', out);
    console.log(`${(statSync(out).size / 1e6).toFixed(1)} MB  ${rel}`);
  }
  const dir = out.slice(0, -4);
  if (out.endsWith('.zip') && !existsSync(join(dir, '.ok'))) {
    execFileSync('unzip', ['-qo', out, '-d', dir]);
    writeFileSync(join(dir, '.ok'), '');
  }
}
const queue = [...files];
await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) { const f = queue.shift(); try { await get(f); } catch (e) { failed++; console.error('FAIL', f[0], e.message); } } }));
if (failed) { console.error(`${failed} downloads failed`); process.exit(1); }
