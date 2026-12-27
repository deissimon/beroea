<script lang="ts">
  import { app } from '../app.svelte.ts'; import { t, num } from '../i18n.svelte.ts';
  let fail = $state('');
</script>
<p class="empty">{t(`Die Bibliothek mit 14 Kommentaren und 6 Lexika ist noch nicht geladen (${num(Math.round(app.boot.libraryBytes / 1e6))} MB).`, `The library of 14 commentaries and 6 dictionaries is not downloaded yet (${num(Math.round(app.boot.libraryBytes / 1e6))} MB).`)}</p>
{#if app.boot.installLibrary}{#if app.progress}<progress max={app.progress.total} value={app.progress.got}></progress>{:else}<button class="btn main" onclick={() => app.installLibrary().catch((e) => (fail = String(e.message)))}>{t('Bibliothek laden', 'Download library')}</button>{/if}{/if}{#if fail}<p>{fail}</p>{/if}
