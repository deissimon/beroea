import { findRefs } from '../bible/refs.ts';
import { fold } from '../bible/fold.ts';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** Plain text → safe HTML with every Bible reference as a link. */
export function linkRefs(text: string, terms: string[] = []): string {
  let out = '', at = 0;
  const plain = (s: string) => (terms.length ? markTerms(s, terms) : esc(s));
  for (const r of findRefs(text)) { out += plain(text.slice(at, r.index)) + `<a data-r="${r.start}-${r.end}">${esc(text.substr(r.index, r.length))}</a>`; at = r.index + r.length; }
  return out + plain(text.slice(at));
}
export function markTerms(s: string, terms: string[]): string {
  const ws = new Set(terms.flatMap((t) => t.split(' ')));
  return s.replace(/[\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+/gu, (w) => (ws.has(fold(w)) ? `<mark>${esc(w)}</mark>` : esc(w)));
}
export const paragraphs = (text: string, terms: string[] = []) => text.split('\n').filter((p) => p.trim()).map((p) => `<p>${linkRefs(p, terms)}</p>`).join('');
/** The little Markdown that notes use: headings, lists, quotes, bold, italic. References become links. */
export function markdown(src: string): string {
  let html = '', list = '';
  const inline = (s: string) => linkRefs(s).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<i>$2</i>');
  const close = () => { if (list) { html += `</${list}>`; list = ''; } };
  for (const l of src.split('\n')) {
    const m = l.match(/^(#{1,3}\s+|[-*]\s+|\d+\.\s+|>\s?)?(.*)$/)!; const k = m[1]?.trim() ?? '';
    const want = /^[-*]$/.test(k) ? 'ul' : /^\d/.test(k) ? 'ol' : '';
    if (want !== list) { close(); if (want) { html += `<${want}>`; list = want; } }
    if (want) html += `<li>${inline(m[2])}</li>`;
    else if (k.startsWith('#')) html += `<h${k.length + 1}>${inline(m[2])}</h${k.length + 1}>`;
    else if (k === '>') html += `<blockquote>${inline(m[2])}</blockquote>`;
    else if (m[2].trim()) html += `<p>${inline(m[2])}</p>`;
  }
  close(); return html;
}
