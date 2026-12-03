import type { Metadata } from 'next';
import { resolveLocale, type LocaleParams } from '@/i18n/page';
import { ORG } from '@/lib/org';
import { PageHead } from '@/components/Blocks';

export async function generateMetadata({ params }: LocaleParams): Promise<Metadata> {
  const { t } = await resolveLocale(params);
  return { title: t.contact.title, description: t.descriptions.contact };
}

export default async function ContactPage({ params }: LocaleParams) {
  const { t } = await resolveLocale(params);
  const c = t.contact;
  return (
    <>
      <PageHead title={c.title} intro={c.intro} />
      <div className="wrap section" style={{ paddingBlockStart: 0 }}>
        <dl className="deflist">
          <div><dt>{c.phone}</dt><dd><a href={`tel:${ORG.phone.tel}`}><bdi className="ltr">{ORG.phone.display}</bdi></a></dd></div>
          <div><dt>{c.email} ({c.general})</dt><dd><a href={`mailto:${ORG.emails.general}`}>{ORG.emails.general}</a></dd></div>
          <div><dt>{c.email} ({c.president})</dt><dd><a href={`mailto:${ORG.emails.president}`}>{ORG.emails.president}</a></dd></div>
          <div><dt>{c.mail}</dt><dd><bdi dir="ltr">{ORG.mailingAddress}</bdi></dd></div>
          <div><dt>{c.website}</dt><dd><bdi className="ltr">{ORG.website}</bdi></dd></div>
        </dl>
      </div>
    </>
  );
}
