/** One spelling for index and query: no accents, vowel points or cantillation, ß = ss, final sigma = sigma. */
export function fold(s: string): string {
  return s.normalize('NFD').replace(/\u05BE/g, ' ').replace(/[\p{M}\u05C0\u05C3\u05C6]/gu, '').replace(/ß/g, 'ss').toLowerCase().replace(/ς/g, 'σ');
}
/** Strong's numbers as integers: Greek stays, Hebrew is offset. */
export const HEB = 100_000;
export const strongToInt = (s: string) => { const m = s.match(/^([GH])0*(\d+)/i); return m ? +m[2] + (m[1].toUpperCase() === 'H' ? HEB : 0) : 0; };
export const intToStrong = (n: number) => (n >= HEB ? `H${n - HEB}` : `G${n}`);
