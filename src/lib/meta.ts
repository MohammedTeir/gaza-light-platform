/** Shared metadata helpers. */
export const SITE = 'https://gazalight.org';

/** Meta descriptions stay within 160 characters, cut at a word boundary. */
export function clip(s: string, max = 160): string {
  const t = s.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 30)).replace(/[\s,.;:،؛]+$/, '')}…`;
}
