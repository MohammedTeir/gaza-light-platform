import { clip } from '@/lib/meta';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { NotFoundView } from '@/components/NotFoundView';
import type { Metadata } from 'next';
import { getDictionary, isLocale, pick } from '@/i18n/config';
import { getPillars, getProjects, getStatus } from '@/lib/data';
import { formatDate } from '@/lib/format';
import { FundingBar } from '@/components/ProjectEntry';
import { MediaGallery, MediaImage } from '@/components/Media';

type P = { params: Promise<{ locale: string; slug: string }> };

async function resolve(params: P['params']) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) notFound();
  const project = (await getProjects()).find((p) => p.slug === slug) ?? null;
  return { locale, t: getDictionary(locale), project };
}

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { locale, t, project } = await resolve(params);
  if (!project) return { title: t.notFound.title, robots: { index: false, follow: false } };
  return { title: pick(project, 'title', locale), description: clip(pick(project, 'summary', locale)) };
}

export default async function ProjectPage({ params }: P) {
  const { locale, t, project: p } = await resolve(params);
  if (!p) return <NotFoundView locale={locale} />;
  const [pillars, status] = await Promise.all([getPillars(), getStatus()]);
  const pillar = pillars.find((x) => x.id === p.pillarId);
  const canSupport = p.status === 'planned' || p.status === 'active';
  const objectives = locale === 'ar' ? p.objectivesAr : p.objectivesEn;
  const cover = p.media.find((m) => m.role === 'cover' && m.kind === 'image');
  const gallery = p.media.filter((m) => m !== cover);
  return (
    <article className="wrap">
      <header className="page-head" style={{ paddingInline: 0 }}>
        <h1>{pick(p, 'title', locale)}</h1>
        <span className="heading-rule" aria-hidden />
        <ul className="inline-list meta">
          {pillar && <li><Link href={`/${locale}/pillars/${pillar.slug}`}>{pick(pillar, 'title', locale)}</Link></li>}
          <li><span className="chip">{t.projects.status[p.status]}</span></li>
          {p.verified && <li><span className="chip" style={{ color: 'var(--olive)' }}>{t.verifiedOn.replace('{date}', formatDate(p.verifiedAt, locale))}</span></li>}
        </ul>
        <p style={{ fontSize: 'var(--step-1)' }}>{pick(p, 'summary', locale)}</p>
        <FundingBar p={p} locale={locale} t={t} />
        {canSupport &&
          (status.donations.open ? (
            <p style={{ marginBlockStart: 'var(--space-3)' }}>
              <Link className="btn btn-primary" href={`/${locale}/donate?project=${encodeURIComponent(p.slug)}`}>{t.projects.support.cta}</Link>
            </p>
          ) : (
            <div className="notice info small" style={{ marginBlockStart: 'var(--space-3)', maxInlineSize: '34rem' }}>
              <p>{t.projects.support.closed}</p>
              <p style={{ marginBlockEnd: 0 }}>
                <Link href={`/${locale}/donate#waitlist`}>{t.projects.support.notify}</Link>
              </p>
            </div>
          ))}
      </header>
      {cover && (
        <figure className="media-cover">
          <MediaImage m={cover} locale={locale} sizes="(min-width: 72rem) 72rem, 100vw" eager />
          {(locale === 'ar' ? cover.captionAr || cover.captionEn : cover.captionEn || cover.captionAr) && (
            <figcaption>{locale === 'ar' ? cover.captionAr || cover.captionEn : cover.captionEn || cover.captionAr}</figcaption>
          )}
        </figure>
      )}
      <dl className="deflist">
        <div>
          <dt>{t.projects.region}</dt>
          <dd>{t.regions[p.region]}</dd>
        </div>
        {p.verified && (
          <div>
            <dt>{t.projects.verified}</dt>
            <dd>{pick(p, 'verificationNote', locale)}</dd>
          </div>
        )}
      </dl>
      {objectives.length > 0 && (
        <section className="section" style={{ paddingBlockEnd: 0 }}>
          <h2>{t.projects.objectives}</h2>
          <ul>{objectives.map((o) => <li key={o}>{o}</li>)}</ul>
        </section>
      )}
      {gallery.length > 0 && (
        <div style={{ paddingBlockStart: 'var(--space-6)' }}>
          <MediaGallery items={gallery} locale={locale} t={t} />
        </div>
      )}
      {p.milestones.length > 0 && (
        <section className="section">
          <h2>{t.projects.milestones}</h2>
          <ol className="timeline">
            {p.milestones.map((m) => (
              <li key={m.id} data-state={m.status === 'done' ? 'done' : m.status === 'in_progress' ? 'current' : 'upcoming'}>
                <span className="marker" aria-hidden />
                <h3>
                  {pick(m, 'title', locale)}
                  <span className="state">· {t.projects.msStatus[m.status]}</span>
                </h3>
                {m.targetDate && <p>{formatDate(m.targetDate, locale)}</p>}
              </li>
            ))}
          </ol>
        </section>
      )}
    </article>
  );
}
