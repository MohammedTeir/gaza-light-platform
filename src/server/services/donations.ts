/**
 * Donation engine (fiat + multi-chain crypto). Every entry point re-checks the
 * LIVE (uncached) legal gate first, so a stale edge cache can never open it.
 */
import { and, eq } from 'drizzle-orm';
import { cryptoNetworks, cryptoTransactions, donationIntents, pillars, projects } from '../db/schema';
import { cached, CACHE_KEYS } from '../cache/kv';
import { newId } from '../security/hash';
import { getLiveDonationGate } from './status';
import { createCheckoutSession } from './stripe';
import { getNetwork, NETWORKS, type NetworkMeta } from './crypto/registry';
import { ADDRESS_VALIDATORS, TX_HASH_VALIDATORS } from './crypto/validate';
import type { AppContext } from '../context';

export class DonationError extends Error {
  constructor(public code: string, public httpStatus: 400 | 403 | 404 | 409 | 503, message?: string) {
    super(message ?? code);
  }
}

export async function assertDonationsOpen(ctx: AppContext) {
  const gate = await getLiveDonationGate(ctx);
  if (!gate.open) throw new DonationError('DONATIONS_NOT_OPEN', 403, 'Donations are not open yet.');
}

async function resolveDesignation(ctx: AppContext, pillarSlug?: string | null, projectSlug?: string | null) {
  let pillarId: string | null = null;
  let projectId: string | null = null;
  if (projectSlug) {
    const p = await ctx.db.select({ id: projects.id, pillarId: projects.pillarId }).from(projects).where(and(eq(projects.slug, projectSlug), eq(projects.published, true))).limit(1);
    if (!p[0]) throw new DonationError('UNKNOWN_PROJECT', 404);
    projectId = p[0].id;
    pillarId = p[0].pillarId;
  } else if (pillarSlug) {
    const p = await ctx.db.select({ id: pillars.id }).from(pillars).where(eq(pillars.slug, pillarSlug)).limit(1);
    if (!p[0]) throw new DonationError('UNKNOWN_PILLAR', 404);
    pillarId = p[0].id;
  }
  return { pillarId, projectId }; // both null ⇒ general fund
}

export async function startFiatCheckout(
  ctx: AppContext,
  input: { amountCents: number; currency: string; frequency: 'one_time' | 'monthly'; pillarSlug?: string | null; projectSlug?: string | null; locale: 'en' | 'ar' },
  ipHash: string | null,
) {
  await assertDonationsOpen(ctx);
  if (!ctx.env.STRIPE_SECRET_KEY) throw new DonationError('PROCESSOR_NOT_CONFIGURED', 503);
  const { pillarId, projectId } = await resolveDesignation(ctx, input.pillarSlug, input.projectSlug);
  const id = newId('don');
  await ctx.db.insert(donationIntents).values({ id, channel: 'fiat', frequency: input.frequency, amountCents: input.amountCents, currency: input.currency, pillarId, projectId, ipHash });
  const site = ctx.env.SITE_URL.replace(/\/$/, '');
  const session = await createCheckoutSession({
    secretKey: ctx.env.STRIPE_SECRET_KEY,
    intentId: id,
    amountCents: input.amountCents,
    currency: input.currency,
    frequency: input.frequency,
    description: input.frequency === 'monthly' ? 'Gaza Light — monthly gift' : 'Gaza Light — gift',
    successUrl: `${site}/${input.locale}/donate/thank-you?intent=${id}`,
    cancelUrl: `${site}/${input.locale}/donate?canceled=1`,
    locale: input.locale,
  });
  await ctx.db.update(donationIntents).set({ stripeSessionId: session.id, status: 'pending', updatedAt: new Date().toISOString() }).where(eq(donationIntents.id, id));
  return { intentId: id, checkoutUrl: session.url };
}

/** Apply a verified Stripe webhook event. Idempotent. */
export async function applyStripeEvent(ctx: AppContext, event: { type: string; data: { object: { id: string; client_reference_id?: string | null; payment_status?: string } } }) {
  const obj = event.data.object;
  const set = (status: 'completed' | 'failed' | 'canceled') =>
    ctx.db
      .update(donationIntents)
      .set({ status, updatedAt: new Date().toISOString(), completedAt: status === 'completed' ? new Date().toISOString() : null })
      .where(eq(donationIntents.stripeSessionId, obj.id));
  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
      if (obj.payment_status === 'paid' || obj.payment_status === 'no_payment_required') await set('completed');
      return true;
    case 'checkout.session.async_payment_failed':
      await set('failed');
      return true;
    case 'checkout.session.expired':
      await set('canceled');
      return true;
    default:
      return false;
  }
}

export type PublicNetwork = NetworkMeta & { receivingAddress: string; minConfirmations: number };

/** Enabled networks with a valid configured address. Empty while the gate is closed. */
export async function listPublicNetworks(ctx: AppContext, gateOpen: boolean): Promise<PublicNetwork[]> {
  if (!gateOpen) return [];
  const rows = await cached(ctx.kv, CACHE_KEYS.networks, 300, () => ctx.db.select().from(cryptoNetworks));
  return rows.flatMap((r) => {
    const meta = getNetwork(r.id);
    if (!meta || !r.enabled || !r.receivingAddress || !ADDRESS_VALIDATORS[meta.kind](r.receivingAddress)) return [];
    return [{ ...meta, receivingAddress: r.receivingAddress, minConfirmations: r.minConfirmations }];
  });
}

export async function submitCryptoTransaction(
  ctx: AppContext,
  input: { networkId: string; asset: string; amount?: string; txHash: string; pillarSlug?: string | null; projectSlug?: string | null },
  ipHash: string | null,
) {
  await assertDonationsOpen(ctx);
  const meta = getNetwork(input.networkId);
  if (!meta) throw new DonationError('UNKNOWN_NETWORK', 400);
  const asset = meta.assets.find((a) => a.symbol === input.asset);
  if (!asset) throw new DonationError('ASSET_NOT_ON_NETWORK', 400, `${input.asset} is not supported on ${meta.name.en}.`);
  if (!TX_HASH_VALIDATORS[meta.kind](input.txHash)) throw new DonationError('TX_HASH_FORMAT_MISMATCH', 400, `That transaction hash is not a valid ${meta.name.en} hash.`);
  const cfg = (await ctx.db.select().from(cryptoNetworks).where(eq(cryptoNetworks.id, meta.id)).limit(1))[0];
  if (!cfg?.enabled || !cfg.receivingAddress) throw new DonationError('NETWORK_DISABLED', 409);
  const { pillarId, projectId } = await resolveDesignation(ctx, input.pillarSlug, input.projectSlug);
  const txHash = meta.kind === 'evm' || meta.kind === 'utxo' ? input.txHash.toLowerCase() : input.txHash;

  const dup = await ctx.db.select({ id: cryptoTransactions.id, status: cryptoTransactions.status }).from(cryptoTransactions).where(and(eq(cryptoTransactions.networkId, meta.id), eq(cryptoTransactions.txHash, txHash))).limit(1);
  if (dup[0]) return { id: dup[0].id, status: dup[0].status, duplicate: true };

  const intentId = newId('don');
  const id = newId('ctx');
  await ctx.db.batch([
    ctx.db.insert(donationIntents).values({ id: intentId, channel: 'crypto', currency: asset.symbol, pillarId, projectId, status: 'pending', ipHash }),
    ctx.db.insert(cryptoTransactions).values({ id, intentId, networkId: meta.id, asset: asset.symbol, amount: input.amount ?? null, txHash, toAddress: cfg.receivingAddress, pillarId, projectId }),
  ]);
  return { id, status: 'submitted' as const, duplicate: false };
}

export const SUPPORTED_NETWORK_IDS = NETWORKS.map((n) => n.id);
