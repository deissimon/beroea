<script lang="ts">
  import { app, type Pane } from '../app.svelte.ts';
  import { t, ui, num } from '../i18n.svelte.ts';
  import { paragraphs } from '../ui/text.ts';
  import { chapterRange, type Note } from '../queries.ts';
  import { unvid, vid, bookByNo } from './helpers.ts';
  import Head from '../ui/Head.svelte'; import NoLibrary from '../ui/NoLibrary.svelte'; import BookPicker from '../ui/BookPicker.svelte';
  let { p }: { p: Pane } = $props();
  let art = $state.raw<any>(null), index = $state.raw<{ id: number; title: string }[]>([]), notes = $state.raw<Note[]>([]), find = $state(''), picking = $state(false), body = $state<HTMLElement>();
  const work = $derived(app.works.find((w) => w.id === p.work)), at = $derived(unvid(p.start));
  $effect(() => { const id = p.art; let live = true; if (!id) { art = null; return; } app.q.article(id).then((a) => { if (live) { art = a; body?.scrollTo(0, 0); } }); return () => { live = false; }; });
  $effect(() => { const w = p.work, f = find; if (!w || work?.kind === 'commentary') return; let live = true; app.q.articleIndex(w, f).then((x) => live && (index = x)); return () => { live = false; }; });
  $effect(() => { const w = p.work, s = p.start; if (work?.kind !== 'commentary') return; let live = true;
    app.q.notes(chapterRange(s), w).then((n) => { if (!live) return; notes = n; requestAnimationFrame(() => { const el = s % 1000 ? body?.querySelector(`[data-a="${s}"]`) : null; if (el) el.scrollIntoView(); else body?.scrollTo(0, 0); }); }); return () => { live = false; }; });
  async function link(e: MouseEvent) { const k = (e.target as HTMLElement).closest<HTMLElement>('[data-k]')?.dataset.k; if (!k) return; const a = await app.q.articleByKey(p.work, k); if (a) app.move(p, { art: a.id }); }
  const KIND: [string, () => string][] = [['commentary', () => t('Kommentare', 'Commentaries')], ['dictionary', () => t('Lexika', 'Dictionaries')], ['topics', () => t('Themenverzeichnisse', 'Topical indexes')]];
  function turn(d: number) { let { b, c } = at; c += d; if (c < 1) { if (b < 2) return; b--; c = bookByNo(b)!.ch; } else if (c > bookByNo(b)!.ch) { if (b > 65) return; b++; c = 1; } app.move(p, { start: vid(b, c, 0), end: vid(b, c, 999) }); }
</script>
<Head {p}>
  <button class="btn" onclick={() => app.move(p, { work: 0, art: 0 })}>{t('Alle Bücher', 'All books')}</button>
  {#if work?.kind === 'commentary'}<button class="btn" onclick={() => (picking = !picking)}>{bookByNo(at.b)![ui.lang]} {at.c}</button><button class="icon t" aria-label={t('Voriges Kapitel', 'Previous chapter')} onclick={() => turn(-1)}>‹</button><button class="icon t" aria-label={t('Nächstes Kapitel', 'Next chapter')} onclick={() => turn(1)}>›</button>
  {:else if work}<input class="field f" type="search" bind:value={find} oninput={() => p.art && app.move(p, { art: 0 })} placeholder={t('Artikel finden', 'Find an article')} aria-label={t('Artikel finden', 'Find an article')} />{/if}
</Head>
{#if picking}<BookPicker at={p.start} onpick={(r) => app.move(p, r)} onclose={() => (picking = false)} />{/if}
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="scroll" bind:this={body} onclick={link}>
  {#if !app.hasLibrary}<NoLibrary />
  {:else if !work}
    {#each KIND as [k, l]}<section class="sect"><h3>{l()}</h3>{#each app.works.filter((w) => w.kind === k) as w (w.id)}<button class="row" onclick={() => app.move(p, { work: w.id, art: 0, ...(app.bible ? chapterRange(app.bible.start) : {}) })}><b>{w.author}</b> {w.name} <span class="soft">{w.year}{w.lang === 'de' ? ', deutsch' : ''}, {num(w.n)} {t('Einträge', 'entries')}</span></button>{/each}</section>{/each}
  {:else if work.kind === 'commentary'}
    <h2>{work.author}</h2><p class="soft">{work.name}, {work.year}</p>
    {#each notes as n (n.id)}<article data-a={n.a}><h3><a class="ref" data-r="{n.a % 1000 ? n.a : n.a}-{n.a % 1000 ? n.z : n.a + 999}">{n.a % 1000 ? app.ref(n.a, n.z) : t('Zum Kapitel', 'On the chapter')}</a></h3><div class="read">{@html paragraphs(n.text)}</div></article>{:else}<p class="empty">{t('Zu diesem Kapitel hat der Verfasser nichts geschrieben.', 'The author wrote nothing on this chapter.')}</p>{/each}
  {:else if art}<h2>{art.title}</h2><p class="soft">{work.name}</p><div class="read art">{@html art.html}</div>
  {:else}<div class="idx">{#each index as a (a.id)}<button class="row" onclick={() => app.move(p, { art: a.id })}>{a.title}</button>{/each}</div>{/if}
</div>
<style> h2 { font: 700 27px/1.25 var(--serif); } article { margin-top: 20px; } .art { margin-top: 12px; } .f { flex: 1; width: auto; } .t { font-size: 21px; } .idx { columns: 200px; column-gap: 34px; } </style>
