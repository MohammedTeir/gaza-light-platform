import type { Metadata } from 'next';
import { resolveLocale, type LocaleParams } from '@/i18n/page';
import { pick } from '@/i18n/config';
import { getStatus, getUpdates } from '@/lib/data';
import { formatDate, formatNumber } from '@/lib/format';
import { PageHead, StatusLedger } from '@/components/Blocks';
import { MediaGallery } from '@/components/Media';
import { HopeIcon } from '@/components/Icons';

export async function generateMetadata({ params }: LocaleParams): Promise<Metadata> {
  const { t } = await resolveLocale(params);
  return { title: t.updates.title, description: t.descriptions.updates };
}

export default async function UpdatesPage({ params }: LocaleParams) {
  const { locale, t } = await resolveLocale(params);
  const [updates, status] = await Promise.all([getUpdates(), getStatus()]);
  return (
    <>
      <PageHead title={t.updates.title} intro={t.updates.intro} />
      <div className="wrap section" style={{ paddingBlockStart: 0 }}>
        <p className="notice info small">{t.updates.privacy}</p>
        {updates.length === 0 && (
          <div className="grid-2" style={{ marginBlockStart: '2rem' }}>
            <div className="empty"><HopeIcon className="empty-icon" /><p>{t.updates.empty}</p></div>
            <StatusLedger status={status} t={t} locale={locale} id="updates-stand" compactOnPhone />
          </div>
        )}
        {updates.map((u) => (
          <article key={u.id} className="entry" id={u.slug}>
            <h2 className="entry-title">{pick(u, 'title', locale)}</h2>
            <div className="meta">
              <time dateTime={u.eventDate}>{formatDate(u.eventDate, locale)}</time>
              <span className="chip">{u.kind === 'distribution' ? t.updates.distribution : t.updates.dispatch}</span>
              <span>{t.regions[u.region]}</span>
            </div>
            {pick(u, 'body', locale)
              .split(/\n{2,}/)
              .map((para, i) => (
                <p key={i}>{para}</p>
              ))}
            <MediaGallery items={u.media} locale={locale} t={t} headingLevel="h3" />
            {(u.beneficiariesCount != null || pick(u, 'itemsSummary', locale)) && (
              <dl className="deflist">
                {u.beneficiariesCount != null && (
                  <div>
                    <dt>{t.updates.beneficiaries}</dt>
                    <dd>{formatNumber(u.beneficiariesCount, locale)}</dd>
                  </div>
                )}
                {pick(u, 'itemsSummary', locale) && (
                  <div>
                    <dt>{t.updates.distribution}</dt>
                    <dd>{pick(u, 'itemsSummary', locale)}</dd>
                  </div>
                )}
              </dl>
            )}
          </article>
        ))}
      </div>
    </>
  );
}
