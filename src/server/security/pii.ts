/**
 * Privacy-first field data guard.
 *
 * Scans bilingual field-update text for patterns that could identify
 * beneficiaries or expose field teams: phone numbers, emails, precise
 * coordinates, ID-like digit runs, street addresses and "named person" cues.
 * Findings BLOCK publication until an editor explicitly confirms review
 * (`piiReviewed`) — and coordinates/phones/emails/ID numbers block outright.
 */
export type PiiFinding = { kind: PiiKind; sample: string; blocking: boolean };
export type PiiKind = 'email' | 'phone' | 'coordinates' | 'id_number' | 'street_address' | 'named_person' | 'url_with_query';

// Arabic-Indic and Eastern Arabic-Indic digits are normalised before matching.
function normaliseDigits(s: string): string {
  return s
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

const RULES: { kind: PiiKind; re: RegExp; blocking: boolean }[] = [
  { kind: 'email', re: /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu, blocking: true },
  { kind: 'coordinates', re: /-?\d{1,3}\.\d{3,}\s*[,،\s]\s*-?\d{1,3}\.\d{3,}/g, blocking: true },
  { kind: 'phone', re: /(?:\+|00)?\d[\d\s().-]{7,}\d/g, blocking: true },
  { kind: 'id_number', re: /\b\d{9}\b/g, blocking: true },
  { kind: 'url_with_query', re: /https?:\/\/\S+\?\S+/gi, blocking: false },
  { kind: 'street_address', re: /\b(street|st\.|road|rd\.|block|building|apt|apartment)\s*#?\d+|(شارع|عمارة|بناية|شقة|مربع)\s*\d+/giu, blocking: false },
  {
    kind: 'named_person',
    re: /\b(Mr|Mrs|Ms|Miss|Dr)\.?\s+[A-Z][a-z]+|\b(named|called|whose name is)\s+[A-Z][a-z]+|(الطفل|الطفلة|اليتيم|اليتيمة|السيد|السيدة|الحاج|الحاجة|أم|أبو)\s+[ء-ي]{3,}/gu,
    blocking: false,
  },
];

export function scanPii(...texts: (string | null | undefined)[]): PiiFinding[] {
  const out: PiiFinding[] = [];
  const seen = new Set<string>();
  for (const raw of texts) {
    if (!raw) continue;
    const text = normaliseDigits(raw);
    for (const { kind, re, blocking } of RULES) {
      for (const m of text.matchAll(re)) {
        // Year ranges / ordinary counts like "1,200" are not phones.
        if (kind === 'phone' && m[0].replace(/\D/g, '').length < 9) continue;
        const sample = m[0].length > 4 ? `${m[0].slice(0, 2)}…${m[0].slice(-2)}` : '…';
        const key = `${kind}:${m[0]}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ kind, sample, blocking });
      }
    }
  }
  return out;
}

export function publicationBlockers(findings: PiiFinding[], reviewed: boolean): PiiFinding[] {
  return findings.filter((f) => f.blocking || !reviewed);
}
