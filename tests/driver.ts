import { DatabaseSync } from 'node:sqlite';
import type { Driver } from '../src/lib/db/types.ts';
const open = (n: string) => new DatabaseSync(new URL(`../data/dist/${n}.db`, import.meta.url).pathname, { readOnly: true });
const dbs: Record<string, DatabaseSync> = { core: open('core'), library: open('library') };
export const driver: Driver = { hasLibrary: true, query: async (db, sql, p = []) => dbs[db].prepare(sql).all(...p) as any };
