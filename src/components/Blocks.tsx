/** Server-rendered building blocks shared across pages. */
import Link from 'next/link';
import type { Dictionary } from '@/i18n/dictionaries/en';
import type { Locale } from '@/i18n/config';
import type { PublicStatus } from '@/server/services/status';
import type { Pillar } from '@/server/db/schema';
import { pick } from '@/i18n/config';
import { ORG } from '@/lib/org';
import { getBoard } from '@/lib/data';
import { formatDate } from '@/lib/format';
import { SOCIAL_NETWORKS } from '@/lib/social';
import { Arrow, SocialIcon, UiIcon } from './Icons';

export function StatusStrip({ status, t, locale }: { status: PublicStatus; t: Dictionary; locale: Locale }) {
  return (
    <div className="status-strip on-ink" role="region" aria-label={t.nav.donate}>
      <div className="wrap">
        <span>
          <span className="dot" aria-hidden />
          {status.donations.open ? t.status.openShort : t.status.closedShort}
        </span>
        {!status.donations.open && <Link className="link-draw" href={`/${locale}/donate`} prefetch={false}>{t.status.closedWhy}</Link>}
      </div>
    </div>
  );
}

export function PageHead({ title, intro }: { title: string; intro?: string }) {
  return (
    <header className="page-head wrap">
      <h1>{title}</h1>
      <span className="heading-rule" aria-hidden />
      {intro && <p className="muted">{intro}</p>}
    </header>
  );
}

export function SectionTitle({ children, id }: { children: React.ReactNode; id?: string }) {
  return (
    <>
      <h2 id={id}>{children}</h2>
      <span className="heading-rule" aria-hidden />
    </>
  );
}

type Step = { key: string; title: string; detail: string; state: 'done' | 'current' | 'upcoming' };

export function legalSteps(s: PublicStatus, t: Dictionary): Step[] {
  const tl = t.timeline;
  const einDone = s.einStatus === 'issued';
  const exemptDone = s.exemptStatus === 'approved';
  const foundation = einDone && exemptDone && s.bankAccountOpen;
  return [
    { key: 'incorporated', title: tl.incorporated.title, detail: tl.incorporated.detail, state: 'done' },
    { key: 'treasurer', title: tl.treasurer.title, detail: tl.treasurer.detail, state: 'done' },
    { key: 'ein', title: tl.ein.title, detail: einDone ? tl.ein.detailDone : tl.ein.detail, state: einDone ? 'done' : 'current' },
    { key: 'bank', title: tl.bank.title, detail: s.bankAccountOpen ? tl.bank.detailDone : tl.bank.detail, state: s.bankAccountOpen ? 'done' : einDone ? 'current' : 'upcoming' },
    {
      key: 'exempt',
      title: tl.exempt.title,
      detail: exemptDone ? tl.exempt.detailDone : s.exemptStatus === 'submitted' ? tl.exempt.detailSubmitted : tl.exempt.detail,
      state: exemptDone ? 'done' : 'current',
    },
    { key: 'programs', title: tl.programs.title, detail: tl.programs.detail, state: foundation ? 'current' : 'upcoming' },
  ];
}

export function LegalTimeline({ status, t }: { status: PublicStatus; t: Dictionary }) {
  return (
    <ol className="timeline">
      {legalSteps(status, t).map((s) => (
        <li key={s.key} data-state={s.state}>
          <span className="marker" aria-hidden />
          <h3>
            {s.title}
            <span className="state">· {t.timeline.states[s.state]}</span>
          </h3>
          <p>{s.detail}</p>
        </li>
      ))}
    </ol>
  );
}

/** The board, from D1 (admin Board tab). Server component. */
export async function BoardList() {
  const board = await getBoard();
  return (
    <ul className="board">
      {board.map((m) => (
        <li key={m.id}>
          <span className="name" lang="en" dir="ltr">
            {m.name}
          </span>
          <span>{m.role}</span>
          {(m.location || m.note) && <span className="muted small">{[m.location, m.note].filter(Boolean).join(', ')}</span>}
        </li>
      ))}
    </ul>
  );
}

export function SiteFooter({ t, locale, status }: { t: Dictionary; locale: Locale; status: PublicStatus }) {
  const f = t.footer;
  const open = status.donations.open;
  const explore: [string, string][] = [
    ['pillars', t.nav.pillars],
    ['projects', t.nav.projects],
    ['updates', t.nav.updates],
    ['donate', t.nav.donate],
    ['contact', t.nav.contact],
  ];
  return (
    <footer className="site-footer on-ink">
      <div className="wrap cols">
        <div className="footer-brand">
          <img className="footer-logo" src="/brand/logo-horizontal-reverse.svg" alt="Gaza Light" width={118} height={56} loading="lazy" decoding="async" />
          <p>{f.legal}</p>
          <p>{status.exemptStatus === 'approved' ? f.exempt : f.notExempt}</p>
          <p className="muted">{f.nonPartisan}</p>
          {/* Donate appears only while the legal gate is open; until then the slot explains why not. */}
          {open ? (
            <Link className="btn btn-gold" href={`/${locale}/donate`}>
              {f.donate} <Arrow />
            </Link>
          ) : (
            <Link className="link-draw link-arrow footer-closed" href={`/${locale}/donate`}>
              {f.closedCta} <Arrow style={{ display: 'inline' }} />
            </Link>
          )}
        </div>
        <div className="footer-contact">
          <h2 className="footer-title">{f.contactTitle}</h2>
          <ul>
            <li>
              <a href={`tel:${status.contact.phoneTel}`} className="icon-link">
                <UiIcon name="phone" />
                <bdi className="ltr">{status.contact.phoneDisplay}</bdi>
              </a>
              <span className="muted footer-note">{f.phoneNote}</span>
            </li>
            <li>
              <a href={`mailto:${status.contact.emailGeneral}`} className="icon-link">
                <UiIcon name="mail" />
                {status.contact.emailGeneral}
              </a>
            </li>
            {!open && (
              <li>
                <Link href={`/${locale}/donate#waitlist`}>{f.notify}</Link>
              </li>
            )}
          </ul>
          {status.social.length > 0 && (
            <>
              <h2 className="footer-title">{f.followTitle}</h2>
              <ul className="social-list">
                {status.social.map((s) => (
                  <li key={s.network}>
                    <a href={s.url} target="_blank" rel="noopener noreferrer me" aria-label={f.social.replace('{network}', SOCIAL_NETWORKS[s.network].label)}>
                      <SocialIcon network={s.network} />
                    </a>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <nav aria-label={f.exploreTitle}>
          <h2 className="footer-title">{f.exploreTitle}</h2>
          <ul>
            {explore.map(([slug, label]) => (
              <li key={slug}>
                <Link href={`/${locale}/${slug}`}>{label}</Link>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-label={f.transparencyTitle}>
          <h2 className="footer-title">{f.transparencyTitle}</h2>
          <ul>
            <li>
              <Link href={`/${locale}/verification`}>{t.nav.verification}</Link>
            </li>
            <li>
              <Link href={`/${locale}/reports`}>{t.nav.reports}</Link>
            </li>
            <li>
              <Link href={`/${locale}/privacy`}>{f.privacy}</Link>
            </li>
            <li className="muted">
              {t.common.updated}: {formatDate(status.updatedAt, locale)}
            </li>
          </ul>
        </nav>
      </div>
      <div className="wrap footer-base">
        <p className="muted">{f.rights.replace('{year}', String(new Date().getUTCFullYear()))}</p>
      </div>
    </footer>
  );
}

/**
 * "Where we stand today": the organization's legal status as a small ledger. The site's
 * central device; reused wherever a page would otherwise be empty.
 */
export function StatusLedger({ status, t, locale, id, title, cta = false }: { status: PublicStatus; t: Dictionary; locale: Locale; id: string; title?: string; cta?: boolean }) {
  const h = t.home;
  return (
    <>
    <aside className="facts" aria-labelledby={id}>
      <h2 id={id}>{title ?? h.factsTitle}</h2>
      <dl>
        <div>
          <dt>{h.factIncorporated}</dt>
          <dd>
            {formatDate(ORG.filedAt, locale)}
            {', '}
            <bdi className="ltr">WY {ORG.wyomingId}</bdi>
          </dd>
        </div>
        <div>
          <dt>{h.factEin}</dt>
          <dd>{status.einStatus === 'issued' && status.einPublic ? <bdi className="ltr">{status.einPublic}</bdi> : t.timeline.ein.detail}</dd>
        </div>
        <div>
          <dt>{h.factExempt}</dt>
          <dd>{status.exemptStatus === 'approved' ? t.timeline.exempt.detailDone : status.exemptStatus === 'submitted' ? t.timeline.exempt.detailSubmitted : h.exemptRow}</dd>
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
      {cta && (
        <p style={{ marginBlock: '1.25rem 0' }}>
          <Link className="btn btn-secondary" href={`/${locale}/verification`}>
            {h.verifyCta} <Arrow />
          </Link>
        </p>
      )}
    </aside>
    </>
  );
}


/* ------------------------------------------------------------------ */
/* Page-specific side cards (inner pages no longer repeat the home ledger) */
/* ------------------------------------------------------------------ */

/** Projects page: the six pillars and how many published projects each has. */
export function PillarProjectsCard({ pillars, projects, t, locale }: { pillars: Pillar[]; projects: { pillarId: string }[]; t: Dictionary; locale: Locale }) {
  const c = t.cards;
  return (
    <aside className="facts side-card" aria-labelledby="by-pillar">
      <h2 id="by-pillar">{c.byPillarTitle}</h2>
      <dl>
        {pillars.map((p) => {
          const n = projects.filter((x) => x.pillarId === p.id).length;
          return (
            <div key={p.id}>
              <dt>
                <Link className="link-draw" href={`/${locale}/pillars/${p.slug}`}>{pick(p, 'title', locale)}</Link>
              </dt>
              <dd>{n ? c.count.replace('{n}', String(n)) : c.noneYet}</dd>
            </div>
          );
        })}
      </dl>
      <p className="small muted side-card-foot">{c.begins}</p>
      <Link className="link-draw link-arrow" href={`/${locale}/verification#how`}>
        {c.seeOrder} <Arrow style={{ display: 'inline' }} />
      </Link>
    </aside>
  );
}

/** Field updates page: the publishing rules are the page's main promise. */
export function PublishingRulesCard({ t, hours }: { t: Dictionary; hours: number }) {
  const c = t.cards;
  return (
    <aside className="facts side-card" aria-labelledby="publish-rules">
      <h2 id="publish-rules">{c.rulesTitle}</h2>
      <ol className="rule-list">
        {c.rules.map((r) => (
          <li key={r}>{r.replace('{hours}', String(hours))}</li>
        ))}
      </ol>
    </aside>
  );
}

/** Pillar page: this pillar's projects and what the organization is still waiting on. */
export function PillarStandCard({ status, projectCount, t, locale }: { status: PublicStatus; projectCount: number; t: Dictionary; locale: Locale }) {
  const c = t.cards;
  const s = t.home.stepsShort;
  const waiting = [
    status.einStatus !== 'issued' && s.ein,
    !status.bankAccountOpen && s.bank,
    status.exemptStatus !== 'approved' && s.exempt,
  ].filter(Boolean) as string[];
  return (
    <aside className="facts side-card" aria-labelledby="pillar-stands">
      <h2 id="pillar-stands">{t.home.pillarStands}</h2>
      <dl>
        <div>
          <dt>{c.standsProjects}</dt>
          <dd>{projectCount ? c.count.replace('{n}', String(projectCount)) : c.noneYet}</dd>
        </div>
        <div>
          <dt>{c.standsWaiting}</dt>
          <dd>{waiting.length ? waiting.join(', ') : c.standsReady}</dd>
        </div>
        <div>
          <dt>{c.standsBegins}</dt>
          <dd>{c.standsBeginsText}</dd>
        </div>
      </dl>
      <Link className="link-draw link-arrow side-card-link" href={`/${locale}/verification#how`}>
        {c.seeOrder} <Arrow style={{ display: 'inline' }} />
      </Link>
    </aside>
  );
}
