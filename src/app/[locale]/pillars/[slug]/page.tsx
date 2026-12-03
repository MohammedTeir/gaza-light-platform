import { clip } from '@/lib/meta';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { NotFoundView } from '@/components/NotFoundView';
import type { Metadata } from 'next';
import { getDictionary, isLocale, pick } from '@/i18n/config';
import { getPillars, getProjects, getStatus } from '@/lib/data';
import { HopeIcon, PillarIcon } from '@/components/Icons';
import { StatusLedger } from '@/components/Blocks';
import { ProjectEntry } from '@/components/ProjectEntry';

type P = { params: Promise<{ locale: string; slug: string }> };

async function resolve(params: P['params']) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) notFound();
  const pillar = (await getPillars()).find((p) => p.slug === slug) ?? null;
  return { locale, t: getDictionary(locale), pillar };
}

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { locale, t, pillar } = await resolve(params);
  if (!pillar) return { title: t.notFound.title, robots: { index: false, follow: false } };
  return { title: pick(pillar, 'title', locale), description: clip(pick(pillar, 'summary', locale)) };
}

export default async function PillarPage({ params }: P) {
  const { locale, t, pillar } = await resolve(params);
  if (!pillar) return <NotFoundView locale={locale} />;
  const [allProjects, status] = await Promise.all([getProjects(), getStatus()]);
  const projects = allProjects.filter((p) => p.pillarId === pillar.id);
  return (
    <article>
      <div className="wrap grid-2">
        <div>
          <header className="page-head">
            <PillarIcon name={pillar.icon} className="pillar-icon" />
            {pillar.isFlagship && <p className="small" style={{ color: 'var(--dawn-text)', fontWeight: 600 }}>{t.home.flagship}</p>}
            <h1>{pick(pillar, 'title', locale)}</h1>
            <span className="heading-rule" aria-hidden />
            <p style={{ fontSize: 'var(--step-1)' }}>{pick(pillar, 'summary', locale)}</p>
            <p className="muted">{pick(pillar, 'body', locale)}</p>
          </header>
          <section className="section" style={{ paddingBlockStart: 0 }}>
            <h2>{t.pillarsPage.projectsTitle}</h2>
            {projects.length ? projects.map((p) => <ProjectEntry key={p.id} project={p} locale={locale} t={t} />) : <div className="empty"><HopeIcon className="empty-icon" /><p>{t.projects.empty}</p></div>}
            <p style={{ marginBlockStart: '2rem' }}>
              <Link className="link-draw" href={`/${locale}/pillars`}>{t.common.back}</Link>
            </p>
          </section>
        </div>
        <div className="ledger-col">
          <StatusLedger status={status} t={t} locale={locale} id="pillar-stands" title={t.home.pillarStands} compactOnPhone />
        </div>
      </div>
    </article>
  );
}
