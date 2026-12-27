<script lang="ts">
  import type { Snippet } from 'svelte';
  import { app, type Pane } from '../app.svelte.ts';
  import { t } from '../i18n.svelte.ts';
  import Icon from './Icon.svelte';
  let { p, children }: { p: Pane; children: Snippet } = $props();
</script>
<div class="bar">
  <button class="icon prev" disabled={!p.back.length} aria-label={t('Zurück', 'Back')} title={t('Zurück', 'Back')} onclick={() => app.step(p, 'back')}><Icon name="back" /></button>
  <button class="icon" disabled={!p.fwd.length} hidden={!p.fwd.length} aria-label={t('Vor', 'Forward')} title={t('Vor', 'Forward')} onclick={() => app.step(p, 'fwd')}><Icon name="fwd" /></button>
  <div class="mid">{@render children()}</div>
  {#if app.panes.length > 1}<button class="icon close" aria-label={t('Bereich schließen', 'Close pane')} title={t('Bereich schließen', 'Close pane')} onclick={() => app.close(p.id)}><Icon name="close" size={16} /></button>{/if}
</div>
<style>
  .bar { display: flex; align-items: center; gap: 4px; min-height: 48px; padding: 6px 8px; border-bottom: 1px solid var(--line); }
  .mid { flex: 1; min-width: 0; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  [hidden] { display: none; }
  @media (max-width: 760px) { .close, .prev:disabled { display: none; } }
</style>
