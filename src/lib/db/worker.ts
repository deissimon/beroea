/// <reference lib="webworker" />
// Browser build: the databases live in the origin private file system, so everything works offline after the first visit.
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { USER_SCHEMA } from './user-schema.ts';

interface Manifest { [db: string]: { version: string; bytes: number; packed: number; parts: string[] } }
const dbs: Record<string, any> = {};
let pool: any, manifest: Manifest;
const post = (m: unknown) => (self as unknown as Worker).postMessage(m);

/** Which version of a database is completely installed. Written last, so an interrupted download starts over. */
const stamp = {
  async get(name: string) { return (await (await caches.open('beroea-installed')).match('/' + name))?.text(); },
  async set(name: string, v: string | null) { const c = await caches.open('beroea-installed'); if (v) await c.put('/' + name, new Response(v)); else await c.delete('/' + name); },
};
const installed = async (name: string) => pool.getFileNames().includes(`/${name}.db`) && !!(await stamp.get(name));

async function install(name: string, base: string) {
  const m = manifest[name], file = `/${name}.db`;
  if ((await installed(name)) && (await stamp.get(name)) === m.version) return;
  dbs[name]?.close(); delete dbs[name];
  await stamp.set(name, null);
  if (pool.getFileNames().includes(file)) pool.unlink(file);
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
  if (wrote !== m.bytes) { pool.unlink(file); throw new Error(`${name}: ${wrote} of ${m.bytes} bytes`); }
  await stamp.set(name, m.version);
}
const open = (name: string) => { dbs[name] = new pool.OpfsSAHPoolDb(`/${name}.db`); };

const actions: Record<string, (a: any) => Promise<unknown>> = {
  async init({ base }) {
    const sqlite3 = await sqlite3InitModule();
    pool = await sqlite3.installOpfsSAHPoolVfs({ name: 'beroea', initialCapacity: 12 });
    const cached = await caches.open('beroea-manifest');
    try { const r = await fetch(base + 'manifest.json', { cache: 'no-cache' }); if (!r.ok) throw new Error(`HTTP ${r.status}`); await cached.put('manifest', r.clone()); manifest = await r.json(); }
    catch (e) { const r = await cached.match('manifest'); if (!r) throw e; manifest = await r.json(); }
    await install('core', base); open('core');
    open('user'); dbs.user.exec(USER_SCHEMA);
    const library = await installed('library');
    if (library) open('library'); // an older library keeps working until the person updates it
    return { library, libraryBytes: manifest.library?.packed ?? 0 };
  },
  async library({ base }) { await install('library', base); open('library'); return true; },
  async query({ db, sql, params }) {
    if (!dbs[db]) throw new Error(`${db} is not open`);
    return dbs[db].exec({ sql, bind: params?.length ? params : undefined, rowMode: 'object', returnValue: 'resultRows' });
  },
};
self.onmessage = async (e: MessageEvent) => {
  const { id, action, args } = e.data;
  try { post({ id, ok: await actions[action](args) }); } catch (err) { post({ id, error: String((err as Error)?.message ?? err) }); }
};
