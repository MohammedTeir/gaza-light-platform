/**
 * Deployment safety check for secrets. In production, the admin portal and the
 * waitlist refuse to run (HTTP 503, no secret values disclosed) when a secret is
 * missing, malformed, or still one of the published example values — e.g.
 * copied from .dev.vars.example. Public content keeps serving.
 */
export type ConfigProblem = 'HASH_PEPPER_MISSING' | 'HASH_PEPPER_EXAMPLE' | 'HASH_PEPPER_WEAK' | 'MFA_KEY_MISSING' | 'MFA_KEY_EXAMPLE' | 'MFA_KEY_INVALID';

/** Every example/test value that appears anywhere in this repository. */
export const EXAMPLE_SECRET_VALUES = new Set([
  'dev-only-pepper-change-me-0123456789abcdef',
  'test-pepper-0123456789abcdef0123456789',
  'ZGV2LW9ubHktbWZhLWtleS1jaGFuZ2UtbWUtMDAwMDA=',
]);
const looksLikeExample = (v: string) => EXAMPLE_SECRET_VALUES.has(v) || /change-?me|dev-only|example|placeholder/i.test(v) || (() => {
  try {
    return /change-?me|dev-only/i.test(atob(v));
  } catch {
    return false;
  }
})();

export function configProblems(env: Pick<CloudflareEnv, 'HASH_PEPPER' | 'MFA_ENCRYPTION_KEY'>): ConfigProblem[] {
  const out: ConfigProblem[] = [];
  const pepper = env.HASH_PEPPER ?? '';
  if (!pepper) out.push('HASH_PEPPER_MISSING');
  else if (looksLikeExample(pepper)) out.push('HASH_PEPPER_EXAMPLE');
  else if (pepper.length < 32) out.push('HASH_PEPPER_WEAK');

  const mfa = env.MFA_ENCRYPTION_KEY ?? '';
  if (!mfa) out.push('MFA_KEY_MISSING');
  else if (looksLikeExample(mfa)) out.push('MFA_KEY_EXAMPLE');
  else {
    let bytes = 0;
    try {
      bytes = atob(mfa).length;
    } catch {
      bytes = 0;
    }
    if (bytes !== 32) out.push('MFA_KEY_INVALID');
  }
  return out;
}

let warned = false;
/** Logs once per isolate (names only, never values). */
export function warnOnce(problems: ConfigProblem[]) {
  if (warned || problems.length === 0) return;
  warned = true;
  console.error(`[config] insecure or missing secrets: ${problems.join(', ')}. See README "Deploying".`);
}
