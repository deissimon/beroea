<script lang="ts">
  import { BOOKS, bookByNo, vid, unvid } from '../bible/books.ts';
  import { t, ui } from '../i18n.svelte.ts';
  let { at, onpick, onclose }: { at: number; onpick: (r: { start: number; end: number }) => void; onclose: () => void } = $props();
  // svelte-ignore state_referenced_locally
  let book = $state(unvid(at).b);
  const cur = $derived(unvid(at));
  const pick = (c: number) => { onpick({ start: vid(book, c, 0), end: vid(book, c, 999) }); onclose(); };
</script>
<svelte:window onkeydown={(e) => e.key === 'Escape' && onclose()} />
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="veil" onclick={onclose}></div>
<div class="picker" role="dialog" aria-label={t('Buch und Kapitel wählen', 'Choose book and chapter')}>
  <div class="books">
    {#each [[t('Altes Testament', 'Old Testament'), BOOKS.slice(0, 39)], [t('Neues Testament', 'New Testament'), BOOKS.slice(39)]] as [title, list]}
      <h3>{title}</h3><div class="grid">{#each list as typeof BOOKS as b}<button class:on={b.n === book} title={b[ui.lang]} onclick={() => { book = b.n; if (b.ch === 1) pick(1); }}>{ui.lang === 'de' ? b.abDe : b.abEn}</button>{/each}</div>
    {/each}
  </div>
  <div class="chs"><h3>{bookByNo(book)![ui.lang]}</h3><div class="grid nums">{#each Array(bookByNo(book)!.ch) as _, i}<button class:on={cur.b === book && cur.c === i + 1} onclick={() => pick(i + 1)}>{i + 1}</button>{/each}</div></div>
</div>
<style>
  .veil { position: absolute; inset: 0; z-index: 20; }
  .picker { position: absolute; z-index: 21; top: 48px; left: 8px; right: 8px; max-width: 620px; max-height: calc(100% - 60px); overflow: auto; background: var(--page); border: 1px solid var(--line); border-radius: 0 0 10px 10px; padding: 14px 18px 20px; box-shadow: 0 16px 40px rgb(10 20 50 / .2); }
  h3 { font-size: 14px; margin: 10px 0 6px; } .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(56px, 1fr)); gap: 3px; } .nums { grid-template-columns: repeat(auto-fill, minmax(42px, 1fr)); }
  button { padding: 6px 4px; text-align: center; border-radius: 5px; background: var(--well); font-variant-numeric: tabular-nums; } button:hover { background: var(--blue-wash); } .on { background: var(--blue); color: var(--page); } .on:hover { background: var(--blue); }
  .chs { border-top: 1px solid var(--line); margin-top: 14px; }
</style>
