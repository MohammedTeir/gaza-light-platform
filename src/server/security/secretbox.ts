/**
 * AES-256-GCM encryption for secrets at rest (TOTP seeds), keyed by
 * MFA_ENCRYPTION_KEY (base64 of 32 random bytes). Format: v1.<ivB64>.<ctB64>
 */
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function key(raw: string | undefined, usage: KeyUsage) {
  if (!raw) throw new Error('MFA_ENCRYPTION_KEY is not configured');
  const bytes = unb64(raw);
  if (bytes.length !== 32) throw new Error('MFA_ENCRYPTION_KEY must be base64 of 32 bytes');
  return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, [usage]);
}

export async function seal(keyB64: string | undefined, plaintext: string): Promise<string> {
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(keyB64, 'encrypt'), new TextEncoder().encode(plaintext)));
  return `v1.${b64(iv)}.${b64(ct)}`;
}

export async function open(keyB64: string | undefined, sealed: string): Promise<string> {
  const [v, ivB64, ctB64] = sealed.split('.');
  if (v !== 'v1' || !ivB64 || !ctB64) throw new Error('bad sealed value');
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(ivB64) }, await key(keyB64, 'decrypt'), unb64(ctB64));
  return new TextDecoder().decode(pt);
}
