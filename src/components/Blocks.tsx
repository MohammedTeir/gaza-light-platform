/** Server-rendered building blocks shared across pages. */
import Link from 'next/link';
import type { Dictionary } from '@/i18n/dictionaries/en';
import type { Locale } from '@/i18n/config';
import type { PublicStatus } from '@/server/services/status';
import { BOARD, ORG } from '@/lib/org';
import { formatDate } from '@/lib/format';
import { Arrow } from './Icons';

export function StatusStrip({ status, t, locale }: { status: PublicStatus; t: Dictionary; locale: Locale }) {
  return (
    <div className="status-strip on-ink" role="region" aria-label={t.nav.donate}>
      <div className="wrap">
        <span>
          <span className="dot" aria-hidden />
          {status.donations.open ? t.status.openShort : t.status.closedShort}
        </span>
        {!status.donations.open && <Link className="link-draw" href={`/${locale}/donate`}>{t.status.closedWhy}</Link>}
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

export function BoardList({ locale }: { locale: Locale }) {
  return (
    <ul className="board">
      {BOARD.map((m) => (
        <li key={m.name}>
          <span className="name" lang="en" dir="ltr">
            {m.name}
          </span>
          <span>{m.role[locale]}</span>
          {(m.location || m.note) && (
            <span className="muted small">{[m.location?.[locale], m.note?.[locale]].filter(Boolean).join(', ')}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

export function SiteFooter({ t, locale, status }: { t: Dictionary; locale: Locale; status: PublicStatus }) {
  return (
    <footer className="site-footer on-ink">
      <div className="wrap cols">
        <div>
          <img className="footer-logo" src="/brand/logo-horizontal-reverse.svg" alt="Gaza Light" width={118} height={56} />
          <p>{t.footer.legal}</p>
          <p>{status.exemptStatus === 'approved' ? t.footer.exempt : t.footer.notExempt}</p>
          <p className="muted">{t.footer.nonPartisan}</p>
        </div>
        <ul>
          <li>
            <a href={`tel:${ORG.phone.tel}`}>
              <bdi className="ltr">{ORG.phone.display}</bdi>
            </a>
          </li>
          <li>
            <a href={`mailto:${ORG.emails.general}`}>{ORG.emails.general}</a>
          </li>
        </ul>
        <ul>
          <li>
            <Link href={`/${locale}/verification`}>{t.nav.verification}</Link>
          </li>
          <li>
            <Link href={`/${locale}/reports`}>{t.nav.reports}</Link>
          </li>
          <li>
            <Link href={`/${locale}/privacy`}>{t.footer.privacy}</Link>
          </li>
          <li className="muted">
            {t.common.updated}: {formatDate(status.updatedAt, locale)}
          </li>
        </ul>
      </div>
    </footer>
  );
}

/**
 * "Where we stand today": the organization's legal status as a small ledger. The site's
 * central device; reused wherever a page would otherwise be empty.
 */
export function StatusLedger({ status, t, locale, id, title, cta = false, compactOnPhone = false }: { status: PublicStatus; t: Dictionary; locale: Locale; id: string; title?: string; cta?: boolean; compactOnPhone?: boolean }) {
  const h = t.home;
  return (
    <>
    {compactOnPhone && <StatusSteps status={status} t={t} locale={locale} title={title ?? h.factsTitle} />}
    <aside className={compactOnPhone ? 'facts facts-full' : 'facts'} aria-labelledby={id}>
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

/** Phones: the legal steps as one compact line of state marks with labels, linking to the details. */
function StatusSteps({ status, t, locale, title }: { status: PublicStatus; t: Dictionary; locale: Locale; title: string }) {
  const short = t.home.stepsShort as Record<string, string>;
  return (
    <nav className="steps-compact" aria-label={title}>
      <p className="steps-title">{title}</p>
      <ol>
        {legalSteps(status, t).map((s) => (
          <li key={s.key} data-state={s.state}>
            <span className="marker" aria-hidden />
            {short[s.key] ?? s.title}
            <span className="visually-hidden">: {t.timeline.states[s.state]}</span>
          </li>
        ))}
      </ol>
      <Link className="link-draw" href={`/${locale}/verification`}>
        {t.home.stepsDetails}
      </Link>
    </nav>
  );
}
