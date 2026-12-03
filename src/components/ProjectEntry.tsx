import Link from 'next/link';
import type { Dictionary } from '@/i18n/dictionaries/en';
import { pick, type Locale } from '@/i18n/config';
import type { PublicProject } from '@/server/services/content';
import { formatMoney } from '@/lib/format';
import { MediaImage } from './Media';

export function FundingBar({ p, locale, t }: { p: PublicProject; locale: Locale; t: Dictionary }) {
  if (!p.fundingGoalCents) return null;
  const pct = Math.min(100, Math.round((p.fundingAllocatedCents / p.fundingGoalCents) * 100));
  return (
    <div style={{ maxInlineSize: '28rem' }}>
      <div className="progress" role="img" aria-label={`${t.projects.allocated}: ${pct}%`}>
        <span style={{ inlineSize: `${pct}%` }} />
      </div>
      <ul className="inline-list small muted" style={{ marginBlockStart: '.35rem' }}>
        <li>{t.projects.allocated} {formatMoney(p.fundingAllocatedCents, locale)}</li>
        <li>{t.projects.spent} {formatMoney(p.fundingSpentCents, locale)}</li>
        <li>{t.projects.goal} {formatMoney(p.fundingGoalCents, locale)}</li>
      </ul>
    </div>
  );
}

/** `level` follows the page outline: h2 on the project list (under the h1), h3 under a section heading. */
export function ProjectEntry({ project: p, locale, t, level = 'h3', priority = false }: { project: PublicProject; locale: Locale; t: Dictionary; level?: 'h2' | 'h3'; priority?: boolean }) {
  const H = level;
  const cover = p.media.find((m) => m.role === 'cover' && m.kind === 'image');
  return (
    <article className={cover ? 'entry entry-with-cover' : 'entry'}>
      {cover && (
        <div className="entry-cover">
          <MediaImage m={cover} locale={locale} sizes="(min-width: 48rem) 16rem, 100vw" preferThumb eager={priority} />
        </div>
      )}
      <H className="entry-title">
        <Link href={`/${locale}/projects/${p.slug}`}>{pick(p, 'title', locale)}</Link>
      </H>
      <div className="meta">
        <span className="chip">{t.projects.status[p.status]}</span>
        {p.verified && <span className="chip" style={{ color: 'var(--olive)' }}>{t.projects.verified}</span>}
        <span>{t.regions[p.region]}</span>
      </div>
      <p>{pick(p, 'summary', locale)}</p>
      <FundingBar p={p} locale={locale} t={t} />
    </article>
  );
}
