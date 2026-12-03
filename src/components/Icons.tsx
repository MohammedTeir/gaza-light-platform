/** Custom line icons (1.5px stroke, round joins). Decorative: aria-hidden by default. */
import type { SVGProps } from 'react';

type P = SVGProps<SVGSVGElement> & { title?: string };
const base = (p: P) => ({
  viewBox: '0 0 48 48',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.5,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': p.title ? undefined : true,
  role: p.title ? 'img' : undefined,
  ...p,
});

export function BrandMark(p: P) {
  // A horizon line with the first arc of the sun breaking it.
  return (
    <svg {...base(p)} strokeWidth={2.25}>
      {p.title && <title>{p.title}</title>}
      <path d="M4 32h40" />
      <path d="M13 32a11 11 0 0 1 22 0" />
      <path className="brand-rays" d="M24 9v5M10.6 14.6l3.5 3.5M37.4 14.6l-3.5 3.5" />
      <path d="M10 39h28" opacity=".55" />
    </svg>
  );
}

const PATHS: Record<string, React.ReactNode> = {
  // Orphan sponsorship: a larger hand sheltering a small figure.
  child: (
    <>
      <circle cx="27" cy="15" r="4" />
      <path d="M21 34v-6a6 6 0 0 1 12 0v6" />
      <path d="M8 30c4 0 6 2 8 5l3 5h18a4 4 0 0 0 4-4" />
      <path d="M8 26v16" />
    </>
  ),
  water: (
    <>
      <path d="M24 6c6 9 11 15 11 22a11 11 0 0 1-22 0c0-7 5-13 11-22Z" />
      <path d="M18 30a6 6 0 0 0 6 6" />
    </>
  ),
  food: (
    <>
      <path d="M8 24h32a16 16 0 0 1-32 0Z" />
      <path d="M17 17c0-3 3-3 3-6M24 17c0-3 3-3 3-6M31 17c0-3 3-3 3-6" />
    </>
  ),
  medical: (
    <>
      <rect x="8" y="14" width="32" height="24" rx="3" />
      <path d="M18 14v-4h12v4M24 20v12M18 26h12" />
    </>
  ),
  shelter: (
    <>
      <path d="M6 40 24 10l18 30Z" />
      <path d="M24 10v30M19 40l5-9 5 9" />
      <path d="M38 8v4M40 10h-4" opacity=".7" />
    </>
  ),
  education: (
    <>
      <path d="M24 14c-5-3-11-3-16-1v24c5-2 11-2 16 1 5-3 11-3 16-1V13c-5-2-11-2-16 1Z" />
      <path d="M24 14v24" />
    </>
  ),
};

export function PillarIcon({ name, ...p }: P & { name: string }) {
  return <svg {...base(p)}>{PATHS[name] ?? PATHS.child}</svg>;
}

export function Arrow(p: P) {
  return (
    <svg {...base(p)} viewBox="0 0 24 24" width={18} height={18} className={`icon-dir ${p.className ?? ''}`}>
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}
