import Link from 'next/link';
import { getDictionary, type Locale } from '@/i18n/config';

/** Localized "page not found" content, rendered on the server inside the site layout. */
export function NotFoundView({ locale }: { locale: Locale }) {
  const t = getDictionary(locale);
  return (
    <div className="wrap page-head">
      <h1>{t.notFound.title}</h1>
      <span className="heading-rule" aria-hidden />
      <p>{t.notFound.body}</p>
      <Link href={`/${locale}`}>{t.notFound.home}</Link>
    </div>
  );
}
