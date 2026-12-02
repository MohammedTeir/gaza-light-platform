import type { Metadata } from 'next';
import { resolveLocale, type LocaleParams } from '@/i18n/page';
import { NotFoundView } from '@/components/NotFoundView';

/**
 * Target of the middleware's 404 rewrite for unknown paths. Rendered as a normal
 * page, so the server HTML carries lang/dir, landmarks and the localized text
 * (Next's notFound() falls back to an empty shell before hydration). The
 * middleware sets the HTTP 404 status. With that status Next skips this page's
 * generateMetadata, so the locale layout supplies the 404 title (x-gl-not-found).
 */
export async function generateMetadata({ params }: LocaleParams): Promise<Metadata> {
  const { t } = await resolveLocale(params);
  return { title: t.notFound.title, robots: { index: false, follow: false } };
}

export default async function PageNotFound({ params }: LocaleParams) {
  const { locale } = await resolveLocale(params);
  return <NotFoundView locale={locale} />;
}
