<script lang="ts">
  // A list of passages with their text: search results, cross references, occurrences.
  import { app } from '../app.svelte.ts';
  import type { Verse } from '../queries.ts';
  import VerseText from './VerseText.svelte';
  import { findHits, type Query } from '../bible/search.ts';
  let { verses, terms = [], strongs = [], ends = {} }: { verses: Verse[]; terms?: Query['terms']; strongs?: number[]; ends?: Record<number, number> } = $props();
</script>
<ul>
  {#each verses as v (v.id)}
    <li>
      <a class="ref" data-r="{v.id}-{ends[v.id] ?? v.id}" data-quiet href="#{v.id}" onclick={(e) => e.preventDefault()}>{app.ref(v.id, ends[v.id] ?? v.id)}</a>
      <span class="read"><VerseText {v} hits={findHits(v.text, terms)} {strongs} /></span>
    </li>
  {/each}
</ul>
<style>
  ul { list-style: none; margin: 0; padding: 0; }
  li { padding: 7px 0; content-visibility: auto; contain-intrinsic-size: auto 60px; }
  .ref { margin-right: 6px; }
</style>
