import type { Metadata } from 'next';
import { resolveLocale, type LocaleParams } from '@/i18n/page';
import { getProjects } from '@/lib/data';
import { PageHead } from '@/components/Blocks';
import { ProjectEntry } from '@/components/ProjectEntry';

export async function generateMetadata({ params }: LocaleParams): Promise<Metadata> {
  return { title: (await resolveLocale(params)).t.projects.title };
}

export default async function ProjectsPage({ params }: LocaleParams) {
  const { locale, t } = await resolveLocale(params);
  const projects = await getProjects();
  return (
    <>
      <PageHead title={t.projects.title} intro={t.projects.intro} />
      <div className="wrap section" style={{ paddingBlockStart: 0 }}>
        {projects.length ? projects.map((p) => <ProjectEntry key={p.id} project={p} locale={locale} t={t} level="h2" />) : <div className="empty"><p>{t.projects.empty}</p></div>}
      </div>
    </>
  );
}
