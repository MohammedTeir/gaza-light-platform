import type { Metadata, Viewport } from 'next';
import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import { Newsreader, IBM_Plex_Mono, IBM_Plex_Sans, IBM_Plex_Sans_Arabic, Noto_Naskh_Arabic } from 'next/font/google';
import '../globals.css';
import { dirOf, getDictionary, isLocale, LOCALES } from '@/i18n/config';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter, StatusStrip } from '@/components/Blocks';
import { getStatus } from '@/lib/data';
import { ORG } from '@/lib/org';
import { SITE } from '@/lib/meta';

// Every page reads live D1 data and a per-request CSP nonce, so never prerender.
export const dynamic = 'force-dynamic';

const newsreader = Newsreader({ subsets: ['latin'], variable: '--font-newsreader', display: 'swap', axes: ['opsz'], style: ['normal'] });
const plex = IBM_Plex_Sans({ subsets: ['latin'], weight: ['400', '600'], variable: '--font-plex', display: 'swap' });
const plexMono = IBM_Plex_Mono({ subsets: ['latin'], weight: ['400'], variable: '--font-plex-mono', display: 'swap' });
const plexAr = IBM_Plex_Sans_Arabic({ subsets: ['arabic'], weight: ['400', '600'], variable: '--font-plex-ar', display: 'optional', preload: true });
// 'optional': the preloaded display face is used when it arrives in time and never swaps in later (no layout shift).
const naskh = Noto_Naskh_Arabic({ subsets: ['arabic'], weight: ['500', '600'], variable: '--font-naskh', display: 'optional', preload: true });

type Props = { children: React.ReactNode; params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getDictionary(locale);
  const h = await headers();
  // Unknown paths: middleware rewrites to /[locale]/page-not-found with HTTP 404 and sets this header.
  // Next then skips the page's own metadata, so the layout supplies the 404 title here.
  if (h.get('x-gl-not-found') === '1') {
    return {
      metadataBase: new URL('https://gazalight.org'),
      title: { absolute: `${t.notFound.title} · ${locale === 'ar' ? 'ضوء غزة' : 'Gaza Light'}` },
      robots: { index: false, follow: false },
    };
  }
  // Canonical and hreflang for this exact page (middleware passes the path after the locale).
  const path = (h.get('x-gl-path') ?? '').replace(/[^a-z0-9/-]/gi, '');
  const name = locale === 'ar' ? 'ضوء غزة' : 'Gaza Light';
  return {
    metadataBase: new URL(SITE),
    title: { default: t.meta.title, template: `%s · ${name}` },
    description: t.meta.description,
    alternates: {
      canonical: `/${locale}${path}`,
      languages: { ...Object.fromEntries(LOCALES.map((l) => [l, `/${l}${path}`])), 'x-default': `/en${path}` },
    },
    icons: { icon: [{ url: '/favicon.svg', type: 'image/svg+xml' }] },
    openGraph: {
      title: t.meta.title,
      description: t.meta.description,
      url: `/${locale}${path}`,
      siteName: name,
      locale: locale === 'ar' ? 'ar' : 'en_US',
      type: 'website',
      images: [{ url: '/og.png', width: 1200, height: 630, alt: t.meta.title }],
    },
    twitter: { card: 'summary_large_image', title: t.meta.title, description: t.meta.description, images: ['/og.png'] },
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
        <script type="application/ld+json" nonce={(await headers()).get('x-nonce') ?? undefined} dangerouslySetInnerHTML={{ __html: orgJsonLd(locale) }} />
      </body>
    </html>
  );
}

/** Organization facts as JSON-LD (schema.org NGO). States only verified facts; no tax-exempt claim. */
function orgJsonLd(locale: 'en' | 'ar'): string {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'NGO',
    name: ORG.legalName,
    legalName: ORG.legalName,
    alternateName: 'ضوء غزة',
    url: `${SITE}/${locale}`,
    logo: `${SITE}/favicon.svg`,
    foundingDate: ORG.filedAt,
    identifier: { '@type': 'PropertyValue', propertyID: 'Wyoming Secretary of State ID', value: ORG.wyomingId },
    email: ORG.emails.general,
    telephone: ORG.phone.tel,
    address: { '@type': 'PostalAddress', postOfficeBoxNumber: '67', addressLocality: 'Kinnear', addressRegion: 'WY', postalCode: '82516', addressCountry: 'US' },
  };
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
