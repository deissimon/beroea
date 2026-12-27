<script lang="ts">
  import { tick } from 'svelte';
  import { app, COLORS, type Pane } from '../app.svelte.ts';
  import { t, ui } from '../i18n.svelte.ts';
  import type { Verse, Word } from '../queries.ts';
  import { pieces, type Piece } from '../bible/render.ts';
  import { chapterRange } from '../queries.ts';
  import { isOT, unvid, vid, bookByNo } from '../bible/books.ts';
  import { describeMorph } from '../bible/morph.ts';
  import Head from '../ui/Head.svelte'; import Icon from '../ui/Icon.svelte'; import BookPicker from '../ui/BookPicker.svelte'; import VerseText from '../ui/VerseText.svelte';
  let { p }: { p: Pane } = $props();
  let picking = $state(false), choosing = $state(false), body = $state<HTMLElement>();
  let rows = $state.raw<{ id: number; vs: (Verse | undefined)[]; ws: Word[] }[]>([]), shown = $state('');
  const at = $derived(unvid(p.start)), chap = $derived(vid(at.b, at.c, 0));
  const trs = $derived(p.trs.map((x) => (x === 20 && !isOT(chap) ? 21 : x === 21 && isOT(chap) ? 20 : x)));
  const single = $derived(trs.length === 1 && p.mode === 'text');

  $effect(() => {
    const key = `${chap}|${trs}|${p.mode}`, target = p.start, r = chapterRange(chap), list = trs, inter = p.mode === 'inter';
    let live = true;
    (async () => {
      if (key !== shown) {
        const [cols, ws] = await Promise.all([Promise.all(list.map((x) => app.q.verses(x, r))), inter ? app.q.words(r) : []]);
        if (!live) return;
        const ids = [...new Set(cols.flatMap((c) => c.map((v) => v.id)))].sort((a, b) => a - b), by = cols.map((c) => new Map(c.map((v) => [v.id, v])));
        const wb = new Map<number, Word[]>(); for (const w of ws) { const id = Math.floor(w.id / 100); if (!wb.has(id)) wb.set(id, []); wb.get(id)!.push(w); }
        rows = ids.map((id) => ({ id, vs: by.map((m) => m.get(id)), ws: wb.get(id) ?? [] })); shown = key; loaded = true;
      }
      await tick(); if (!live) return;
      const el = target % 1000 ? body?.querySelector<HTMLElement>(`[data-n="${target}"]`) : null;
      if (el && body) { const y = el.offsetTop - body.clientHeight * .28; body.scrollTo({ top: Math.max(0, y) }); } else if (target % 1000 === 0) body?.scrollTo({ top: 0 });
    })();
    return () => { live = false; };
  });

  // When panes come and go the text reflows; the verse at hand stays where the eye left it
  let width = $state(0), loaded = $state(false);
  $effect(() => { void width; const s = app.selection; if (!s || !body) return;
    const el = body.querySelector<HTMLElement>(`[data-n="${s.start}"]`); if (!el) return;
    const top = el.offsetTop - body.scrollTop; if (top < 20 || top > body.clientHeight - 130) body.scrollTo({ top: Math.max(0, el.offsetTop - body.clientHeight * .4) }); });

  // Paragraphs for running text: verses joined, broken where the translation breaks
  interface Run { id: number; first: boolean; ps: Piece[]; tr: number }
  const paras = $derived.by(() => {
    if (!single) return [];
    const out: { kind: string; heads: [string, string][]; runs: Run[] }[] = [];
    for (const { id, vs } of rows) {
      const v = vs[0]; if (!v) continue;
      if (id % 1000 === 0) { out.push({ kind: 'title', heads: [], runs: [{ id, first: false, ps: pieces(v), tr: v.tr }] }); continue; }
      let run: Run | null = null;
      for (const pc of pieces(v)) {
        if (!out.length || out.at(-1)!.kind === 'title' || pc.brk || pc.head.length) { out.push({ kind: pc.brk ?? 'p', heads: pc.head, runs: [] }); run = null; }
        if (!run) out.at(-1)!.runs.push((run = { id, first: !out.some((o) => o.runs.some((r) => r.id === id)), ps: [], tr: v.tr }));
        run.ps.push(pc);
      }
    }
    return out;
  });
  const color = (id: number) => app.marks.findLast((m) => m.a <= id && m.z >= id)?.color;
  const picked = (id: number) => !!app.selection && id >= app.selection.start && id <= app.selection.end;
  const noted = $derived(new Set(app.notes.filter((n) => n.a).flatMap((n) => { const o = []; for (let i = n.a!; i <= Math.min(n.z ?? n.a!, n.a! + 200); i++) o.push(i); return o; })));
  function pick(e: MouseEvent, id: number) {
    e.stopPropagation(); app.focus = p.id;
    const s = app.selection;
    if (e.shiftKey && s) app.select({ start: Math.min(s.start, id), end: Math.max(s.end, id) });
    else if (s?.start === id && s.end === id) app.select(null); else app.select({ start: id, end: id });
  }
  const mine = $derived(app.selection && Math.floor(app.selection.start / 1000) === Math.floor(p.start / 1000) && app.bible?.id === p.id ? app.selection : null);
  const toggle = (id: number) => { p.trs = p.trs.includes(id) ? (p.trs.length > 1 ? p.trs.filter((x) => x !== id) : p.trs) : [...p.trs, id].slice(-5); };
  /** The wording of the chosen translation under each original word: Luther's "geliebt" under ἠγάπησεν. */
  function glosses(row: (typeof rows)[number]): string[] {
    const v = row.vs.find((x) => x?.tags.length && x.tr < 20); const pool = new Map<number, string[]>();
    for (const [a, z, s] of v?.tags ?? []) { if (!pool.has(s)) pool.set(s, []); pool.get(s)!.push(v!.text.slice(a, z)); }
    return row.ws.map((w) => { const l = pool.get(w.strong); return l?.length ? l.shift()! : ''; });
  }
  // Where the translation has no word of its own: the usual German wording of the lemma. Particles that Luther
  // renders by whatever the sentence needs get a plain name instead.
  const PARTICLES: Record<number, string> = { 3588: 'der, die, das', 100853: '(Akkusativ)', 100834: 'der, welcher', 2532: 'und', 1161: 'aber, und' };
  const plain = (w: Word) => (ui.lang === 'de' ? (PARTICLES[w.strong] ?? w.de?.split(', ')[0]) || w.gl : w.gl) || ' ';
  const LANGS = [['de', 'Deutsch'], ['en', 'English'], ['', '']];
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape') choosing = picking = false; }} />
<Head {p}>
  <button class="where" aria-expanded={picking} onclick={() => { picking = !picking; choosing = false; }}>{bookByNo(at.b)![ui.lang]} {at.c}</button>
  <button class="icon" aria-label={t('Voriges Kapitel', 'Previous chapter')} title={t('Voriges Kapitel', 'Previous chapter')} onclick={() => app.chapter(p, -1)}>‹</button>
  <button class="icon" aria-label={t('Nächstes Kapitel', 'Next chapter')} title={t('Nächstes Kapitel', 'Next chapter')} onclick={() => app.chapter(p, 1)}>›</button>
  <button class="btn trs" aria-expanded={choosing} onclick={() => { choosing = !choosing; picking = false; }}>{trs.map((x) => app.code(x)).join(' + ')}</button>
  <span class="modes" role="group" aria-label={t('Ansicht', 'View')}>
    {#each [['text', t('Fließtext', 'Paragraphs')], ['lines', t('Vers für Vers', 'Verse by verse')], ['inter', t('Mit Urtext Wort für Wort', 'Original text word by word')]] as [m, l]}
      <button class="icon" class:on={p.mode === m} aria-pressed={p.mode === m} aria-label={l} title={l} onclick={() => (p.mode = m as Pane['mode'])}><Icon name={m} /></button>
    {/each}
  </span>
</Head>
{#if picking}<BookPicker at={p.start} onpick={(r) => { app.focus = p.id; app.go(r); }} onclose={() => (picking = false)} />{/if}
{#if choosing}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="veil" onclick={() => (choosing = false)}></div>
  <div class="menu" role="dialog" aria-label={t('Übersetzungen', 'Translations')}>
    {#each LANGS as [lang, name]}
      <h3>{name || t('Urtext', 'Original text')}</h3>
      {#each app.translations.filter((x) => (lang ? x.lang === lang : x.id >= 20)) as x (x.id)}
        <label><input type="checkbox" checked={p.trs.includes(x.id)} onchange={() => toggle(x.id)} /><b>{x.code}</b><span>{x.name}</span>{#if x.id < 20}<i title={x.tagged === 1 ? t('Von Hand mit dem Urtext verknüpft', 'Linked to the original by hand') : t('Automatisch mit dem Urtext verknüpft, einzelne Wörter können falsch zugeordnet sein', 'Linked to the original automatically, some words may be linked wrongly')}>{x.tagged === 1 ? t('verknüpft', 'linked') : t('automatisch verknüpft', 'linked automatically')}</i>{/if}</label>
      {/each}
    {/each}
  </div>
{/if}

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div class="scroll text" class:lines={!single} bind:this={body} bind:clientWidth={width} tabindex="0" role="region" aria-label="{bookByNo(at.b)![ui.lang]} {at.c}">
  {#if loaded && !rows.length}<p class="none">{t(`${trs.map((x) => app.translations.find((y) => y.id === x)?.name).join(', ')} enthält dieses Buch nicht. Oben kannst du eine andere Übersetzung wählen.`, `${trs.map((x) => app.translations.find((y) => y.id === x)?.name).join(', ')} does not contain this book. Choose another translation above.`)}</p>{/if}
  {#snippet vnum(id: number)}<button class="vn" class:noted={noted.has(id)} aria-label="{t('Vers', 'Verse')} {id % 1000}" onclick={(e) => pick(e, id)}>{id % 1000}</button>{/snippet}
  {#if single}
    <article class="read flow" class:hebrew={trs[0] === 20}>
      {#each paras as para}
        {#each para.heads as [k, h]}<h4 class={k}>{h}</h4>{/each}
        <p class="b-{para.kind}">{#each para.runs as r}<span class="v" class:picked={picked(r.id)} data-n={r.first ? r.id : null} data-v={r.id} data-color={color(r.id)} class:he={r.tr === 20} class:gr={r.tr === 21}>{#if r.first}{@render vnum(r.id)}{/if}{#each r.ps as x}{#if x.note}<button class="fn" data-note={x.note} aria-haspopup="dialog" aria-label={t('Anmerkung', 'Note')}>*</button>{/if}{#if x.s || x.red || x.add}<span class:w={!!x.s} data-s={x.s || null} class:red={x.red} class:add={x.add}>{x.t}</span>{:else}{x.t}{/if}{/each}{' '}</span>{/each}</p>
      {/each}
    </article>
  {:else}
    <div class="grid" style:--cols={trs.length}>
      {#if trs.length > 1}<div class="line heads"><span></span>{#each trs as x}<b>{app.code(x)}</b>{/each}</div>{/if}
      {#each rows as row (row.id)}
        <div class="line read" class:picked={picked(row.id)} data-n={row.id} data-color={color(row.id)}>
          {#if row.id % 1000}{@render vnum(row.id)}{:else}<span></span>{/if}
          {#each row.vs as v}<div class:title={row.id % 1000 === 0} dir={v?.tr === 20 ? 'rtl' : null}>{#if v}<VerseText {v} notes />{/if}</div>{/each}
          {#if p.mode === 'inter' && row.ws.length}
            {@const gl = glosses(row)}
            <div class="inter" data-v={row.id} dir={isOT(row.id) ? 'rtl' : 'ltr'}>
              {#each row.ws as w, i (w.id)}{#if w.ed === null || /n|^Q|^L|R/i.test(w.ed)}
                <button class="iw" data-s={w.strong || null} title={describeMorph(w.morph, ui.lang)}><span class={isOT(row.id) ? 'he' : 'gr'}>{w.w}</span><span class="tl">{w.tl}</span>{#if gl[i]}<span class="gl">{gl[i]}</span>{:else}<span class="gl en">{plain(w)}</span>{/if}</button>{/if}
              {/each}
            </div>
          {/if}
        </div>
      {/each}
    </div>
  {/if}
  <div class="turn"><button class="btn" onclick={() => app.chapter(p, -1)}>‹ {t('Zurück', 'Previous')}</button><button class="btn" onclick={() => app.chapter(p, 1)}>{t('Nächstes Kapitel', 'Next chapter')} ›</button></div>
</div>
{#if mine}
  <div class="tools" role="toolbar" aria-label={t('Ausgewählte Verse', 'Selected verses')}>
    <b>{app.ref(mine.start, mine.end)}</b>
    <span class="cols">{#each COLORS as c}<button class="dot" data-color={c} class:sel={color(mine.start) === c} aria-label={t('Markieren', 'Highlight') + ' ' + c} onclick={() => app.mark(mine!, color(mine!.start) === c ? null : c)}></button>{/each}</span>
    <button class="btn" title={t('Notiz', 'Note')} aria-label={t('Notiz', 'Note')} onclick={() => app.newNote({ a: mine!.start, z: mine!.end })}><Icon name="notes" size={16} /><span>{t('Notiz', 'Note')}</span></button>
    <button class="btn" title={t('Kopieren', 'Copy')} aria-label={t('Kopieren', 'Copy')} onclick={async () => app.copy(await app.quote(mine!, trs[0]), t('Mit Stellenangabe kopiert', 'Copied with reference'))}><Icon name="copy" size={16} /><span>{t('Kopieren', 'Copy')}</span></button>
    <button class="btn" title={t('Auslegung', 'Passage')} aria-label={t('Auslegung', 'Passage')} onclick={() => app.open('guide', { start: mine!.start, end: mine!.end })}><Icon name="guide" size={16} /><span>{t('Auslegung', 'Passage')}</span></button>
    <button class="icon" aria-label={t('Auswahl aufheben', 'Clear selection')} onclick={() => app.select(null)}><Icon name="close" size={16} /></button>
  </div>
{/if}
<style>
  .none { color: var(--soft); max-width: 44ch; }
  .where { font: 700 20px/1.2 var(--serif); padding: 5px 9px; border-radius: 7px; } .where:hover { background: var(--well); }
  .icon { font-size: 21px; line-height: 1; } .modes { margin-left: auto; display: flex; } .trs { font-weight: 600; font-size: 14px; }
  .veil { position: absolute; inset: 0; z-index: 20; }
  .menu { position: absolute; z-index: 21; top: 50px; left: 12px; width: min(380px, calc(100% - 24px)); max-height: calc(100% - 70px); overflow: auto; background: var(--page); border: 1px solid var(--line); border-radius: 10px; padding: 6px 16px 14px; box-shadow: 0 16px 40px rgb(10 20 50 / .2); }
  .menu h3 { font-size: 14px; margin: 12px 0 4px; } .menu label { display: flex; gap: 9px; align-items: baseline; padding: 4px 0; cursor: pointer; } .menu b { min-width: 38px; } .menu i { margin-left: auto; color: var(--purple); font-style: normal; font-size: 13px; }
  .text { padding: 20px max(22px, calc((100% - 660px) / 2)) 90px; position: relative; } .text.lines { padding-inline: 20px; } .text:focus-visible { outline-offset: -3px; }
  .flow { font-size: var(--size); line-height: 1.68; }
  .flow p { margin: 0 0 .75em; hyphens: auto; } .flow .b-q1, .flow .b-q2, .flow .b-qr, .flow .b-qc { margin: 0 0 .1em; padding-left: 2.6em; text-indent: -1.4em; } .flow .b-q2 { padding-left: 4em; } .flow .b-b { margin: 0; height: .5em; } .flow .b-li1, .flow .b-li2, .flow .b-pi1, .flow .b-pmo { margin-left: 1.4em; }
  .flow .b-title, .title { font-style: italic; color: var(--soft); }
  .flow.hebrew { direction: rtl; } .he { font-size: 1.1em; }
  h4 { font: 700 1.02em/1.3 var(--serif); margin: 1.5em 0 .45em; } h4:first-child { margin-top: 0; } h4.s2, h4.d { font-weight: 400; font-style: italic; }
  .vn { font: 600 .62em/1 var(--sans); color: var(--soft); padding: 3px 4px 3px 1px; vertical-align: .42em; border-radius: 4px; font-variant-numeric: tabular-nums; } .vn:hover { color: var(--blue); } .noted { color: var(--scarlet); text-decoration: underline; text-underline-offset: 2px; }
  .w { cursor: pointer; } .red { color: var(--scarlet); } .add { font-style: italic; }
  /* The star is small, the area that takes the click is not */
  .fn { position: relative; display: inline-block; height: .9em; color: var(--blue); font-weight: 700; padding: 0 2px; vertical-align: super; font-size: .7em; line-height: .9; } .fn::after { content: ''; position: absolute; inset: -9px -5px; }
  [data-color='gold'] { background: var(--m-gold); } [data-color='leaf'] { background: var(--m-leaf); } [data-color='blue'] { background: var(--m-blue); } [data-color='purple'] { background: var(--m-purple); } [data-color='scarlet'] { background: var(--m-scarlet); }
  .v { box-decoration-break: clone; -webkit-box-decoration-break: clone; border-radius: 3px; } .v.picked { text-decoration: underline; text-decoration-color: var(--blue); text-decoration-thickness: 2px; text-underline-offset: 5px; }
  .line { display: grid; grid-template-columns: 30px repeat(var(--cols), minmax(0, 1fr)); gap: 0 18px; padding: 6px 4px; border-radius: 6px; font-size: calc(var(--size) * .94); } .line .vn { font-size: 13px; align-self: start; padding-top: 7px; text-align: left; } .line.picked { box-shadow: inset 3px 0 0 var(--blue); }
  .heads { position: sticky; top: -20px; background: var(--page); font: 600 14px var(--sans); z-index: 2; border-bottom: 1px solid var(--line); border-radius: 0; }
  .inter { grid-column: 2 / -1; display: flex; flex-wrap: wrap; gap: 8px 4px; padding: 8px 0 14px; }
  .iw { display: flex; flex-direction: column; align-items: center; padding: 3px 7px; border-radius: 6px; font-family: var(--sans); font-size: 13px; line-height: 1.35; } .iw:hover { background: var(--purple-wash); } .iw .he, .iw .gr { font-size: 21px; color: var(--purple); line-height: 1.5; } .tl { color: var(--soft); font-style: italic; direction: ltr; unicode-bidi: isolate; } .gl { font-weight: 600; direction: ltr; } .gl.en { font-weight: 400; }
  .turn { display: flex; justify-content: space-between; margin-top: 30px; }
  .tools { position: absolute; bottom: 14px; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 8px; padding: 7px 8px 7px 14px; background: var(--page); border: 1px solid var(--line); border-radius: 12px; box-shadow: 0 10px 34px rgb(10 20 50 / .26); max-width: calc(100% - 16px); overflow-x: auto; white-space: nowrap; }
  @container (max-width: 560px) { .tools .btn span { display: none; } }
  /* Phones: everything in one row, reading as paragraphs or word by word stays one tap away */
  @container (max-width: 420px) { .where { font-size: 17px; padding-inline: 2px; } .modes { gap: 0; } .modes .icon, .icon { width: 32px; } .trs { max-width: 76px; padding-inline: 8px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } }
  .cols { display: flex; gap: 5px; } .dot { width: 25px; height: 25px; border-radius: 50%; border: 1px solid color-mix(in srgb, var(--ink) 25%, transparent); } .dot.sel { box-shadow: 0 0 0 2px var(--page), 0 0 0 4px var(--blue); }
</style>
