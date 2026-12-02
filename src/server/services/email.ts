/**
 * Transactional email over HTTP (edge-safe). Provider: Resend (batch API, up to
 * 100 messages per call, Idempotency-Key header). Cloudflare's own Email Service
 * is in private beta as of 2026-12; swap the provider here when it is GA.
 *
 * Deployment: verify the sending domain in the provider (SPF, DKIM) and publish
 * a DMARC record for gazalight.org before sending anything.
 */
export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  html: string;
  headers?: Record<string, string>;
};

export interface EmailProvider {
  sendBatch(messages: EmailMessage[], idempotencyKey: string): Promise<void>;
}

export function emailConfigured(env: Pick<CloudflareEnv, 'RESEND_API_KEY' | 'EMAIL_FROM'>): boolean {
  return !!env.RESEND_API_KEY && !!env.EMAIL_FROM;
}

export function resendProvider(env: Pick<CloudflareEnv, 'RESEND_API_KEY' | 'EMAIL_FROM' | 'EMAIL_REPLY_TO'>, fetchImpl: typeof fetch): EmailProvider {
  return {
    async sendBatch(messages, idempotencyKey) {
      if (messages.length === 0) return;
      if (messages.length > 100) throw new Error('batch too large');
      const res = await fetchImpl('https://api.resend.com/emails/batch', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${env.RESEND_API_KEY}`,
          'content-type': 'application/json',
          'idempotency-key': idempotencyKey,
        },
        body: JSON.stringify(
          messages.map((m) => ({
            from: env.EMAIL_FROM,
            to: [m.to],
            reply_to: env.EMAIL_REPLY_TO || undefined,
            subject: m.subject,
            text: m.text,
            html: m.html,
            headers: m.headers,
          })),
        ),
      });
      if (!res.ok) throw new Error(`Email provider HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    },
  };
}

export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
