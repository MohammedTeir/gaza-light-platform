import type { Metadata } from 'next';
import { AdminApp } from '@/components/admin/AdminApp';
import '@/components/admin/admin.css';
import { resolveLocale, type LocaleParams } from '@/i18n/page';

export async function generateMetadata({ params }: LocaleParams): Promise<Metadata> {
  const { locale } = await resolveLocale(params);
  return { title: 'Governance portal', robots: { index: false, follow: false } };
}

export default async function AdminPage({ params }: LocaleParams) {
  const { locale } = await resolveLocale(params);
  // Full-screen app (admin.css hides the public chrome); the viewport is reserved while it renders.
  return (
    <div className="admin-root admin-app">
      <AdminApp locale={locale} />
    </div>
  );
}
