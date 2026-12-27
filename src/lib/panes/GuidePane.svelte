<script lang="ts">
  // One page with everything the library knows about a passage.
  import { app, type Pane } from '../app.svelte.ts';
  import { t, ui, num } from '../i18n.svelte.ts';
  import type { Entity, Note, Verse } from '../queries.ts';
  import { paragraphs } from '../ui/text.ts';
  import { unvid, vid, bookByNo, HEBMARK } from './helpers.ts';
  import { snippet } from '../queries.ts';
  import Head from '../ui/Head.svelte'; import Verses from '../ui/Verses.svelte'; import VerseText from '../ui/VerseText.svelte'; import NoLibrary from '../ui/NoLibrary.svelte';
  let { p }: { p: Pane } = $props();
  type X = Awaited<ReturnType<typeof load>>;
  let d = $state.raw<X | null>(null), work = $state(0), all = $state(false), moreX = $state(false), text = $state('');
  const r = $derived({ start: p.start, end: p.end }), short = $derived(p.end - p.start < 12);
  async function load(r: { start: number; end: number }, tr: number) {
    const q = app.q, one = r.start === r.end;
    const [verses, xr, ents, notes, cites, words, similar, versions] = await Promise.all([q.verses(tr, r), q.xrefs(r, one ? 60 : 40), q.entitiesIn(r), q.notes(r), q.citations(r), q.keyWords(r), r.end - r.start < 30 ? q.similar(r) : [], one ? q.compare(r.start, app.translations.map((x) => x.id)) : []]);
    const seen = new Map<number, number>(); for (const x of xr) if (!seen.has(x.a) && !(x.a >= r.start && x.a <= r.end)) seen.set(x.a, x.z);
    const xv = new Map((await q.versesById(tr, [...seen.keys()])).map((v) => [v.id, v]));
    const sv = new Map((await q.versesById(tr, similar.map((s) => s.vid))).map((v) => [v.id, v]));
    return { r, verses, xrefs: [...seen.keys()].map((k) => xv.get(k)).filter(Boolean) as Verse[], ends: Object.fromEntries(seen), ents, notes, cites, words, versions, similar: similar.map((s) => ({ v: sv.get(s.vid)!, strongs: s.strongs })).filter((s) => s.v) };
  }
  $effect(() => { const range = r, tr = app.tr; void app.hasLibrary; let live = true; load(range, tr).then((x) => { if (live) { d = x; moreX = false; all = false; } }); return () => { live = false; }; });
  const byWork = $derived.by(() => { const m = new Map<number, Note[]>(); for (const n of d?.notes ?? []) { if (!m.has(n.work)) m.set(n.work, []); m.get(n.work)!.push(n); } return app.works.filter((w) => m.has(w.id)).sort((a, b) => Number(b.lang === ui.lang) - Number(a.lang === ui.lang)).map((w) => ({ w, notes: m.get(w.id)! })); });
  const cur = $derived(byWork.find((x) => x.w.id === work) ?? byWork[0]);
  const people = $derived((d?.ents ?? []).filter((e) => e.kind !== 'place')), places = $derived((d?.ents ?? []).filter((e) => e.kind === 'place'));
  const topics = $derived((d?.cites.articles ?? []).filter((a) => app.works.find((w) => w.id === a.work)?.kind === 'topics')), arts = $derived((d?.cites.articles ?? []).filter((a) => app.works.find((w) => w.id === a.work)?.kind === 'dictionary'));
  const nm = (e: Entity) => (ui.lang === 'de' && e.de) || e.name;
  const title = (s: string) => s.length > 42 ? s.slice(0, 40) + '…' : s;
</script>
<Head {p}><h2>{app.ref(p.start, p.end, true)}</h2></Head>
<div class="scroll">
  {#if d}
    {#if short && d.verses.length}<blockquote class="read">{#each d.verses as v}<VerseText {v} />{' '}{/each}</blockquote>{/if}
    {#if d.words.length}<section class="sect"><h3>{t('Schlüsselwörter', 'Key words')}</h3>
      <div class="words">{#each d.words as w}<button onclick={() => app.open('word', { strong: w.strong }, p.id)}><span class="orig {w.strong > HEBMARK ? 'he' : 'gr'}">{w.lemma}</span><span>{(ui.lang === 'de' && w.de) || w.gloss}</span><span class="soft">{num(w.n)}×</span></button>{/each}</div></section>{/if}
    <section class="sect"><h3>{t('Kommentare', 'Commentaries')}</h3>
      {#if !app.hasLibrary}<NoLibrary />{:else if !cur}<p class="empty">{t('Zu dieser Stelle gibt es keinen Eintrag.', 'No commentary on this passage.')}</p>{:else}
        <div class="chips">{#each byWork as { w } (w.id)}<button class="chip" class:on={cur.w.id === w.id} onclick={() => { work = w.id; all = false; }}>{w.author}</button>{/each}</div>
        <article class="read comm">
          {#each all ? cur.notes : cur.notes.slice(0, 2) as n (n.id)}<h4 class="ref">{n.a % 1000 ? app.ref(n.a, n.z) : t('Zum Kapitel', 'On the chapter')}</h4>
            {#if n.text.length > 2400 && !all}{@html paragraphs(n.text.slice(0, n.text.indexOf(' ', 2200)) + ' …')}{:else}{@html paragraphs(n.text)}{/if}{/each}
        </article>
        {#if !all && (cur.notes.length > 2 || cur.notes.some((n) => n.text.length > 2400))}<button class="btn" onclick={() => (all = true)}>{t('Alles anzeigen', 'Show all')}</button>{/if}
        <p class="soft src">{cur.w.author}, {cur.w.name} ({cur.w.year})</p>{/if}
    </section>
    {#if d.xrefs.length}<section class="sect"><h3>{t('Parallelstellen', 'Cross references')}</h3><Verses verses={moreX ? d.xrefs : d.xrefs.slice(0, 8)} ends={d.ends} />{#if d.xrefs.length > 8 && !moreX}<button class="btn" onclick={() => (moreX = true)}>{t(`Alle ${d.xrefs.length} anzeigen`, `Show all ${d.xrefs.length}`)}</button>{/if}</section>{/if}
    {#if d.similar.length}<details class="sect"><summary>{t('Ähnlicher Wortlaut im Urtext', 'Similar wording in the original')}</summary>{#each d.similar as s (s.v.id)}<Verses verses={[s.v]} strongs={s.strongs} />{/each}</details>{/if}
    {#if people.length}<section class="sect"><h3>{t('Personen', 'People')}</h3>{#each people.slice(0, 14) as e (e.id)}<button class="row" onclick={() => app.open('entity', { ent: e.id }, p.id)}><b>{nm(e)}</b> <span class="soft">{e.brief ?? ''}</span></button>{/each}</section>{/if}
    {#if places.length}<section class="sect"><h3>{t('Orte', 'Places')}</h3>{#each places.slice(0, 14) as e (e.id)}<button class="row" onclick={() => app.open('entity', { ent: e.id }, p.id)}><b>{nm(e)}</b> <span class="soft">{e.brief ?? ''}</span></button>{/each}
      {#if places.some((e) => e.lat)}<button class="btn" onclick={() => app.open('atlas', { start: p.start, end: p.end, q: 'passage' }, p.id)}>{t('Auf der Karte zeigen', 'Show on the map')}</button>{/if}</section>{/if}
    {#if topics.length}<section class="sect"><h3>{t('Themen', 'Topics')}</h3><div class="chips">{#each topics.slice(0, 40) as a (a.id)}<button class="chip" onclick={() => app.open('library', { art: a.id, work: a.work }, p.id)}>{title(a.title)}</button>{/each}</div></section>{/if}
    {#if arts.length}<details class="sect"><summary>{t('In Lexika erwähnt', 'Mentioned in dictionaries')} ({arts.length})</summary><div class="chips">{#each arts.slice(0, 60) as a (a.id)}<button class="chip" title={app.works.find((w) => w.id === a.work)?.name} onclick={() => app.open('library', { art: a.id, work: a.work }, p.id)}>{title(a.title)}</button>{/each}</div></details>{/if}
    {#if d.cites.notes.length}<details class="sect"><summary>{t('An anderer Stelle zitiert', 'Quoted elsewhere')} ({d.cites.notes.length})</summary>
      {#each d.cites.notes as n (n.id)}<button class="row" onclick={() => { app.open('guide', { start: n.a, end: n.z }, p.id); work = n.work; }}><span class="ref">{app.works.find((w) => w.id === n.work)?.author}, {app.ref(n.a)}</span> <span class="soft">{snippet(n.text, [], 140)}</span></button>{/each}</details>{/if}
    {#if d.versions.length}<details class="sect" open><summary>{t('Übersetzungen im Vergleich', 'Versions side by side')}</summary>{#each d.versions as v (v.tr)}<div class="ver"><b>{app.code(v.tr)}</b><p class="read" dir={v.tr === 20 ? 'rtl' : null}><VerseText {v} /></p></div>{/each}</details>{/if}
    {#if short && !d.r.start.toString().endsWith('000')}<button class="btn chapter" onclick={() => app.move(p, { start: vid(unvid(p.start).b, unvid(p.start).c, 0), end: vid(unvid(p.start).b, unvid(p.start).c, 999) })}>{t('Das ganze Kapitel', 'The whole chapter')}: {bookByNo(unvid(p.start).b)![ui.lang]} {unvid(p.start).c}</button>{/if}
  {/if}
</div>
<style>
  h2 { font: 700 18px/1.2 var(--serif); padding: 0 6px; } blockquote { margin: 0; padding-bottom: 2px; font-size: calc(var(--size) * 1.02); }
  .words { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 4px 12px; } .words button { display: flex; flex-direction: column; padding: 6px 8px; margin-left: -8px; border-radius: 7px; } .words button:hover { background: var(--purple-wash); } .words .orig { font-size: 21px; } .words .soft { font-size: 13px; }
  .comm { margin: 14px 0 10px; } .comm h4 { margin: 14px 0 2px; } .src { font-size: 13.5px; margin-top: 8px; }
  .ver { display: grid; grid-template-columns: 46px 1fr; gap: 8px; padding: 6px 0; } .ver b { font-size: 14px; padding-top: 5px; } .chapter { margin-top: 28px; }
</style>
