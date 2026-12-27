<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { app, type PaneType } from './lib/app.svelte.ts';
  import { t, ui, num } from './lib/i18n.svelte.ts';
  import Icon from './lib/ui/Icon.svelte';
  import Omni from './lib/ui/Omni.svelte';
  import Settings from './lib/ui/Settings.svelte';
  import Footnote from './lib/ui/Footnote.svelte';
  import Preview from './lib/ui/Preview.svelte';
  import BiblePane from './lib/panes/BiblePane.svelte';
  import GuidePane from './lib/panes/GuidePane.svelte';
  import WordPane from './lib/panes/WordPane.svelte';
  import SearchPane from './lib/panes/SearchPane.svelte';
  import EntityPane from './lib/panes/EntityPane.svelte';
  import AtlasPane from './lib/panes/AtlasPane.svelte';
  import LibraryPane from './lib/panes/LibraryPane.svelte';
  import NotesPane from './lib/panes/NotesPane.svelte';
  import PlanPane from './lib/panes/PlanPane.svelte';
  const PANES = { bible: BiblePane, guide: GuidePane, word: WordPane, search: SearchPane, entity: EntityPane, atlas: AtlasPane, library: LibraryPane, notes: NotesPane, plan: PlanPane };
  const NAV: [PaneType, () => string][] = [
    ['bible', () => t('Bibel', 'Bible')], ['guide', () => t('Auslegung', 'Passage')], ['word', () => t('Wort', 'Word')], ['search', () => t('Suche', 'Search')],
    ['entity', () => t('Personen', 'People')], ['atlas', () => t('Karte', 'Map')], ['library', () => t('Bücher', 'Library')], ['notes', () => t('Notizen', 'Notes')], ['plan', () => t('Leseplan', 'Plans')],
  ];
  let omni = $state<Omni>();
  const strip = $derived(app.narrow ? app.panes.filter((p) => p.id === app.focus) : app.panes);
  onMount(() => {
    app.start();
    const beat = setInterval(() => app.syncSoon(0), 60_000);
    const mq = matchMedia('(max-width: 760px)'), set = () => (app.narrow = mq.matches); set(); mq.addEventListener('change', set);
  });
  $effect(() => {
    const dark = matchMedia('(prefers-color-scheme: dark)');
    const set = () => (document.documentElement.dataset.theme = app.theme === 'auto' ? (dark.matches ? 'dark' : 'light') : app.theme);
    set(); dark.addEventListener('change', set); return () => dark.removeEventListener('change', set);
  });
  $effect(() => { document.documentElement.style.setProperty('--size', app.size + 'px'); document.documentElement.lang = ui.lang; });
  // The layout is remembered as it changes
  let timer: ReturnType<typeof setTimeout>;
  $effect(() => { if (!app.ready) return; JSON.stringify(app.panes); clearTimeout(timer); timer = setTimeout(() => untrack(() => app.saveLayout()), 400); });

  function click(e: MouseEvent) {
    const el = e.target as HTMLElement, a = el.closest<HTMLElement>('[data-r]');
    if (a) { e.preventDefault(); const [start, end] = a.dataset.r!.split('-').map(Number); app.go({ start, end }); return; }
    const w = el.closest<HTMLElement>('[data-s]');
    if (w?.dataset.s && !getSelection()?.toString()) app.open('word', { strong: +w.dataset.s.split(' ')[0] });
  }
  // The thread: pointing at a word lights up the same original word in every pane
  let lit: Element[] = [];
  function over(e: PointerEvent) {
    const w = (e.target as HTMLElement).closest?.<HTMLElement>('[data-s]');
    for (const x of lit) x.classList.remove('thr'); lit = [];
    if (!w?.dataset.s) return;
    const v = w.closest<HTMLElement>('[data-v]')?.dataset.v; if (!v) return;
    for (const s of w.dataset.s.split(' ')) lit.push(...document.querySelectorAll(`[data-v="${v}"] [data-s~="${s}"]`));
    for (const x of lit) x.classList.add('thr');
  }
  function key(e: KeyboardEvent) {
    const typing = /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName);
    if ((e.key === 'k' || e.key === 'l') && (e.ctrlKey || e.metaKey) || e.key === '/' && !typing) { e.preventDefault(); omni?.focus(); return; }
    if (e.key === 'Escape') { app.overlay = ''; app.selection = null; }
    if (typing || e.ctrlKey || e.metaKey) return;
    const p = app.panes.find((x) => x.id === app.focus);
    if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && p) { e.preventDefault(); app.step(p, e.key === 'ArrowLeft' ? 'back' : 'fwd'); return; }
    if (e.altKey) return;
    if (e.key === 'ArrowLeft' && app.bible) app.chapter(app.bible, -1);
    if (e.key === 'ArrowRight' && app.bible) app.chapter(app.bible, 1);
    if (/^[1-9]$/.test(e.key)) nav(NAV[+e.key - 1][0]);
  }
  function nav(type: PaneType) {
    const s = app.selection ?? (app.bible ? { start: app.bible.start, end: app.bible.end } : null);
    app.open(type, type === 'guide' && s ? { start: s.start, end: s.end } : {});
  }
  // Dragging the edge between two panes
  let deck: HTMLElement;
  function drag(e: PointerEvent, i: number) {
    const a = app.panes[i], b = app.panes[i + 1], x0 = e.clientX, wa = a.width, wb = b.width, unit = deck.clientWidth / app.panes.reduce((s, p) => s + p.width, 0);
    const el = e.currentTarget as HTMLElement; el.setPointerCapture(e.pointerId);
    const mv = (m: PointerEvent) => { const d = Math.max(.35 - wa, Math.min(wb - .35, (m.clientX - x0) / unit)); a.width = wa + d; b.width = wb - d; };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', () => el.removeEventListener('pointermove', mv), { once: true });
  }
</script>
<svelte:window onkeydown={key} onfocus={() => app.syncSoon(200)} />
{#if app.error}
  <main class="boot"><h1>Beroea</h1><p>{t('Die Bibeldaten konnten nicht geöffnet werden.', 'The Bible data could not be opened.')}</p><p class="soft">{app.error}</p>
    <p>{t('Ist Beroea schon in einem anderen Tab offen? Schließ ihn und lade neu.', 'Is Beroea already open in another tab? Close it and reload.')}</p><button class="btn main" onclick={() => location.reload()}>{t('Neu laden', 'Reload')}</button></main>
{:else if !app.ready}
  <main class="boot"><h1>Beroea</h1>
    {#if app.progress}<p>{t('Bibeln, Urtext und Wörterbuch werden einmalig geladen. Danach geht alles ohne Internet.', 'Loading Bibles, original texts and lexicon once. After that everything works offline.')}</p>
      <progress max={app.progress.total} value={app.progress.got}></progress><p class="soft">{num(Math.round(app.progress.got / 1e6))} / {num(Math.round(app.progress.total / 1e6))} MB</p>{/if}</main>
{:else}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="app" class:narrow={app.narrow} onclick={click} onpointerover={over}>
    <header class="top"><span class="name">Beroea</span><Omni bind:this={omni} />
      <button class="tool" title={t('Einstellungen', 'Settings')} aria-label={t('Einstellungen', 'Settings')} onclick={() => (app.overlay = app.overlay === 'settings' ? '' : 'settings')}><Icon name="settings" /></button></header>
    <nav class="rail" aria-label={t('Bereiche', 'Sections')}>
      {#each NAV as [type, label], i}
        <button class:on={app.panes.some((p) => p.type === type && (!app.narrow || p.id === app.focus))} onclick={() => nav(type)} title="{label()} ({i + 1})"><Icon name={type} size={21} /><span>{label()}</span></button>
      {/each}
    </nav>
    <div class="deck" bind:this={deck}>
      {#each strip as p, i (p.id)}
        {@const P = PANES[p.type]}
        <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
        <section class="pane" class:focus={app.focus === p.id && app.panes.length > 1} style:flex="{p.width} 1 0" onpointerdown={() => (app.focus = p.id)} aria-label={NAV.find((n) => n[0] === p.type)![1]()}><P {p} /></section>
        {#if !app.narrow && i < strip.length - 1}<div class="edge" role="separator" aria-orientation="vertical" onpointerdown={(e) => drag(e, i)}></div>{/if}
      {/each}
    </div>
  </div>
  {#if app.overlay === 'settings'}<Settings />{/if}
  <Footnote />
  <Preview />
  {#if app.toast}<div class="toast" role="status">{app.toast}</div>{/if}
{/if}
<style>
  .boot { height: 100%; display: flex; flex-direction: column; justify-content: center; align-items: flex-start; gap: 12px; padding: 0 max(24px, 14vw); background: var(--rail); color: #fff; }
  .boot h1 { font: 700 54px/1 var(--serif); margin: 0 0 8px; } .boot p { max-width: 52ch; } .boot .soft { color: var(--rail-ink); }
  progress { width: min(420px, 100%); accent-color: #fff; }
  .app { height: 100%; display: grid; grid-template: 54px 1fr / 78px 1fr; }
  .top { grid-column: 1 / -1; background: var(--rail); display: flex; align-items: center; gap: 18px; padding: 0 14px 0 18px; }
  .name { font: 700 23px/1 var(--serif); color: #fff; }
  .tool { margin-left: auto; color: var(--rail-ink); width: 36px; height: 36px; display: grid; place-items: center; border-radius: 8px; } .tool:hover { background: var(--rail-on); color: #fff; }
  .rail { background: var(--rail); display: flex; flex-direction: column; gap: 2px; padding: 4px 7px; overflow-y: auto; scrollbar-width: none; }
  .rail button { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 8px 0 6px; border-radius: 9px; color: var(--rail-ink); font-size: 12px; }
  .rail button:hover { color: #fff; } .rail button.on { background: var(--rail-on); color: #fff; }
  .rail :focus-visible, .top :focus-visible { outline-color: #fff; }
  .omni:focus-within :focus-visible { outline: none; }
  .deck { display: flex; min-width: 0; min-height: 0; padding: 8px; border-top-left-radius: 12px; background: var(--desk); position: relative; }
  .pane { min-width: 0; display: flex; flex-direction: column; background: var(--page); border-radius: 9px; overflow: hidden; position: relative; container-type: inline-size; }
  .pane.focus { box-shadow: 0 0 0 1.500px color-mix(in srgb, var(--blue) 55%, transparent); }
  .edge { width: 8px; cursor: col-resize; touch-action: none; }
  .toast { position: fixed; bottom: 26px; left: 50%; transform: translateX(-50%); background: var(--ink); color: var(--page); padding: 9px 16px; border-radius: 8px; z-index: 90; }
  .narrow { grid-template: 54px 1fr auto / 1fr; }
  .narrow .name { display: none; } .narrow .top { padding: 0 8px 0 10px; gap: 8px; }
  .narrow .deck { grid-row: 2; padding: 0; border-radius: 0; } .narrow .pane { border-radius: 0; box-shadow: none; }
  .narrow .rail { grid-row: 3; flex-direction: row; overflow-x: auto; padding: 4px 4px calc(4px + env(safe-area-inset-bottom)); } .narrow .rail button { min-width: 68px; flex: 1; }
</style>
