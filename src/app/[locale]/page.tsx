import Link from 'next/link';
import { resolveLocale, type LocaleParams } from '@/i18n/page';
import { pick } from '@/i18n/config';
import { getPillars, getStatus } from '@/lib/data';
import { ORG } from '@/lib/org';
import { formatDate } from '@/lib/format';
import { BoardList, LegalTimeline, SectionTitle } from '@/components/Blocks';
import { Arrow, PillarIcon } from '@/components/Icons';
import { Reveal } from '@/components/Reveal';

export default async function Home({ params }: LocaleParams) {
  const { locale, t } = await resolveLocale(params);
  const [status, pillars] = await Promise.all([getStatus(), getPillars()]);
  const flagship = pillars.find((p) => p.isFlagship);
  const rest = pillars.filter((p) => !p.isFlagship);
  const h = t.home;

  return (
    <>
      <section className="hero on-ink" aria-labelledby="vision">
        <div className="wrap grid-2">
          <div>
            <h1 id="vision" className="vision">
              {ORG.vision[locale].map((w) => (
                <span key={w}>{w}</span>
              ))}
            </h1>
            <div className="horizon" aria-hidden />
            <p className="lead">{h.heroLead}</p>
            <p>{h.heroBody}</p>
          </div>
          <aside className="facts" aria-labelledby="facts-title">
            <h2 id="facts-title">{h.factsTitle}</h2>
            <dl>
              <div>
                <dt>{h.factIncorporated}</dt>
                <dd>
                  {formatDate(ORG.filedAt, locale)}{locale === 'ar' ? '، ' : ', '}<bdi className="ltr">WY {ORG.wyomingId}</bdi>
                </dd>
              </div>
              <div>
                <dt>{h.factEin}</dt>
                <dd>{status.einStatus === 'issued' && status.einPublic ? <bdi className="ltr">{status.einPublic}</bdi> : t.timeline.ein.detail}</dd>
              </div>
              <div>
                <dt>{h.factExempt}</dt>
                <dd>{status.exemptStatus === 'approved' ? t.timeline.exempt.detailDone : status.exemptStatus === 'submitted' ? t.timeline.exempt.detailSubmitted : t.timeline.exempt.detail}</dd>
              </div>
              <div>
                <dt>{h.factBank}</dt>
                <dd>{status.bankAccountOpen ? t.timeline.bank.detailDone : t.timeline.bank.detail}</dd>
              </div>
              <div>
                <dt>{h.factDonations}</dt>
                <dd>
                  <strong>{status.donations.open ? t.common.open : t.common.notOpen}</strong>
                </dd>
              </div>
            </dl>
            <p style={{ marginBlock: '1.25rem 0' }}>
              <Link className="btn btn-secondary" href={`/${locale}/verification`}>
                {h.verifyCta} <Arrow />
              </Link>
            </p>
          </aside>
        </div>
      </section>

      <section className="section" aria-labelledby="pillars-title">
        <div className="wrap">
          <SectionTitle id="pillars-title">{h.pillarsTitle}</SectionTitle>
          <p className="muted">{h.pillarsIntro}</p>
          {flagship && (
            <Reveal className="flagship">
              <PillarIcon name={flagship.icon} className="pillar-icon" />
              <div>
                <span className="label">{h.flagship}</span>
                <h3>
                  <Link href={`/${locale}/pillars/${flagship.slug}`} style={{ color: 'inherit', textDecoration: 'none' }}>
                    {pick(flagship, 'title', locale)}
                  </Link>
                </h3>
                <p>{pick(flagship, 'summary', locale)}</p>
                <p className="muted">{pick(flagship, 'body', locale)}</p>
              </div>
            </Reveal>
          )}
          <ol className="pillar-index">
            {rest.map((p) => (
              <li key={p.id}>
                <h3>
                  <Link href={`/${locale}/pillars/${p.slug}`} style={{ color: 'inherit' }}>
                    {pick(p, 'title', locale)}
                  </Link>
                </h3>
                <p>{pick(p, 'summary', locale)}</p>
                <PillarIcon name={p.icon} className="pillar-icon" style={{ inlineSize: '2rem', blockSize: '2rem' }} />
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="section" aria-labelledby="timeline-title">
        <div className="wrap grid-2">
          <div>
            <SectionTitle id="timeline-title">{h.timelineTitle}</SectionTitle>
            <LegalTimeline status={status} t={t} />
          </div>
          <div className="notice">
            <h3>{t.donate.closed.heading}</h3>
            <p>{t.donate.closed.body2}</p>
            <Link href={`/${locale}/donate`}>
              {t.status.closedWhy} <Arrow style={{ display: 'inline' }} />
            </Link>
          </div>
        </div>
      </section>

      <section className="section on-ink" aria-labelledby="gov-title">
        <div className="wrap grid-2">
          <div>
            <SectionTitle id="gov-title">{h.governanceTitle}</SectionTitle>
            <p>{h.governanceBody}</p>
          </div>
          <BoardList locale={locale} />
        </div>
      </section>

      <section className="section" aria-labelledby="transparency-title">
        <div className="wrap">
          <SectionTitle id="transparency-title">{h.transparencyTitle}</SectionTitle>
          <p>{h.transparencyBody}</p>
          <ul className="inline-list">
            <li><Link href={`/${locale}/projects`}>{t.nav.projects}</Link></li>
            <li><Link href={`/${locale}/updates`}>{t.nav.updates}</Link></li>
            <li><Link href={`/${locale}/reports`}>{t.nav.reports}</Link></li>
          </ul>
        </div>
      </section>
    </>
  );
}
