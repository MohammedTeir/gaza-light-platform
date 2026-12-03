import type { Metadata } from 'next';
import { resolveLocale, type LocaleParams } from '@/i18n/page';
import { PageHead } from '@/components/Blocks';

export async function generateMetadata({ params }: LocaleParams): Promise<Metadata> {
  const { t } = await resolveLocale(params);
  return { title: t.privacy.title, description: t.descriptions.privacy };
}

export default async function PrivacyPage({ params }: LocaleParams) {
  const { t } = await resolveLocale(params);
  return (
    <>
      <PageHead title={t.privacy.title} />
      <div className="wrap section" style={{ paddingBlockStart: 0 }}>
        {t.privacy.body.map((p) => <p key={p}>{p}</p>)}
      </div>
    </>
  );
}
