import type { Metadata, Viewport } from 'next';
import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import { Newsreader, IBM_Plex_Mono, IBM_Plex_Sans, IBM_Plex_Sans_Arabic, Noto_Naskh_Arabic } from 'next/font/google';
import '../globals.css';
import { dirOf, getDictionary, isLocale, LOCALES } from '@/i18n/config';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter, StatusStrip } from '@/components/Blocks';
import { getStatus } from '@/lib/data';

// Every page reads live D1 data and a per-request CSP nonce, so never prerender.
export const dynamic = 'force-dynamic';

const newsreader = Newsreader({ subsets: ['latin'], variable: '--font-newsreader', display: 'swap', axes: ['opsz'], style: ['normal'] });
const plex = IBM_Plex_Sans({ subsets: ['latin'], weight: ['400', '600'], variable: '--font-plex', display: 'swap' });
const plexMono = IBM_Plex_Mono({ subsets: ['latin'], weight: ['400'], variable: '--font-plex-mono', display: 'swap' });
const plexAr = IBM_Plex_Sans_Arabic({ subsets: ['arabic'], weight: ['400', '600'], variable: '--font-plex-ar', display: 'swap' });
const naskh = Noto_Naskh_Arabic({ subsets: ['arabic'], weight: ['500', '600'], variable: '--font-naskh', display: 'swap' });

type Props = { children: React.ReactNode; params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getDictionary(locale);
  // Unknown paths: middleware rewrites to /[locale]/page-not-found with HTTP 404 and sets this header.
  // Next then skips the page's own metadata, so the layout supplies the 404 title here.
  if ((await headers()).get('x-gl-not-found') === '1') {
    return {
      metadataBase: new URL('https://gazalight.org'),
      title: { absolute: `${t.notFound.title} · ${locale === 'ar' ? 'غزة لايت' : 'Gaza Light'}` },
      robots: { index: false, follow: false },
    };
  }
  return {
    metadataBase: new URL('https://gazalight.org'),
    title: { default: t.meta.title, template: `%s · ${locale === 'ar' ? 'غزة لايت' : 'Gaza Light'}` },
    description: t.meta.description,
    alternates: { languages: Object.fromEntries(LOCALES.map((l) => [l, `/${l}`])) },
    openGraph: { title: t.meta.title, description: t.meta.description, locale: locale === 'ar' ? 'ar' : 'en_US', type: 'website' },
    robots: { index: true, follow: true },
  };
}

export const viewport: Viewport = { themeColor: '#1c2620', width: 'device-width', initialScale: 1 };

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDictionary(locale);
  const status = await getStatus();
  const fonts = [newsreader, plex, plexMono, plexAr, naskh].map((f) => f.variable).join(' ');
  return (
    <html lang={locale} dir={dirOf(locale)} className={fonts}>
      <body>
        <a className="skip-link" href="#main">
          {t.a11y.skip}
        </a>
        <StatusStrip status={status} t={t} locale={locale} />
        <SiteHeader locale={locale} t={t} />
        <main id="main" tabIndex={-1}>
          {children}
        </main>
        <SiteFooter t={t} locale={locale} status={status} />
      </body>
    </html>
  );
}
