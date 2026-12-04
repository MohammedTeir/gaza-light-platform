import Link from 'next/link';
import { resolveLocale, type LocaleParams } from '@/i18n/page';
import { pick } from '@/i18n/config';
import { getPillars, getStatus } from '@/lib/data';
import { ORG } from '@/lib/org';
import { BoardList, LegalTimeline, SectionTitle, StatusLedger } from '@/components/Blocks';
import { Arrow, PillarIcon } from '@/components/Icons';
import { Reveal } from '@/components/Reveal';
import { SpotlightCard } from '@/components/vendor/spotlight';
import { LighthouseScrub } from '@/components/LighthouseScrub';

/** From oil-motion's compiled timeline (design/lighthouse/timeline.json): frames and rate of the scrub video. */
const LIGHTHOUSE_TIMELINE = { fps: 24, frames: 72 };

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
          <StatusLedger status={status} t={t} locale={locale} id="facts-title" cta />
        </div>
      </section>

      {/* The scroll moment: the logo's lighthouse built in Blender (blender-by-parts), its beam turning with the scroll
          (oil-motion frame scrub over a baked video, the blender-to-web "film hero" pattern). */}
      <section className="lighthouse-band on-ink" aria-labelledby="light-title">
        <LighthouseScrub desktop="/api/video/lighthouse-1280.mp4" mobile="/api/video/lighthouse-720.mp4" poster="/media/lighthouse-poster.jpg" timeline={LIGHTHOUSE_TIMELINE} width={1280} height={720} />
        <div className="wrap lighthouse-copy">
          <h2 id="light-title">{h.lightTitle}</h2>
          <p>{h.lightBody}</p>
          <Link className="link-draw link-arrow" href={`/${locale}/verification`}>
            {h.lightLink} <Arrow style={{ display: 'inline' }} />
          </Link>
          <p className="small muted lighthouse-note">{h.lightNote}</p>
        </div>
      </section>

      <section className="section" aria-labelledby="pillars-title">
        <div className="wrap">
          <SectionTitle id="pillars-title">{h.pillarsTitle}</SectionTitle>
          <p className="muted">{h.pillarsIntro}</p>
          {flagship && (
            <Reveal>
              {/* react-bits SpotlightCard: a soft gold beam follows the pointer or keyboard focus (the lighthouse). */}
              <SpotlightCard className="flagship" theme="light" shape="beam" spotlightColor="var(--dawn)" intensity={0.5} borderGlow={0.9} spotlightSize={320} softness={0.8} flare={false}>
              <PillarIcon name={flagship.icon} className="pillar-icon" />
              <div>
                <span className="label">{h.flagship}</span>
                <h3>
                  <Link className="card-link" href={`/${locale}/pillars/${flagship.slug}`}>
                    <span className="draw">{pick(flagship, 'title', locale)}</span> <Arrow />
                  </Link>
                </h3>
                <p>{pick(flagship, 'summary', locale)}</p>
                <p className="muted">{pick(flagship, 'body', locale)}</p>
              </div>
              </SpotlightCard>
            </Reveal>
          )}
          <ol className="pillar-index">
            {rest.map((p) => (
              <li key={p.id}>
                <h3>
                  <Link className="row-link" href={`/${locale}/pillars/${p.slug}`}>
                    {pick(p, 'title', locale)} <Arrow />
                  </Link>
                </h3>
                <p>{pick(p, 'summary', locale)}</p>
                <PillarIcon name={p.icon} className="pillar-icon" style={{ inlineSize: '2.5rem', blockSize: '2.5rem' }} />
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
            <Link className="link-draw link-arrow" href={`/${locale}/donate`}>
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
          <BoardList />
        </div>
      </section>

      <section className="section" aria-labelledby="transparency-title">
        <div className="wrap">
          <SectionTitle id="transparency-title">{h.transparencyTitle}</SectionTitle>
          <p>{h.transparencyBody}</p>
          <ul className="inline-list">
            <li><Link className="link-draw" href={`/${locale}/projects`}>{t.nav.projects}</Link></li>
            <li><Link className="link-draw" href={`/${locale}/updates`}>{t.nav.updates}</Link></li>
            <li><Link className="link-draw" href={`/${locale}/reports`}>{t.nav.reports}</Link></li>
          </ul>
        </div>
      </section>

      {/* A closing invitation before the footer (structure studied with site-clone on a reference
          nonprofit, adapted): the waitlist while giving is closed, Donate only once the legal gate opens. */}
      <section className="section closing" aria-labelledby="closing-title">
        <div className="wrap closing-inner">
          <div>
            <h2 id="closing-title">{status.donations.open ? h.closingOpenTitle : h.closingTitle}</h2>
            <p>{status.donations.open ? h.closingOpenBody : h.closingBody}</p>
          </div>
          <p className="closing-actions">
            <Link className="btn btn-primary" href={`/${locale}/donate${status.donations.open ? '' : '#waitlist'}`}>
              {status.donations.open ? h.closingDonate : h.closingNotify} <Arrow />
            </Link>
            <Link className="btn btn-secondary" href={`/${locale}/verification`}>{h.closingVerify}</Link>
          </p>
        </div>
      </section>
    </>
  );
}
