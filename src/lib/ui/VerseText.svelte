<script lang="ts">
  import type { Verse } from '../queries.ts';
  import { pieces } from '../bible/render.ts';
  let { v, hits = [], strongs = [], notes = false }: { v: Verse; hits?: [number, number][]; strongs?: number[]; notes?: boolean } = $props();
  const ps = $derived(pieces(v, hits, strongs));
</script>
<span class="vt" data-v={v.id} class:he={v.tr === 20} class:gr={v.tr === 21} lang={v.tr === 20 ? 'he' : v.tr === 21 ? 'el' : v.tr < 10 ? 'de' : 'en'}>{#each ps as p}<!--
  -->{#if p.s || p.hit || p.red || p.add}<span class:w={!!p.s} data-s={p.s || null} class:hit={p.hit} class:red={p.red} class:add={p.add}>{p.t}</span>{:else}{p.t}{/if}<!--
  -->{#if notes && p.note}<button class="fn" title={p.note} aria-label={p.note}>*</button>{/if}<!--
-->{/each}</span>
<style>
  .w { cursor: pointer; }
  .red { color: var(--scarlet); }
  .add { font-style: italic; }
  .fn { color: var(--blue); font-weight: 700; padding: 0 2px; vertical-align: super; font-size: .7em; line-height: 0; }
  .he { font-size: 1.12em; }
</style>
