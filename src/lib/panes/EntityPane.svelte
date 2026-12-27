<script lang="ts">
  import { app, type Pane } from '../app.svelte.ts';
  import { t, ui, num } from '../i18n.svelte.ts';
  import type { Entity, Verse } from '../queries.ts';
  import Head from '../ui/Head.svelte'; import Verses from '../ui/Verses.svelte'; import Bars from '../ui/Bars.svelte';
  let { p }: { p: Pane } = $props();
  let e = $state.raw<Entity | null>(null), rel = $state.raw<Record<string, Entity[]>>({}), ids = $state.raw<number[]>([]), verses = $state.raw<Verse[]>([]), arts = $state.raw<any[]>([]), find = $state(''), found = $state.raw<Entity[]>([]), book = $state(0), open = $state(0);
  const nm = (x: Entity) => (ui.lang === 'de' && x.de) || x.name;
  const REL: [string, () => string][] = [['parents', () => t('Eltern', 'Parents')], ['siblings', () => t('Geschwister', 'Siblings')], ['partners', () => t('Verheiratet mit', 'Married to')], ['children', () => t('Kinder', 'Children')]];
  $effect(() => { const id = p.ent; let live = true; book = 0; open = 0; if (!id) { e = null; return; }
    (async () => { const x = await app.q.entity(id); if (!x || !live) return;
      const r: Record<string, Entity[]> = {}; for (const [k] of REL) if (x.rel[k]) r[k] = await app.q.entitiesById(x.rel[k]);
      const v = await app.q.entityVerses(id), a = await app.q.articlesNamed(x.name); if (live) { e = x; rel = r; ids = v; arts = a.filter((z: any) => app.works.find((w) => w.id === z.work)?.kind === 'dictionary'); } })();
    return () => { live = false; }; });
  $effect(() => { const list = book ? ids.filter((v) => Math.floor(v / 1e6) === book) : ids, tr = app.tr; let live = true; app.q.versesById(tr, list.slice(0, 60)).then((v) => live && (verses = v)); return () => { live = false; }; });
  const bars = $derived.by(() => { const m = new Map<number, number>(); for (const v of ids) { const b = Math.floor(v / 1e6); m.set(b, (m.get(b) ?? 0) + 1); } return [...m].map(([b, n]) => ({ b, n })); });
  let turn = 0; async function look() { const my = ++turn, r = await app.q.findEntities(find, 30); if (my === turn) found = r; }
  const START = ['Abraham', 'Mose', 'David', 'Elia', 'Jesus', 'Paulus', 'Jerusalem', 'Ephesus']; const START_EN = ['Abraham', 'Moses', 'David', 'Elijah', 'Jesus', 'Paul', 'Jerusalem', 'Ephesus'];
  async function named(n: string) { const [x] = await app.q.findEntities(n, 1); if (x) app.move(p, { ent: x.id }); }
</script>
<Head {p}><input class="field" type="search" bind:value={find} oninput={look} placeholder={t('Person oder Ort', 'Person or place')} aria-label={t('Person oder Ort finden', 'Find a person or place')} /></Head>
<div class="scroll">
  {#if find.trim()}{#each found as x (x.id)}<button class="row" onclick={() => { app.move(p, { ent: x.id }); find = ''; }}><b>{nm(x)}</b> <span class="soft">{x.brief ?? ''}</span></button>{:else}<p class="empty">{t('Kein Name gefunden.', 'No name found.')}</p>{/each}
  {:else if !e}<p class="empty">{t('4.500 Personen und Orte der Bibel, mit Familie, Karte und allen Stellen.', '4,500 people and places of the Bible, with family, map and every passage.')}</p><div class="chips">{#each ui.lang === 'de' ? START : START_EN as n}<button class="chip" onclick={() => named(n)}>{n}</button>{/each}</div>
  {:else}
    <h2>{nm(e)}</h2>{#if e.brief}<p class="soft">{e.brief}</p>{/if}
    {#if e.body}<div class="read body">{@html e.body}</div>{/if}
    {#if REL.some(([k]) => rel[k]?.length)}<section class="sect"><h3>{t('Familie', 'Family')}</h3><dl>{#each REL as [k, l]}{#if rel[k]?.length}<dt>{l()}</dt><dd class="chips">{#each rel[k] as x (x.id)}<button class="chip" title={x.brief} onclick={() => app.move(p, { ent: x.id })}>{nm(x)}</button>{/each}</dd>{/if}{/each}</dl></section>{/if}
    {#if e.lat}<section class="sect"><h3>{t('Lage', 'Location')}</h3><p>{#if (e.sure ?? 0) >= 90}{t('Die Lage gilt als gesichert.', 'The location is well established.')}{:else}{t(`Wahrscheinlichster Ort (${e.sure} % der Fachliteratur).`, `Most likely site (${e.sure}% of scholarly votes).`)}{/if}{#if e.rel.sites?.length > 1} {t('Weitere Vorschläge:', 'Other proposals:')} {e.rel.sites.slice(1, 4).map((s: any) => s.at).filter(Boolean).join(', ')}.{/if}</p><button class="btn map" onclick={() => app.open('atlas', { ent: e!.id, q: '' }, p.id)}>{t('Auf der Karte zeigen', 'Show on the map')}</button></section>{/if}
    <section class="sect"><h3>{t('Erwähnt in', 'Mentioned in')}</h3><Bars data={bars} picked={book} onpick={(b) => (book = b)} /><Verses {verses} strongs={e.strongs.split(' ').map((s) => +s.slice(1).replace(/\D/g, '') + (s[0] === 'H' ? 1e5 : 0))} />{#if (book ? 0 : ids.length) > 60}<p class="soft">{t(`Die ersten 60 von ${num(ids.length)} Versen. Wähle oben ein Buch.`, `The first 60 of ${num(ids.length)} verses. Pick a book above.`)}</p>{/if}</section>
    {#if arts.length}<section class="sect"><h3>{t('In den Lexika', 'In the dictionaries')}</h3>{#each arts as a, i (a.id)}<details open={i === open} class="art"><summary>{app.works.find((w) => w.id === a.work)?.name}</summary><div class="read">{@html a.html}</div></details>{/each}</section>{/if}
  {/if}
</div>
<style> h2 { font: 700 30px/1.2 var(--serif); } .body { margin-top: 10px; } dl { display: grid; grid-template-columns: auto 1fr; gap: 8px 16px; margin: 0; } dt { color: var(--soft); } dd { margin: 0; } .map { margin-top: 8px; } .art { padding: 6px 0; } .art summary { cursor: pointer; font-weight: 600; } </style>
