<script lang="ts">
  import type { Verse } from '../queries.ts';
  import { t, ui } from '../i18n.svelte.ts';
  import { pieces } from '../bible/render.ts';
  let { v, hits = [], strongs = [], notes = false }: { v: Verse; hits?: [number, number][]; strongs?: number[]; notes?: boolean } = $props();
  const ps = $derived(pieces(v, hits, strongs));
</script>
<span class="vt" data-v={v.id} class:he={v.tr === 20} class:gr={v.tr === 21 || v.tr === 22} lang={v.tr === 20 ? 'he' : v.tr === 21 || v.tr === 22 ? 'grc' : v.tr === 23 ? 'la' : v.tr < 10 ? 'de' : 'en'}>{#if notes && v.fmt.o}<span class="own" title={t('Verszählung dieser Ausgabe', 'Verse number in this edition')}>{ui.lang === 'de' ? v.fmt.o : v.fmt.o.replace(',', ':')}</span> {/if}{#each ps as p}<!--
  -->{#if notes && p.note}<button class="fn" data-note={p.note} aria-haspopup="dialog" aria-label={t('Anmerkung', 'Note')}>*</button>{/if}<!--
  -->{#if p.s || p.hit || p.red || p.add}<span class:w={!!p.s} data-s={p.s || null} class:hit={p.hit} class:red={p.red} class:add={p.add}>{p.t}</span>{:else}{p.t}{/if}<!--
-->{/each}</span>
<style>
  .w { cursor: pointer; }
  .red { color: var(--scarlet); }
  .add { font-style: italic; }
  /* The star is small, the area that takes the click is not */
  .fn { position: relative; display: inline-block; height: .9em; color: var(--blue); font-weight: 700; padding: 0 2px; vertical-align: super; font-size: .7em; line-height: .9; } .fn::after { content: ''; position: absolute; inset: -9px -5px; }
  .own { color: var(--soft); font: 12px var(--sans); margin-right: 5px; }
  .he { font-size: 1.12em; }
</style>
