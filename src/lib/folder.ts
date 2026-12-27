// The shared folder: a path in the desktop app, a folder handle in browsers that offer one (Chrome, Edge).
import { isTauri } from './db/index.ts';
export interface Folder { name: string; read(): Promise<{ name: string; text: string }[]>; write(name: string, text: string): Promise<void>; /** false: the browser wants to be asked again, which takes a click */ ready(ask: boolean): Promise<boolean> }
const OURS = /^beroea-sync-[a-z0-9]+\.json$/;
export const canSync = () => isTauri || 'showDirectoryPicker' in globalThis;

const desktop = (path: string): Folder => ({
  name: path, ready: async () => true,
  async read() { const { invoke } = await import('@tauri-apps/api/core'); return (await invoke<[string, string][]>('sync_read', { dir: path })).map(([name, text]) => ({ name, text })); },
  async write(name, text) { const { invoke } = await import('@tauri-apps/api/core'); await invoke('sync_write', { dir: path, name, text }); },
});
export const browser = (h: any): Folder => ({
  name: h.name,
  async ready(ask) { const o = { mode: 'readwrite' }; if (!h.queryPermission) return true; return (await h.queryPermission(o)) === 'granted' || (ask && (await h.requestPermission(o)) === 'granted'); },
  async read() { const out: { name: string; text: string }[] = []; for await (const [name, f] of h.entries()) if (f.kind === 'file' && OURS.test(name)) out.push({ name, text: await (await f.getFile()).text() }); return out; },
  // createWritable fills a temporary file and swaps it in on close, so nobody ever reads half a file
  async write(name, text) { const w = await (await h.getFileHandle(name, { create: true })).createWritable(); await w.write(text); await w.close(); },
});

/** Folder handles cannot be written as text, so the browser keeps them in IndexedDB. */
const idb = <T,>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => new Promise<T>((ok, no) => {
  const o = indexedDB.open('beroea-folder', 1); o.onupgradeneeded = () => o.result.createObjectStore('h'); o.onerror = () => no(o.error);
  o.onsuccess = () => { const r = f(o.result.transaction('h', mode).objectStore('h')); r.onsuccess = () => { ok(r.result); o.result.close(); }; r.onerror = () => no(r.error); };
});
/** Asks the person for a folder. null: they changed their mind. */
export async function pickFolder(): Promise<{ folder: Folder; path: string } | null> {
  if (isTauri) { const { open } = await import('@tauri-apps/plugin-dialog'); const p = await open({ directory: true }); return typeof p === 'string' ? { folder: desktop(p), path: p } : null; }
  try { const h = await (globalThis as any).showDirectoryPicker({ id: 'beroea', mode: 'readwrite' }); await idb('readwrite', (s) => s.put(h, 'dir')); return { folder: browser(h), path: h.name }; }
  catch (e) { if ((e as Error).name === 'AbortError') return null; throw e; }
}
export async function savedFolder(path: string): Promise<Folder | null> {
  if (isTauri) return desktop(path);
  const h = await idb('readonly', (s) => s.get('dir')).catch(() => null); return h ? browser(h) : null;
}
export async function forgetFolder() { if (!isTauri) await idb('readwrite', (s) => s.delete('dir')).catch(() => {}); }
