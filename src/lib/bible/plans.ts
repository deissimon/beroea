import { BOOKS, vid } from './books.ts';
import type { Range } from './refs.ts';
export interface Plan { id: string; de: string; en: string; days: number; tracks: [number, number][] }
/** Each track runs through its books side by side with the others, so a day can hold a bit of each. */
export const PLANS: Plan[] = [
  { id: 'year', de: 'Die Bibel in einem Jahr', en: 'The Bible in a year', days: 365, tracks: [[1, 17], [18, 39], [40, 66]] },
  { id: 'canon', de: 'Die Bibel von vorn bis hinten', en: 'The Bible cover to cover', days: 365, tracks: [[1, 66]] },
  { id: 'nt90', de: 'Das Neue Testament in 90 Tagen', en: 'The New Testament in 90 days', days: 90, tracks: [[40, 66]] },
  { id: 'gospels', de: 'Die Evangelien in 30 Tagen', en: 'The Gospels in 30 days', days: 30, tracks: [[40, 43]] },
  { id: 'psalms', de: 'Psalmen und Sprüche in 60 Tagen', en: 'Psalms and Proverbs in 60 days', days: 60, tracks: [[19, 19], [20, 20]] },
  { id: 'paul', de: 'Die Paulusbriefe in 30 Tagen', en: 'The letters of Paul in 30 days', days: 30, tracks: [[45, 57]] },
];
/** Whole chapters, spread so that every day is about equally long. */
export function planDays(p: Plan, size: (chapter: number) => number): Range[][] {
  const out: Range[][] = Array.from({ length: p.days }, () => []);
  for (const [a, z] of p.tracks) {
    const ch = BOOKS.slice(a - 1, z).flatMap((b) => Array.from({ length: b.ch }, (_, i) => vid(b.n, i + 1, 0)));
    const total = ch.reduce((s, c) => s + size(c), 0); let sum = 0;
    for (const c of ch) {
      const day = Math.min(p.days - 1, Math.floor(((sum + size(c) / 2) / total) * p.days)); sum += size(c);
      const last = out[day].at(-1);
      if (last && Math.floor(last.start / 1e6) === Math.floor(c / 1e6) && last.end + 1 === c) last.end = c + 999; else out[day].push({ start: c, end: c + 999 });
    }
  }
  return out;
}
