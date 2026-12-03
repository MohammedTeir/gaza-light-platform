/**
 * The ONE message waitlist subscribers consented to: "donations are now open".
 *
 * Guarantees (enforced here, not in the UI):
 *  - sendable only while the LIVE donation gate is open;
 *  - each subscriber receives it at most once (claimed via `notified_at` with a
 *    conditional UPDATE before sending; a failed batch is released for retry);
 *  - there is no other campaign path in the codebase.
 * Batches are small so one invocation stays well inside Workers' subrequest limits.
 */
import { and, count, eq, inArray, isNull, isNotNull } from 'drizzle-orm';
import { organizationStatus, waitlistSubscribers } from '../db/schema';
import { pepperedHash, randomToken, sha256Hex } from '../security/hash';
import { getLiveDonationGate, loadStatus } from './status';
import { emailConfigured, escapeHtml, resendProvider, type EmailMessage, type EmailProvider } from './email';
import { ORG } from '../../lib/org';
import type { AppContext } from '../context';

export const NOTICE_BATCH_SIZE = 50;

export class NoticeError extends Error {
  constructor(public code: 'GATE_CLOSED' | 'EMAIL_NOT_CONFIGURED' | 'SEND_FAILED', message?: string) {
    super(message ?? code);
  }
}

export async function noticeProgress(ctx: AppContext) {
  const [[sub], [done], status, gate] = await Promise.all([
    ctx.db.select({ n: count() }).from(waitlistSubscribers).where(eq(waitlistSubscribers.status, 'subscribed')),
    ctx.db.select({ n: count() }).from(waitlistSubscribers).where(isNotNull(waitlistSubscribers.notifiedAt)),
    loadStatus(ctx),
    getLiveDonationGate(ctx),
  ]);
  const remaining = (
    await ctx.db
      .select({ n: count() })
      .from(waitlistSubscribers)
      .where(and(eq(waitlistSubscribers.status, 'subscribed'), isNull(waitlistSubscribers.notifiedAt)))
  )[0]!.n;
  return {
    gateOpen: gate.open,
    emailConfigured: emailConfigured(ctx.env),
    startedAt: status?.donationsNoticeStartedAt ?? null,
    subscribed: sub!.n,
    notified: done!.n,
    remaining,
  };
}

function compose(locale: 'en' | 'ar', site: string, unsubscribeUrl: string, determinationDate: string | null): Omit<EmailMessage, 'to' | 'headers'> {
  const donate = `${site}/${locale}/donate`;
  const verify = `${site}/${locale}/verification`;
  const footerEn = `You are receiving this single message because you asked to be notified when Gaza Light opens donations. This is the only email we will send you.\nUnsubscribe and delete your address: ${unsubscribeUrl}\nGaza Light · ${ORG.mailingAddress} · ${ORG.emails.general} · ${ORG.phone.display}`;
  const footerAr = `تصلك هذه الرسالة الوحيدة لأنك طلبت إبلاغك عند فتح باب التبرعات لدى «ضوء غزة». ولن نرسل إليك أي رسالة أخرى.\nلإلغاء الاشتراك وحذف عنوانك: ${unsubscribeUrl}\nضوء غزة (Gaza Light) · ${ORG.mailingAddress} · ${ORG.emails.general} · ${ORG.phone.display}`;
  const dateLine = determinationDate ? (locale === 'ar' ? ` (تاريخ خطاب الاعتماد: ${determinationDate})` : ` (determination letter dated ${determinationDate})`) : '';
  const t =
    locale === 'ar'
      ? {
          subject: 'باب التبرعات لدى «ضوء غزة» مفتوح الآن',
          lines: [
            'السلام عليكم،',
            `أصبحت مؤسسة «ضوء غزة» الآن معترفًا بها من مصلحة الضرائب الأمريكية كمنظمة معفاة من الضرائب بموجب البند \u2066501(c)(3)\u2069${dateLine}، وأصبح بإمكاننا قبول التبرعات. التبرعات قابلة للخصم الضريبي في الحدود التي يسمح بها القانون.`,
            `للتبرع: ${donate}`,
            `للتحقق من وضعنا القانوني: ${verify}`,
            'شكرًا لانتظارك معنا.',
          ],
          footer: footerAr,
        }
      : {
          subject: 'Gaza Light is now accepting donations',
          lines: [
            'Hello,',
            `Gaza Light is now recognized by the IRS as tax-exempt under section 501(c)(3)${dateLine}, and we are able to accept donations. Gifts are tax-deductible to the extent allowed by law.`,
            `Give: ${donate}`,
            `Verify our legal standing: ${verify}`,
            'Thank you for waiting with us.',
          ],
          footer: footerEn,
        };
  const text = `${t.lines.join('\n\n')}\n\n—\n${t.footer}\n`;
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const linkify = (s: string) => escapeHtml(s).replace(/(https:\/\/[^\s<]+)/g, '<a href="$1" style="color:#225a63">$1</a>');
  const html = `<!doctype html><html lang="${locale}" dir="${dir}"><body style="margin:0;background:#f6f1e7;font-family:Arial,Helvetica,sans-serif;color:#1c2620">
<div style="max-width:560px;margin:0 auto;padding:32px 24px;text-align:${dir === 'rtl' ? 'right' : 'left'}">
<div style="height:2px;background:#d08a2e;margin-bottom:24px"></div>
${t.lines.map((l) => `<p style="font-size:16px;line-height:1.7;margin:0 0 16px">${linkify(l)}</p>`).join('\n')}
<hr style="border:0;border-top:1px solid #d6cab2;margin:24px 0">
${t.footer
  .split('\n')
  .map((l) => `<p style="font-size:13px;line-height:1.6;color:#3d4a42;margin:0 0 8px">${linkify(l)}</p>`)
  .join('\n')}
</div></body></html>`;
  return { subject: t.subject, text, html };
}

export async function sendNoticeBatch(ctx: AppContext, provider?: EmailProvider): Promise<{ sent: number; remaining: number }> {
  if (!(await getLiveDonationGate(ctx)).open) throw new NoticeError('GATE_CLOSED');
  if (!emailConfigured(ctx.env)) throw new NoticeError('EMAIL_NOT_CONFIGURED');
  const mailer = provider ?? resendProvider(ctx.env, ctx.fetch);
  const status = await loadStatus(ctx);
  if (!status?.donationsNoticeStartedAt) {
    await ctx.db.update(organizationStatus).set({ donationsNoticeStartedAt: new Date().toISOString() }).where(eq(organizationStatus.id, 1));
  }

  const candidates = await ctx.db
    .select({ id: waitlistSubscribers.id })
    .from(waitlistSubscribers)
    .where(and(eq(waitlistSubscribers.status, 'subscribed'), isNull(waitlistSubscribers.notifiedAt)))
    .limit(NOTICE_BATCH_SIZE);
  if (candidates.length === 0) return { sent: 0, remaining: 0 };

  // Claim atomically: only rows still un-notified are ours (safe under concurrent clicks).
  const claimedAt = new Date().toISOString();
  const claimed = await ctx.db
    .update(waitlistSubscribers)
    .set({ notifiedAt: claimedAt })
    .where(and(inArray(waitlistSubscribers.id, candidates.map((c) => c.id)), isNull(waitlistSubscribers.notifiedAt), eq(waitlistSubscribers.status, 'subscribed')))
    .returning({ id: waitlistSubscribers.id, email: waitlistSubscribers.email, locale: waitlistSubscribers.locale });

  const site = ctx.env.SITE_URL.replace(/\/$/, '');
  const messages: EmailMessage[] = [];
  const tokenUpdates = [];
  for (const sub of claimed) {
    const token = randomToken(24); // raw token exists only in this email
    tokenUpdates.push(
      ctx.db
        .update(waitlistSubscribers)
        .set({ unsubscribeTokenHash: await pepperedHash(ctx.env.HASH_PEPPER, `unsub:${token}`) })
        .where(eq(waitlistSubscribers.id, sub.id)),
    );
    const pageUrl = `${site}/${sub.locale}/waitlist/unsubscribe?token=${token}`;
    const oneClick = `${site}/api/waitlist/unsubscribe?token=${token}`;
    messages.push({
      to: sub.email,
      ...compose(sub.locale, site, pageUrl, status?.irsDeterminationAt ?? null),
      headers: {
        'List-Unsubscribe': `<${oneClick}>, <mailto:${ORG.emails.general}?subject=unsubscribe>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
    });
  }
  if (tokenUpdates.length) await ctx.db.batch(tokenUpdates as unknown as Parameters<typeof ctx.db.batch>[0]);

  try {
    await mailer.sendBatch(messages, `donations-open-${(await sha256Hex(claimed.map((c) => c.id).sort().join(','))).slice(0, 40)}`);
  } catch (e) {
    // Release the claim so a retry can send to these subscribers (still at most once).
    await ctx.db
      .update(waitlistSubscribers)
      .set({ notifiedAt: null })
      .where(and(inArray(waitlistSubscribers.id, claimed.map((c) => c.id)), eq(waitlistSubscribers.notifiedAt, claimedAt)));
    throw new NoticeError('SEND_FAILED', (e as Error).message);
  }
  const remaining = (await noticeProgress(ctx)).remaining;
  return { sent: claimed.length, remaining };
}
