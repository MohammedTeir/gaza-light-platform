'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { Dictionary } from '@/i18n/dictionaries/en';
import { otherLocale, type Locale } from '@/i18n/config';
import { BrandMark } from './Icons';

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
  const alt = otherLocale(locale);
  const altPath = pathname.replace(/^\/(en|ar)(?=\/|$)/, `/${alt}`);

  return (
    <header className="site-header">
      <div className="wrap bar">
        <Link href={`/${locale}`} className="brand" aria-label={`Gaza Light — ${t.nav.home}`}>
          <BrandMark className="brand-mark" />
          <span>{locale === 'ar' ? 'غزة لايت' : 'Gaza Light'}</span>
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
                  <Link href={href} aria-current={current ? 'page' : undefined}>
                    {label}
                  </Link>
                </li>
              );
            })}
            <li>
              <a
                className="lang-switch"
                href={altPath}
                hrefLang={alt}
                lang={alt}
                onClick={() => {
                  document.cookie = `gl_locale=${alt}; path=/; max-age=31536000; samesite=lax`;
                }}
              >
                {t.nav.switchTo}
              </a>
            </li>
          </ul>
        </nav>
      </div>
      <div ref={bar} className="scroll-progress" aria-hidden />
    </header>
  );
}
