'use client';
/**
 * Re-mounts on every in-app navigation. The new page's content rises in while the
 * header and status strip (in the layout) stay put. Skipped on the first page load,
 * so it never delays the first paint; CSS-only and off under prefers-reduced-motion.
 */
import { useEffect } from 'react';

let navigated = false;

export default function Template({ children }: { children: React.ReactNode }) {
  const animate = navigated;
  useEffect(() => {
    navigated = true;
  }, []);
  return <div className={animate ? 'page-enter' : undefined}>{children}</div>;
}
