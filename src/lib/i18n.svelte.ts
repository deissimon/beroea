import type { Lang } from './bible/books.ts';
export const ui = $state({ lang: (navigator.language.startsWith('de') ? 'de' : 'en') as Lang });
/** Both wordings stand next to each other where they are used, so neither language falls behind. */
export const t = (de: string, en: string) => (ui.lang === 'de' ? de : en);
export const num = (n: number) => n.toLocaleString(ui.lang === 'de' ? 'de-DE' : 'en-US');
