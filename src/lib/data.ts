/** Server-side data access for pages, with safe fallbacks (donations always closed on failure). */
import 'server-only';
import { load } from '@/server/rsc';
import { DEFAULT_CONTACT, getPublicStatus, type PublicStatus } from '@/server/services/status';
import { listBoard, listFieldUpdates, listPillars, listProjects, listReports } from '@/server/services/content';
import { listPublicNetworks } from '@/server/services/donations';
import { BOARD, ORG } from './org';
import { getAppContext } from '@/server/rsc';
import { turnstileEnabled } from '@/server/security/turnstile';

export const FALLBACK_STATUS: PublicStatus = {
  legalName: ORG.legalName,
  legalForm: ORG.legalForm.en,
  jurisdiction: ORG.jurisdiction.en,
  wyomingId: ORG.wyomingId,
  filedAt: ORG.filedAt,
  einStatus: 'applied',
  einAppliedAt: '2026-11-19',
  einIssuedAt: null,
  einPublic: null,
  exemptStatus: 'in_preparation',
  irsDeterminationAt: null,
  bankAccountOpen: false,
  dualSignatureThresholdCents: ORG.dualSignatureThresholdUsd * 100,
  donations: { open: false, reasons: ['env_flag_off', 'admin_flag_off', 'ein_not_issued', 'irs_determination_pending', 'bank_account_not_open'] },
  updatedAt: ORG.packetDate,
  social: [],
  contact: DEFAULT_CONTACT,
};

/** Public Turnstile site key, only when the server will also enforce it. */
export function getTurnstileSiteKey(): string | null {
  const env = getAppContext()?.env;
  return env && turnstileEnabled(env) ? env.TURNSTILE_SITE_KEY! : null;
}

export const getStatus = () => load(async (ctx) => (await getPublicStatus(ctx)) ?? FALLBACK_STATUS, FALLBACK_STATUS);
export const getPillars = () => load(listPillars, []);

/** The vetting packet's board, shown only if the database cannot be read (governance is never blank). */
const FALLBACK_BOARD = BOARD.map((m, i) => ({ id: `fallback_${i}`, name: m.name, role: m.role.en, location: m.location?.en ?? null, note: m.note?.en ?? null, sortOrder: i + 1, published: true, createdAt: ORG.packetDate, updatedAt: ORG.packetDate }));
export const getBoard = () => load(listBoard, FALLBACK_BOARD);
export const getProjects = () => load(listProjects, []);
export const getUpdates = () => load(listFieldUpdates, []);
export const getReports = () => load(listReports, []);
/** Hours a field update waits before it is public (FIELD_PUBLISH_DELAY_HOURS, default 72). */
export const getPublishDelayHours = () => load(async (ctx) => Number(ctx.env.FIELD_PUBLISH_DELAY_HOURS ?? '72') || 72, 72);
export const getNetworks = (open: boolean) => load((ctx) => listPublicNetworks(ctx, open), []);
