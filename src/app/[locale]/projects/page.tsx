import type { Metadata } from 'next';
import { resolveLocale, type LocaleParams } from '@/i18n/page';
import { getProjects, getStatus } from '@/lib/data';
import { PageHead, StatusLedger } from '@/components/Blocks';
import { ProjectEntry } from '@/components/ProjectEntry';
import { HopeIcon } from '@/components/Icons';

export async function generateMetadata({ params }: LocaleParams): Promise<Metadata> {
  const { t } = await resolveLocale(params);
  return { title: t.projects.title, description: t.descriptions.projects };
}

export default async function ProjectsPage({ params }: LocaleParams) {
  const { locale, t } = await resolveLocale(params);
  const [projects, status] = await Promise.all([getProjects(), getStatus()]);
  return (
    <>
      <PageHead title={t.projects.title} intro={t.projects.intro} />
      <div className="wrap section" style={{ paddingBlockStart: 0 }}>
        {projects.length ? (
          projects.map((p, i) => <ProjectEntry key={p.id} project={p} locale={locale} t={t} level="h2" priority={i === 0} />)
        ) : (
          <div className="grid-2">
            <div className="empty"><HopeIcon className="empty-icon" /><p>{t.projects.empty}</p></div>
            <StatusLedger status={status} t={t} locale={locale} id="projects-stand" compactOnPhone />
          </div>
        )}
      </div>
    </>
  );
}
