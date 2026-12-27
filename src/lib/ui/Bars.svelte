<script lang="ts">
  // How often something occurs in each book. One bar per book, in canonical order; a click narrows to that book.
  import { BOOKS } from '../bible/books.ts';
  import { ui, t, num } from '../i18n.svelte.ts';
  let { data, only = 'all', picked = 0, onpick }: { data: { b: number; n: number }[]; only?: 'all' | 'ot' | 'nt'; picked?: number; onpick?: (b: number) => void } = $props();
  const books = $derived(BOOKS.filter((b) => only === 'all' || (only === 'ot' ? b.n < 40 : b.n > 39)));
  const by = $derived(new Map(data.map((d) => [d.b, d.n]))), max = $derived(Math.max(1, ...data.map((d) => d.n)));
  let over = $state(0);
  const shown = $derived(over || picked), total = $derived(data.reduce((a, d) => a + d.n, 0));
</script>
<div class="wrap">
  <div class="bars" role="group" aria-label={t('Verteilung über die Bücher', 'Distribution across the books')} onpointerleave={() => (over = 0)}>
    {#each books as b (b.n)}
      {@const n = by.get(b.n) ?? 0}
      <button disabled={!n} class:nt={b.n > 39} class:gap={b.n === 40 && only === 'all'} class:sel={picked === b.n} aria-label="{b[ui.lang]}: {n}" onpointerenter={() => (over = b.n)} onfocus={() => (over = b.n)} onclick={() => onpick?.(picked === b.n ? 0 : b.n)}><i style:height="{n ? Math.max(4, (n / max) * 100) : 0}%"></i></button>
    {/each}
  </div>
  <div class="cap soft">{#if shown}<b>{BOOKS[shown - 1][ui.lang]}</b> {num(by.get(shown) ?? 0)}{:else}{t(`${num(total)} in ${data.length} Büchern`, `${num(total)} in ${data.length} books`)}{/if}</div>
</div>
<style>
  .bars { display: flex; height: 64px; align-items: stretch; gap: 1px; border-bottom: 1px solid var(--line); }
  button { flex: 1; min-width: 0; display: flex; align-items: flex-end; border-radius: 0; }
  button:disabled { cursor: default; }
  i { display: block; width: 100%; background: var(--purple); border-radius: 2px 2px 0 0; }
  .nt i { background: var(--blue); }
  .gap { margin-left: 5px; }
  button:hover:not(:disabled), .sel { background: var(--well); }
  .cap { font-size: 13.5px; padding-top: 4px; min-height: 24px; }
</style>
