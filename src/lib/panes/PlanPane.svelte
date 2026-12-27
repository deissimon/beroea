<script lang="ts">
  import { app, type Pane } from '../app.svelte.ts';
  import { t, ui, num } from '../i18n.svelte.ts';
  import { PLANS, planDays, type Plan } from '../bible/plans.ts';
  import Head from '../ui/Head.svelte';
  let { p }: { p: Pane } = $props();
  let sizes = $state.raw<Map<number, number> | null>(null), done = $state.raw<Record<string, Set<number>>>({});
  const plan = $derived(PLANS.find((x) => x.id === p.q));
  async function load() { const d: Record<string, Set<number>> = {}; for (const r of await app.user<{ id: string; day: number }>('SELECT id, day FROM plan')) (d[r.id] ??= new Set()).add(r.day); done = d; }
  $effect(() => { load(); app.q.chapterSizes().then((s) => (sizes = s)); });
  const days = $derived(plan && sizes ? planDays(plan, (c) => sizes!.get(c) ?? 1) : []), mine = $derived(done[p.q] ?? new Set<number>());
  const next = $derived(days.findIndex((d, i) => d.length && !mine.has(i)));
  async function toggle(i: number) { await app.user(mine.has(i) ? 'DELETE FROM plan WHERE id = ? AND day = ?' : 'INSERT INTO plan(id, day) VALUES(?, ?)', p.q, i); await load(); }
  const pct = (x: Plan) => Math.round(((done[x.id]?.size ?? 0) / x.days) * 100);
</script>
<Head {p}>{#if plan}<button class="btn" onclick={() => app.move(p, { q: '' })}>{t('Alle Pläne', 'All plans')}</button>{:else}<h2>{t('Lesepläne', 'Reading plans')}</h2>{/if}</Head>
<div class="scroll">
  {#if !plan}{#each PLANS as x}<button class="row" onclick={() => app.move(p, { q: x.id })}><b>{x[ui.lang]}</b>{#if pct(x)}<span class="soft"> {pct(x)} %</span>{/if}</button>{/each}
  {:else}
    <h2 class="big">{plan[ui.lang]}</h2><progress max={plan.days} value={mine.size}></progress><p class="soft">{num(mine.size)} / {num(plan.days)} {t('Tage gelesen', 'days read')}</p>
    {#if next >= 0}<section class="now"><h3>{t('Als Nächstes: Tag', 'Next: day')} {next + 1}</h3><div class="chips">{#each days[next] as r}<a class="chip" data-r="{r.start}-{r.end}" data-quiet>{app.ref(r.start, r.end, true)}</a>{/each}</div><button class="btn main" onclick={() => toggle(next)}>{t('Als gelesen abhaken', 'Mark as read')}</button></section>{:else if days.length}<p class="sect">{t('Geschafft. Du hast den ganzen Plan gelesen.', 'Done. You have read the whole plan.')}</p>{/if}
    <section class="sect">{#each days as d, i}<div class="day" class:is={mine.has(i)}><label><input type="checkbox" checked={mine.has(i)} onchange={() => toggle(i)} /> {t('Tag', 'Day')} {i + 1}</label><span>{#each d as r, k}{k ? ', ' : ''}<a data-r="{r.start}-{r.end}" data-quiet>{app.ref(r.start, r.end)}</a>{/each}</span></div>{/each}</section>
  {/if}
</div>
<style> h2 { font: 700 19px var(--serif); padding: 0 6px; } .big { font-size: 26px; padding: 0; margin-bottom: 8px; } progress { width: 100%; accent-color: var(--blue); } .now { margin-top: 18px; padding: 14px 16px 16px; background: var(--well); border-radius: 9px; } .now h3 { font-size: 16px; margin-bottom: 8px; } .now .btn { margin-top: 12px; } .day { display: grid; grid-template-columns: 110px 1fr; padding: 4px 0; content-visibility: auto; contain-intrinsic-size: auto 30px; } .is span { opacity: .55; } </style>
