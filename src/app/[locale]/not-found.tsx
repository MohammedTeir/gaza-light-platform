import Link from 'next/link';
import { headers } from 'next/headers';
import { getDictionary, isLocale } from '@/i18n/config';

export default async function NotFound() {
  const h = (await headers()).get('x-locale') ?? undefined;
  const locale = isLocale(h) ? h : 'en';
  const t = getDictionary(locale);
  return (
    <div className="wrap page-head">
      <h1>{t.notFound.title}</h1>
      <p>{t.notFound.body}</p>
      <Link href={`/${locale}`}>{t.notFound.home}</Link>
    </div>
  );
}
