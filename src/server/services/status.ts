/**
 * Organization legal status + the two-key donation gate.
 *
 * Donations are open ONLY when every condition holds:
 *   1. env DONATIONS_ENABLED === "true"         (deploy-time legal ceiling)
 *   2. organization_status.donations_enabled     (board toggle in admin)
 *   3. EIN issued
 *   4. IRS 501(c)(3) determination letter received (exempt_status = approved)
 *   5. Bank account open
 * This mirrors the vetting packet: "Gaza Light accepts no donations … until
 * the IRS determination letter arrives", bank account after EIN, in that order.
 */
import { parseSocialLinks, type SocialLink } from '../../lib/social';
import { eq } from 'drizzle-orm';
import { organizationStatus, type OrganizationStatus } from '../db/schema';
import { cached, CACHE_KEYS } from '../cache/kv';
import type { AppContext } from '../context';

export type GateReason = 'env_flag_off' | 'admin_flag_off' | 'ein_not_issued' | 'irs_determination_pending' | 'bank_account_not_open';
export type DonationGate = { open: boolean; reasons: GateReason[] };

export function prerequisiteGaps(s: Pick<OrganizationStatus, 'einStatus' | 'exemptStatus' | 'bankAccountOpen'>): GateReason[] {
  const r: GateReason[] = [];
  if (s.einStatus !== 'issued') r.push('ein_not_issued');
  if (s.exemptStatus !== 'approved') r.push('irs_determination_pending');
  if (!s.bankAccountOpen) r.push('bank_account_not_open');
  return r;
}

export function evaluateDonationGate(s: OrganizationStatus | null | undefined, envFlag: string | undefined): DonationGate {
  const reasons: GateReason[] = [];
  if (envFlag !== 'true') reasons.push('env_flag_off');
  if (!s) return { open: false, reasons: [...reasons, 'admin_flag_off', 'ein_not_issued', 'irs_determination_pending', 'bank_account_not_open'] };
  if (!s.donationsEnabled) reasons.push('admin_flag_off');
  reasons.push(...prerequisiteGaps(s));
  return { open: reasons.length === 0, reasons };
}

export async function loadStatus(ctx: AppContext): Promise<OrganizationStatus | null> {
  const rows = await ctx.db.select().from(organizationStatus).where(eq(organizationStatus.id, 1)).limit(1);
  return rows[0] ?? null;
}

export type PublicStatus = {
  legalName: string;
  legalForm: string;
  jurisdiction: string;
  wyomingId: string;
  filedAt: string;
  einStatus: OrganizationStatus['einStatus'];
  einAppliedAt: string | null;
  einIssuedAt: string | null;
  einPublic: string | null;
  exemptStatus: OrganizationStatus['exemptStatus'];
  irsDeterminationAt: string | null;
  bankAccountOpen: boolean;
  dualSignatureThresholdCents: number;
  donations: DonationGate;
  updatedAt: string;
  /** Footer social accounts; only networks with a saved, valid link. */
  social: SocialLink[];
  contact: PublicContact;
};

export type PublicContact = { phoneDisplay: string; phoneTel: string; emailGeneral: string; emailPresident: string; mailingAddress: string };

/** Vetting-packet contact points; used when the row predates migration 0008 or the database is unreachable. */
export const DEFAULT_CONTACT: PublicContact = {
  phoneDisplay: '+1 (307) 288-2389',
  phoneTel: '+13072882389',
  emailGeneral: 'contact@gazalight.org',
  emailPresident: 'orren@gazalight.org',
  mailingAddress: 'PO Box 67, Kinnear, WY 82516, USA',
};

export function contactOf(s: Partial<OrganizationStatus> | null | undefined): PublicContact {
  return {
    phoneDisplay: s?.phoneDisplay || DEFAULT_CONTACT.phoneDisplay,
    phoneTel: s?.phoneTel || DEFAULT_CONTACT.phoneTel,
    emailGeneral: s?.emailGeneral || DEFAULT_CONTACT.emailGeneral,
    emailPresident: s?.emailPresident || DEFAULT_CONTACT.emailPresident,
    mailingAddress: s?.mailingAddress || DEFAULT_CONTACT.mailingAddress,
  };
}

export function toPublicStatus(s: OrganizationStatus, envFlag: string | undefined): PublicStatus {
  return {
    legalName: s.legalName,
    legalForm: s.legalForm,
    jurisdiction: s.jurisdiction,
    wyomingId: s.wyomingId,
    filedAt: s.filedAt,
    einStatus: s.einStatus,
    einAppliedAt: s.einAppliedAt,
    einIssuedAt: s.einIssuedAt,
    einPublic: s.einStatus === 'issued' ? s.einPublic : null,
    exemptStatus: s.exemptStatus,
    irsDeterminationAt: s.irsDeterminationAt,
    bankAccountOpen: s.bankAccountOpen,
    dualSignatureThresholdCents: s.dualSignatureThresholdCents,
    donations: evaluateDonationGate(s, envFlag),
    updatedAt: s.updatedAt,
    social: parseSocialLinks((s as { socialLinks?: unknown }).socialLinks),
    contact: contactOf(s),
  };
}

/** Cached public read (KV, 5 min). Fails safe: no row ⇒ donations closed. */
export async function getPublicStatus(ctx: AppContext): Promise<PublicStatus | null> {
  const s = await cached(ctx.kv, CACHE_KEYS.status, 300, () => loadStatus(ctx));
  return s ? toPublicStatus(s, ctx.env.DONATIONS_ENABLED) : null;
}

/** Authoritative (uncached) gate — used before any money-moving action. */
export async function getLiveDonationGate(ctx: AppContext): Promise<DonationGate> {
  return evaluateDonationGate(await loadStatus(ctx), ctx.env.DONATIONS_ENABLED);
}
