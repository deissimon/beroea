<script lang="ts">
  // Resting on a reference shows its text without leaving the page.
  import { onMount } from 'svelte';
  import { app } from '../app.svelte.ts';
  import type { Verse } from '../queries.ts';
  let box = $state.raw<{ x: number; y: number; up: boolean; title: string; vs: Verse[]; more: boolean } | null>(null);
  onMount(() => {
    let timer: ReturnType<typeof setTimeout>, cur: Element | null = null;
    const over = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const a = (e.target as HTMLElement).closest?.<HTMLElement>('a[data-r]:not([data-quiet])');
      if (a === cur) return; cur = a; clearTimeout(timer); if (!a) { box = null; return; }
      timer = setTimeout(async () => {
        const [start, end] = a.dataset.r!.split('-').map(Number);
        const vs = await app.q.verses(app.tr, { start, end: Math.min(end, start + 8) }); if (cur !== a || !vs.length) return;
        const r = a.getBoundingClientRect(), up = r.bottom + 220 > innerHeight;
        box = { x: Math.max(10, Math.min(r.left, innerWidth - 400)), y: up ? innerHeight - r.top + 6 : r.bottom + 6, up, title: app.ref(start, end, true), vs: vs.slice(0, 5), more: vs.length > 5 || end > start + 8 };
      }, 180);
    };
    const hide = () => { cur = null; clearTimeout(timer); box = null; };
    document.addEventListener('pointerover', over); document.addEventListener('pointerdown', hide); document.addEventListener('scroll', hide, true);
    return () => { document.removeEventListener('pointerover', over); document.removeEventListener('pointerdown', hide); document.removeEventListener('scroll', hide, true); };
  });
</script>
{#if box}
  <div class="pv" style:left="{box.x}px" style:top={box.up ? null : box.y + 'px'} style:bottom={box.up ? box.y + 'px' : null} role="tooltip">
    <b>{box.title}</b>
    <p class="read">{#each box.vs as v}{#if box.vs.length > 1}<sup>{v.id % 1000}</sup>{/if}{v.text}{' '}{/each}{#if box.more}…{/if}</p>
  </div>
{/if}
<style>
  .pv { position: fixed; z-index: 80; width: min(390px, calc(100vw - 20px)); background: var(--page); border: 1px solid var(--line); border-radius: 9px; padding: 11px 14px; box-shadow: 0 12px 36px rgb(10 20 50 / .24); pointer-events: none; }
  p { font-size: 17px; line-height: 1.450; margin-top: 3px; } sup { color: var(--soft); font-size: .65em; margin-right: 2px; line-height: 0; }
</style>
