<script lang="ts">
  import { app } from '../app.svelte.ts';
  import { t, ui, num } from '../i18n.svelte.ts';
  import { isTauri } from '../db/index.ts';
  import { canSync } from '../folder.ts';
  import Icon from './Icon.svelte';
  import type { Lang } from '../bible/books.ts';
  let sources = $state.raw<{ name: string; license: string; url: string; what: string }[]>([]), busy = $state(false), fail = $state('');
  $effect(() => { app.q.sources().then((s) => (sources = s)); });
  const set = (k: 'theme' | 'size' | 'lang', v: string) => { if (k === 'theme') app.theme = v as any; else if (k === 'size') app.size = +v; else ui.lang = v as Lang; app.save(k, v); };
  function download(name: string, text: string, type: string) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
  const day = () => new Date().toISOString().slice(0, 10);
  async function backup() {
    const out: Record<string, unknown> = { app: 'beroea', version: 1 };
    for (const tb of ['mark', 'note', 'plan']) out[tb] = await app.user(`SELECT * FROM ${tb}`);
    download(`beroea-${day()}.json`, JSON.stringify(out, null, 1), 'application/json');
  }
  function markdown() {
    download(`beroea-${t('notizen', 'notes')}-${day()}.md`, app.notes.map((n) => `# ${n.title || (n.a ? app.ref(n.a, n.z ?? n.a, true) : t('Ohne Titel', 'Untitled'))}\n\n${n.a ? `*${app.ref(n.a, n.z ?? n.a, true)}*\n\n` : ''}${n.body}\n`).join('\n---\n\n'), 'text/markdown');
  }
  async function restore(e: Event) {
    const f = (e.target as HTMLInputElement).files?.[0]; if (!f) return;
    try {
      const d = JSON.parse(await f.text()); if (d.app !== 'beroea') throw new Error(t('Das ist keine Beroea-Sicherung.', 'This is not a Beroea backup.'));
      // Restoring adds what is missing; nothing that is already here gets lost
      for (const m of d.mark ?? []) await app.user('INSERT INTO mark(a, z, color, created) SELECT ?1, ?2, ?3, ?4 WHERE NOT EXISTS (SELECT 1 FROM mark WHERE a = ?1 AND z = ?2 AND color = ?3)', m.a, m.z, m.color, m.created);
      for (const n of d.note ?? []) await app.user('INSERT INTO note(kind, a, z, title, body, tags, created, updated) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8 WHERE NOT EXISTS (SELECT 1 FROM note WHERE created = ?7 AND title = ?4 AND body = ?5)', n.kind, n.a, n.z, n.title, n.body, n.tags, n.created, n.updated);
      for (const p of d.plan ?? []) await app.user('INSERT OR IGNORE INTO plan VALUES(?, ?, ?)', p.id, p.day, p.done);
      await app.loadUser(); app.say(t('Sicherung eingelesen', 'Backup restored'));
    } catch (err) { app.say(String((err as Error).message)); }
  }
  async function library() { busy = true; fail = ''; try { await app.installLibrary(); } catch (e) { fail = String((e as Error).message); } busy = false; }
</script>
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="veil" onclick={() => (app.overlay = '')}></div>
<aside aria-label={t('Einstellungen', 'Settings')}>
  <header><h2>{t('Einstellungen', 'Settings')}</h2><button class="icon" aria-label={t('Schließen', 'Close')} onclick={() => (app.overlay = '')}><Icon name="close" /></button></header>
  <h3>{t('Sprache', 'Language')}</h3><div class="chips">{#each [['de', 'Deutsch'], ['en', 'English']] as [k, l]}<button class="chip" class:on={ui.lang === k} onclick={() => set('lang', k)}>{l}</button>{/each}</div>
  <h3>{t('Darstellung', 'Appearance')}</h3><div class="chips">{#each [['auto', t('Wie das System', 'Match system')], ['light', t('Hell', 'Light')], ['dark', t('Dunkel', 'Dark')]] as [k, l]}<button class="chip" class:on={app.theme === k} onclick={() => set('theme', k)}>{l}</button>{/each}</div>
  <h3><label for="size">{t('Schriftgröße', 'Text size')}</label></h3><input id="size" type="range" min="14" max="30" value={app.size} oninput={(e) => set('size', e.currentTarget.value)} />
  <p class="read">{t('Im Anfang war das Wort', 'In the beginning was the Word')}</p>
  {#if (!app.hasLibrary || app.libraryOld) && app.boot.installLibrary}
    <h3>{t('Kommentare und Lexika', 'Commentaries and dictionaries')}</h3>
    <p class="soft">{t(`14 Kommentare und 6 Nachschlagewerke, ${num(Math.round(app.boot.libraryBytes / 1e6))} MB. Danach offline verfügbar.`, `14 commentaries and 6 reference works, ${num(Math.round(app.boot.libraryBytes / 1e6))} MB. Available offline afterwards.`)}</p>
    {#if app.progress}<progress max={app.progress.total} value={app.progress.got}></progress>{:else}<button class="btn main" disabled={busy} onclick={library}>{app.libraryOld ? t('Bibliothek aktualisieren', 'Update library') : t('Bibliothek laden', 'Download library')}</button>{/if}{#if fail}<p>{fail}</p>{/if}
  {/if}
  <h3>{t('Deine Daten', 'Your data')}</h3>
  <p class="soft">{t('Notizen und Markierungen bleiben auf diesem Gerät, solange du keinen gemeinsamen Ordner wählst. Es gibt kein Konto.', 'Notes and highlights stay on this device unless you choose a shared folder. There is no account.')}</p>
  <div class="chips"><button class="btn" onclick={backup}>{t('Sicherung speichern', 'Save backup')}</button><button class="btn" onclick={markdown}>{t('Notizen als Markdown', 'Notes as Markdown')}</button><label class="btn">{t('Sicherung einlesen', 'Restore backup')}<input type="file" accept="application/json" onchange={restore} hidden /></label></div>
  <h3>{t('Mehrere Geräte', 'Several devices')}</h3>
  {#if app.sync.name}
    <p class="soft">{t('Gemeinsamer Ordner:', 'Shared folder:')} <b class="path">{app.sync.name}</b><br />
      {#if app.sync.asleep}{t('Der Browser möchte neu gefragt werden, bevor er den Ordner öffnet.', 'The browser wants to be asked again before it opens the folder.')}{:else if app.sync.busy}{t('Gleicht ab …', 'Syncing …')}{:else if app.sync.at}{t('Zuletzt abgeglichen um', 'Last synced at')} {app.sync.at.toLocaleTimeString(ui.lang, { hour: '2-digit', minute: '2-digit' })}{/if}</p>
    {#if app.sync.error}<p role="alert">{app.sync.error}</p>{/if}
    <div class="chips"><button class="btn" disabled={app.sync.busy} onclick={() => app.runSync(true)}>{t('Jetzt abgleichen', 'Sync now')}</button><button class="btn" onclick={() => app.leaveFolder()}>{t('Verbindung lösen', 'Disconnect')}</button></div>
  {:else if canSync()}
    <p class="soft">{t('Wähle einen Ordner, den du ohnehin zwischen deinen Geräten teilst, etwa mit Nextcloud, Dropbox oder Syncthing. Beroea legt dort Notizen, Markierungen und Lesepläne als Datei ab. Sie ist nicht verschlüsselt.', 'Choose a folder that you already share between your devices, for example with Nextcloud, Dropbox or Syncthing. Beroea keeps your notes, highlights and reading plans there as a file. It is not encrypted.')}</p>
    {#if app.sync.error}<p role="alert">{app.sync.error}</p>{/if}
    <div class="chips"><button class="btn" onclick={() => app.chooseFolder()}>{t('Ordner wählen', 'Choose folder')}</button></div>
  {:else}<p class="soft">{t('Dieser Browser gibt keinen Zugriff auf Ordner. Der Abgleich geht mit der Desktop-App oder mit Chrome und Edge am Rechner.', 'This browser gives no access to folders. Syncing works in the desktop app, or in Chrome and Edge on a computer.')}</p>{/if}
  <h3>{t('Tastatur', 'Keyboard')}</h3>
  <dl><dt>/</dt><dd>{t('Stelle, Wort oder Name suchen', 'Find a passage, word or name')}</dd><dt>← →</dt><dd>{t('Kapitel wechseln', 'Change chapter')}</dd><dt>Alt ← →</dt><dd>{t('Zurück und vor', 'Back and forward')}</dd><dt>1 – 9</dt><dd>{t('Bereich öffnen', 'Open a section')}</dd></dl>
  <h3>{t('Quellen und Lizenzen', 'Sources and licenses')}</h3>
  <p class="soft">{t('Beroea ist freie Software (MIT). Die Texte sind gemeinfrei oder frei lizenziert:', 'Beroea is free software (MIT). The texts are public domain or freely licensed:')}</p>
  <ul>{#each sources as s}<li><a href={s.url} target="_blank" rel="noreferrer">{s.name}</a> <span class="soft">{s.license}</span></li>{/each}{#each app.works as w}<li><a href={w.source} target="_blank" rel="noreferrer">{w.author}, {w.name}</a> <span class="soft">{w.license}</span></li>{/each}</ul>
</aside>
<style>
  .path { overflow-wrap: anywhere; }
  .veil { position: fixed; inset: 0; background: rgb(8 14 34 / .4); z-index: 70; }
  aside { position: fixed; z-index: 71; top: 0; right: 0; bottom: 0; width: min(430px, 100vw); background: var(--page); padding: 16px 22px 40px; overflow: auto; }
  header { display: flex; justify-content: space-between; align-items: center; } h2 { font-size: 21px; } h3 { font-size: 15px; margin: 24px 0 8px; } input[type='range'], progress { width: 100%; accent-color: var(--blue); }
  dl { display: grid; grid-template-columns: 78px 1fr; gap: 5px 12px; margin: 0; } dt { font-weight: 600; } dd { margin: 0; } ul { padding: 0; list-style: none; font-size: 14px; } li { padding: 3px 0; } .soft + .chips { margin-top: 10px; }
</style>
