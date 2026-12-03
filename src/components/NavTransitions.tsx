'use client';
/**
 * Page transitions for in-app navigation, using the browser's View Transitions API.
 *
 * Next's <Link> skips its own navigation when the click is already default-prevented, so a
 * capture-phase listener can start the navigation inside document.startViewTransition() and
 * let the browser cross-fade the old page into the new one. The header and status strip have
 * their own view-transition names (globals.css), so they stay put while the content moves.
 *
 * Off under prefers-reduced-motion and where the API is missing (those browsers keep the
 * CSS entrance in template.tsx). Modified clicks, new tabs, downloads, other origins, API and
 * file links, and same-page anchors are left to the browser.
 */
import { useEffect, useRef } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

type Doc = Document & { startViewTransition?: (cb: () => Promise<void>) => { finished: Promise<void> } };

export function NavTransitions() {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const pending = useRef<(() => void) | null>(null);

  // The new route has rendered: let the transition capture the new state.
  useEffect(() => {
    pending.current?.();
    pending.current = null;
  }, [pathname, search]);

  useEffect(() => {
    const doc = document as Doc;
    if (!doc.startViewTransition) return;
    document.documentElement.classList.add('vt');
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');

    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || reduce.matches) return;
      const a = (e.target as Element | null)?.closest?.('a');
      if (!a || !a.href || a.target || a.hasAttribute('download')) return;
      const url = new URL(a.href);
      if (url.origin !== location.origin) return;
      if (url.pathname.startsWith('/api/') || /\.[a-z0-9]+$/i.test(url.pathname)) return;
      if (url.pathname === location.pathname && url.search === location.search) return; // same page (anchors)
      e.preventDefault();
      const href = url.pathname + url.search + url.hash;
      doc.startViewTransition!(
        () =>
          new Promise<void>((resolve) => {
            const done = () => resolve();
            pending.current = done;
            setTimeout(done, 2500); // never hold the old page on screen for long
            router.push(href);
          }),
      );
    };
    document.addEventListener('click', onClick, true);
    return () => {
      document.removeEventListener('click', onClick, true);
      document.documentElement.classList.remove('vt');
    };
  }, [router]);

  return null;
}
