import type { DbName, Driver, Param } from './types.ts';

export const isTauri = '__TAURI_INTERNALS__' in globalThis;
export interface Boot { driver: Driver; libraryBytes: number; libraryOld?: boolean; installLibrary?: () => Promise<void> }
export type Progress = (name: string, got: number, total: number) => void;

export async function connect(onProgress: Progress): Promise<Boot> {
  if (isTauri) {
    const { invoke } = await import('@tauri-apps/api/core');
    const { USER_SCHEMA } = await import('./user-schema.ts');
    const library = await invoke<boolean>('open_databases', { schema: USER_SCHEMA });
    return { libraryBytes: 0, driver: { hasLibrary: library, query: <T,>(db: DbName, sql: string, params: Param[] = []) => invoke<T[]>('query', { db, sql, params }) } };
  }
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  const waiting = new Map<number, [(v: any) => void, (e: Error) => void]>(); let n = 0;
  worker.onmessage = ({ data }) => {
    if (data.progress) return onProgress(data.progress.name, data.progress.got, data.progress.total);
    const w = waiting.get(data.id); waiting.delete(data.id);
    if (data.error) w?.[1](new Error(data.error)); else w?.[0](data.ok);
  };
  const call = <T,>(action: string, args: unknown) => new Promise<T>((res, rej) => { waiting.set(++n, [res, rej]); worker.postMessage({ id: n, action, args }); });
  const base = new URL('./data/', document.baseURI).href;
  const r = await call<{ library: boolean; libraryOld: boolean; libraryBytes: number }>('init', { base });
  navigator.storage?.persist?.();
  const driver: Driver = { hasLibrary: r.library, query: (db, sql, params = []) => call('query', { db, sql, params }) };
  return { driver, libraryBytes: r.libraryBytes, libraryOld: r.libraryOld, installLibrary: async () => { await call('library', { base }); driver.hasLibrary = true; } };
}
