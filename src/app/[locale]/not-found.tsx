'use client';
/** Fallback boundary for notFound() calls (unknown paths are handled by middleware → /page-not-found). */
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { getDictionary, isLocale } from '@/i18n/config';

export default function NotFound() {
  const p = useParams<{ locale?: string }>();
  const locale = isLocale(p?.locale) ? p.locale : 'en';
  const t = getDictionary(locale);
  return (
    <div className="wrap page-head">
      <h1>{t.notFound.title}</h1>
      <p>{t.notFound.body}</p>
      <Link href={`/${locale}`}>{t.notFound.home}</Link>
    </div>
  );
}
