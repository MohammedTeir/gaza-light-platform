/**
 * Gaza Light — Cloudflare D1 schema (Drizzle ORM, SQLite dialect).
 *
 * Conventions
 * - Money is stored as integer minor units (cents) to avoid float drift.
 * - Content text is English only (`*En` columns; the Arabic columns were dropped
 *   in migration 0006).
 * - Timestamps are ISO-8601 strings (UTC) — portable and human-auditable.
 * - No beneficiary PII is modelled anywhere. Field data is aggregate-only and
 *   location is restricted to governorate level (see `REGIONS`).
 */
import { sql } from 'drizzle-orm';
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

const now = sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`;
const bool = (name: string) => integer(name, { mode: 'boolean' });

export const REGIONS = [
  'north_gaza',
  'gaza_city',
  'deir_al_balah',
  'khan_younis',
  'rafah',
  'undisclosed',
] as const;
export type Region = (typeof REGIONS)[number];

export const EIN_STATUSES = ['not_applied', 'applied', 'issued'] as const;
export const EXEMPT_STATUSES = ['not_applied', 'in_preparation', 'submitted', 'approved', 'denied'] as const;
export const PROJECT_STATUSES = ['planned', 'active', 'completed', 'paused'] as const;
export const MILESTONE_STATUSES = ['pending', 'in_progress', 'done'] as const;
export const PUBLISH_STATUSES = ['draft', 'published'] as const;
export const ADMIN_ROLES = ['super_admin', 'editor', 'finance', 'viewer'] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

/* ------------------------------------------------------------------ */
/* Organization status (singleton row, id = 1)                         */
/* ------------------------------------------------------------------ */
export const organizationStatus = sqliteTable('organization_status', {
  id: integer('id').primaryKey(),
  legalName: text('legal_name').notNull(),
  legalForm: text('legal_form').notNull(),
  jurisdiction: text('jurisdiction').notNull(),
  wyomingId: text('wyoming_id').notNull(),
  filedAt: text('filed_at').notNull(),
  einStatus: text('ein_status', { enum: EIN_STATUSES }).notNull().default('applied'),
  einAppliedAt: text('ein_applied_at'),
  einIssuedAt: text('ein_issued_at'),
  /** The EIN itself is public once issued (IRS letter is shared with partners). */
  einPublic: text('ein_public'),
  exemptStatus: text('exempt_status', { enum: EXEMPT_STATUSES }).notNull().default('in_preparation'),
  irsDeterminationAt: text('irs_determination_at'),
  bankAccountOpen: bool('bank_account_open').notNull().default(false),
  bankAccountOpenedAt: text('bank_account_opened_at'),
  /** Admin half of the two-key donation gate (env `DONATIONS_ENABLED` is the other). */
  donationsEnabled: bool('donations_enabled').notNull().default(false),
  donationsEnabledAt: text('donations_enabled_at'),
  /** When the board started the one-time "donations are open" notice. */
  donationsNoticeStartedAt: text('donations_notice_started_at'),
  dualSignatureThresholdCents: integer('dual_signature_threshold_cents').notNull().default(100000),
  /** Footer social accounts as JSON { network: https URL } (see src/lib/social.ts). Not part of the legal status. */
  socialLinks: text('social_links').notNull().default('{}'),
  /** Public contact points (edited in the admin Status tab; defaults are the vetting packet's). */
  phoneDisplay: text('phone_display').notNull().default('+1 (307) 288-2389'),
  phoneTel: text('phone_tel').notNull().default('+13072882389'),
  emailGeneral: text('email_general').notNull().default('contact@gazalight.org'),
  emailPresident: text('email_president').notNull().default('orren@gazalight.org'),
  mailingAddress: text('mailing_address').notNull().default('PO Box 67, Kinnear, WY 82516, USA'),
  updatedAt: text('updated_at').notNull().default(now),
  updatedBy: text('updated_by'),
});

/* ------------------------------------------------------------------ */
/* Board of directors (public governance list, edited by super admins)  */
/* ------------------------------------------------------------------ */
export const boardMembers = sqliteTable('board_members', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  role: text('role').notNull(),
  /** Only where the director has agreed to show one. */
  location: text('location'),
  note: text('note'),
  sortOrder: integer('sort_order').notNull().default(0),
  published: bool('published').notNull().default(true),
  createdAt: text('created_at').notNull().default(now),
  updatedAt: text('updated_at').notNull().default(now),
});

/* ------------------------------------------------------------------ */
/* Pillars                                                              */
/* ------------------------------------------------------------------ */
export const pillars = sqliteTable(
  'pillars',
  {
    id: text('id').primaryKey(),
    slug: text('slug').notNull(),
    sortOrder: integer('sort_order').notNull(),
    isFlagship: bool('is_flagship').notNull().default(false),
    icon: text('icon').notNull(),
    titleEn: text('title_en').notNull(),
    summaryEn: text('summary_en').notNull(),
    bodyEn: text('body_en').notNull().default(''),
    published: bool('published').notNull().default(true),
    createdAt: text('created_at').notNull().default(now),
    updatedAt: text('updated_at').notNull().default(now),
  },
  (t) => [uniqueIndex('pillars_slug_uq').on(t.slug)],
);

/* ------------------------------------------------------------------ */
/* Verified projects + milestones                                       */
/* ------------------------------------------------------------------ */
export const projects = sqliteTable(
  'projects',
  {
    id: text('id').primaryKey(),
    slug: text('slug').notNull(),
    pillarId: text('pillar_id').notNull().references(() => pillars.id),
    titleEn: text('title_en').notNull(),
    summaryEn: text('summary_en').notNull(),
    /** JSON array of strings. */
    objectivesEn: text('objectives_en').notNull().default('[]'),
    status: text('status', { enum: PROJECT_STATUSES }).notNull().default('planned'),
    region: text('region', { enum: REGIONS }).notNull().default('undisclosed'),
    currency: text('currency').notNull().default('USD'),
    fundingGoalCents: integer('funding_goal_cents').notNull().default(0),
    fundingAllocatedCents: integer('funding_allocated_cents').notNull().default(0),
    fundingSpentCents: integer('funding_spent_cents').notNull().default(0),
    startDate: text('start_date'),
    endDate: text('end_date'),
    verified: bool('verified').notNull().default(false),
    verifiedAt: text('verified_at'),
    verificationNoteEn: text('verification_note_en'),
    published: bool('published').notNull().default(false),
    createdAt: text('created_at').notNull().default(now),
    updatedAt: text('updated_at').notNull().default(now),
  },
  (t) => [uniqueIndex('projects_slug_uq').on(t.slug), index('projects_pillar_idx').on(t.pillarId)],
);

export const projectMilestones = sqliteTable(
  'project_milestones',
  {
    id: text('id').primaryKey(),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    sortOrder: integer('sort_order').notNull().default(0),
    titleEn: text('title_en').notNull(),
    status: text('status', { enum: MILESTONE_STATUSES }).notNull().default('pending'),
    targetDate: text('target_date'),
    completedAt: text('completed_at'),
  },
  (t) => [index('milestones_project_idx').on(t.projectId)],
);

/* ------------------------------------------------------------------ */
/* Field updates & distribution reports (aggregate, PII-free)           */
/* ------------------------------------------------------------------ */
export const fieldUpdates = sqliteTable(
  'field_updates',
  {
    id: text('id').primaryKey(),
    slug: text('slug').notNull(),
    kind: text('kind', { enum: ['dispatch', 'distribution'] }).notNull().default('dispatch'),
    projectId: text('project_id').references(() => projects.id),
    pillarId: text('pillar_id').references(() => pillars.id),
    titleEn: text('title_en').notNull(),
    bodyEn: text('body_en').notNull(),
    region: text('region', { enum: REGIONS }).notNull().default('undisclosed'),
    eventDate: text('event_date').notNull(),
    /** Aggregate count only — never names, ages, photos of identifiable minors, etc. */
    beneficiariesCount: integer('beneficiaries_count'),
    itemsSummaryEn: text('items_summary_en'),
    /** JSON array of PII-scanner findings recorded at last save. */
    piiFlags: text('pii_flags').notNull().default('[]'),
    piiReviewed: bool('pii_reviewed').notNull().default(false),
    status: text('status', { enum: PUBLISH_STATUSES }).notNull().default('draft'),
    publishedAt: text('published_at'),
    createdBy: text('created_by'),
    createdAt: text('created_at').notNull().default(now),
    updatedAt: text('updated_at').notNull().default(now),
  },
  (t) => [uniqueIndex('field_updates_slug_uq').on(t.slug), index('field_updates_pub_idx').on(t.status, t.publishedAt)],
);

/* ------------------------------------------------------------------ */
/* Financial transparency reports                                       */
/* ------------------------------------------------------------------ */
export const financialReports = sqliteTable(
  'financial_reports',
  {
    id: text('id').primaryKey(),
    slug: text('slug').notNull(),
    periodStart: text('period_start').notNull(),
    periodEnd: text('period_end').notNull(),
    titleEn: text('title_en').notNull(),
    summaryEn: text('summary_en').notNull().default(''),
    currency: text('currency').notNull().default('USD'),
    totalReceivedCents: integer('total_received_cents').notNull().default(0),
    totalSpentCents: integer('total_spent_cents').notNull().default(0),
    programSpentCents: integer('program_spent_cents').notNull().default(0),
    adminSpentCents: integer('admin_spent_cents').notNull().default(0),
    fundraisingSpentCents: integer('fundraising_spent_cents').notNull().default(0),
    documentUrl: text('document_url'),
    status: text('status', { enum: PUBLISH_STATUSES }).notNull().default('draft'),
    publishedAt: text('published_at'),
    createdAt: text('created_at').notNull().default(now),
    updatedAt: text('updated_at').notNull().default(now),
  },
  (t) => [uniqueIndex('financial_reports_slug_uq').on(t.slug)],
);

/* ------------------------------------------------------------------ */
/* Donations (dormant until the legal gate opens)                       */
/* ------------------------------------------------------------------ */
export const donationIntents = sqliteTable(
  'donation_intents',
  {
    id: text('id').primaryKey(),
    channel: text('channel', { enum: ['fiat', 'crypto'] }).notNull(),
    frequency: text('frequency', { enum: ['one_time', 'monthly'] }).notNull().default('one_time'),
    amountCents: integer('amount_cents'),
    currency: text('currency').notNull().default('USD'),
    pillarId: text('pillar_id').references(() => pillars.id),
    projectId: text('project_id').references(() => projects.id),
    status: text('status', { enum: ['created', 'pending', 'completed', 'failed', 'canceled'] })
      .notNull()
      .default('created'),
    /** Stripe identifiers only — card/donor details stay with the processor. */
    stripeSessionId: text('stripe_session_id'),
    ipHash: text('ip_hash'),
    createdAt: text('created_at').notNull().default(now),
    updatedAt: text('updated_at').notNull().default(now),
    completedAt: text('completed_at'),
  },
  (t) => [uniqueIndex('donation_intents_stripe_uq').on(t.stripeSessionId)],
);

/** Admin-configurable per-network settings; static metadata lives in code (registry.ts). */
export const cryptoNetworks = sqliteTable('crypto_networks', {
  id: text('id').primaryKey(),
  enabled: bool('enabled').notNull().default(false),
  receivingAddress: text('receiving_address'),
  /** Optional memo / tag shown to donors (not used by current networks, reserved). */
  memo: text('memo'),
  minConfirmations: integer('min_confirmations').notNull().default(1),
  updatedAt: text('updated_at').notNull().default(now),
  updatedBy: text('updated_by'),
});

export const cryptoTransactions = sqliteTable(
  'crypto_transactions',
  {
    id: text('id').primaryKey(),
    intentId: text('intent_id').references(() => donationIntents.id),
    networkId: text('network_id').notNull(),
    asset: text('asset').notNull(),
    /** Decimal string in the asset's display unit, as declared by the donor. */
    amount: text('amount'),
    txHash: text('tx_hash').notNull(),
    toAddress: text('to_address').notNull(),
    pillarId: text('pillar_id').references(() => pillars.id),
    projectId: text('project_id').references(() => projects.id),
    status: text('status', { enum: ['submitted', 'verified', 'rejected'] })
      .notNull()
      .default('submitted'),
    confirmations: integer('confirmations'),
    verificationNote: text('verification_note'),
    verifiedAt: text('verified_at'),
    verifiedBy: text('verified_by'),
    createdAt: text('created_at').notNull().default(now),
  },
  (t) => [
    uniqueIndex('crypto_tx_network_hash_uq').on(t.networkId, t.txHash),
    index('crypto_tx_status_idx').on(t.status),
  ],
);

/* ------------------------------------------------------------------ */
/* Waitlist                                                             */
/* ------------------------------------------------------------------ */
export const waitlistSubscribers = sqliteTable(
  'waitlist_subscribers',
  {
    id: text('id').primaryKey(),
    email: text('email').notNull(),
    /** Peppered SHA-256 of the normalised email: dedupe without scanning plaintext. */
    emailHash: text('email_hash').notNull(),
    locale: text('locale', { enum: ['en'] }).notNull().default('en'),
    /** JSON array of pillar slugs the subscriber cares about. */
    interests: text('interests').notNull().default('[]'),
    consentVersion: text('consent_version').notNull(),
    consentedAt: text('consented_at').notNull(),
    status: text('status', { enum: ['subscribed', 'unsubscribed'] }).notNull().default('subscribed'),
    unsubscribeTokenHash: text('unsubscribe_token_hash').notNull(),
    createdAt: text('created_at').notNull().default(now),
    unsubscribedAt: text('unsubscribed_at'),
    /** Set when the single "donations are open" notice was sent (one message, ever). */
    notifiedAt: text('notified_at'),
  },
  (t) => [uniqueIndex('waitlist_email_hash_uq').on(t.emailHash), uniqueIndex('waitlist_unsub_uq').on(t.unsubscribeTokenHash)],
);

/* ------------------------------------------------------------------ */
/* Admin users + audit log                                              */
/* ------------------------------------------------------------------ */
export const adminUsers = sqliteTable(
  'admin_users',
  {
    id: text('id').primaryKey(),
    email: text('email').notNull(),
    name: text('name').notNull(),
    role: text('role', { enum: ADMIN_ROLES }).notNull().default('viewer'),
    passwordHash: text('password_hash').notNull(),
    active: bool('active').notNull().default(true),
    failedLogins: integer('failed_logins').notNull().default(0),
    lockedUntil: text('locked_until'),
    lastLoginAt: text('last_login_at'),
    /** AES-GCM ciphertext of the base32 TOTP secret (key: MFA_ENCRYPTION_KEY). */
    totpSecretEnc: text('totp_secret_enc'),
    totpEnabled: bool('totp_enabled').notNull().default(false),
    /** JSON array of peppered hashes of unused single-use recovery codes. */
    recoveryCodes: text('recovery_codes').notNull().default('[]'),
    /** Bumped on MFA enable/reset or deactivation: invalidates every existing session. */
    sessionVersion: integer('session_version').notNull().default(1),
    createdAt: text('created_at').notNull().default(now),
  },
  (t) => [uniqueIndex('admin_users_email_uq').on(t.email)],
);

/**
 * Append-only, hash-chained audit log. UPDATE/DELETE are blocked by SQL
 * triggers (migration 0001) and every row commits to its predecessor's hash,
 * so tampering is detectable via `/api/admin/audit/verify`.
 */
export const auditLog = sqliteTable(
  'audit_log',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    at: text('at').notNull(),
    actorId: text('actor_id'),
    actorEmail: text('actor_email'),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id'),
    /** JSON: { before, after } with secrets redacted. */
    diff: text('diff').notNull().default('{}'),
    ipHash: text('ip_hash'),
    userAgent: text('user_agent'),
    prevHash: text('prev_hash').notNull(),
    hash: text('hash').notNull(),
  },
  (t) => [index('audit_entity_idx').on(t.entityType, t.entityId), uniqueIndex('audit_hash_uq').on(t.hash), uniqueIndex('audit_prev_hash_uq').on(t.prevHash)],
);

/* ------------------------------------------------------------------ */
/* Media (photos and video for projects and field updates)             */
/* ------------------------------------------------------------------ */
export const MEDIA_KINDS = ['image', 'video'] as const;
export const MEDIA_ROLES = ['gallery', 'cover'] as const;

/**
 * Files live in R2 (binding MEDIA); this row is the only way to reach them.
 * A file is public only when it is `ready`, privacy-confirmed by an editor,
 * and its parent project / field update is public (see services/media.ts).
 * Uploads are sanitized server-side: JPEG metadata segments are dropped and
 * MP4/MOV metadata boxes are neutralized; `sanitizeReport` records what went.
 */
export const mediaAssets = sqliteTable(
  'media_assets',
  {
    id: text('id').primaryKey(),
    projectId: text('project_id').references(() => projects.id),
    fieldUpdateId: text('field_update_id').references(() => fieldUpdates.id),
    kind: text('kind', { enum: MEDIA_KINDS }).notNull(),
    status: text('status', { enum: ['uploading', 'ready'] }).notNull().default('uploading'),
    role: text('role', { enum: MEDIA_ROLES }).notNull().default('gallery'),
    sortOrder: integer('sort_order').notNull().default(0),
    mime: text('mime').notNull(),
    sizeBytes: integer('size_bytes').notNull().default(0),
    width: integer('width'),
    height: integer('height'),
    /** R2 object keys. `thumbKey` for images, `posterKey` for videos. */
    mainKey: text('main_key'),
    thumbKey: text('thumb_key'),
    posterKey: text('poster_key'),
    /** R2 multipart upload id while a video is uploading. */
    uploadId: text('upload_id'),
    uploadKey: text('upload_key'),
    altEn: text('alt_en').notNull().default(''),
    captionEn: text('caption_en'),
    privacyConfirmed: bool('privacy_confirmed').notNull().default(false),
    privacyConfirmedBy: text('privacy_confirmed_by'),
    privacyConfirmedAt: text('privacy_confirmed_at'),
    /** JSON: what the sanitizer removed (segments / boxes, trailing bytes). */
    sanitizeReport: text('sanitize_report').notNull().default('{}'),
    createdBy: text('created_by'),
    createdAt: text('created_at').notNull().default(now),
    updatedAt: text('updated_at').notNull().default(now),
  },
  (t) => [index('media_project_idx').on(t.projectId, t.sortOrder), index('media_update_idx').on(t.fieldUpdateId, t.sortOrder)],
);

/* Type exports (names follow the platform data model). */
export type OrganizationStatus = typeof organizationStatus.$inferSelect;
export type Pillar = typeof pillars.$inferSelect;
export type BoardMember = typeof boardMembers.$inferSelect;
export type Project = typeof projects.$inferSelect;
export type ProjectMilestone = typeof projectMilestones.$inferSelect;
export type FieldUpdate = typeof fieldUpdates.$inferSelect;
export type FinancialReport = typeof financialReports.$inferSelect;
export type DonationIntent = typeof donationIntents.$inferSelect;
export type CryptoNetworkConfig = typeof cryptoNetworks.$inferSelect;
export type CryptoTransaction = typeof cryptoTransactions.$inferSelect;
export type WaitlistSubscriber = typeof waitlistSubscribers.$inferSelect;
export type AdminUser = typeof adminUsers.$inferSelect;
export type AuditLog = typeof auditLog.$inferSelect;
export type MediaAsset = typeof mediaAssets.$inferSelect;
