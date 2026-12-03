import type { Locale } from '@/i18n/config';

const tag = (_l: Locale) => 'en-US';

export function formatDate(iso: string | null | undefined, l: Locale): string {
  if (!iso) return '—';
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso);
  return new Intl.DateTimeFormat(tag(l), { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(d);
}

export function formatMoney(cents: number, l: Locale, currency = 'USD'): string {
  return new Intl.NumberFormat(tag(l), { style: 'currency', currency, maximumFractionDigits: cents % 100 === 0 ? 0 : 2 }).format(cents / 100);
}

export function formatNumber(n: number, l: Locale): string {
  return new Intl.NumberFormat(tag(l)).format(n);
}
