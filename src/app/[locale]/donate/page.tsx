import { UiIcon } from '@/components/Icons';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { resolveLocale, type LocaleParams } from '@/i18n/page';
import { pick } from '@/i18n/config';
import { getNetworks, getPillars, getProjects, getStatus, getTurnstileSiteKey } from '@/lib/data';
import { ORG } from '@/lib/org';
import { LegalTimeline, PageHead, SectionTitle } from '@/components/Blocks';
import { WaitlistForm } from '@/components/WaitlistForm';
import { DonationFlow } from '@/components/DonationFlow';

export async function generateMetadata({ params }: LocaleParams): Promise<Metadata> {
  const { t } = await resolveLocale(params);
  return { title: t.donate.title, description: t.descriptions.donate };
}

export default async function DonatePage({ params, searchParams }: LocaleParams & { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { locale, t } = await resolveLocale(params);
  const [status, pillars] = await Promise.all([getStatus(), getPillars()]);
  const d = t.donate;
  const pillarOptions = pillars.map((p) => ({ slug: p.slug, title: pick(p, 'title', locale) }));

  if (status.donations.open) {
    const [networks, projects, sp] = await Promise.all([getNetworks(true), getProjects(), searchParams]);
    // "Support this project" links preselect the designation (only if it names a real, published item).
    const want = (k: string) => (typeof sp[k] === 'string' ? (sp[k] as string) : '');
    const initialDesignation = projects.some((p) => p.slug === want('project'))
      ? `project:${want('project')}`
      : pillars.some((p) => p.slug === want('pillar'))
        ? `pillar:${want('pillar')}`
        : '';
    return (
      <>
        <PageHead title={d.open.heading} intro={d.open.taxNote} />
        <div className="wrap section" style={{ paddingBlockStart: 0 }}>
          <DonationFlow
            locale={locale}
            t={d.open}
            pillars={pillarOptions}
            initialDesignation={initialDesignation}
            projects={projects.map((p) => ({ slug: p.slug, title: pick(p, 'title', locale) }))}
            networks={networks.map((n) => ({ id: n.id, name: n.name[locale], kind: n.kind, chainId: n.chainId, assets: n.assets, receivingAddress: n.receivingAddress, warning: n.warning[locale], walletConnect: n.walletConnect }))}
          />
        </div>
      </>
    );
  }

  return (
    <>
      <PageHead title={d.title} />
      <div className="wrap">
        <section className="notice" aria-labelledby="closed" style={{ marginBlockEnd: 'var(--space-6)' }}>
          <h2 id="closed">{d.closed.heading}</h2>
          <p>{d.closed.body1}</p>
          <p>{d.closed.body2}</p>
        </section>
        <div className="grid-2">
          <section aria-labelledby="order">
            <SectionTitle id="order">{d.closed.orderTitle}</SectionTitle>
            <LegalTimeline status={status} t={t} />
            <p className="muted small">{d.closed.governance}</p>
          </section>
          <div style={{ display: 'grid', gap: 'var(--space-4)' }}>
            <section aria-labelledby="waitlist" style={{ border: '1px solid var(--line)', borderRadius: 'var(--radius)', padding: 'var(--space-3)', background: 'var(--paper-raised)' }}>
              <h2 id="waitlist" style={{ fontSize: 'var(--step-2)' }}>{d.waitlist.title}</h2>
              <p className="muted">{d.waitlist.body}</p>
              <WaitlistForm locale={locale} t={d.waitlist} pillars={pillarOptions} turnstileSiteKey={getTurnstileSiteKey()} nonce={(await headers()).get('x-nonce') ?? undefined} />
            </section>
            <section className="notice warn" aria-labelledby="scam">
              <h3 id="scam" className="icon-head"><UiIcon name="shield" width={24} height={24} />{d.closed.scamTitle}</h3>
              <p>{d.closed.scamBody}</p>
              <ul className="inline-list">
                <li><a href={`mailto:${status.contact.emailGeneral}`}>{status.contact.emailGeneral}</a></li>
                <li><a href={`tel:${status.contact.phoneTel}`}><bdi className="ltr">{status.contact.phoneDisplay}</bdi></a></li>
              </ul>
            </section>
          </div>
        </div>
        <div style={{ paddingBlockEnd: 'var(--section)' }} />
      </div>
    </>
  );
}
