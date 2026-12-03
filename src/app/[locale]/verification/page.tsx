import type { Metadata } from 'next';
import { resolveLocale, type LocaleParams } from '@/i18n/page';
import { getStatus } from '@/lib/data';
import { CONFIDENTIAL_RECORDS, ORG } from '@/lib/org';
import { formatDate } from '@/lib/format';
import { BoardList, LegalTimeline, PageHead, SectionTitle } from '@/components/Blocks';

export async function generateMetadata({ params }: LocaleParams): Promise<Metadata> {
  const { t } = await resolveLocale(params);
  return { title: t.verification.title, description: t.descriptions.verification };
}

export default async function VerificationPage({ params }: LocaleParams) {
  const { locale, t } = await resolveLocale(params);
  const s = await getStatus();
  const v = t.verification;
  const exemptText =
    s.exemptStatus === 'approved' ? `${v.exemptApproved} ${formatDate(s.irsDeterminationAt, locale)}.` : s.exemptStatus === 'submitted' ? v.exemptSubmitted : v.exemptPending;
  return (
    <>
      <PageHead title={v.title} intro={v.intro} />
      <div className="wrap with-toc">
        <nav className="toc" aria-labelledby="toc-title">
          <p id="toc-title" className="toc-title">{v.onThisPage}</p>
          <ol>
            {[
              ['legal', v.legalTitle],
              ['how', v.howTitle],
              ['board', v.boardTitle],
              ['controls', v.controlsTitle],
            ].map(([id, label]) => (
              <li key={id}>
                <a className="link-draw" href={`#${id}`}>{label}</a>
              </li>
            ))}
          </ol>
        </nav>
        <div className="toc-body">
        <section className="section" style={{ paddingBlockStart: 0 }} aria-labelledby="legal">
          <SectionTitle id="legal">{v.legalTitle}</SectionTitle>
          <dl className="deflist">
            <div><dt>{v.legalName}</dt><dd lang="en" dir="ltr" style={{ textAlign: 'start' }}>{ORG.legalName}</dd></div>
            <div><dt>{v.form}</dt><dd>{ORG.legalForm[locale]}</dd></div>
            <div><dt>{v.jurisdiction}</dt><dd>{ORG.jurisdiction[locale]}</dd></div>
            <div><dt>{v.filed}</dt><dd>{formatDate(ORG.filedAt, locale)}{locale === 'ar' ? '، ' : ', '}<bdi className="ltr">{ORG.filedTime}</bdi></dd></div>
            <div><dt>{v.wyomingId}</dt><dd><bdi className="ltr">{ORG.wyomingId}</bdi></dd></div>
            <div><dt>{v.agent}</dt><dd><bdi dir="ltr">{ORG.registeredAgent.name}, {ORG.registeredAgent.address}</bdi></dd></div>
            <div><dt>{v.mailing}</dt><dd><bdi dir="ltr">{ORG.mailingAddress}</bdi></dd></div>
            <div><dt>{v.ein}</dt><dd>{s.einStatus === 'issued' && s.einPublic ? <bdi className="ltr">{s.einPublic}</bdi> : v.einPending}</dd></div>
            <div><dt>{v.exempt}</dt><dd>{exemptText}</dd></div>
          </dl>
        </section>

        <section className="section grid-2" aria-labelledby="how">
          <div>
            <SectionTitle id="how">{v.howTitle}</SectionTitle>
            <p>{v.howBody}</p>
            <p>
              <a className="link-draw" href={ORG.verifyUrl} target="_blank" rel="noopener noreferrer">
                {v.howLink} <span className="visually-hidden">{t.a11y.external}</span>
              </a>
            </p>
          </div>
          <LegalTimeline status={s} t={t} />
        </section>

        <section className="section" aria-labelledby="board">
          <SectionTitle id="board">{v.boardTitle}</SectionTitle>
          <p className="muted">{v.boardNote}</p>
          <BoardList locale={locale} />
        </section>

        <section className="section grid-2" aria-labelledby="controls">
          <div>
            <SectionTitle id="controls">{v.controlsTitle}</SectionTitle>
            <p>{v.controlsBody}</p>
          </div>
          <div className="notice">
            <h3>{v.recordsTitle}</h3>
            <p>{v.recordsBody}</p>
            <ul>{CONFIDENTIAL_RECORDS[locale].map((r) => <li key={r}>{r}</li>)}</ul>
            <p className="small muted">{v.recordsEin}</p>
          </div>
        </section>
        <p className="small muted" style={{ paddingBlockEnd: 'var(--section)' }}>{v.sourceNote}</p>
        </div>
      </div>
    </>
  );
}
