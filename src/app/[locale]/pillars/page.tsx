import Link from 'next/link';
import type { Metadata } from 'next';
import { resolveLocale, type LocaleParams } from '@/i18n/page';
import { pick } from '@/i18n/config';
import { getPillars } from '@/lib/data';
import { PageHead } from '@/components/Blocks';
import { Arrow, PillarIcon } from '@/components/Icons';

export async function generateMetadata({ params }: LocaleParams): Promise<Metadata> {
  const { t } = await resolveLocale(params);
  return { title: t.pillarsPage.title, description: t.descriptions.pillars };
}

export default async function PillarsPage({ params }: LocaleParams) {
  const { locale, t } = await resolveLocale(params);
  const pillars = await getPillars();
  return (
    <>
      <PageHead title={t.pillarsPage.title} intro={t.pillarsPage.intro} />
      <div className="wrap section" style={{ paddingBlockStart: 0 }}>
        <ol className="pillar-index" style={{ counterReset: 'pillar 0' }}>
          {pillars.map((p) => (
            <li key={p.id}>
              <h2>
                <Link className="row-link" href={`/${locale}/pillars/${p.slug}`}>
                  {pick(p, 'title', locale)} <Arrow />
                </Link>
                {p.isFlagship && <span className="chip" style={{ marginInlineStart: '.5rem', color: 'var(--dawn-text)' }}>{t.home.flagship}</span>}
              </h2>
              <p>{pick(p, 'summary', locale)}</p>
              <PillarIcon name={p.icon} className="pillar-icon" style={{ inlineSize: '2.5rem', blockSize: '2.5rem' }} />
            </li>
          ))}
        </ol>
      </div>
    </>
  );
}
