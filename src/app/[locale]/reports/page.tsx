import { ExternalLabel } from '@/components/Icons';
import type { Metadata } from 'next';
import { resolveLocale, type LocaleParams } from '@/i18n/page';
import { pick } from '@/i18n/config';
import { getReports } from '@/lib/data';
import { formatDate, formatMoney } from '@/lib/format';
import { PageHead } from '@/components/Blocks';

export async function generateMetadata({ params }: LocaleParams): Promise<Metadata> {
  const { t } = await resolveLocale(params);
  return { title: t.reports.title, description: t.descriptions.reports };
}

export default async function ReportsPage({ params }: LocaleParams) {
  const { locale, t } = await resolveLocale(params);
  const reports = await getReports();
  const r = t.reports;
  return (
    <>
      <PageHead title={r.title} intro={r.intro} />
      <div className="wrap section" style={{ paddingBlockStart: 0 }}>
        <p className="notice small">{t.verification.controlsBody}</p>
        {reports.length === 0 ? (
          <div className="empty" style={{ marginBlockStart: '2rem' }}><p>{r.empty}</p></div>
        ) : (
          <div className="table-wrap" style={{ marginBlockStart: '2rem' }}>
            <table className="data">
              <thead>
                <tr>
                  <th scope="col">{r.period}</th>
                  <th scope="col" className="num">{r.received}</th>
                  <th scope="col" className="num">{r.program}</th>
                  <th scope="col" className="num">{r.admin}</th>
                  <th scope="col" className="num">{r.fundraising}</th>
                  <th scope="col" className="num">{r.spent}</th>
                  <th scope="col">{r.document}</th>
                </tr>
              </thead>
              <tbody>
                {reports.map((x) => (
                  <tr key={x.id}>
                    <th scope="row">
                      {pick(x, 'title', locale)}
                      <div className="muted small">
                        {t.reports.range.replace('{start}', formatDate(x.periodStart, locale)).replace('{end}', formatDate(x.periodEnd, locale))}
                      </div>
                      {pick(x, 'summary', locale) && <div className="small">{pick(x, 'summary', locale)}</div>}
                    </th>
                    <td className="num">{formatMoney(x.totalReceivedCents, locale)}</td>
                    <td className="num">{formatMoney(x.programSpentCents, locale)}</td>
                    <td className="num">{formatMoney(x.adminSpentCents, locale)}</td>
                    <td className="num">{formatMoney(x.fundraisingSpentCents, locale)}</td>
                    <td className="num">{formatMoney(x.totalSpentCents, locale)}</td>
                    <td>{x.documentUrl ? <a href={x.documentUrl} rel="noopener noreferrer" target="_blank"><ExternalLabel text="PDF" size={14} /> <span className="visually-hidden">{t.a11y.external}</span></a> : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
