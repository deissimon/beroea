/// <reference lib="webworker" />
// Browser build: the databases live in the origin private file system, so everything works offline after the first visit.
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { USER_SCHEMA } from './user-schema.ts';

interface Manifest { [db: string]: { version: string; bytes: number; packed: number; parts: string[] } }
const dbs: Record<string, any> = {};
let pool: any, manifest: Manifest;
const post = (m: unknown) => (self as unknown as Worker).postMessage(m);

/** Which version of a database is completely installed, and in which file: "version /file.db". Written last, so an interrupted download changes nothing. */
const stamp = {
  async get(name: string) {
    const s = await (await (await caches.open('beroea-installed')).match('/' + name))?.text(); if (!s) return null;
    const [version, file = `/${name}.db`] = s.split(' ');
    return pool.getFileNames().includes(file) ? { version, file } : null;
  },
  async set(name: string, version: string, file: string) { await (await caches.open('beroea-installed')).put('/' + name, new Response(`${version} ${file}`)); },
  async clear(name: string) { await (await caches.open('beroea-installed')).delete('/' + name); },
};
const drop = (file: string) => { if (pool.getFileNames().includes(file)) pool.unlink(file); };

/** Puts the current version in place. The one before stays usable until the new one is complete, unless there is no room for both. */
async function install(name: string, base: string) {
  const m = manifest[name], old = await stamp.get(name);
  if (old?.version === m.version) return;
  const file = old?.file === `/${name}.db` ? `/${name}-b.db` : `/${name}.db`;
  drop(file); // what an interrupted download left behind
  if (old) {
    const { quota = Infinity, usage = 0 } = await navigator.storage.estimate();
    if (quota - usage < m.bytes * 1.05) { dbs[name]?.close(); delete dbs[name]; await stamp.clear(name); drop(old.file); }
  }
  try { await load(name, m, file, base); } catch (e) { drop(file); throw e; }
  await stamp.set(name, m.version, file);
  if (old) { dbs[name]?.close(); delete dbs[name]; drop(old.file); }
}
async function load(name: string, m: Manifest[string], file: string, base: string) {
  let i = 0, got = 0;
  const packed = new ReadableStream<Uint8Array<ArrayBuffer>>({
    async pull(c) {
      if (i >= m.parts.length) return c.close();
      const r = await fetch(base + m.parts[i++]);
      if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
      const rd = r.body.getReader();
      for (;;) { const { done, value } = await rd.read(); if (done) break; got += value.length; c.enqueue(value as Uint8Array<ArrayBuffer>); post({ progress: { name, got, total: m.packed } }); }
    },
  });
  const rd = packed.pipeThrough(new DecompressionStream('gzip')).getReader();
  // importDb only claims its slot in the pool when it has finished. Until then a journal of the user's
  // database could be given the same slot, so the name is taken before the download starts.
  const hold = new pool.OpfsSAHPoolDb(file); hold.exec('CREATE TABLE hold(x)'); hold.close();
  const wrote = await pool.importDb(file, async () => { const { done, value } = await rd.read(); return done ? undefined : value; });
  if (wrote !== m.bytes) throw new Error(`${name}: ${wrote} of ${m.bytes} bytes`);
}
const open = async (name: string) => { dbs[name] = new pool.OpfsSAHPoolDb((await stamp.get(name))!.file); };

const actions: Record<string, (a: any) => Promise<unknown>> = {
  async init({ base }) {
    const sqlite3 = await sqlite3InitModule();
    pool = await sqlite3.installOpfsSAHPoolVfs({ name: 'beroea', initialCapacity: 12 });
    const cached = await caches.open('beroea-manifest');
    try { const r = await fetch(base + 'manifest.json', { cache: 'no-cache' }); if (!r.ok) throw new Error(`HTTP ${r.status}`); await cached.put('manifest', r.clone()); manifest = await r.json(); }
    catch (e) { const r = await cached.match('manifest'); if (!r) throw e; manifest = await r.json(); }
    // Without the update the program goes on with the text it has and tries again at the next start
    try { await install('core', base); } catch (e) { if (!(await stamp.get('core'))) throw e; console.warn('core update failed', e); }
    await open('core');
    dbs.user = new pool.OpfsSAHPoolDb('/user.db'); dbs.user.exec(USER_SCHEMA);
    const library = await stamp.get('library');
    // A start cut short between two steps can leave a second copy behind
    for (const n of ['core', 'library']) { const cur = await stamp.get(n); if (cur) for (const f of [`/${n}.db`, `/${n}-b.db`]) if (f !== cur.file) drop(f); }
    if (library) await open('library'); // an older library keeps working until the person updates it
    return { library: !!library, libraryOld: !!library && !!manifest.library && library.version !== manifest.library.version, libraryBytes: manifest.library?.packed ?? 0 };
  },
  async library({ base }) { await install('library', base); dbs.library?.close(); await open('library'); return true; },
  async query({ db, sql, params }) {
    if (!dbs[db]) throw new Error(`${db} is not open`);
    return dbs[db].exec({ sql, bind: params?.length ? params : undefined, rowMode: 'object', returnValue: 'resultRows' });
  },
};
self.onmessage = async (e: MessageEvent) => {
  const { id, action, args } = e.data;
  try { post({ id, ok: await actions[action](args) }); } catch (err) { post({ id, error: String((err as Error)?.message ?? err) }); }
};
