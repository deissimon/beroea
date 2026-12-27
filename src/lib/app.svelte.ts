import { connect, type Boot } from './db/index.ts';
import type { Param } from './db/types.ts';
import { makeQueries, type Queries, type Translation, type Work } from './queries.ts';
import { t, ui } from './i18n.svelte.ts';
import { exportSync, mergeSync, readSync } from './sync.ts';
import { forgetFolder, pickFolder, savedFolder, type Folder } from './folder.ts';
import { formatRef, type Range } from './bible/refs.ts';
import { unvid, vid, bookByNo, type Lang } from './bible/books.ts';

export type PaneType = 'bible' | 'guide' | 'word' | 'search' | 'entity' | 'atlas' | 'library' | 'notes' | 'plan';
export interface Pane {
  id: number; type: PaneType;
  start: number; end: number;       // the passage (bible, guide)
  trs: number[]; /** translation a search was opened for, 0 = that of the Bible pane */ tr: number; mode: 'text' | 'lines' | 'inter'; linked: boolean;
  q: string; strong: number; ent: number; art: number; work: number; note: number;
  back: string[]; fwd: string[]; width: number;
}
export type Color = 'gold' | 'leaf' | 'blue' | 'purple' | 'scarlet';
export interface Mark { id: number; a: number; z: number; color: Color }
export interface UserNote { id: number; kind: 'note' | 'doc'; a: number | null; z: number | null; title: string; body: string; tags: string; created: string; updated: string }
export const COLORS: Color[] = ['gold', 'leaf', 'blue', 'purple', 'scarlet'];

let nextId = 1;
const fresh = (type: PaneType, p: Partial<Pane> = {}): Pane => ({ id: nextId++, type, start: vid(43, 1, 0), end: vid(43, 1, 999), trs: ui.lang === 'de' ? [1] : [10], tr: 0, mode: 'text', linked: true, q: '', strong: 26, ent: 0, art: 0, work: 0, note: 0, back: [], fwd: [], width: 1, ...p });
/** What "back" returns to in a pane. */
const KEEP = ['start', 'end', 'q', 'strong', 'ent', 'art', 'work', 'note'] as const;
const pack = (p: Pane) => JSON.stringify(KEEP.map((k) => p[k]));

class App {
  q!: Queries; boot!: Boot;
  ready = $state(false); error = $state('');
  progress = $state<{ name: string; got: number; total: number } | null>(null);
  translations = $state.raw<Translation[]>([]); works = $state.raw<Work[]>([]);
  hasLibrary = $state(false);
  libraryOld = $state(false);
  panes = $state<Pane[]>([]); focus = $state(0);
  theme = $state<'auto' | 'light' | 'dark'>('auto'); size = $state(19);
  selection = $state<Range | null>(null);
  marks = $state.raw<Mark[]>([]); notes = $state.raw<UserNote[]>([]);
  toast = $state(''); overlay = $state<'' | 'settings' | 'omni' | 'help'>('');
  narrow = $state(false);

  async start() {
    try {
      this.boot = await connect((name, got, total) => (this.progress = { name, got, total }));
      this.progress = null;
      this.q = makeQueries(this.boot.driver); this.hasLibrary = this.boot.driver.hasLibrary; this.libraryOld = !!this.boot.libraryOld;
      this.translations = await this.q.translations(); this.works = await this.q.works();
      const kv = Object.fromEntries((await this.user<{ key: string; value: string }>('SELECT * FROM kv')).map((r) => [r.key, r.value]));
      if (kv.lang) ui.lang = kv.lang as Lang;
      if (kv.theme) this.theme = kv.theme as App['theme'];
      if (kv.size) this.size = +kv.size;
      let saved: Pane[] = [];
      try { saved = JSON.parse(kv.panes ?? '[]'); } catch { /* start fresh */ }
      this.panes = saved.length ? saved.map((p) => fresh(p.type, { ...p, id: nextId, back: [], fwd: [] })) : [fresh('bible'), fresh('guide', { start: vid(43, 1, 1), end: vid(43, 1, 1) })];
      this.focus = this.panes[0].id;
      await this.loadUser();
      this.ready = true;
      this.device = kv.device ?? '';
      if (kv.folder) { this.folder = await savedFolder(kv.folder); this.sync.name = kv.folder; void this.runSync(); }
    } catch (e) { this.error = String((e as Error).message ?? e); }
  }
  async installLibrary() {
    await this.boot.installLibrary?.(); this.progress = null;
    this.q = makeQueries(this.boot.driver); this.works = await this.q.works(); this.hasLibrary = true; this.libraryOld = false;
  }
  private sql = <T = any>(sql: string, ...p: Param[]) => this.boot.driver.query<T>('user', sql, p);
  user = <T = any>(sql: string, ...p: Param[]) => { if (this.folder && /^(INSERT|UPDATE|DELETE)\b.*?\b(mark|note|plan)\b/.test(sql)) this.syncSoon(3000); return this.sql<T>(sql, ...p); };

  // ── The shared folder ──
  sync = $state<{ name: string; busy: boolean; at: Date | null; error: string; /** the browser wants a click before it opens the folder again */ asleep: boolean }>({ name: '', busy: false, at: null, error: '', asleep: false });
  /** Open editors put their text away here before anything is merged. */
  flushers = new Set<() => Promise<unknown> | void>();
  private folder: Folder | null = null; private device = ''; private written = ''; private again = false; private soon: ReturnType<typeof setTimeout> | undefined;
  syncSoon(ms: number) { if (!this.folder) return; clearTimeout(this.soon); this.soon = setTimeout(() => void this.runSync(), ms); }
  async chooseFolder() {
    try {
      const f = await pickFolder(); if (!f) return;
      if (!this.device) { this.device = crypto.randomUUID().replace(/-/g, '').slice(0, 12); await this.save('device', this.device); }
      await this.save('folder', f.path); this.folder = f.folder; this.written = ''; this.sync.name = f.path; await this.runSync(true);
    } catch (e) { this.sync.error = String((e as Error).message ?? e); }
  }
  /** Stops here. The files in the folder stay, the other devices may still need them. */
  async leaveFolder() { clearTimeout(this.soon); this.folder = null; await this.sql("DELETE FROM kv WHERE key = 'folder'"); await forgetFolder(); this.sync = { name: '', busy: false, at: null, error: '', asleep: false }; }
  async runSync(ask = false) {
    const f = this.folder; if (!f) return; if (this.sync.busy) { this.again = true; return; }
    this.sync.busy = true; this.sync.error = '';
    try {
      this.sync.asleep = !(await f.ready(ask)); if (this.sync.asleep) return;
      for (const x of this.flushers) await x();
      const own = `beroea-sync-${this.device}.json`; let changed = 0; const broken: string[] = [];
      for (const x of await f.read()) {
        if (x.name === own) continue;
        // A file that has only half arrived is read next time
        let d; try { d = readSync(x.text); } catch { broken.push(x.name); continue; }
        changed += await mergeSync(this.sql, d, (title) => `${title || t('Notiz', 'Note')} ${t('(andere Fassung)', '(other version)')}`);
      }
      if (changed) await this.loadUser();
      const text = JSON.stringify(await exportSync(this.sql, this.device)); if (text !== this.written) { await f.write(own, text); this.written = text; }
      if (broken.length) this.sync.error = t(`Noch nicht lesbar: ${broken.join(', ')}`, `Not readable yet: ${broken.join(', ')}`);
      if (this.folder === f) this.sync.at = new Date();
    } catch (e) { this.sync.error = String((e as Error).message ?? e); }
    finally { this.sync.busy = false; if (this.again) { this.again = false; this.syncSoon(300); } }
  }
  async loadUser() {
    this.marks = await this.user<Mark>('SELECT id, a, z, color FROM mark ORDER BY id');
    this.notes = await this.user<UserNote>('SELECT * FROM note ORDER BY updated DESC');
  }
  save(key: string, value: string) { return this.user('INSERT INTO kv VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value); }
  saveLayout() { return this.save('panes', JSON.stringify(this.panes.map((p) => ({ ...p, back: [], fwd: [] })))); }

  get bible(): Pane | undefined { const f = this.panes.find((p) => p.id === this.focus && p.type === 'bible'); return f ?? this.panes.find((p) => p.type === 'bible' && p.linked) ?? this.panes.find((p) => p.type === 'bible'); }
  /** The translation used for previews, search results and quotations. */
  get tr(): number { const b = this.bible?.trs.find((x) => x < 20 && x !== 4 /* Albrecht has no Old Testament */); return b ?? (ui.lang === 'de' ? 1 : 10); }
  code(tr: number) { return this.translations.find((x) => x.id === tr)?.code ?? ''; }

  /** Moves a pane to something new and remembers where it was. */
  move(p: Pane, to: Partial<Pane>) {
    const was = pack(p); Object.assign(p, to);
    if (pack(p) !== was) { p.back.push(was); if (p.back.length > 60) p.back.shift(); p.fwd = []; }
  }
  step(p: Pane, dir: 'back' | 'fwd') {
    const s = p[dir].pop(); if (!s) return;
    p[dir === 'back' ? 'fwd' : 'back'].push(pack(p));
    const v = JSON.parse(s); KEEP.forEach((k, i) => ((p as any)[k] = v[i]));
  }
  /** Shows something in the pane made for it, opening one if there is none. */
  open(type: PaneType, to: Partial<Pane> = {}, fromPane = this.focus): Pane {
    let p = this.panes.find((x) => x.id === fromPane && x.type === type) ?? this.panes.find((x) => x.type === type);
    if (p) this.move(p, to);
    else {
      if (this.panes.length >= 4) { const i = this.panes.findLastIndex((x) => x.type !== 'bible' && x.id !== fromPane); this.panes.splice(i < 0 ? 3 : i, 1); }
      this.panes.push(fresh(type, { ...to, trs: this.bible?.trs.slice() ?? [this.tr] })); p = this.panes.at(-1)!;
    }
    this.focus = p.id; return p;
  }
  add(type: PaneType, to: Partial<Pane> = {}) { this.panes.push(fresh(type, to)); this.focus = this.panes.at(-1)!.id; }
  close(id: number) {
    const i = this.panes.findIndex((p) => p.id === id); this.panes.splice(i, 1);
    if (!this.panes.length) this.panes.push(fresh('bible'));
    if (this.focus === id) this.focus = this.panes[Math.max(0, i - 1)].id;
  }
  /** Opens a passage. A whole chapter shows it; a verse also selects it, and the guide follows. */
  go(r: Range) {
    const { b, c } = unvid(r.start), p = this.bible;
    const start = c === 0 ? vid(b, 1, 0) : r.start, whole = r.end % 1000 === 999;
    if (p) { this.move(p, { start, end: c === 0 ? vid(b, 1, 999) : r.end }); this.focus = p.id; } else this.open('bible', { start, end: r.end });
    this.select(whole ? null : { start: r.start, end: r.end });
    if (whole) this.follow({ start, end: r.end });
  }
  select(r: Range | null) { this.selection = r; if (r) this.follow(r); }
  follow(r: Range) { for (const p of this.panes) if (p.type === 'guide' && p.linked) this.move(p, { start: r.start % 1000 === 0 && r.end !== r.start ? r.start : r.start, end: r.end }); }
  chapter(p: Pane, d: 1 | -1) {
    let { b, c } = unvid(p.start); c += d;
    if (c < 1) { if (b === 1) return; b--; c = bookByNo(b)!.ch; } else if (c > bookByNo(b)!.ch) { if (b === 66) return; b++; c = 1; }
    this.move(p, { start: vid(b, c, 0), end: vid(b, c, 999) }); this.selection = null; this.follow({ start: vid(b, c, 0), end: vid(b, c, 999) });
  }
  ref = (a: number, z = a, long = false) => formatRef(a, z, ui.lang, long);
  say(s: string) { this.toast = s; setTimeout(() => { if (this.toast === s) this.toast = ''; }, 2600); }

  // ── The person's own marks and notes ──
  async mark(r: Range, color: Color | null) {
    // Keep the parts of older marks that lie outside the new one
    for (const m of this.marks.filter((m) => m.a <= r.end && m.z >= r.start)) {
      await this.user('DELETE FROM mark WHERE id = ?', m.id);
      if (m.a < r.start) await this.user('INSERT INTO mark(a, z, color) VALUES(?, ?, ?)', m.a, r.start - 1, m.color);
      if (m.z > r.end) await this.user('INSERT INTO mark(a, z, color) VALUES(?, ?, ?)', r.end + 1, m.z, m.color);
    }
    if (color) await this.user('INSERT INTO mark(a, z, color) VALUES(?, ?, ?)', r.start, r.end, color);
    await this.loadUser();
  }
  async newNote(n: Partial<UserNote>): Promise<number> {
    const [r] = await this.user<{ id: number }>('INSERT INTO note(kind, a, z, title, body) VALUES(?, ?, ?, ?, ?) RETURNING id', n.kind ?? 'note', n.a ?? null, n.z ?? null, n.title ?? '', n.body ?? '');
    await this.loadUser(); this.open('notes', { note: r.id }); return r.id;
  }
  async saveNote(n: UserNote) { await this.user('UPDATE note SET title = ?, body = ?, tags = ?, a = ?, z = ?, updated = CURRENT_TIMESTAMP WHERE id = ?', n.title, n.body, n.tags, n.a, n.z, n.id); await this.loadUser(); }
  async deleteNote(id: number) { await this.user('DELETE FROM note WHERE id = ?', id); await this.loadUser(); }

  async quote(r: Range, tr = this.tr): Promise<string> {
    const vs = await this.q.verses(tr, r); const many = vs.length > 1;
    return `${vs.filter((v) => v.id % 1000 || !many).map((v) => (many ? `(${v.id % 1000}) ` : '') + v.text).join(' ')}\n— ${this.ref(r.start, r.end, true)} (${this.translations.find((x) => x.id === tr)?.name})`;
  }
  async copy(text: string, said: string) { try { await navigator.clipboard.writeText(text); this.say(said); } catch { this.say('Clipboard unavailable'); } }
}
export const app = new App();
