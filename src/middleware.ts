/**
 * Edge middleware:
 *  - locale routing: "/" and unprefixed paths → /{en|ar}/… by cookie, then Accept-Language
 *  - per-request CSP nonce (Next applies it to its own inline scripts)
 *  - baseline security headers for every HTML response
 */
import { NextResponse, type NextRequest } from 'next/server';
import { DEFAULT_LOCALE, isLocale, negotiate } from '@/i18n/config';

/** Every public route below /{locale}. Keep in sync with src/app/[locale]. */
const SLUG = '[a-z0-9]+(?:-[a-z0-9]+)*';
const KNOWN_ROUTES = [
  /^$/,
  /^pillars$/,
  new RegExp(`^pillars/${SLUG}$`),
  /^projects$/,
  new RegExp(`^projects/${SLUG}$`),
  /^updates$/,
  /^reports$/,
  /^verification$/,
  /^donate$/,
  /^donate\/thank-you$/,
  /^contact$/,
  /^privacy$/,
  /^waitlist\/unsubscribe$/,
  /^admin$/,
  /^page-not-found$/,
];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const first = pathname.split('/')[1];

  if (!isLocale(first)) {
    const cookie = req.cookies.get('gl_locale')?.value;
    const locale = isLocale(cookie) ? cookie : negotiate(req.headers.get('accept-language')) ?? DEFAULT_LOCALE;
    const url = req.nextUrl.clone();
    url.pathname = `/${locale}${pathname === '/' ? '' : pathname}`;
    return NextResponse.redirect(url, 307);
  }

  // Unknown paths → real localized 404 page (server-rendered, HTTP 404).
  const rest = pathname.split('/').slice(2).join('/').replace(/\/$/, '');
  const unknown = !KNOWN_ROUTES.some((re) => re.test(rest));

  const nonce = btoa(crypto.randomUUID());
  const dev = process.env.NODE_ENV === 'development';
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' https://challenges.cloudflare.com${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self'${dev ? ' ws:' : ''}`,
    'frame-src https://challenges.cloudflare.com',
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    ...(dev ? [] : ['upgrade-insecure-requests']),
  ].join('; ');

  const requestHeaders = new Headers(req.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('content-security-policy', csp);
  requestHeaders.set('x-locale', first);

  if (unknown) {
    // Rewrites can't carry a status under @cloudflare/next-on-pages, so render the localized
    // 404 page with a sub-request and return it with HTTP 404 (only costs a request on misses).
    const page = await fetch(new URL(`/${first}/page-not-found`, req.url), { headers: { 'accept-language': req.headers.get('accept-language') ?? '', accept: 'text/html' } });
    const headers = new Headers(page.headers);
    headers.delete('content-encoding');
    headers.delete('content-length');
    return new NextResponse(await page.arrayBuffer(), { status: 404, headers });
  }

  const res = NextResponse.next({ request: { headers: requestHeaders } });
  res.headers.set('Content-Security-Policy', csp);
  res.headers.set('X-Content-Type-Options', 'nosniff');
  res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(self)');
  res.headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  res.headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  return res;
}

export const config = {
  // Skip API, Next internals and files with an extension (favicon, robots, fonts…)
  matcher: ['/((?!api/|_next/|.*\\.[\\w]+$).*)'],
};
