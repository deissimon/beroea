<script lang="ts">
  import { app, type Pane } from '../app.svelte.ts';
  import { t, ui, num } from '../i18n.svelte.ts';
  import type { Lex, Verse } from '../queries.ts';
  import { describeMorph } from '../bible/morph.ts';
  import { intToStrong } from '../bible/fold.ts';
  import { HEBMARK } from './helpers.ts';
  import Head from '../ui/Head.svelte'; import Bars from '../ui/Bars.svelte'; import Verses from '../ui/Verses.svelte';
  let { p }: { p: Pane } = $props();
  let lex = $state.raw<Lex[]>([]), stats = $state.raw<Awaited<ReturnType<typeof app.q.wordStats>> | null>(null), rend = $state.raw<{ form: string; n: number }[]>([]), comp = $state.raw<Awaited<ReturnType<typeof app.q.companions>>>([]), occ = $state.raw<Verse[]>([]), lsj = $state(''), lxx = $state.raw<{ total: number; verses: Verse[] }>({ total: 0, verses: [] });
  let tr = $state(0), book = $state(0), form = $state(''), find = $state(''), found = $state.raw<Lex[]>([]);
  const heb = $derived(p.strong > HEBMARK), tagged = $derived(app.translations.filter((x) => x.tagged === 1 && x.id < 20)), useTr = $derived(tr || (tagged.some((x) => x.id === app.tr) ? app.tr : ui.lang === 'de' ? 1 : 10));
  $effect(() => { const s = p.strong; let live = true; book = 0; form = ''; lsj = ''; comp = []; lxx = { total: 0, verses: [] };
    if (s < HEBMARK) app.q.search(intToStrong(s), 22, [], 12).then((r) => live && (lxx = r));
    Promise.all([app.q.lex(s), app.q.wordStats(s)]).then(([l, st]) => { if (!live) return; lex = l; stats = st; app.q.companions(s).then((c) => live && (comp = c)); if (s < HEBMARK && l[0]) app.q.lsj(l[0].id).then((x) => live && (lsj = x ?? '')); });
    return () => { live = false; }; });
  $effect(() => { const s = p.strong, x = useTr; let live = true; app.q.renderings(s, x).then((r) => live && (rend = r)); return () => { live = false; }; });
  $effect(() => { const s = p.strong, x = useTr, b = book, f = form; let live = true;
    app.q.search(`${intToStrong(s)}`, x, b ? [{ start: b * 1e6, end: b * 1e6 + 999999 }] : [], f ? 3000 : 120).then((r) => { if (live) occ = f ? r.verses.filter((v) => v.tags.some(([a, z, k]) => k === s && v.text.slice(a, z).toLowerCase() === f)).slice(0, 200) : r.verses; });
    return () => { live = false; }; });
  // Upper and lower case count as one rendering; the rest is gathered
  const wheel = $derived.by(() => { const m = new Map<string, { form: string; n: number }>(); for (const r of rend) { const k = r.form.toLowerCase(), e = m.get(k); if (e) e.n += r.n; else m.set(k, { ...r }); } return [...m.values()].sort((a, b) => b.n - a.n); });
  const max = $derived(wheel[0]?.n ?? 1), main = $derived(lex[0]);
  let turn = 0; async function look() { const my = ++turn; const r = await app.q.findLemmas(find, 14); if (my === turn) found = r; }
</script>
<Head {p}><input class="field" type="search" placeholder={t('Deutsch, Umschrift, Urtext oder Strong-Nummer', 'English, transliteration, original or Strong’s number')} aria-label={t('Wort finden', 'Find a word')} bind:value={find} oninput={look} /></Head>
<div class="scroll">
  {#if find.trim()}
    {#each found as l (l.id)}<button class="row" onclick={() => { app.move(p, { strong: l.strong }); find = ''; }}><span class="orig big {l.strong > HEBMARK ? 'he' : 'gr'}">{l.lemma}</span> <i class="soft">{l.tl}</i> {(ui.lang === 'de' && l.de) || l.gloss} <span class="soft">{num(l.n)}×</span></button>{:else}<p class="empty">{t('Kein Wort gefunden. Versuch die Grundform, zum Beispiel „Gnade“ oder „chesed“.', 'No word found. Try the base form, for example “grace” or “chesed”.')}</p>{/each}
  {:else if main}
    <div class="top"><span class="lemma orig {heb ? 'he' : 'gr'}">{main.lemma}</span><div><i>{main.tl}</i><br /><span class="soft">{heb ? t('Hebräisch', 'Hebrew') : t('Griechisch', 'Greek')}, {intToStrong(p.strong)}</span></div></div>
    <p class="gloss read">{#if ui.lang === 'de' && main.de}{main.de}{:else}{main.gloss}{/if}</p>
    {#if stats}
      <section class="sect"><h3>{t('Vorkommen', 'Occurrences')}</h3><Bars data={stats.books} only={heb ? 'ot' : 'nt'} picked={book} onpick={(b) => (book = b)} /></section>
      {#if wheel.length}<section class="sect"><h3>{t('So wird es übersetzt', 'How it is translated')}</h3>
        <div class="chips">{#each tagged as x}<button class="chip" class:on={useTr === x.id} onclick={() => (tr = x.id)}>{x.name}</button>{/each}</div>
        <div class="rend">{#each wheel.slice(0, 14) as r}<button class:on={form === r.form.toLowerCase()} onclick={() => (form = form === r.form.toLowerCase() ? '' : r.form.toLowerCase())}><span>{r.form}</span><i style:width="{(r.n / max) * 100}%"></i><span class="soft">{num(r.n)}</span></button>{/each}</div></section>{/if}
      <section class="sect"><h3>{t('Bedeutung', 'Meaning')}</h3>
        {#each lex as l (l.id)}<div class="def read">{#if lex.length > 1}<b class="sense">{l.gloss}</b>{/if}<!-- eslint-disable-next-line -->{@html l.def}</div>{/each}
        {#if ui.lang === 'de'}<p class="soft small">{t('Die Wörterbucheinträge gibt es frei lizenziert nur auf Englisch. Die deutschen Bedeutungen oben stammen aus Luthers Übersetzung.', '')}</p>{/if}</section>
      {#if lsj}<details class="sect"><summary>Liddell-Scott-Jones</summary><div class="def read">{@html lsj}</div></details>{/if}
      <section class="sect"><h3>{t('Stellen', 'Passages')}{#if form || book}<button class="btn clear" onclick={() => { form = ''; book = 0; }}>{t('Alle zeigen', 'Show all')}</button>{/if}</h3><Verses verses={occ} strongs={[p.strong]} />
        {#if stats.total > occ.length && !form}<button class="btn" onclick={() => app.open('search', { q: intToStrong(p.strong), tr: 0 }, p.id)}>{t('In der Suche öffnen', 'Open in search')}</button>{/if}</section>
      {#if lxx.total}<details class="sect"><summary>{t('Im griechischen Alten Testament', 'In the Greek Old Testament')} <span class="soft">{num(lxx.total)}</span></summary><p class="soft small">{t('Septuaginta. Gefunden über gleiche Wortformen im Neuen Testament; Formen, die dort fehlen, sind nicht dabei.', 'Septuagint. Found through identical word forms in the New Testament; forms missing there are not included.')}</p><Verses verses={lxx.verses} strongs={[p.strong]} />
        {#if lxx.total > lxx.verses.length}<button class="btn" onclick={() => app.open('search', { q: intToStrong(p.strong), tr: 22 }, p.id)}>{t('Alle in der Suche öffnen', 'Open all in search')}</button>{/if}</details>{/if}
      {#if comp.length}<section class="sect"><h3>{t('Steht oft zusammen mit', 'Often found with')}</h3><div class="chips">{#each comp as c}<button class="chip" title="{c.c}×" onclick={() => app.move(p, { strong: c.strong })}><span class="orig {heb ? 'he' : 'gr'}">{c.lemma}</span> {(ui.lang === 'de' && c.de) || c.gloss}</button>{/each}</div></section>{/if}
      <details class="sect"><summary>{t('Formen', 'Forms')}</summary>{#each stats.forms as f}<div class="form"><span class="orig {heb ? 'he' : 'gr'}">{f.w}</span><span>{describeMorph(f.morph, ui.lang)}</span><span class="soft">{f.n}</span></div>{/each}</details>
    {/if}
  {/if}
</div>
<style>
  .top { display: flex; gap: 18px; align-items: center; } .lemma { font-size: 46px; line-height: 1.25; } .gloss { font-size: calc(var(--size) * 1.15); margin-top: 4px; } .big { font-size: 21px; }
  .rend { margin-top: 10px; } .rend button { display: grid; grid-template-columns: minmax(90px, 170px) 1fr 44px; gap: 10px; align-items: center; width: 100%; padding: 3px 6px; margin-left: -6px; border-radius: 5px; } .rend button:hover, .rend .on { background: var(--well); } .rend i { height: 13px; background: var(--blue); border-radius: 2px; min-width: 2px; } .rend span:last-child { text-align: right; font-variant-numeric: tabular-nums; } .rend span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: var(--serif); font-size: 17px; }
  .def { font-size: calc(var(--size) * .86); margin-bottom: 14px; } .sense { display: block; } .small { font-size: 13.5px; } .clear { margin-left: 10px; font-size: 13px; font-weight: 400; min-height: 26px; padding: 1px 9px; } .chip .orig { font-size: 17px; }
  .form { display: grid; grid-template-columns: 130px 1fr 40px; gap: 10px; padding: 4px 0; align-items: baseline; } .form .orig { font-size: 19px; }
</style>
