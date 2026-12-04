import type { Metadata, Viewport } from 'next';
import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import localFont from 'next/font/local';
import '../globals.css';
import { getDictionary, isLocale } from '@/i18n/config';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter, StatusStrip } from '@/components/Blocks';
import { NavTransitions } from '@/components/NavTransitions';
import { Suspense } from 'react';
import { getStatus } from '@/lib/data';
import { ORG } from '@/lib/org';
import { SITE } from '@/lib/meta';
import type { PublicStatus } from '@/server/services/status';

// Every page reads live D1 data and a per-request CSP nonce, so never prerender.
export const dynamic = 'force-dynamic';

// Self-hosted (src/fonts, SIL OFL 1.1, from Fontsource) so builds never depend on Google Fonts.
const newsreader = localFont({ src: '../../fonts/newsreader-latin-opsz.woff2', weight: '200 800', style: 'normal', variable: '--font-newsreader', display: 'swap', fallback: ['Iowan Old Style', 'Georgia', 'serif'] });
const plex = localFont({
  src: [
    { path: '../../fonts/ibm-plex-sans-latin-400-normal.woff2', weight: '400', style: 'normal' },
    { path: '../../fonts/ibm-plex-sans-latin-600-normal.woff2', weight: '600', style: 'normal' },
  ],
  variable: '--font-plex',
  display: 'swap',
  fallback: ['system-ui', 'sans-serif'],
});
const plexMono = localFont({ src: '../../fonts/ibm-plex-mono-latin-400-normal.woff2', weight: '400', style: 'normal', variable: '--font-plex-mono', display: 'swap', fallback: ['ui-monospace', 'monospace'] });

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
      title: { absolute: `${t.notFound.title} · Gaza Light` },
      robots: { index: false, follow: false },
    };
  }
  // Canonical URL for this exact page (middleware passes the path after the locale).
  const path = (h.get('x-gl-path') ?? '').replace(/[^a-z0-9/-]/gi, '');
  const name = 'Gaza Light';
  return {
    metadataBase: new URL(SITE),
    title: { default: t.meta.title, template: `%s · ${name}` },
    description: t.meta.description,
    alternates: { canonical: `/${locale}${path}` },
    icons: {
      icon: [
        { url: '/favicon.svg', type: 'image/svg+xml' },
        { url: '/favicon.ico', sizes: '32x32' },
      ],
      apple: '/apple-touch-icon.png',
    },
    manifest: '/manifest.webmanifest',
    openGraph: {
      title: t.meta.title,
      description: t.meta.description,
      url: `/${locale}${path}`,
      siteName: name,
      locale: 'en_US',
      type: 'website',
      images: [{ url: '/og.png', width: 1200, height: 630, alt: t.meta.title }],
    },
    twitter: { card: 'summary_large_image', title: t.meta.title, description: t.meta.description, images: ['/og.png'] },
    robots: { index: true, follow: true },
  };
}

export const viewport: Viewport = { themeColor: '#0b1c2d', width: 'device-width', initialScale: 1 };

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDictionary(locale);
  const status = await getStatus();
  const fonts = [newsreader, plex, plexMono].map((f) => f.variable).join(' ');
  return (
    <html lang={locale} dir="ltr" className={fonts}>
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
        <Suspense fallback={null}>
          <NavTransitions />
        </Suspense>
        <script type="application/ld+json" nonce={(await headers()).get('x-nonce') ?? undefined} dangerouslySetInnerHTML={{ __html: orgJsonLd(locale, status) }} />
      </body>
    </html>
  );
}

/** Organization facts as JSON-LD (schema.org NGO). States only verified facts; no tax-exempt claim. */
function orgJsonLd(locale: string, status: PublicStatus): string {
  const sameAs = status.social.map((s) => s.url);
  const data = {
    '@context': 'https://schema.org',
    '@type': 'NGO',
    name: ORG.legalName,
    legalName: ORG.legalName,
    url: `${SITE}/${locale}`,
    logo: `${SITE}/brand/logo-horizontal-1600.png`,
    foundingDate: ORG.filedAt,
    identifier: { '@type': 'PropertyValue', propertyID: 'Wyoming Secretary of State ID', value: ORG.wyomingId },
    email: status.contact.emailGeneral,
    telephone: status.contact.phoneTel,
    ...(sameAs.length ? { sameAs } : {}),
    address: status.contact.mailingAddress,
  };
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
