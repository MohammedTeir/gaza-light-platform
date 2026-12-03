import type { Metadata } from 'next';
import { AdminApp } from '@/components/admin/AdminApp';
import { resolveLocale, type LocaleParams } from '@/i18n/page';

export async function generateMetadata({ params }: LocaleParams): Promise<Metadata> {
  const { locale } = await resolveLocale(params);
  return { title: 'Governance portal', robots: { index: false, follow: false } };
}

export default async function AdminPage({ params }: LocaleParams) {
  const { locale } = await resolveLocale(params);
  // Reserve the viewport so the footer does not jump when the client-side portal renders.
  return (
    <div className="admin-root">
      <AdminApp locale={locale} />
    </div>
  );
}
