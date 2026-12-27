<script lang="ts">
  import { app, type Pane } from '../app.svelte.ts';
  import { t, ui, num } from '../i18n.svelte.ts';
  import { markTerms } from '../ui/text.ts';
  import Head from '../ui/Head.svelte'; import Bars from '../ui/Bars.svelte'; import Verses from '../ui/Verses.svelte'; import NoLibrary from '../ui/NoLibrary.svelte';
  let { p }: { p: Pane } = $props();
  // svelte-ignore state_referenced_locally
  let text = $state(p.q), where = $state<'bible' | 'library'>('bible'), tr = $state(p.tr ?? 0), book = $state(0), scope = $state(''), limit = $state(100), ms = $state(0);
  let res = $state.raw<Awaited<ReturnType<typeof app.q.search>> | null>(null), lib = $state.raw<Awaited<ReturnType<typeof app.q.searchLibrary>> | null>(null);
  const useTr = $derived(tr || app.tr), full = $derived(p.q + (scope && !/\bin:/.test(p.q) ? ` in:${scope}` : ''));
  $effect(() => { text = p.q; tr = p.tr ?? 0; book = 0; limit = 100; });
  $effect(() => { const q = full, x = useTr, b = book, l = limit; if (!q.trim() || where !== 'bible') return; let live = true; const t0 = performance.now();
    app.q.search(q, x, b ? [{ start: b * 1e6, end: b * 1e6 + 999999 }] : [], l).then(async (r) => { if (!live) return; ms = performance.now() - t0; if (b) r.books = (await app.q.search(q, x, [], 1)).books; if (live) res = r; });
    return () => { live = false; }; });
  $effect(() => { const q = p.q; if (!q.trim() || where !== 'library' || !app.hasLibrary) return; let live = true; app.q.searchLibrary(q).then((r) => live && (lib = r)); return () => { live = false; }; });
  const ex: [string, () => string][] = [['"eingeborenen sohn"', () => t('genaue Wortfolge', 'exact phrase')], ['glaub* werk*', () => t('Wortanfänge', 'word beginnings')], ['gnade | barmherzigkeit', () => t('eines von beiden', 'either word')], ['~5 glaube liebe', () => t('höchstens 5 Wörter auseinander', 'at most 5 words apart')], ['liebe -gott in:joh', () => t('ohne ein Wort, nur in einem Buch', 'without a word, in one book')], ['G26 in:paulus', () => t('griechisches Wort bei Paulus', 'a Greek word in Paul')], ['G25@V-A*', () => t('griechisches Verb im Aorist', 'a Greek verb in the aorist')]];
  const exEn = ['"only begotten"', 'faith* work*', 'grace | mercy', '~5 faith love', 'love -god in:john', 'G26 in:paul', 'G25@V-A*'];
  const go = (q: string) => { app.move(p, { q }); };
</script>
<Head {p}><form onsubmit={(e) => { e.preventDefault(); go(text); }}><input class="field" type="search" bind:value={text} placeholder={t('Im Bibeltext und in der Bibliothek suchen', 'Search the Bible and the library')} aria-label={t('Suchbegriff', 'Search for')} /><button class="btn main">{t('Suchen', 'Search')}</button></form></Head>
<div class="scroll">
  <div class="chips opts">
    <button class="chip" class:on={where === 'bible'} onclick={() => (where = 'bible')}>{t('Bibel', 'Bible')}</button><button class="chip" class:on={where === 'library'} onclick={() => (where = 'library')}>{t('Kommentare und Lexika', 'Commentaries and dictionaries')}</button>
    {#if where === 'bible'}
      <select class="chip" aria-label={t('Übersetzung', 'Translation')} value={useTr} onchange={(e) => (p.tr = tr = +e.currentTarget.value)}>{#each app.translations as x}<option value={x.id}>{x.name}</option>{/each}</select>
      <select class="chip" aria-label={t('Bereich', 'Scope')} bind:value={scope}><option value="">{t('Ganze Bibel', 'Whole Bible')}</option><option value="ot">{t('Altes Testament', 'Old Testament')}</option><option value="nt">{t('Neues Testament', 'New Testament')}</option><option value="gospels">{t('Evangelien', 'Gospels')}</option><option value="paul">{t('Paulusbriefe', 'Letters of Paul')}</option><option value="prophets">{t('Propheten', 'Prophets')}</option><option value="wisdom">{t('Weisheit', 'Wisdom')}</option></select>
    {/if}
  </div>
  {#if !p.q.trim()}
    <section class="sect"><h3>{t('So kannst du suchen', 'Ways to search')}</h3>{#each ex as [q, what], i}{@const qq = ui.lang === 'de' ? q : exEn[i]}<button class="row ex" onclick={() => go(qq)}><b>{qq}</b><span class="soft">{what()}</span></button>{/each}</section>
  {:else if where === 'bible' && res}
    {#if res.total}
      <p class="sum" role="status"><b>{num(res.total)}</b> {t(res.total === 1 ? 'Vers' : 'Verse', res.total === 1 ? 'verse' : 'verses')} <span class="soft">{t('in', 'in')} {Math.max(1, Math.round(ms))} ms</span></p>
      <Bars data={res.books} picked={book} onpick={(b) => { book = b; limit = 100; }} />
      <Verses verses={res.verses} terms={res.query.terms} strongs={res.query.strongs} />
      {#if res.verses.length < res.total}<button class="btn" onclick={() => (limit += 200)}>{t('Mehr anzeigen', 'Show more')}</button>{/if}
    {:else}<p class="empty">{t(`Nichts gefunden in ${app.translations.find((x) => x.id === useTr)?.name}. Mit einem Stern suchst du nach Wortanfängen: `, `Nothing found in ${app.translations.find((x) => x.id === useTr)?.name}. An asterisk finds word beginnings: `)}<button class="chip" onclick={() => go(p.q.trim().split(/\s+/).map((w) => (/^[\p{L}]{4,}$/u.test(w) ? w.slice(0, -1) + '*' : w)).join(' '))}>{p.q.trim().split(/\s+/).map((w) => (/^[\p{L}]{4,}$/u.test(w) ? w.slice(0, -1) + '*' : w)).join(' ')}</button></p>{/if}
  {:else if where === 'library'}
    {#if !app.hasLibrary}<NoLibrary />{:else if lib}
      {@const terms = lib.query.terms.map((x) => x.text)}
      {#each lib.articles as a (a.id)}<button class="row" onclick={() => app.open('library', { art: a.id, work: a.work }, p.id)}><b>{a.title}</b> <span class="soft">{app.works.find((w) => w.id === a.work)?.name}</span><br /><span class="read s">{@html markTerms(a.snip, terms)}</span></button>{/each}
      {#each lib.notes as n (n.id)}<button class="row" onclick={() => app.open('library', { work: n.work, art: 0, start: n.a, end: n.z }, p.id)}><span class="ref">{app.ref(n.a, n.a)}</span> <span class="soft">{app.works.find((w) => w.id === n.work)?.author}</span><br /><span class="read s">{@html markTerms(n.snip, terms)}</span></button>{/each}
      {#if !lib.notes.length && !lib.articles.length}<p class="empty">{t('Nichts gefunden. Die meisten Kommentare sind auf Englisch: Versuch ein englisches Wort.', 'Nothing found in the library.')}</p>{/if}
    {/if}
  {/if}
</div>
<style>
  form { display: flex; gap: 8px; flex: 1; } .opts { margin-bottom: 14px; } .sum { margin-bottom: 8px; } select.chip { padding-right: 6px; max-width: 220px; } .ex { display: flex; gap: 14px; flex-wrap: wrap; } .ex b { min-width: 190px; } .s { font-size: calc(var(--size) * .86); }
</style>
