/** Server-component access to the request's Cloudflare bindings + services. */
import 'server-only';
import { getRequestContext } from '@cloudflare/next-on-pages';
import { createContext, type AppContext } from './context';

export function getAppContext(): AppContext | null {
  try {
    return createContext(getRequestContext().env as CloudflareEnv);
  } catch (e) {
    console.error('[rsc] bindings unavailable', e);
    return null;
  }
}

/** Resilient loader: public pages degrade to a safe fallback instead of a 500. */
export async function load<T>(fn: (ctx: AppContext) => Promise<T>, fallback: T): Promise<T> {
  const ctx = getAppContext();
  if (!ctx) return fallback;
  try {
    return await fn(ctx);
  } catch (e) {
    console.error('[rsc] load failed', e);
    return fallback;
  }
}
