// Cuts the biblical world (Rome to Persia) out of Natural Earth (public domain) for the map.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const R = join(import.meta.dirname, '..'), g = (f) => JSON.parse(readFileSync(join(R, 'data/raw/ne', f + '.geojson'))).features;
const [W, S, E, N] = [5, 10, 62, 48];
const inside = (p) => p[0] >= W && p[0] <= E && p[1] >= S && p[1] <= N;
const round = (l) => { const o = []; let q = ''; for (const [x, y] of l) { const p = [+x.toFixed(3), +y.toFixed(3)], k = p.join(); if (k !== q) o.push(p); q = k; } return o; };
/** Sutherland–Hodgman: cuts a ring at the frame. */
function clip(ring) {
  let r = ring;
  for (const [ax, lim, keepLess] of [[0, W, false], [0, E, true], [1, S, false], [1, N, true]]) {
    const ok = (p) => (keepLess ? p[ax] <= lim : p[ax] >= lim), out = [];
    for (let i = 0; i < r.length; i++) {
      const a = r[(i + r.length - 1) % r.length], b = r[i];
      if (ok(a) !== ok(b)) { const t = (lim - a[ax]) / (b[ax] - a[ax]); out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]); }
      if (ok(b)) out.push(b);
    }
    r = out; if (!r.length) return [];
  }
  return round(r);
}
const polys = (fs) => fs.flatMap((f) => (f.geometry?.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry?.coordinates ?? [])).flatMap((p) => p.map(clip)).filter((r) => r.length > 3);
const lines = g('ne_10m_rivers_lake_centerlines').filter((f) => f.geometry).flatMap((f) => (f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates).map((l) => ({ k: f.properties.scalerank, l: round(l.filter(inside)) }))).filter((x) => x.l.length > 1);
const out = { land: polys(g('ne_10m_land')), lakes: polys(g('ne_10m_lakes')), rivers: lines };
writeFileSync(join(R, 'src/lib/map.json'), JSON.stringify(out));
console.log(Object.entries(out).map(([k, v]) => `${k} ${v.length}`).join(', '), (JSON.stringify(out).length / 1e6).toFixed(2) + ' MB');
