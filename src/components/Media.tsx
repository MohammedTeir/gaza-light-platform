/**
 * Public photos and video. Files come from /api/media/:id/:variant, which
 * re-checks visibility on every request. Width and height are always set so
 * the layout does not shift; photos below the fold load lazily and video
 * loads nothing until the visitor presses play (low-bandwidth friendly).
 */
import type { Dictionary } from '@/i18n/dictionaries/en';
import { pick, type Locale } from '@/i18n/config';
import type { PublicMedia } from '@/server/services/media';

const src = (m: PublicMedia, v: 'main' | 'thumb' | 'poster') => `/api/media/${m.id}/${v}`;

export function MediaImage({ m, locale, sizes, eager = false, preferThumb = false }: { m: PublicMedia; locale: Locale; sizes: string; eager?: boolean; preferThumb?: boolean }) {
  const w = m.width ?? 1600;
  const h = m.height ?? 900;
  return (
    <img
      src={preferThumb && m.thumb ? src(m, 'thumb') : src(m, 'main')}
      srcSet={m.thumb ? `${src(m, 'thumb')} 640w, ${src(m, 'main')} ${w}w` : undefined}
      sizes={sizes}
      width={w}
      height={h}
      alt={pick(m, 'alt', locale)}
      loading={eager ? 'eager' : 'lazy'}
      fetchPriority={eager ? 'high' : undefined}
      decoding="async"
    />
  );
}

export function MediaFigure({ m, locale, t, sizes = '(min-width: 64rem) 30rem, 100vw' }: { m: PublicMedia; locale: Locale; t: Dictionary; sizes?: string }) {
  const caption = locale === 'ar' ? m.captionAr || m.captionEn : m.captionEn || m.captionAr;
  return (
    <figure className="media-figure">
      {m.kind === 'image' ? (
        <a href={src(m, 'main')} aria-label={`${t.media.openFull}: ${pick(m, 'alt', locale)}`}>
          <MediaImage m={m} locale={locale} sizes={sizes} preferThumb />
        </a>
      ) : (
        <video
          controls
          preload="none"
          playsInline
          poster={m.poster ? src(m, 'poster') : undefined}
          width={m.width ?? 1280}
          height={m.height ?? 720}
          aria-label={pick(m, 'alt', locale)}
        >
          <source src={src(m, 'main')} />
          <a href={src(m, 'main')}>{t.media.videoFallback}</a>
        </video>
      )}
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}

export function MediaGallery({ items, locale, t, headingLevel = 'h2' }: { items: PublicMedia[]; locale: Locale; t: Dictionary; headingLevel?: 'h2' | 'h3' | 'h4' }) {
  if (!items.length) return null;
  const H = headingLevel;
  return (
    <section className="media-gallery" aria-label={headingLevel === 'h2' ? undefined : t.media.gallery}>
      {headingLevel === 'h2' && <H>{t.media.gallery}</H>}
      <div className="media-grid">
        {items.map((m) => <MediaFigure key={m.id} m={m} locale={locale} t={t} />)}
      </div>
    </section>
  );
}
