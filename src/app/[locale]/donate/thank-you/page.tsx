import { resolveLocale, type LocaleParams } from '@/i18n/page';
import { PageHead } from '@/components/Blocks';

export default async function ThankYou({ params }: LocaleParams) {
  const { t } = await resolveLocale(params);
  return <PageHead title={t.donate.thanks.title} intro={t.donate.thanks.body} />;
}
