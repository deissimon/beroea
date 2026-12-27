// Merges the notes, highlights and reading plans of several devices. Every device writes one file of its own into a
// shared folder and only reads the others, so two devices never write to the same file.
import type { Param } from './db/types.ts';
export type Sql = <T = any>(sql: string, ...p: Param[]) => Promise<T[]>;
export interface Item { uid: string; kind: 'mark' | 'note' | 'plan'; stamp: number; /** the versions this one builds on, see user-schema.ts */ past: number[]; gone: boolean; data?: Record<string, string | number | null> }
export interface SyncFile { app: 'beroea'; sync: 1; device: string; items: Item[] }
const FIELDS = { mark: ['a', 'z', 'color', 'created'], note: ['kind', 'a', 'z', 'title', 'body', 'tags', 'created', 'updated'], plan: ['id', 'day', 'done'] } as const;
const COLORS = ['gold', 'leaf', 'blue', 'purple', 'scarlet'];

const PAST = 200; // older versions are forgotten; at worst that leaves a needless copy
const list = (s: string) => s.split(' ').filter(Boolean).map(Number).slice(-PAST);

export async function exportSync(sql: Sql, device: string): Promise<SyncFile> {
  const items: Item[] = [];
  const rows = new Map<string, any>();
  for (const k of ['mark', 'note'] as const) for (const r of await sql(`SELECT * FROM ${k}`)) rows.set(`${k} ${r.id}`, r);
  for (const r of await sql('SELECT * FROM plan')) rows.set(`plan ${r.id} ${r.day}`, r);
  for (const s of await sql('SELECT * FROM sync ORDER BY uid')) {
    const r = s.gone ? null : rows.get(s.kind === 'plan' ? s.uid : `${s.kind} ${s.row}`);
    if (!s.gone && !r) continue;
    // With the stamp in the condition: if the person edits right now, the newer version is not taken for shared
    if (!s.shared) await sql('UPDATE sync SET shared = 1 WHERE uid = ? AND stamp = ?', s.uid, s.stamp);
    items.push({ uid: s.uid, kind: s.kind, stamp: s.stamp, past: list(s.past), gone: !!s.gone, ...(r && { data: Object.fromEntries(FIELDS[s.kind as Item['kind']].map((f) => [f, r[f]])) }) });
  }
  return { app: 'beroea', sync: 1, device, items };
}

/** The file comes from outside, so nothing in it is taken on trust. */
export function readSync(text: string): SyncFile {
  const d = JSON.parse(text); if (d?.app !== 'beroea' || d.sync !== 1 || typeof d.device !== 'string' || !Array.isArray(d.items)) throw new Error('not a Beroea sync file');
  const int = (x: unknown) => Number.isSafeInteger(x), str = (x: unknown) => typeof x === 'string', verse = (x: unknown) => int(x) && (x as number) > 0 && (x as number) < 1e8, time = (x: unknown) => x === null || str(x);
  const ok = (i: any) => str(i?.uid) && i.uid.length < 200 && int(i.stamp) && Array.isArray(i.past) && i.past.every(int) && (i.gone === true || (i.data && (
    i.kind === 'mark' ? verse(i.data.a) && verse(i.data.z) && COLORS.includes(i.data.color) && time(i.data.created)
    : i.kind === 'note' ? ['note', 'doc'].includes(i.data.kind) && (i.data.a === null || verse(i.data.a)) && (i.data.z === null || verse(i.data.z)) && ['title', 'body', 'tags'].every((f) => str(i.data[f])) && time(i.data.created) && time(i.data.updated)
    : i.kind === 'plan' && str(i.data.id) && int(i.data.day) && time(i.data.done) && i.uid === `plan ${i.data.id} ${i.data.day}`))) && ['mark', 'note', 'plan'].includes(i.kind);
  return { app: 'beroea', sync: 1, device: d.device, items: d.items.filter(ok) };
}

/** Takes over what is newer in the other device's file. Returns how many entries changed here. */
export async function mergeSync(sql: Sql, file: SyncFile, copyTitle: (title: string) => string): Promise<number> {
  const mine = new Map((await sql('SELECT * FROM sync')).map((s) => [s.uid as string, s])); let changed = 0;
  const newer = file.items.filter((i) => { const m = mine.get(i.uid); return !m || i.stamp >= m.stamp; });
  for (const i of newer) {
    // Read again: the person may have changed this very entry since the list was made
    const [m] = await sql('SELECT * FROM sync WHERE uid = ?', i.uid);
    if (m && i.stamp < m.stamp) continue;
    if (m && i.stamp === m.stamp) {
      const text = (gone: unknown, row: any) => (gone ? '' : JSON.stringify(FIELDS[i.kind].map((f) => row?.[f])));
      const [here] = m.gone ? [] : i.kind === 'plan' ? await sql('SELECT * FROM plan WHERE ? = \'plan \' || id || \' \' || day', i.uid) : await sql(`SELECT * FROM ${i.kind} WHERE id = ?`, m.row), a = text(m.gone, here), b = text(i.gone, i.data);
      if (b <= a) continue; // the same version. Should two versions ever share a stamp, all devices pick the same one
    }
    const settle = () => sql('UPDATE sync SET stamp = ?, past = ?, shared = 1, gone = ? WHERE uid = ?', i.stamp, i.past.slice(-PAST).join(' '), i.gone ? 1 : 0, i.uid), d = i.data!;
    if (i.kind === 'plan') {
      const [, id, day] = i.uid.match(/^plan (.*) (\d+)$/) ?? []; if (!id) continue;
      if (i.gone) await sql('DELETE FROM plan WHERE id = ? AND day = ?', id, +day);
      else await sql('INSERT INTO plan SELECT ?1, ?2, ?3 WHERE NOT EXISTS (SELECT 1 FROM plan WHERE id = ?1 AND day = ?2)', d.id, d.day, d.done);
      if (!m && i.gone) await sql('INSERT INTO sync(uid, kind, stamp, gone) VALUES(?, ?, ?, 1)', i.uid, 'plan', i.stamp);
      await settle(); changed++; continue;
    }
    if (m && m.kind !== i.kind) continue;
    const [old] = m && !m.gone ? await sql(`SELECT * FROM ${i.kind} WHERE id = ?`, m.row) : [];
    // The newer version does not build on ours: both were written independently, and ours is kept as a copy. Every
    // device that holds our version makes this copy under the same name and stamp, so it is one and the same everywhere.
    const copy = `${i.uid}~${m?.stamp}`;
    const tie = m?.stamp === i.stamp && !i.uid.includes('~'); // copies differ at most in the language of their title
    if (old && i.kind === 'note' && (tie || (i.stamp > m.stamp && !i.past.includes(m.stamp))) && (i.gone || old.body !== d.body || old.title !== d.title) && (old.body.trim() || old.title.trim()) && !(await sql('SELECT 1 FROM sync WHERE uid = ?', copy)).length) {
      const [r] = await sql('INSERT INTO note(kind, a, z, title, body, tags, created) VALUES(?, ?, ?, ?, ?, ?, ?) RETURNING id', old.kind, old.a, old.z, copyTitle(old.title), old.body, old.tags, old.created);
      await sql("UPDATE sync SET uid = ?, stamp = ? WHERE kind = 'note' AND row = ?", copy, m.stamp, r.id); changed++;
    }
    if (i.gone) {
      if (old) await sql(`DELETE FROM ${i.kind} WHERE id = ?`, m.row);
      else if (!m) await sql('INSERT INTO sync(uid, kind, stamp, gone) VALUES(?, ?, ?, 1)', i.uid, i.kind, i.stamp);
    } else if (old) {
      const f = FIELDS[i.kind]; await sql(`UPDATE ${i.kind} SET ${f.map((x) => `${x} = ?`).join(', ')} WHERE id = ?`, ...f.map((x) => d[x]), m.row);
    } else {
      const f = FIELDS[i.kind];
      const [r] = await sql(`INSERT INTO ${i.kind}(${f.join(', ')}) VALUES(${f.map(() => '?').join(', ')}) RETURNING id`, ...f.map((x) => d[x]));
      if (m) { await sql('DELETE FROM sync WHERE kind = ? AND row = ? AND uid <> ?', i.kind, r.id, i.uid); await sql('UPDATE sync SET row = ? WHERE uid = ?', r.id, i.uid); }
      else await sql('UPDATE sync SET uid = ? WHERE kind = ? AND row = ?', i.uid, i.kind, r.id);
    }
    await settle(); changed++;
  }
  return changed;
}
