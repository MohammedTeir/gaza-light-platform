/**
 * Social accounts the board can list in the footer (edited in the admin Status tab).
 * A link is accepted only if it is https and its host is exactly one of the network's
 * own hosts, so a look-alike domain (facebook.com.example) can never be saved.
 */
export const SOCIAL_NETWORKS = {
  facebook: { label: 'Facebook', hosts: ['facebook.com', 'www.facebook.com', 'm.facebook.com'] },
  instagram: { label: 'Instagram', hosts: ['instagram.com', 'www.instagram.com'] },
  x: { label: 'X', hosts: ['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com'] },
  linkedin: { label: 'LinkedIn', hosts: ['linkedin.com', 'www.linkedin.com'] },
  youtube: { label: 'YouTube', hosts: ['youtube.com', 'www.youtube.com'] },
  tiktok: { label: 'TikTok', hosts: ['tiktok.com', 'www.tiktok.com'] },
  whatsapp: { label: 'WhatsApp', hosts: ['wa.me', 'whatsapp.com', 'www.whatsapp.com', 'chat.whatsapp.com'] },
  telegram: { label: 'Telegram', hosts: ['t.me'] },
} as const;

export type SocialNetwork = keyof typeof SOCIAL_NETWORKS;
export const SOCIAL_KEYS = Object.keys(SOCIAL_NETWORKS) as SocialNetwork[];
export type SocialLink = { network: SocialNetwork; url: string };

export function isSocialUrl(network: SocialNetwork, url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !u.username && !u.password && !u.port && (SOCIAL_NETWORKS[network].hosts as readonly string[]).includes(u.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/** Stored JSON → ordered, re-validated list (tolerates a missing or malformed value). */
export function parseSocialLinks(raw: unknown): SocialLink[] {
  let obj: Record<string, unknown> = {};
  try {
    obj = typeof raw === 'string' ? JSON.parse(raw) : {};
  } catch {
    obj = {};
  }
  if (!obj || typeof obj !== 'object') return [];
  return SOCIAL_KEYS.flatMap((network) => {
    const url = obj[network];
    return typeof url === 'string' && isSocialUrl(network, url) ? [{ network, url }] : [];
  });
}
