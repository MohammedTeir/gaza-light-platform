'use client';
/**
 * Fallback skeleton for routes without their own loading.tsx. The home page has no route
 * group of its own (Cloudflare's asset handler loops on chunk paths with parentheses),
 * so the hero shape is chosen here from the path.
 */
import { usePathname } from 'next/navigation';
import { PageSkeleton } from '@/components/Skeleton';

export default function Loading() {
  const path = usePathname() ?? '';
  return <PageSkeleton kind={/^\/[a-z]{2}\/?$/.test(path) ? 'home' : 'page'} />;
}
