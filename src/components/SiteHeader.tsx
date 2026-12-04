'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { Dictionary } from '@/i18n/dictionaries/en';
import type { Locale } from '@/i18n/config';

export function SiteHeader({ locale, t }: { locale: Locale; t: Dictionary }) {
  const pathname = usePathname() ?? `/${locale}`;
  const [open, setOpen] = useState(false);
  const bar = useRef<HTMLDivElement>(null);

  // Scroll progress hairline (react-bits-style indicator, rAF-throttled, no deps).
  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const max = document.documentElement.scrollHeight - innerHeight;
        bar.current?.style.setProperty('--progress', String(max > 0 ? Math.min(1, scrollY / max) : 0));
      });
    };
    addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => removeEventListener('scroll', onScroll);
  }, []);
  useEffect(() => setOpen(false), [pathname]);

  const links: [string, string][] = [
    ['pillars', t.nav.pillars],
    ['projects', t.nav.projects],
    ['updates', t.nav.updates],
    ['reports', t.nav.reports],
    ['verification', t.nav.verification],
    ['donate', t.nav.donate],
    ['contact', t.nav.contact],
  ];

  return (
    <header className="site-header">
      <div className="wrap bar">
        <Link href={`/${locale}`} prefetch={false} onClick={() => setOpen(false)} className="brand" aria-label={`Gaza Light — ${t.nav.home}`}>
          {/* Fixed size (1077:512) so the header never shifts while the logo loads. */}
          <img className="brand-logo" src="/brand/logo-horizontal.svg" alt="" width={101} height={48} />
        </Link>
        <button type="button" className="btn btn-secondary nav-toggle" aria-expanded={open} aria-controls="site-nav" onClick={() => setOpen((o) => !o)}>
          {open ? t.a11y.close : t.a11y.menu}
        </button>
        <nav id="site-nav" className="site-nav" data-open={open} aria-label={t.a11y.menu}>
          <ul className="nav-list">
            {links.map(([slug, label]) => {
              const href = `/${locale}/${slug}`;
              const current = pathname === href || pathname.startsWith(`${href}/`);
              return (
                <li key={slug}>
                  {/* Close the menu on tap (not after the new page arrives); no prefetch, so opening the
                      menu does not fetch all seven pages on a phone connection. */}
                  <Link href={href} prefetch={false} onClick={() => setOpen(false)} aria-current={current ? 'page' : undefined}>
                    {label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
      <div ref={bar} className="scroll-progress" aria-hidden />
    </header>
  );
}
