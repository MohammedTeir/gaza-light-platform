/** Line icons (round joins). Decorative: aria-hidden by default. */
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

/*
 * Pillar icons, redrawn as strokes from the Gaza Light brand set (2026-12-03).
 * Lines use --icon-ink (navy), accents --icon-accent (teal) and --icon-gold;
 * .on-ink sections switch these to light tones, so every icon reads on both grounds.
 * Keys match the pillar `icon` values stored in D1.
 */
const A = { stroke: 'var(--icon-accent)' };
const G = { stroke: 'var(--icon-gold)' };
const INK = { stroke: 'var(--icon-ink)' };
const mirror = 'matrix(-1 0 0 1 48 0)';
const hand = (
  <>
    <path d="M17.5 40.5c-.8-2.4-3.2-4-6.2-5.6-3-1.6-4.6-3.6-6-7L3.8 24a1.8 1.8 0 0 1 3.2-1.6l3.4 5.6" />
    <path d="M10.2 27.6a1.8 1.8 0 0 1 2.7-2.2c2 1.6 3.5 2.8 5.3 3.5 1.7.7 2.8 2.4 2.8 4.4v6.6" />
    <path d="M15.2 31.6c-1.6-.9-3-1.9-4.3-3" />
  </>
);
const PATHS: Record<string, React.ReactNode> = {
  // Orphan sponsorship & child well-being: open hands holding a heart (brand "relief").
  child: (
    <>
      <path {...A} d="M24 22.5 18.6 17.4a3.6 3.6 0 0 1 5.4-4.7 3.6 3.6 0 0 1 5.4 4.7Z" />
      <g {...INK}>{hand}</g>
      <g {...INK} transform={mirror}>{hand}</g>
    </>
  ),
  water: (
    <>
      <path {...A} d="M24 5c6.4 8.8 12.6 16 12.6 24.4a12.6 12.6 0 0 1-25.2 0C11.4 21 17.6 13.8 24 5Z" />
      <path {...INK} d="M24 5c-6.4 8.8-12.6 16-12.6 24.4" />
      <path {...A} d="M31 29.6a7 7 0 0 1-6.6 6.8" />
    </>
  ),
  food: (
    <>
      <path {...INK} d="M8.5 24h31a15.5 15.5 0 0 1-10 13.5V40H18.5v-2.5A15.5 15.5 0 0 1 8.5 24Z" />
      <path {...A} d="M18 19c-1.7-2-1.7-3.6 0-5.6s1.7-3.6 0-5.6M24 19c-2-2.4-2-4.4 0-6.8s2-4.4 0-6.8M30 19c-1.7-2-1.7-3.6 0-5.6s1.7-3.6 0-5.6" />
    </>
  ),
  // Medical relief: a heart with a cross (brand "health").
  medical: (
    <>
      <path {...INK} d="M24 41.5 9.3 28C4.2 23.2 4.4 14.6 10.4 11c4.8-2.8 10.3-1.3 13.6 3 3.3-4.3 8.8-5.8 13.6-3 6 3.6 6.2 12.2 1.1 17Z" />
      <path {...A} d="M21 17h6v6h6v6h-6v6h-6v-6h-6v-6h6Z" />
      <path {...G} d="M34.5 13a7 7 0 0 1 4.8 6.4" />
    </>
  ),
  shelter: (
    <>
      <path {...A} d="M6 23.5 24 8.5M10.5 20v20H18V30.5h6" />
      <path {...INK} d="M24 8.5l18 15M24 30.5h6V40h7.5V20" />
    </>
  ),
  education: (
    <>
      <path {...INK} d="M24 13.5c-4.2-3-10.6-3.6-15.5-2.2V35c4.9-1.4 11.3-.8 15.5 2.2 4.2-3 10.6-3.6 15.5-2.2V11.3c-4.9-1.4-11.3-.8-15.5 2.2ZM24 13.5v23.7" />
      <path {...INK} d="M8.5 14.5H6.2v24.3H20l4 2 4-2h13.8V14.5h-2.3" />
      <path {...A} d="M12 19.5c2.5-1 5-1 7.5.4M12 24.5c2.5-1 5-1 7.5.4M12 29.5c2.5-1 5-1 7.5.4M28.5 19.9c2.5-1.4 5-1.4 7.5-.4M28.5 24.9c2.5-1.4 5-1.4 7.5-.4M28.5 29.9c2.5-1.4 5-1.4 7.5-.4" />
    </>
  ),
  // Not a pillar: the brand "hope" sprout, used where a page is still waiting for content.
  hope: (
    <>
      <circle {...G} cx="24" cy="15.5" r="5.5" />
      <path {...INK} d="M24 3.5V6.5M15.6 7.2l2.1 2.1M32.4 7.2l-2.1 2.1M11.6 15.5h3M33.4 15.5h3" />
      <path {...A} d="M24 24v15M23.4 35.6C22 30.4 17 28 10.8 28.4c.5 4.9 4.5 7.8 12.6 7.2ZM24.6 35.6C26 30.4 31 28 37.2 28.4c-.5 4.9-4.5 7.8-12.6 7.2ZM14.6 30.6c3.4 1.4 6.2 3.2 8.6 5M33.4 30.6c-3.4 1.4-6.2 3.2-8.6 5" />
      <path {...INK} d="M13 42.5c7.3-2.8 14.7-2.8 22 0" />
    </>
  ),
};

export function PillarIcon({ name, ...p }: P & { name: string }) {
  return (
    <svg {...base(p)} strokeWidth={2.25} stroke="var(--icon-ink)">
      {PATHS[name] ?? PATHS.child}
    </svg>
  );
}

/** The brand "hope" sprout, for pages that are still waiting for content. */
export function HopeIcon(p: P) {
  return <PillarIcon name="hope" {...p} />;
}

export function Arrow(p: P) {
  return (
    <svg {...base(p)} viewBox="0 0 24 24" width={18} height={18} className={`icon-dir ${p.className ?? ''}`}>
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

/* Social network glyphs (simplified line drawings, 24 px grid). */
const SOCIAL: Record<string, React.ReactNode> = {
  facebook: <path d="M15.5 3.5H13a4 4 0 0 0-4 4V10H6.5v3.5H9V21h3.5v-7.5h3l.5-3.5h-3.5V8a1 1 0 0 1 1-1h2Z" />,
  instagram: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.2" cy="6.8" r=".4" />
    </>
  ),
  x: <path d="M4.5 4h4l11 16h-4ZM19.5 4l-6.2 7M4.5 20l6.3-7.2" />,
  linkedin: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="3" />
      <path d="M8 10.5V16M8 7.8v.1M11.5 16v-5.5M11.5 13c0-1.6 1-2.6 2.4-2.6s2.1 1 2.1 2.6V16" />
    </>
  ),
  youtube: (
    <>
      <rect x="2.5" y="5.5" width="19" height="13" rx="4" />
      <path d="M10 9.3v5.4l4.6-2.7Z" />
    </>
  ),
  tiktok: <path d="M13.5 4v10.5a3.5 3.5 0 1 1-3.5-3.5M13.5 4c.5 2.6 2.4 4.3 5 4.5" />,
  whatsapp: (
    <>
      <path d="M4 20l1.3-4A8 8 0 1 1 8.4 18.8Z" />
      <path d="M9.2 9.4c.3 2.6 2.3 4.6 4.9 4.9l1-1.2-1.7-1-.8.7c-1-.4-1.7-1.1-2.1-2.1l.7-.8-1-1.7Z" />
    </>
  ),
  telegram: <path d="M20.5 4.5 3.5 11l5.5 2 2 6 3-4 4.5 3.5ZM9 13l11.5-8.5" />,
};

export function SocialIcon({ network, ...p }: P & { network: string }) {
  return (
    <svg {...base(p)} viewBox="0 0 24 24" width={20} height={20} strokeWidth={1.6}>
      {SOCIAL[network]}
    </svg>
  );
}

/*
 * Functional glyphs in the brand line language (24 px grid, round joins): the main line takes the
 * text colour, and each glyph carries one accent in teal or gold. The accent is the lighthouse
 * idea: a beam on the phone, a seal on the envelope, a raised flag on the post box, a light in
 * the shield. Decorative: the text beside each icon says what it is.
 */
const UI: Record<string, React.ReactNode> = {
  phone: (
    <>
      <path d="M7.5 3.5h2.2l1.3 4-2 1.3a10 10 0 0 0 5.2 5.2l1.3-2 4 1.3v2.2a2 2 0 0 1-2 2A14.5 14.5 0 0 1 5.5 5.5a2 2 0 0 1 2-2Z" />
      <path {...G} d="M15 3.5a5.5 5.5 0 0 1 5.5 5.5M15 6.9a2.1 2.1 0 0 1 2.1 2.1" />
    </>
  ),
  mail: (
    <>
      <rect x="3.5" y="6" width="17" height="12" rx="2" />
      <path {...A} d="M4 7l8 6.2L20 7" />
    </>
  ),
  post: (
    <>
      <path d="M7 8h9.5a4 4 0 0 1 4 4v5.5H7M7 8a4 4 0 0 0-4 4v5.5h4V12a4 4 0 0 0-4-4M12 17.5v3" />
      <path {...G} d="M14.5 8V3.5h3.5v2.2h-3.5" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path {...A} d="M12 3.5c-2.6 2.4-3.8 5.2-3.8 8.5s1.2 6.1 3.8 8.5c2.6-2.4 3.8-5.2 3.8-8.5S14.6 5.9 12 3.5ZM3.8 9.5h16.4M3.8 14.5h16.4" />
    </>
  ),
  external: (
    <>
      <path d="M17.5 13.5v4a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2h4" />
      <path {...A} d="M14 4.5h5.5V10M19.5 4.5 11 13" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3.5 19 6.3v5.2c0 4.4-2.9 7.6-7 9-4.1-1.4-7-4.6-7-9V6.3Z" />
      <path {...G} d="M12 8.5v4.5M12 16.2v.1" />
    </>
  ),
};

export function UiIcon({ name, ...p }: P & { name: keyof typeof UI | string }) {
  return (
    <svg {...base(p)} viewBox="0 0 24 24" width={p.width ?? 18} height={p.height ?? 18} strokeWidth={1.7} className={`ui-icon ${p.className ?? ''}`}>
      {UI[name]}
    </svg>
  );
}

/** Link text that ends in the external glyph; the last word and the glyph never part across lines. */
export function ExternalLabel({ text, size = 16 }: { text: string; size?: number }) {
  const i = text.lastIndexOf(' ');
  return (
    <>
      {i > 0 ? text.slice(0, i + 1) : ''}
      <span className="nowrap">
        {text.slice(i + 1)}
        <UiIcon name="external" width={size} height={size} className="ext-icon" />
      </span>
    </>
  );
}
