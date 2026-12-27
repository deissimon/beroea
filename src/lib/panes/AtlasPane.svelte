<script lang="ts">
  import { untrack } from 'svelte';
  import { app, type Pane } from '../app.svelte.ts';
  import { t, ui } from '../i18n.svelte.ts';
  import type { Entity } from '../queries.ts';
  import Head from '../ui/Head.svelte';
  let { p }: { p: Pane } = $props();
  type Pt = [number, number]; type MapData = { land: Pt[][]; lakes: Pt[][]; rivers: { k: number; l: Pt[] }[] };
  let cv = $state<HTMLCanvasElement>(), box = $state<HTMLElement>(), geo = $state.raw<MapData | null>(null), places = $state.raw<Entity[]>([]), only = $state.raw<Set<number> | null>(null), sel = $state.raw<Entity | null>(null), find = $state('');
  let w = $state(600), h = $state(400), view = $state({ x: 35.4, y: 32.1, k: 130 }); // centre (longitude, latitude) and pixels per degree
  const nm = (e: Entity) => (ui.lang === 'de' && e.de) || e.name;
  const my = (lat: number) => (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)), inv = (m: number) => (360 / Math.PI) * Math.atan(Math.exp((m * Math.PI) / 180)) - 90;
  const sx = (lon: number) => (lon - view.x) * view.k + w / 2, sy = (lat: number) => (my(view.y) - my(lat)) * view.k + h / 2;
  $effect(() => { import('../map.json').then((m) => (geo = m.default as unknown as MapData)); app.q.places().then((x) => (places = x)); });
  function fit(ps: Entity[]) { if (!ps.length) return; const xs = ps.map((e) => e.lon!), ys = ps.map((e) => my(e.lat!)), a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...ys), d = Math.max(...ys); view = { x: (a + b) / 2, y: inv((c + d) / 2), k: Math.max(14, Math.min(260, .72 * Math.min(w / Math.max(.01, b - a), h / Math.max(.01, d - c)))) }; }
  $effect(() => { const id = p.ent, passage = p.q === 'passage', r = { start: p.start, end: p.end }, all = places; if (!all.length) return;
    if (passage) app.q.entitiesIn(r).then((es) => { const ps = es.filter((e) => e.lat); only = new Set(ps.map((e) => e.id)); sel = null; fit(ps); });
    else { only = null; const e = all.find((x) => x.id === id); if (e) { sel = e; view = { x: e.lon!, y: e.lat!, k: Math.max(untrack(() => view.k), 90) }; } } }); // untracked: reading the view here would recentre forever
  // What is labelled: the most mentioned places first, as long as nothing overlaps
  const labels = $derived.by(() => {
    const out: { e: Entity; x: number; y: number; name: boolean }[] = [], used: [number, number, number, number][] = [];
    const list = only ? places.filter((e) => only!.has(e.id)) : places; let dots = 0;
    for (const e of sel ? [sel, ...list.filter((x) => x.id !== sel!.id)] : list) {
      const x = sx(e.lon!), y = sy(e.lat!); if (x < -10 || y < -10 || x > w + 10 || y > h + 10) continue;
      const wd = nm(e).length * 7.4 + 16, r: [number, number, number, number] = [x - 5, y - 10, x + wd, y + 10], free = !used.some((u) => r[0] < u[2] && r[2] > u[0] && r[1] < u[3] && r[3] > u[1]);
      if (free) used.push(r); else if (++dots > 260) break; if (out.length > 420) break;
      out.push({ e, x, y, name: free });
    }
    return out;
  });
  $effect(() => {
    if (!cv || !geo) return; const dpr = devicePixelRatio || 1; cv.width = w * dpr; cv.height = h * dpr; const c = cv.getContext('2d')!, css = getComputedStyle(cv); void app.theme;
    const col = (n: string) => css.getPropertyValue(n).trim(); c.scale(dpr, dpr); c.fillStyle = col('--sea'); c.fillRect(0, 0, w, h);
    const path = (r: Pt[]) => { r.forEach(([a, b], i) => (i ? c.lineTo(sx(a), sy(b)) : c.moveTo(sx(a), sy(b)))); };
    c.beginPath(); for (const r of geo.land) path(r); c.fillStyle = col('--land'); c.fill('evenodd'); c.strokeStyle = col('--coast'); c.lineWidth = 1; c.stroke();
    c.beginPath(); for (const r of geo.rivers) if (view.k > 60 || r.k < 7) path(r.l); c.strokeStyle = col('--river'); c.lineWidth = view.k > 80 ? 1.8 : 1; c.stroke();
    c.beginPath(); for (const r of geo.lakes) path(r); c.fillStyle = col('--sea'); c.fill('evenodd'); c.strokeStyle = col('--coast'); c.lineWidth = 1; c.stroke();
  });
  const zoom = (f: number, cx = w / 2, cy = h / 2) => { const k = Math.max(9, Math.min(1400, view.k * f)), lon = view.x + (cx - w / 2) / view.k, m = my(view.y) - (cy - h / 2) / view.k; view = { x: lon - (cx - w / 2) / k, y: inv(m + (cy - h / 2) / k), k }; };
  const ptr = new Map<number, [number, number]>();
  function down(e: PointerEvent) { if ((e.target as HTMLElement).closest('button')) return; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); ptr.set(e.pointerId, [e.clientX, e.clientY]); }
  function move(e: PointerEvent) { const o = ptr.get(e.pointerId); if (!o) return; const n: [number, number] = [e.clientX, e.clientY];
    if (ptr.size === 2) { const q = [...ptr].find(([k]) => k !== e.pointerId)![1], r = box!.getBoundingClientRect(); zoom(Math.hypot(n[0] - q[0], n[1] - q[1]) / Math.max(1, Math.hypot(o[0] - q[0], o[1] - q[1])), (n[0] + q[0]) / 2 - r.left, (n[1] + q[1]) / 2 - r.top); }
    else view = { ...view, x: view.x - (n[0] - o[0]) / view.k, y: inv(my(view.y) + (n[1] - o[1]) / view.k) }; ptr.set(e.pointerId, n); }
  function key(e: KeyboardEvent) { const d = 60 / view.k; if (e.key === '+' || e.key === '=') zoom(1.4); else if (e.key === '-') zoom(1 / 1.4); else if (e.key.startsWith('Arrow')) view = { ...view, x: view.x + (e.key === 'ArrowRight' ? d : e.key === 'ArrowLeft' ? -d : 0), y: inv(my(view.y) + (e.key === 'ArrowUp' ? d : e.key === 'ArrowDown' ? -d : 0)) }; else return; e.preventDefault(); e.stopPropagation(); }
  const found = $derived.by(() => { const f = find.trim().toLowerCase(); return f ? places.filter((e) => nm(e).toLowerCase().startsWith(f) || e.name.toLowerCase().startsWith(f)).slice(0, 8) : []; });
  const km = $derived.by(() => { const per = 111.32 * Math.cos((view.y * Math.PI) / 180) / view.k; const n = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find((x) => x / per > 60) ?? 1000; return { n, px: n / per }; });
  const VIEWS: [() => string, typeof view][] = [[() => t('Israel', 'Israel'), { x: 35.3, y: 31.9, k: 130 }], [() => t('Galiläa', 'Galilee'), { x: 35.45, y: 32.8, k: 560 }], [() => t('Paulusreisen', 'Paul’s journeys'), { x: 26, y: 36.5, k: 24 }], [() => t('Alter Orient', 'Ancient Near East'), { x: 39, y: 32.5, k: 24 }]];
</script>
<Head {p}><div class="srch"><input class="field" type="search" bind:value={find} placeholder={t('Ort finden', 'Find a place')} aria-label={t('Ort finden', 'Find a place')} />{#if found.length}<div class="res">{#each found as e (e.id)}<button class="row" onclick={() => { app.move(p, { ent: e.id, q: '' }); find = ''; }}><b>{nm(e)}</b> <span class="soft">{e.brief ?? ''}</span></button>{/each}</div>{/if}</div></Head>
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div class="map" bind:this={box} bind:clientWidth={w} bind:clientHeight={h} role="application" tabindex="0" aria-label={t('Karte der biblischen Welt', 'Map of the biblical world')} onpointerdown={down} onpointermove={move} onpointerup={(e) => ptr.delete(e.pointerId)} onpointercancel={(e) => ptr.delete(e.pointerId)} onkeydown={key}
  onwheel={(e) => { e.preventDefault(); const r = box!.getBoundingClientRect(); zoom(Math.exp(-e.deltaY * .0016), e.clientX - r.left, e.clientY - r.top); }}>
  <canvas bind:this={cv}></canvas>
  {#each labels as l (l.e.id)}<button class="pl" class:sel={sel?.id === l.e.id} class:guess={(l.e.sure ?? 0) < 50} style:transform="translate({l.x}px, {l.y}px)" tabindex={l.name ? 0 : -1} aria-label={nm(l.e)} onclick={() => (sel = l.e)}><i></i>{#if l.name}<span>{nm(l.e)}</span>{/if}</button>{/each}
  <div class="views chips">{#if only}<button class="chip on" onclick={() => { app.move(p, { q: '' }); }}>{app.ref(p.start, p.end)}: {only.size} {t('Orte', 'places')} ×</button>{/if}{#each VIEWS as [n, v]}<button class="chip" onclick={() => (view = { ...v })}>{n()}</button>{/each}</div>
  <div class="zoom"><button aria-label={t('Vergrößern', 'Zoom in')} onclick={() => zoom(1.6)}>+</button><button aria-label={t('Verkleinern', 'Zoom out')} onclick={() => zoom(1 / 1.6)}>−</button></div>
  <div class="scale" style:width="{km.px}px">{km.n} km</div>
</div>
{#if sel}<div class="card"><div><b>{nm(sel)}</b> <span class="soft">{sel.brief ?? ''}{#if (sel.sure ?? 0) < 90} {t(`Lage zu ${sel.sure} % gesichert.`, `Location ${sel.sure}% certain.`)}{/if}</span></div><button class="btn" onclick={() => app.open('entity', { ent: sel!.id }, p.id)}>{t(`Alle ${sel.n} Stellen`, `All ${sel.n} passages`)}</button></div>{/if}
<style>
  .srch { position: relative; flex: 1; } .res { position: absolute; z-index: 9; left: 0; right: 0; top: 42px; background: var(--page); border: 1px solid var(--line); border-radius: 9px; padding: 6px 16px; }
  .map { --sea: #c9dbef; --land: #f4f3ec; --coast: #8ba4c4; --river: #9dbbdd; flex: 1; min-height: 0; position: relative; overflow: hidden; touch-action: none; cursor: grab; } :global([data-theme='dark']) .map { --sea: #0c1730; --land: #232d47; --coast: #4a6291; --river: #35507f; } .map:active { cursor: grabbing; } .map:focus-visible { outline-offset: -3px; }
  canvas { width: 100%; height: 100%; display: block; } .pl { position: absolute; left: -4px; top: -10px; height: 20px; display: flex; align-items: center; gap: 4px; font-size: 13.5px; white-space: nowrap; } .pl i { width: 8px; height: 8px; border-radius: 50%; background: var(--scarlet); border: 1.500px solid var(--land); } .guess i { background: var(--land); border-color: var(--scarlet); } .pl span { text-shadow: 0 0 3px var(--land), 0 0 3px var(--land), 0 0 3px var(--land); } .pl:hover, .sel { z-index: 3; font-weight: 700; } .sel i { background: var(--blue); width: 12px; height: 12px; margin-left: -2px; }
  .views { position: absolute; top: 10px; left: 10px; right: 10px; } .zoom { position: absolute; right: 12px; bottom: 14px; display: grid; background: var(--page); border-radius: 8px; border: 1px solid var(--line); overflow: hidden; } .zoom button { width: 36px; height: 36px; text-align: center; font-size: 20px; } .zoom button:hover { background: var(--well); }
  .scale { position: absolute; left: 14px; bottom: 14px; border: 1.500px solid var(--ink); border-top: 0; font-size: 12.500px; text-align: center; line-height: 1; padding-bottom: 3px; } .card { display: flex; gap: 14px; align-items: center; justify-content: space-between; padding: 11px 16px; border-top: 1px solid var(--line); }
</style>
