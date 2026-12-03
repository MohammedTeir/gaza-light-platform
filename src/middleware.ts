/**
 * Edge middleware:
 *  - routing: "/" and unprefixed paths → /en/…; the retired /ar/… URLs → /en/… (301)
 *  - per-request CSP nonce (Next applies it to its own inline scripts)
 *  - baseline security headers for every HTML response
 */
import { NextResponse, type NextRequest } from 'next/server';
import { DEFAULT_LOCALE, isLocale } from '@/i18n/config';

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

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const first = pathname.split('/')[1];

  // The Arabic edition was retired: send its old links to the same English page.
  if (first === 'ar') {
    const url = req.nextUrl.clone();
    url.pathname = `/${DEFAULT_LOCALE}${pathname.slice(3)}`;
    return NextResponse.redirect(url, 301);
  }
  if (!isLocale(first)) {
    const url = req.nextUrl.clone();
    url.pathname = `/${DEFAULT_LOCALE}${pathname === '/' ? '' : pathname}`;
    return NextResponse.redirect(url, 307);
  }

  // Unknown paths → real 404 page (server-rendered, HTTP 404).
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
  requestHeaders.delete('x-gl-not-found'); // only middleware may set it
  requestHeaders.set('x-gl-path', rest ? `/${rest}` : ''); // path after the locale (canonical URL)

  const securityHeaders = (res: NextResponse) => {
    res.headers.set('Content-Security-Policy', csp);
    res.headers.set('X-Content-Type-Options', 'nosniff');
    res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(self)');
    res.headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
    res.headers.set('Cross-Origin-Opener-Policy', 'same-origin');
    return res;
  };

  if (unknown) {
    // Render the server-side 404 page in place and keep HTTP 404. OpenNext honors the
    // rewrite status, so no sub-request (a Worker may not fetch its own hostname) is needed.
    const target = new URL(`/${first}/page-not-found`, req.url);
    requestHeaders.set('x-gl-not-found', '1');
    return securityHeaders(NextResponse.rewrite(target, { status: 404, request: { headers: requestHeaders } }));
  }

  return securityHeaders(NextResponse.next({ request: { headers: requestHeaders } }));
}

export const config = {
  // Skip API, Next internals and files with an extension (favicon, robots, fonts…)
  matcher: ['/((?!api/|_next/|.*\\.[\\w]+$).*)'],
};
