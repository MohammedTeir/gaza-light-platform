/** Zod schemas for every API input. Strict objects: unknown keys are rejected. */
import { z } from 'zod';
import { CONFIRM_PHRASES } from '../lib/confirm';
import { isSocialUrl, SOCIAL_KEYS, type SocialNetwork } from '../lib/social';
import { ADMIN_ROLES, EIN_STATUSES, EXEMPT_STATUSES, MEDIA_KINDS, MEDIA_ROLES, MILESTONE_STATUSES, PROJECT_STATUSES, PUBLISH_STATUSES, REGIONS } from './db/schema';

const slug = z.string().trim().min(2).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'lowercase-kebab-case');
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD');
const text = (max: number) => z.string().trim().max(max);
const reqText = (max: number) => z.string().trim().min(1).max(max);
const cents = z.number().int().min(0).max(1_000_000_000_00);
const httpsUrl = z.string().url().max(500).refine((u) => u.startsWith('https://'), 'must be https');

export const localeSchema = z.enum(['en']);

export const waitlistInput = z.strictObject({
  email: z.string().trim().toLowerCase().email().max(254),
  locale: localeSchema.default('en'),
  interests: z.array(slug).max(6).default([]),
  consent: z.literal(true, { message: 'consent is required' }),
  /** Honeypot: must be empty. Bots fill every field. */
  website: z.string().max(0).optional().default(''),
  turnstileToken: z.string().max(2048).optional(),
});

export const loginInput = z.strictObject({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(256),
});

export const passwordChangeInput = z.strictObject({
  currentPassword: z.string().min(1).max(256),
  newPassword: z.string().min(14, 'use at least 14 characters').max(256),
  /** A current 6-digit code from the authenticator app (recovery codes are not accepted here). */
  code: z.string().trim().regex(/^\d{6}$/, 'enter the 6-digit code'),
});

export const mfaCodeInput = z.strictObject({
  /** 6-digit TOTP code or a recovery code (XXXXX-XXXXX). */
  code: z.string().trim().min(6).max(16),
});

export const pillarInput = z.strictObject({
  slug,
  sortOrder: z.number().int().min(0).max(100),
  isFlagship: z.boolean().default(false),
  icon: z.enum(['child', 'water', 'food', 'medical', 'shelter', 'education']),
  titleEn: reqText(120),
  summaryEn: reqText(400),
  bodyEn: text(8000).default(''),
  published: z.boolean().default(true),
});

export const projectInput = z
  .strictObject({
    slug,
    pillarId: reqText(64),
    titleEn: reqText(160),
    summaryEn: reqText(600),
    objectivesEn: z.array(reqText(300)).max(20).default([]),
    status: z.enum(PROJECT_STATUSES).default('planned'),
    region: z.enum(REGIONS).default('undisclosed'),
    currency: z.literal('USD').default('USD'),
    fundingGoalCents: cents.default(0),
    fundingAllocatedCents: cents.default(0),
    fundingSpentCents: cents.default(0),
    startDate: isoDate.nullable().optional(),
    endDate: isoDate.nullable().optional(),
    verified: z.boolean().default(false),
    verificationNoteEn: text(600).nullable().optional(),
    published: z.boolean().default(false),
    milestones: z
      .array(
        z.strictObject({
          titleEn: reqText(200),
          status: z.enum(MILESTONE_STATUSES).default('pending'),
          targetDate: isoDate.nullable().optional(),
        }),
      )
      .max(30)
      .default([]),
  })
  .refine((p) => p.fundingSpentCents <= p.fundingAllocatedCents || p.fundingAllocatedCents === 0, {
    message: 'spent cannot exceed allocated',
    path: ['fundingSpentCents'],
  })
  .refine((p) => !p.verified || (p.verificationNoteEn), {
    message: 'verified projects need a verification note',
    path: ['verificationNoteEn'],
  });

export const fieldUpdateInput = z.strictObject({
  slug,
  kind: z.enum(['dispatch', 'distribution']).default('dispatch'),
  projectId: z.string().max(64).nullable().optional(),
  pillarId: z.string().max(64).nullable().optional(),
  titleEn: reqText(160),
  bodyEn: reqText(8000),
  region: z.enum(REGIONS).default('undisclosed'),
  eventDate: isoDate,
  beneficiariesCount: z.number().int().min(0).max(10_000_000).nullable().optional(),
  itemsSummaryEn: text(600).nullable().optional(),
  piiReviewed: z.boolean().default(false),
  status: z.enum(PUBLISH_STATUSES).default('draft'),
});

export const financialReportInput = z
  .strictObject({
    slug,
    periodStart: isoDate,
    periodEnd: isoDate,
    titleEn: reqText(160),
    summaryEn: text(4000).default(''),
    currency: z.literal('USD').default('USD'),
    totalReceivedCents: cents.default(0),
    totalSpentCents: cents.default(0),
    programSpentCents: cents.default(0),
    adminSpentCents: cents.default(0),
    fundraisingSpentCents: cents.default(0),
    documentUrl: httpsUrl.nullable().optional(),
    status: z.enum(PUBLISH_STATUSES).default('draft'),
  })
  .refine((r) => r.periodEnd >= r.periodStart, { message: 'periodEnd before periodStart', path: ['periodEnd'] })
  .refine((r) => r.programSpentCents + r.adminSpentCents + r.fundraisingSpentCents === r.totalSpentCents, {
    message: 'program + admin + fundraising must equal total spent',
    path: ['totalSpentCents'],
  });

export const statusInput = z.strictObject({
  einStatus: z.enum(EIN_STATUSES).optional(),
  einIssuedAt: isoDate.nullable().optional(),
  einPublic: z.string().regex(/^\d{2}-\d{7}$/, 'EIN format NN-NNNNNNN').nullable().optional(),
  exemptStatus: z.enum(EXEMPT_STATUSES).optional(),
  irsDeterminationAt: isoDate.nullable().optional(),
  bankAccountOpen: z.boolean().optional(),
  bankAccountOpenedAt: isoDate.nullable().optional(),
});

/** Footer social accounts: each value is an https URL on that network's own host, or null to remove it. */
export const socialLinksInput = z
  .strictObject(Object.fromEntries(SOCIAL_KEYS.map((k) => [k, z.string().trim().max(300).nullable().optional()])) as Record<SocialNetwork, z.ZodOptional<z.ZodNullable<z.ZodString>>>)
  .superRefine((v, ctx) => {
    for (const k of SOCIAL_KEYS) {
      const url = v[k];
      if (url && !isSocialUrl(k, url)) ctx.addIssue({ code: 'custom', path: [k], message: 'not a link to this network' });
    }
  });

/** Public contact points shown across the site, in the email footer and in JSON-LD. */
export const contactInput = z.strictObject({
  phoneDisplay: reqText(40).regex(/^[+\d][\d ()\-.]{6,38}$/, 'phone as people should read it'),
  phoneTel: z.string().trim().regex(/^\+[1-9]\d{6,14}$/, 'international format, e.g. +13072882389'),
  emailGeneral: z.string().trim().toLowerCase().email().max(254),
  emailPresident: z.string().trim().toLowerCase().email().max(254),
  mailingAddress: reqText(200),
});

/** A director on the public governance list. Never a personal phone, email or street address. */
export const boardMemberInput = z.strictObject({
  name: reqText(120),
  role: reqText(160),
  location: text(120).nullable().optional(),
  note: text(200).nullable().optional(),
  sortOrder: z.number().int().min(0).max(100).default(0),
  published: z.boolean().default(true),
});

export const donationToggleInput = z.strictObject({
  enabled: z.boolean(),
  /** Typed confirmation guards against accidental clicks. */
  confirm: z.literal(CONFIRM_PHRASES.en).optional(),
});

export const networkConfigInput = z.strictObject({
  enabled: z.boolean(),
  receivingAddress: z.string().trim().max(128).nullable(),
  minConfirmations: z.number().int().min(1).max(500),
});

export const fiatCheckoutInput = z.strictObject({
  amountCents: z.number().int().min(500).max(10_000_000),
  currency: z.literal('USD').default('USD'),
  frequency: z.enum(['one_time', 'monthly']),
  pillarSlug: slug.nullable().optional(),
  projectSlug: slug.nullable().optional(),
  locale: localeSchema.default('en'),
});

export const cryptoSubmitInput = z.strictObject({
  networkId: z.string().max(32),
  asset: z.string().max(12),
  amount: z.string().regex(/^\d+(\.\d+)?$/).max(40).optional(),
  txHash: z.string().trim().max(128),
  pillarSlug: slug.nullable().optional(),
  projectSlug: slug.nullable().optional(),
});

export const cryptoReviewInput = z.strictObject({
  status: z.enum(['verified', 'rejected']),
  note: reqText(500),
});

export const adminUserInput = z.strictObject({
  email: z.string().trim().toLowerCase().email().max(254),
  name: reqText(120),
  role: z.enum(ADMIN_ROLES),
  password: z.string().min(14, 'use at least 14 characters').max(256),
});

export const adminUserPatch = z.strictObject({
  role: z.enum(ADMIN_ROLES).optional(),
  active: z.boolean().optional(),
});

/* Media (photos / video). Files themselves are sent as raw bodies, not JSON. */
export const mediaCreateInput = z.strictObject({
  parentType: z.enum(['project', 'field_update']),
  parentId: reqText(64),
  kind: z.enum(MEDIA_KINDS),
  sizeBytes: z.number().int().min(1).max(200 * 1024 * 1024),
});

export const mediaPatchInput = z.strictObject({
  altEn: text(300).optional(),
  captionEn: text(500).nullable().optional(),
  role: z.enum(MEDIA_ROLES).optional(),
  sortOrder: z.number().int().min(0).max(999).optional(),
  privacyConfirmed: z.boolean().optional(),
});

export const mediaCompleteInput = z.strictObject({
  parts: z
    .array(z.strictObject({ partNumber: z.number().int().min(1).max(10_000), etag: z.string().min(1).max(200) }))
    .min(1)
    .max(100),
});
