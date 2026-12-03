import en, { type Dictionary } from './dictionaries/en';

/** The site is English only. The locale segment in URLs (/en/…) is kept for stable links. */
export const LOCALES = ['en'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'en';

export const isLocale = (v: string | undefined): v is Locale => !!v && (LOCALES as readonly string[]).includes(v);

export const getDictionary = (_l: Locale): Dictionary => en;

/** Read a content column: pick(row, 'title', locale) → row.titleEn */
export function pick<T extends Record<string, unknown>, K extends string>(row: T, base: K, _l: Locale): string {
  const v = row[`${base}En`];
  return typeof v === 'string' ? v : '';
}
