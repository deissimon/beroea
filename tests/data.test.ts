import { fold } from '../src/lib/bible/fold.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { driver } from './driver.ts';
import { makeQueries } from '../src/lib/queries.ts';
import { describeMorph } from '../src/lib/bible/morph.ts';
import { findHits, parseQuery } from '../src/lib/bible/search.ts';
import { vid, isOT } from '../src/lib/bible/books.ts';
const q = makeQueries(driver);
const core = (sql: string) => driver.query('core', sql);

test('every translation is complete and clean', async () => {
  for (const t of await q.translations()) {
    const [{ n }] = await core(`SELECT count(*) n FROM verse WHERE id BETWEEN ${t.id * 1e8} AND ${(t.id + 1) * 1e8}`) as any;
    const want = t.id === 4 ? 7920 : t.id === 20 ? 23000 : t.id === 21 ? 7900 : t.id === 22 ? 22800 : 31080; // the Greek Old Testament lacks some verses of the Hebrew
    assert.ok(n >= want, `${t.code} has ${n} verses`);
    const bad = await core(`SELECT id, text FROM verse WHERE id BETWEEN ${t.id * 1e8} AND ${(t.id + 1) * 1e8} AND (text LIKE '%\\%' OR text LIKE '%|%' OR text LIKE '%  %' OR text LIKE '%strong=%') LIMIT 3`);
    assert.deepEqual(bad.map((b: any) => b.text), [], t.code);
  }
});
test('known verses', async () => {
  const jn = await q.compare(vid(43, 3, 16), [1, 10, 11, 21]);
  assert.match(jn[0].text, /^Also hat Gott die Welt geliebt/);
  assert.match(jn[1].text, /^For God so loved the world that He gave His one and only Son/);
  assert.match(jn[2].text, /^For God so loved the world, that he gave his only begotten Son/);
  for (const v of jn.slice(0, 3)) assert.ok(v.tags.some(([a, z, s]) => s === 25 && /lieb|lov/.test(v.text.slice(a, z))), `G25 in ${v.tr}`);
});
test('tags belong to the right testament and lie inside the text', async () => {
  for (const v of (await q.verses(1, { start: 0, end: 99999999 })).concat(await q.verses(10, { start: 0, end: 99999999 }))) for (const [a, z, s] of v.tags) {
    assert.ok(a >= 0 && z <= v.text.length && z > a, `${v.id}`);
    assert.equal(s >= 100000, isOT(v.id), `${v.id} ${s}`);
  }
});
test('Kautzsch is renumbered to the common verse numbers', async () => {
  const [v] = await q.verses(3, { start: vid(39, 4, 5), end: vid(39, 4, 5) });
  assert.match(v.text, /Elia/);
});
test('automatic word links hold up in passages checked by hand', async () => {
  const at = async (tr: number, id: number, word: string) => { const [v] = await q.verses(tr, { start: id, end: id }); return v.tags.find(([a, z]) => v.text.slice(a, z).includes(word))?.[2]; };
  assert.equal(await at(2, vid(43, 3, 16), 'eingeborenen'), 3439);
  assert.equal(await at(2, vid(19, 23, 1), 'Jehova'), 103068, 'a wording Luther never uses');
  assert.equal(await at(2, vid(19, 23, 1), 'Hirte'), 107462);
  assert.equal(await at(13, vid(45, 8, 28), 'love'), 25);
  assert.equal(await at(12, vid(1, 1, 1), 'created'), 101254);
  assert.equal((await q.lex(107462))[0].gloss, 'to pasture');
});
test('Albrecht: verses in place, notes apart from the text', async () => {
  const at = async (id: number) => (await q.verses(4, { start: id, end: id }))[0];
  assert.match((await at(vid(43, 3, 16))).text, /^Denn so sehr hat Gott die Welt geliebt, daß er/); assert.match((await at(vid(66, 22, 21))).text, /^Die Gnade des Herrn Jesus Christus/); assert.match((await at(vid(58, 11, 1))).text, /^Glauben heißt/);
  const [n] = (await at(vid(40, 5, 3))).fmt.n!; assert.equal((await at(vid(40, 5, 3))).text.slice(0, n[0]), '"Selig sind'); assert.match(n[1], /glücklich zu preisen/);
  assert.ok((await at(vid(40, 17, 20))).fmt.n!.some(([, x]) => x.includes('Beten und Fasten')), 'verse 21, which he leaves out, is quoted in the note'); assert.equal(await at(vid(40, 17, 21)), undefined);
});
test('Septuagint and Vulgate stand at the right verses', async () => {
  const at = async (tr: number, id: number) => (await q.verses(tr, { start: id, end: id }))[0];
  for (const [tr, id, words, own] of [
    [22, vid(24, 31, 31), 'διαθήκην καινήν', '38,31'], [22, vid(19, 23, 1), 'Κύριος ποιμαίνει με', '22,1'], [22, vid(20, 30, 18), 'Τρία δέ ἐστιν ἀδύνατά', '24,38'],
    [22, vid(24, 49, 1), 'ΑΜΜΩΝ', '30,17'], [22, vid(1, 1, 1), 'ἐποίησεν', undefined], [22, vid(23, 7, 14), 'παρθένος', undefined], [22, vid(16, 1, 1), 'Νεεμία', undefined],
    [23, vid(19, 23, 1), 'Dominus regit me', '22,1'], [23, vid(19, 51, 1), 'Miserere mei, Deus', '50,3'], [23, vid(43, 1, 1), 'In principio erat Verbum', undefined], [23, vid(66, 13, 1), 'vidi de mari bestiam', undefined],
  ] as [number, number, string, string | undefined][]) {
    const v = await at(tr, id); assert.ok(fold(v?.text ?? '').includes(fold(words)), `${tr} ${id}: ${v?.text}`); if (own) assert.equal(v.fmt.o, own);
  }
  const love = await q.search('G26', 22); assert.ok(love.total > 5, 'love in the Septuagint'); assert.ok(love.verses.every((v) => v.id < 40e6));
});
test('search', async () => {
  const n = async (s: string, tr = 1) => (await q.search(s, tr)).total;
  assert.ok(await n('gnade') > 100);
  assert.equal(await n('"Im Anfang war das Wort"'), 1);
  assert.equal(await n('G26', 11), await n('G26', 11));
  assert.ok(await n('G26', 21) >= 105);
  assert.ok(await n('gnad*') > await n('gnade'));
  assert.ok(await n('glaube in:röm') < await n('glaube in:nt'));
  assert.ok(await n('gott | herr') > await n('gott herr'));
  assert.ok(await n('gott -herr') < await n('gott'));
  assert.ok(await n('G25@V-A*', 21) > 10 && await n('G25@V-A*', 21) < await n('G25', 21));
  assert.ok(await n('H1254@*QP3MS', 20) >= 1, 'Hebrew morphology');
  assert.ok(await n('αγαπη', 21) > 30 && await n('ἀγάπη', 21) === await n('αγαπη', 21), 'Greek without accents');
  assert.ok(await n('בראשית', 20) >= 5, 'Hebrew without points');
  assert.equal(await n('fulle', 1), await n('Fülle', 1));
  assert.ok(await n('~4 glaube liebe hoffnung') >= 1);
  for (const s of ['', '"', '*', '-', 'in:nt', '( ) AND', "o'brien", '~3', 'a:b', '"" x']) await q.search(s, 1);
});
test('hits are marked on the original spelling', () => {
  const t = 'Die Fülle, daß Gott ἀγάπη ist';
  assert.deepEqual(findHits(t, parseQuery('fulle dass αγαπη go*').terms).map(([a, z]) => t.slice(a, z)), ['Fülle', 'daß', 'Gott', 'ἀγάπη']);
});
test('every grammatical code in the texts can be described', async () => {
  const codes = (await core('SELECT morph, count(*) n FROM word GROUP BY morph')) as any[];
  const bad = codes.filter((c) => { const d = describeMorph(c.morph, 'de'); if (!c.morph) return true; return !d || /undefined/.test(d) || /^[A-Z-]+$/.test(d); });
  assert.deepEqual(bad.map((b) => `${b.morph}:${b.n}`), []);
  assert.equal(describeMorph('V-AAI-3S', 'de'), 'Verb Aorist Aktiv Indikativ 3. Person Singular');
  assert.equal(describeMorph('HVqp3ms', 'en'), 'verb Qal perfect 3rd person masculine singular');
  assert.equal(describeMorph('HR/Ncfsa', 'de'), 'Präposition + Nomen feminin Singular absolutus');
});
test('passage, word and entity lookups', async () => {
  const r = { start: vid(43, 3, 16), end: vid(43, 3, 16) };
  assert.ok((await q.xrefs(r)).length > 10);
  assert.ok((await q.notes(r)).length >= 8);
  assert.ok((await q.citations(r)).articles.length > 5);
  assert.ok((await q.keyWords(r)).length > 3);
  assert.equal((await q.findLemmas('Gnade'))[0].lemma, 'χάρις');
  assert.ok((await q.findLemmas('agap')).some((l) => l.strong === 26));
  assert.ok((await q.renderings(26, 1))[0].form === 'Liebe');
  assert.ok((await q.companions(26)).length > 5);
  const [paul] = await q.findEntities('Paulus');
  assert.equal(paul.name, 'Paul');
  assert.ok((await q.findEntities('Jerusalem')).filter((e) => e.kind === 'place' && e.n > 500).length === 1);
  assert.ok((await q.similar({ start: vid(40, 5, 3), end: vid(40, 5, 3) })).some((s) => s.vid === vid(42, 6, 20)), 'Beatitudes: Matthew finds Luke');
});
test('fast enough to feel instant', async () => {
  const slow: string[] = [];
  const time = async (name: string, max: number, f: () => Promise<unknown>) => { await f(); const t = performance.now(); await f(); const ms = performance.now() - t; if (ms > max) slow.push(`${name} ${ms.toFixed(0)}ms`); };
  await time('chapter', 15, () => q.verses(1, { start: vid(19, 119, 0), end: vid(19, 119, 999) }));
  await time('common word', 60, () => q.search('und', 1));
  await time('phrase', 40, () => q.search('"das wort des herrn"', 1));
  await time('library', 200, () => q.searchLibrary('justification faith'));
  await time('companions', 150, () => q.companions(26));
  await time('citations', 100, () => q.citations({ start: vid(43, 3, 16), end: vid(43, 3, 16) }));
  await time('similar', 100, () => q.similar({ start: vid(40, 5, 3), end: vid(40, 5, 12) }));
  assert.deepEqual(slow, []);
});
