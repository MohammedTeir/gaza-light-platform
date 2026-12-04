import type { Metadata } from 'next';
import { resolveLocale, type LocaleParams } from '@/i18n/page';
import { ORG } from '@/lib/org';
import { getStatus } from '@/lib/data';
import { PageHead } from '@/components/Blocks';
import { UiIcon } from '@/components/Icons';

export async function generateMetadata({ params }: LocaleParams): Promise<Metadata> {
  const { t } = await resolveLocale(params);
  return { title: t.contact.title, description: t.descriptions.contact };
}

export default async function ContactPage({ params }: LocaleParams) {
  const { t } = await resolveLocale(params);
  const c = t.contact;
  const ct = (await getStatus()).contact;
  return (
    <>
      <PageHead title={c.title} intro={c.intro} />
      <div className="wrap section" style={{ paddingBlockStart: 0 }}>
        <dl className="deflist deflist-icons">
          <div><dt><UiIcon name="phone" />{c.phone}</dt><dd><a href={`tel:${ct.phoneTel}`}><bdi className="ltr">{ct.phoneDisplay}</bdi></a></dd></div>
          <div><dt><UiIcon name="mail" />{c.email} ({c.general})</dt><dd><a href={`mailto:${ct.emailGeneral}`}>{ct.emailGeneral}</a></dd></div>
          <div><dt><UiIcon name="mail" />{c.email} ({c.president})</dt><dd><a href={`mailto:${ct.emailPresident}`}>{ct.emailPresident}</a></dd></div>
          <div><dt><UiIcon name="post" />{c.mail}</dt><dd><bdi dir="ltr">{ct.mailingAddress}</bdi></dd></div>
          <div><dt><UiIcon name="globe" />{c.website}</dt><dd><bdi className="ltr">{ORG.website}</bdi></dd></div>
        </dl>
      </div>
    </>
  );
}
