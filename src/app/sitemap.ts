import type { MetadataRoute } from 'next';
import { getPillars, getProjects } from '@/lib/data';
import { SITE } from '@/lib/meta';

// Built per request from live D1 data (published pillars and projects only).
export const dynamic = 'force-dynamic';

const STATIC = ['', '/pillars', '/projects', '/updates', '/reports', '/verification', '/donate', '/contact', '/privacy'];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [pillars, projects] = await Promise.all([getPillars(), getProjects()]);
  const paths = [...STATIC, ...pillars.map((p) => `/pillars/${p.slug}`), ...projects.map((p) => `/projects/${p.slug}`)];
  return paths.map((p) => ({
    url: `${SITE}/en${p}`,
    alternates: { languages: { en: `${SITE}/en${p}`, ar: `${SITE}/ar${p}` } },
  }));
}
