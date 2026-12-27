<script lang="ts">
  // The note behind a small star in the text. Its Bible references are links like everywhere else.
  import { onMount, tick } from 'svelte';
  import { app } from '../app.svelte.ts';
  import { t } from '../i18n.svelte.ts';
  import { linkRefs } from './text.ts';
  let box = $state.raw<{ x: number; y: number; up: boolean; html: string } | null>(null), el = $state<HTMLElement>(), from: HTMLElement | null = null;
  const close = (back = false) => { if (!box) return; box = null; if (back) from?.focus(); };
  onMount(() => {
    const click = async (e: MouseEvent) => {
      const b = (e.target as HTMLElement).closest?.<HTMLElement>('.fn'); if (!b) {
        const a = (e.target as HTMLElement).closest?.<HTMLElement>('[data-r]'), inside = !!el?.contains(e.target as Node);
        if (inside && a) { const [start, end] = a.dataset.r!.split('-').map(Number); app.go({ start, end }); } // outside the panes, where App looks after links
        if (!inside || a) close(); return;
      }
      if (from === b && box) { close(); return; }
      const r = b.getBoundingClientRect(), up = r.bottom > innerHeight * .6; from = b;
      box = { x: Math.max(10, Math.min(r.left - 20, innerWidth - 430)), y: up ? innerHeight - r.top + 8 : r.bottom + 8, up, html: linkRefs(b.dataset.note!) }; await tick(); el?.focus();
    };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && box) { e.stopPropagation(); close(true); } };
    const scroll = (e: Event) => { if (e.target !== el) close(); };
    document.addEventListener('click', click); document.addEventListener('keydown', key, true); document.addEventListener('scroll', scroll, true);
    return () => { document.removeEventListener('click', click); document.removeEventListener('keydown', key, true); document.removeEventListener('scroll', scroll, true); };
  });
</script>
{#if box}<div class="nt read" bind:this={el} tabindex="-1" role="dialog" aria-label={t('Anmerkung', 'Note')} style:left="{box.x}px" style:top={box.up ? null : box.y + 'px'} style:bottom={box.up ? box.y + 'px' : null}>{@html box.html}</div>{/if}
<style>
  .nt { position: fixed; z-index: 75; width: min(420px, calc(100vw - 20px)); max-height: 52vh; overflow: auto; background: var(--page); border: 1px solid var(--line); border-radius: 9px; padding: 12px 16px; box-shadow: 0 12px 36px rgb(10 20 50 / .24); font-size: 17px; line-height: 1.45; }
  .nt:focus { outline: none; }
</style>
