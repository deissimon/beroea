<script lang="ts">
  import { untrack } from 'svelte';
  import { app, type Pane, type UserNote } from '../app.svelte.ts';
  import { t, num } from '../i18n.svelte.ts';
  import { markdown } from '../ui/text.ts';
  import { parseRefs } from '../bible/refs.ts';
  import { fold } from '../bible/fold.ts';
  import Head from '../ui/Head.svelte'; import Icon from '../ui/Icon.svelte';
  let { p }: { p: Pane } = $props();
  let n = $state<UserNote | null>(null), view = $state(false), find = $state(''), sure = $state(false), ins = $state(''), area = $state<HTMLTextAreaElement>(), timer: ReturnType<typeof setTimeout> | undefined;
  // What the database held when the editor last read or wrote this note
  let seen = '';
  const text = (x: UserNote) => JSON.stringify([x.title, x.body, x.tags]);
  const store = () => { if (!n) return; const x = $state.snapshot(n) as UserNote; seen = text(x); return app.saveNote(x); };
  const flush = () => { if (timer && n) { clearTimeout(timer); timer = undefined; return store(); } };
  $effect(() => { app.flushers.add(flush); return () => { app.flushers.delete(flush); }; });
  // A sync can bring a newer version of the open note
  $effect(() => { const all = app.notes; untrack(() => { if (!n) return; const now = all.find((x) => x.id === n!.id);
    if (!now) { if (!timer) { n = null; app.move(p, { note: 0 }); } return; }
    if (text(now) === seen) return;
    if (!timer) { n = { ...now }; seen = text(now); return; }
    // Typed on while it arrived: what came in is kept as a note of its own, the typing goes on in this one
    seen = text(now); void app.user('INSERT INTO note(kind, a, z, title, body, tags) VALUES(?, ?, ?, ?, ?, ?)', now.kind, now.a, now.z, `${now.title || t('Notiz', 'Note')} ${t('(andere Fassung)', '(other version)')}`, now.body, now.tags); }); });
  $effect(() => { const id = p.note; untrack(() => { flush(); sure = false; n = id ? ({ ...app.notes.find((x) => x.id === id)! }) : null; if (n && !n.id) n = null; seen = n ? text(n) : ''; view = !!n?.body; if (n && !n.body) requestAnimationFrame(() => area?.focus()); }); return () => untrack(flush); });
  // Saves while typing goes on, not only after a pause: a closed window costs a third of a second at most
  const edit = () => { timer ??= setTimeout(() => { timer = undefined; void store(); }, 300); };
  const list = $derived.by(() => { const f = fold(find.trim()); return app.notes.filter((x) => !f || fold(`${x.title} ${x.body} ${x.tags} ${x.a ? app.ref(x.a, x.z ?? x.a, true) : ''}`).includes(f)); });
  const words = $derived(n?.body.trim() ? n.body.trim().split(/\s+/).length : 0);
  /** Puts the text of a passage into the note, as a quotation with its reference. */
  async function insert() {
    const r = parseRefs(ins)[0]; if (!r || !n || !area) { app.say(t('Diese Stelle gibt es nicht.', 'There is no such passage.')); return; }
    const q = (await app.quote(r)).split('\n').map((l) => '> ' + l).join('\n'), at = area.selectionStart ?? n.body.length, pre = n.body.slice(0, at);
    n.body = pre + (pre && !pre.endsWith('\n') ? '\n\n' : '') + q + '\n\n' + n.body.slice(at); ins = ''; edit();
  }
  const blurb = (x: UserNote) => x.body.replace(/[#>*]/g, '').trim().slice(0, 110);
</script>
<svelte:window onpagehide={flush} onblur={flush} />
<Head {p}>
  {#if n}<button class="btn" onclick={() => app.move(p, { note: 0 })}>{t('Alle Notizen', 'All notes')}</button><button class="btn" aria-pressed={view} onclick={() => (view = !view)}>{view ? t('Bearbeiten', 'Edit') : t('Ansehen', 'View')}</button><span class="sp"></span><button class="icon" aria-label={t('Notiz löschen', 'Delete note')} title={t('Notiz löschen', 'Delete note')} onclick={() => (sure = !sure)}><Icon name="trash" /></button>
  {:else}<input class="field f" type="search" bind:value={find} placeholder={t('Notizen durchsuchen', 'Search notes')} aria-label={t('Notizen durchsuchen', 'Search notes')} /><button class="btn" onclick={() => app.newNote({ a: app.selection?.start, z: app.selection?.end })}>{t('Neue Notiz', 'New note')}</button><button class="btn" onclick={() => app.newNote({ kind: 'doc', title: t('Neue Predigt', 'New sermon') })}>{t('Neue Predigt', 'New sermon')}</button>{/if}
</Head>
{#if sure && n}<div class="ask"><span>{t('Diese Notiz endgültig löschen?', 'Delete this note for good?')}</span><button class="btn main" onclick={async () => { clearTimeout(timer); timer = undefined; const id = n!.id; n = null; app.move(p, { note: 0 }); await app.deleteNote(id); }}>{t('Löschen', 'Delete')}</button><button class="btn" onclick={() => (sure = false)}>{t('Behalten', 'Keep')}</button></div>{/if}
{#if n}
  <div class="scroll ed">
    <input class="title" bind:value={n.title} oninput={edit} placeholder={n.a ? app.ref(n.a, n.z ?? n.a, true) : t('Titel', 'Title')} aria-label={t('Titel', 'Title')} />
    {#if n.a}<a class="ref" data-r="{n.a}-{n.z ?? n.a}">{app.ref(n.a, n.z ?? n.a, true)}</a>{/if}
    {#if view}<div class="read md">{@html markdown(n.body)}</div>
    {:else}<textarea class="read" bind:this={area} bind:value={n.body} oninput={edit} aria-label={t('Text', 'Text')} placeholder={t('Schreib los. Bibelstellen werden von selbst zu Links, # macht eine Überschrift, > ein Zitat.', 'Start writing. Bible references become links by themselves, # makes a heading, > a quotation.')}></textarea>
      <form class="ins" onsubmit={(e) => { e.preventDefault(); insert(); }}><input class="field" bind:value={ins} placeholder={t('Bibeltext einfügen, z. B. Röm 8,28', 'Insert Bible text, e.g. Rom 8:28')} aria-label={t('Bibeltext einfügen', 'Insert Bible text')} /><button class="btn">{t('Einfügen', 'Insert')}</button></form>{/if}
    <footer class="soft"><input class="tags" bind:value={n.tags} oninput={edit} placeholder={t('Schlagwörter', 'Tags')} aria-label={t('Schlagwörter', 'Tags')} /><span>{num(words)} {t('Wörter', 'words')}{#if n.kind === 'doc' && words > 60}, {t('etwa', 'about')} {Math.round(words / 120)} {t('Minuten gesprochen', 'minutes spoken')}{/if}</span></footer>
  </div>
{:else}
  <div class="scroll">
    {#each list as x (x.id)}<button class="row" onclick={() => app.move(p, { note: x.id })}><b>{x.title || (x.a ? app.ref(x.a, x.z ?? x.a, true) : t('Ohne Titel', 'Untitled'))}</b> {#if x.title && x.a}<span class="ref">{app.ref(x.a, x.z ?? x.a)}</span>{/if}<br /><span class="soft">{blurb(x)}</span></button>
    {:else}<p class="empty">{find ? t('Keine Notiz enthält das.', 'No note contains that.') : t('Noch keine Notizen. Klick im Bibeltext auf eine Versnummer und dann auf „Notiz“.', 'No notes yet. Click a verse number in the Bible, then “Note”.')}</p>{/each}
    {#if app.marks.length && !find}<section class="sect"><h3>{t('Markierte Verse', 'Highlighted verses')}</h3><div class="chips">{#each app.marks.slice().sort((a, b) => a.a - b.a) as m (m.id)}<a class="chip m-{m.color}" style:background="var(--m-{m.color})" data-r="{m.a}-{m.z}">{app.ref(m.a, m.z)}</a>{/each}</div></section>{/if}
  </div>
{/if}
<style>
  .f { flex: 1; width: auto; min-width: 120px; } .sp { flex: 1; } .ask { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; padding: 10px 18px; background: var(--well); } .ed { display: flex; flex-direction: column; gap: 8px; padding-bottom: 12px; }
  .title { border: 0; background: none; font: 700 25px/1.3 var(--serif); width: 100%; } textarea { flex: 1; min-height: 200px; border: 0; background: none; resize: none; width: 100%; padding: 0; } .title:focus-visible, textarea:focus-visible { outline: none; } .title::placeholder, textarea::placeholder { color: var(--soft); opacity: 1; }
  .ins { display: flex; gap: 8px; } footer { display: flex; gap: 12px; align-items: center; font-size: 13.500px; } .tags { flex: 1; border: 0; background: none; padding: 5px 0; } .md { flex: 1; } .md :global(blockquote) { margin: .5em 0; padding-left: 16px; border-left: 3px solid var(--scarlet); } .md :global(h2), .md :global(h3), .md :global(h4) { margin: .9em 0 .3em; line-height: 1.3; } .chip { color: var(--ink); }
</style>
