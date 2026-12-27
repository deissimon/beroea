// Second step for core.db: links the translations without word tags to the original (marked as tagged = 2, "automatic").
import { DatabaseSync } from 'node:sqlite'; import { join } from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { DIST } from './lib.mjs'; import { align } from './align.mjs'; import { fold, HEB } from '../src/lib/bible/fold.ts';
const JOBS = [[2, [1]], [3, [1]], [4, [1]], [12, [10, 11]], [13, [11, 10]], [14, [11, 10]], [15, [11, 10]]], file = join(DIST, 'core.db');
if (!isMainThread) {
  const [tr, pivots] = workerData, db = new DatabaseSync(file, { readOnly: true });
  const load = (t) => new Map(db.prepare('SELECT id, text, tags FROM verse WHERE id BETWEEN ? AND ?').all(t * 1e8, (t + 1) * 1e8 - 1).map((r) => { const f = JSON.parse(r.tags ?? '[]'), tags = []; let p = 0; for (let i = 0; i < f.length; i += 3) { tags.push([p + f[i], f[i + 1], f[i + 2]]); p += f[i] + f[i + 1]; } return [r.id % 1e8, { text: r.text, tags }]; }));
  const source = new Map(); for (const r of db.prepare('SELECT id / 100 v, strong FROM word WHERE strong > 0 ORDER BY id').all()) { if (!source.has(r.v)) source.set(r.v, []); source.get(r.v).push(r.strong); }
  parentPort.postMessage([...align(new Map([...load(tr)].map(([k, v]) => [k, v.text])), source, pivots.map((p) => ({ verses: load(p) })), { cut: 0.68 })]);
} else {
  const t0 = Date.now(), queue = [...JOBS], results = [];
  await Promise.all([0, 1, 2].map(async () => { while (queue.length) { const j = queue.shift(); results.push([j[0], await new Promise((ok, no) => new Worker(new URL(import.meta.url), { workerData: j }).on('message', ok).on('error', no))]); } }));
  const db = new DatabaseSync(file); db.exec('PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF; BEGIN');
  const get = db.prepare('SELECT text FROM verse WHERE id = ?'), up = db.prepare('UPDATE verse SET tags = ? WHERE id = ?'), del = db.prepare("INSERT INTO fts(fts, rowid, t, s) VALUES('delete', ?, ?, '')"), ins = db.prepare('INSERT INTO fts(rowid, t, s) VALUES(?, ?, ?)');
  for (const [tr, rows] of results.sort((a, b) => a[0] - b[0])) {
    let words = 0;
    for (const [v, tags] of rows) {
      if (!tags.length) continue;
      const rowid = tr * 1e8 + v, text = get.get(rowid).text, runs = [];
      for (const [o, len, s] of tags) { const r = runs.at(-1); if (r && r[2] === s && /^[\s-]*$/.test(text.slice(r[0] + r[1], o))) r[1] = o + len - r[0]; else runs.push([o, len, s]); }
      const flat = []; let last = 0; for (const [o, len, s] of runs) { flat.push(o - last, len, s); last = o + len; } words += tags.length;
      up.run(JSON.stringify(flat), rowid); const f = fold(text); del.run(rowid, f); ins.run(rowid, f, [...new Set(runs.map((r) => (r[2] >= HEB ? 'h' + (r[2] - HEB) : 'g' + r[2])))].join(' '));
    }
    db.prepare('UPDATE translation SET tagged = 2 WHERE id = ?').run(tr); console.log(tr, words, 'words linked');
  }
  db.exec("COMMIT; INSERT INTO fts(fts) VALUES('optimize'); ANALYZE; VACUUM; PRAGMA journal_mode=DELETE"); db.close(); console.log(((Date.now() - t0) / 1000).toFixed(1) + 's');
}
