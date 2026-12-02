import { resolveLocale, type LocaleParams } from '@/i18n/page';
import { PageHead } from '@/components/Blocks';
import { UnsubscribeButton } from '@/components/WaitlistForm';

export default async function UnsubscribePage({ params }: LocaleParams) {
  const { t } = await resolveLocale(params);
  return (
    <>
      <PageHead title={t.unsubscribe.title} />
      <div className="wrap section" style={{ paddingBlockStart: 0 }}>
        <UnsubscribeButton t={t.unsubscribe} />
      </div>
    </>
  );
}
