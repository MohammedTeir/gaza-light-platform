'use client';
/**
 * Instant feedback for in-app navigation: a gold line runs along the top of the screen from the
 * moment a link is tapped until the new page has rendered. Navigation itself is left to Next's
 * <Link> (nothing is held or frozen); the new page then rises in (template.tsx).
 *
 * This replaced a View Transitions version that kept the old page frozen on screen until the
 * server answered: on phones that read as a hang (seconds with no response, menu still open).
 *
 * Modified clicks, new tabs, downloads, other origins, API and file links, and same-page
 * anchors are ignored. Under reduced motion the line appears without moving.
 */
import { useEffect, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

export function NavProgress() {
  const pathname = usePathname();
  const search = useSearchParams();
  const [active, setActive] = useState(false);

  // The new route has rendered.
  useEffect(() => setActive(false), [pathname, search]);

  useEffect(() => {
    if (!active) return;
    const t = setTimeout(() => setActive(false), 15000); // never leave it running
    return () => clearTimeout(t);
  }, [active]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      // Capture phase: Next's <Link> calls preventDefault() on the same click, so a bubbling listener
      // would see every in-app link as already handled.
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a');
      if (!a || !a.href || a.target || a.hasAttribute('download')) return;
      const url = new URL(a.href);
      if (url.origin !== location.origin) return;
      if (url.pathname.startsWith('/api/') || /\.[a-z0-9]+$/i.test(url.pathname)) return;
      if (url.pathname === location.pathname && url.search === location.search) return; // same page (anchors)
      setActive(true);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);

  return <div className="nav-progress" data-active={active} aria-hidden />;
}
