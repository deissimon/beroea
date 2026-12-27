import test from 'node:test'; import assert from 'node:assert/strict'; import { DatabaseSync } from 'node:sqlite';
import { USER_SCHEMA } from '../src/lib/db/user-schema.ts'; import { exportSync, mergeSync, readSync, type Sql } from '../src/lib/sync.ts';
const device = (name: string) => { const db = new DatabaseSync(':memory:'); db.exec(USER_SCHEMA); const sql: Sql = async (s, ...p) => db.prepare(s).all(...p) as any; return { name, db, sql }; };
type D = ReturnType<typeof device>;
const pull = async (to: D, from: D) => mergeSync(to.sql, readSync(JSON.stringify(await exportSync(from.sql, from.name))), (t) => `${t} (copy)`);
const settle = async (...ds: D[]) => { for (let i = 0; i < 4; i++) for (const a of ds) for (const b of ds) if (a !== b) await pull(a, b); };
const state = async (d: D) => ({ notes: (await d.sql('SELECT title, body, tags, a FROM note')).map((x) => JSON.stringify(x)).sort(), marks: (await d.sql('SELECT a, z, color FROM mark')).map((x) => JSON.stringify(x)).sort(), plan: (await d.sql('SELECT id, day FROM plan')).map((x) => JSON.stringify(x)).sort() });
const bodies = async (d: D) => (await d.sql('SELECT body FROM note ORDER BY body')).map((x) => x.body);
const write = (d: D, body: string, title = 'T') => d.sql<{ id: number }>('INSERT INTO note(title, body) VALUES(?, ?) RETURNING id', title, body);
const edit = (d: D, from: string, to: string) => d.sql('UPDATE note SET body = ? WHERE body = ?', to, from);

test('what one device has reaches the other, once', async () => {
  const a = device('a'), b = device('b'); await write(a, 'one'); await a.sql("INSERT INTO mark(a, z, color) VALUES(1001001, 1001003, 'gold')"); await a.sql("INSERT INTO plan(id, day) VALUES('nt 90', 3)"); await write(b, 'two');
  await settle(a, b); assert.deepEqual(await state(a), await state(b)); assert.deepEqual(await bodies(a), ['one', 'two']);
  assert.equal(await pull(a, b), 0, 'nothing left to do'); assert.equal(await pull(b, a), 0);
});
test('edits and deletions travel, and deleted notes stay deleted', async () => {
  const a = device('a'), b = device('b'); await write(a, 'x'); await write(a, 'y'); await settle(a, b);
  await edit(b, 'x', 'x2'); await b.sql("DELETE FROM note WHERE body = 'y'"); await settle(a, b);
  assert.deepEqual(await bodies(a), ['x2']); await edit(a, 'x2', 'x3'); await settle(a, b); assert.deepEqual(await bodies(b), ['x3'], 'no copy for edits one after the other');
});
test('a note edited in two places is kept twice, nothing is lost', async () => {
  const a = device('a'), b = device('b'); await write(a, 'base'); await settle(a, b); await edit(a, 'base', 'from a'); await edit(b, 'base', 'from b'); await settle(a, b);
  assert.deepEqual(await bodies(a), ['from a', 'from b']); assert.deepEqual(await state(a), await state(b));
});
test('an edit is not lost to a deletion elsewhere', async () => {
  const a = device('a'), b = device('b'); await write(a, 'base'); await settle(a, b); await edit(a, 'base', 'worked on'); await b.sql('DELETE FROM note'); await settle(a, b);
  assert.ok((await bodies(a)).includes('worked on')); assert.deepEqual(await state(a), await state(b));
});
test('ticking and unticking a reading', async () => {
  const a = device('a'), b = device('b'); await a.sql("INSERT INTO plan(id, day) VALUES('p', 1)"); await settle(a, b); await b.sql("DELETE FROM plan"); await settle(a, b); assert.equal((await a.sql('SELECT * FROM plan')).length, 0);
  await a.sql("INSERT INTO plan(id, day) VALUES('p', 1)"); await settle(a, b); assert.equal((await b.sql('SELECT * FROM plan')).length, 1);
});
test('data from before there was sync is taken in', async () => {
  const a = device('a'); a.db.exec('DELETE FROM sync; DROP TRIGGER note_new; DROP TRIGGER mark_new'); await write(a, 'old'); a.db.exec(USER_SCHEMA); a.db.exec(USER_SCHEMA);
  assert.equal((await exportSync(a.sql, 'a')).items.length, 1); const b = device('b'); await settle(a, b); assert.deepEqual(await bodies(b), ['old']);
});
test('a damaged or foreign file does no harm', async () => {
  assert.throws(() => readSync('{"app":"other"}')); assert.throws(() => readSync('{"app":"beroea","sy'));
  const f = readSync(JSON.stringify({ app: 'beroea', sync: 1, device: 'x', items: [{ uid: 'q', kind: 'note', stamp: 1, past: [], gone: false, data: { kind: 'note', a: 'x' } }, { uid: 'r', kind: 'kv; DROP TABLE note', stamp: 1, past: [], gone: true }, null] })); assert.equal(f.items.length, 0);
});
test('a version that others already hold is not lost to a third device', async () => {
  const [a, b, c] = ['a', 'b', 'c'].map(device); await write(a, 'base'); await settle(a, b, c);
  await edit(b, 'base', 'from b'); await pull(a, b); await pull(b, a); await edit(c, 'base', 'from c'); await settle(a, b, c);
  assert.deepEqual(await bodies(a), ['from b', 'from c']); assert.deepEqual(await state(a), await state(c));
});
test('two versions with the very same stamp are both kept', async () => {
  const a = device('a'), b = device('b'); await write(a, 'base'); await settle(a, b); await edit(a, 'base', 'from a'); await edit(b, 'base', 'from b');
  for (const d of [a, b]) await d.sql('UPDATE sync SET stamp = 9000000000000000'); await settle(a, b);
  assert.deepEqual(await bodies(a), ['from a', 'from b']); assert.deepEqual(await state(a), await state(b));
});
test('edits handed round three devices leave no copies', async () => {
  const [a, b, c] = ['a', 'b', 'c'].map(device); await write(a, 'v0'); await pull(b, a); await edit(b, 'v0', 'v1'); await pull(c, b); await edit(c, 'v1', 'v2'); await pull(a, c); await edit(a, 'v2', 'v3'); await settle(a, b, c);
  assert.deepEqual(await bodies(b), ['v3']);
});
test('three devices, random changes: all end up the same, and every text that nobody replaced survives', async () => {
  const start = +(process.env.SEED ?? Date.now() % 1e6), rounds = +(process.env.ROUNDS ?? 150);
  for (let round = 0; round < rounds; round++) {
    let seed = (start + round) * 7919 + 1; const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n, where = `SEED=${start + round} ROUNDS=1`;
    const ds = [device('a'), device('b'), device('c')], written = new Set<string>(), replaced = new Set<string>(); let n = 0;
    for (let i = 0; i < 90; i++) {
      const d = ds[rnd(3)], k = rnd(12), ns = await d.sql('SELECT id, body FROM note'), one = ns.length ? ns[rnd(ns.length)] : null, text = `n${n++}`;
      if (k < 3) { await write(d, text); written.add(text); } else if (k < 6 && one) { await d.sql('UPDATE note SET body = ? WHERE id = ?', text, one.id); written.add(text); replaced.add(one.body); }
      else if (k === 6 && one) { await d.sql('DELETE FROM note WHERE id = ?', one.id); replaced.add(one.body); }
      else if (k === 7) await d.sql('INSERT INTO mark(a, z, color) VALUES(?, ?, ?)', 1001001 + rnd(20), 1001030, 'blue'); else if (k === 8) await d.sql('DELETE FROM mark WHERE id = (SELECT max(id) FROM mark)');
      else { const o = ds[rnd(3)]; if (o !== d) await pull(d, o); }
    }
    await settle(...ds); const [a, b, c] = await Promise.all(ds.map(state)); assert.deepEqual(a, b, where); assert.deepEqual(b, c, where);
    const all = new Set(await bodies(ds[0])); for (const t of written) assert.ok(all.has(t) || replaced.has(t), `${where}: lost "${t}"`);
  }
});
