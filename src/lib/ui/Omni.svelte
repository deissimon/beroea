<script lang="ts">
  import { app } from '../app.svelte.ts';
  import { t, ui } from '../i18n.svelte.ts';
  import { parseRefs, suggestBooks } from '../bible/refs.ts';
  import { vid } from '../bible/books.ts';
  import Icon from './Icon.svelte';
  interface Hit { kind: string; main: string; sub: string; cls?: string; run: () => void }
  let text = $state(''), hits = $state.raw<Hit[]>([]), at = $state(0), on = $state(false), el: HTMLInputElement, turn = 0;
  export const focus = () => { el.focus(); el.select(); };
  async function look(s: string) {
    const my = ++turn, k = s.trim(), out: Hit[] = [];
    if (!k) { hits = []; return; }
    const refs = parseRefs(k);
    if (refs.length) out.push({ kind: t('Stelle', 'Passage'), main: refs.map((r) => app.ref(r.start, r.end, true)).join('; '), sub: '', run: () => app.go(refs[0]) });
    else for (const b of suggestBooks(k, ui.lang).slice(0, 4)) out.push({ kind: t('Buch', 'Book'), main: b[ui.lang], sub: '', run: () => app.go({ start: vid(b.n, 1, 0), end: vid(b.n, 1, 999) }) });
    const find: Hit = { kind: t('Suche', 'Search'), main: k, sub: t('im Bibeltext', 'in the Bible text'), run: () => app.open('search', { q: k }) };
    if (!refs.length) out.push(find);
    hits = out; at = 0;
    if (k.length < 2 || refs.length && /\d/.test(k)) return;
    const [ents, lex, arts] = await Promise.all([app.q.findEntities(k, 4), app.q.findLemmas(k, 4), app.q.findArticles(k, 4)]);
    if (my !== turn) return;
    for (const e of ents) out.push({ kind: e.kind === 'place' ? t('Ort', 'Place') : e.kind === 'person' ? t('Person', 'Person') : t('Name', 'Name'), main: (ui.lang === 'de' && e.de) || e.name, sub: e.brief ?? '', run: () => app.open('entity', { ent: e.id }) });
    for (const l of lex) out.push({ kind: l.strong > 1e5 ? t('Hebräisch', 'Hebrew') : t('Griechisch', 'Greek'), main: l.lemma, cls: l.strong > 1e5 ? 'he orig' : 'gr orig', sub: (ui.lang === 'de' && l.de) || l.gloss, run: () => app.open('word', { strong: l.strong }) });
    for (const a of arts) out.push({ kind: t('Lexikon', 'Article'), main: a.title, sub: app.works.find((w) => w.id === a.work)?.name ?? '', run: () => app.open('library', { art: a.id, work: a.work }) });
    hits = [...out];
  }
  function run(h?: Hit) { if (!h) return; h.run(); text = ''; hits = []; on = false; el.blur(); }
  function key(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') { at = Math.min(at + 1, hits.length - 1); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { at = Math.max(at - 1, 0); e.preventDefault(); }
    else if (e.key === 'Enter') run(hits[at]);
    else if (e.key === 'Escape') { text = ''; hits = []; el.blur(); }
  }
</script>
<div class="omni">
  <Icon name="search" />
  <input bind:this={el} bind:value={text} oninput={() => look(text)} onkeydown={key} onfocus={() => (on = true)} onblur={() => setTimeout(() => (on = false), 150)}
    placeholder={t('Joh 3,16, Gnade, Paulus, ἀγάπη …', 'John 3:16, grace, Paul, ἀγάπη …')} aria-label={t('Stelle, Wort, Person oder Ort', 'Passage, word, person or place')}
    role="combobox" aria-expanded={on && hits.length > 0} aria-controls="omni-list" aria-activedescendant={hits.length ? `omni-${at}` : undefined} autocomplete="off" spellcheck="false" />
  {#if !text}<kbd>/</kbd>{/if}
  {#if on && hits.length}
    <ul id="omni-list" role="listbox">
      {#each hits as h, i}
        <li id="omni-{i}" role="option" aria-selected={i === at} class:at={i === at} onpointerenter={() => (at = i)} onpointerdown={(e) => { e.preventDefault(); run(h); }}>
          <span class="main {h.cls ?? ''}">{h.main}</span><span class="sub">{h.sub}</span><span class="kind">{h.kind}</span>
        </li>
      {/each}
    </ul>
  {/if}
</div>
<style>
  .omni { position: relative; flex: 1; max-width: 620px; display: flex; align-items: center; gap: 8px; padding: 0 12px; height: 38px; border-radius: 9px; background: color-mix(in srgb, #fff 13%, var(--rail)); color: #fff; }
  .omni:focus-within { background: var(--page); color: var(--ink); }
  input { flex: 1; min-width: 0; border: 0; background: none; outline: none; font-size: 16px; }
  input::placeholder { color: inherit; opacity: .78; }
  kbd { font: inherit; font-size: 13px; opacity: .8; border: 1px solid currentColor; border-radius: 4px; padding: 0 6px; }
  ul { position: absolute; z-index: 60; top: 44px; left: 0; right: 0; margin: 0; padding: 6px; list-style: none; background: var(--page); color: var(--ink); border-radius: 10px; box-shadow: 0 14px 44px rgb(10 20 50 / .32); }
  li { display: flex; align-items: baseline; gap: 10px; padding: 8px 10px; border-radius: 6px; cursor: pointer; }
  li.at { background: var(--blue-wash); }
  .main { font-weight: 600; white-space: nowrap; } .main.orig { font-size: 19px; font-weight: 400; }
  .sub { flex: 1; min-width: 0; color: var(--soft); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .kind { color: var(--soft); font-size: 13px; }
</style>
