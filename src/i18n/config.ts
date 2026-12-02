import en, { type Dictionary } from './dictionaries/en';
import ar from './dictionaries/ar';

export const LOCALES = ['en', 'ar'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'en';

export const isLocale = (v: string | undefined): v is Locale => !!v && (LOCALES as readonly string[]).includes(v);
export const dirOf = (l: Locale) => (l === 'ar' ? 'rtl' : 'ltr');
export const otherLocale = (l: Locale): Locale => (l === 'ar' ? 'en' : 'ar');

const DICTS: Record<Locale, Dictionary> = { en, ar };
export const getDictionary = (l: Locale): Dictionary => DICTS[l];

/** Pick the bilingual column for a locale: pick(row, 'title', 'ar') → row.titleAr */
export function pick<T extends Record<string, unknown>, K extends string>(row: T, base: K, l: Locale): string {
  const v = row[`${base}${l === 'ar' ? 'Ar' : 'En'}`];
  return typeof v === 'string' ? v : '';
}

/** Accept-Language negotiation (q-values honoured). */
export function negotiate(header: string | null): Locale {
  if (!header) return DEFAULT_LOCALE;
  const ranked = header
    .split(',')
    .map((p) => {
      const [tag, q] = p.trim().split(';q=');
      return { tag: (tag ?? '').toLowerCase().split('-')[0], q: q ? Number(q) : 1 };
    })
    .sort((a, b) => b.q - a.q);
  return (ranked.find((r) => isLocale(r.tag))?.tag as Locale) ?? DEFAULT_LOCALE;
}
