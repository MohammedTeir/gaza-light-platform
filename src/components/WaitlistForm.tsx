'use client';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Script from 'next/script';
import { useSearchParams } from 'next/navigation';
import type { Dictionary } from '@/i18n/dictionaries/en';
import type { Locale } from '@/i18n/config';

type T = Dictionary['donate']['waitlist'];

type TurnstileApi = { render(el: HTMLElement, opts: Record<string, unknown>): string; reset(id?: string): void; remove(id: string): void };
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

/** Explicitly rendered Turnstile widget. Tokens are single-use: call reset() after every submit. */
function useTurnstile(siteKey: string | null | undefined, locale: Locale) {
  const ref = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!siteKey || !ready || !ref.current || !window.turnstile || widget.current) return;
    widget.current = window.turnstile.render(ref.current, {
      sitekey: siteKey,
      language: locale,
      theme: 'light',
      callback: (t: string) => setToken(t),
      'expired-callback': () => setToken(null),
      'error-callback': () => setToken(null),
    });
    return () => {
      if (widget.current) window.turnstile?.remove(widget.current);
      widget.current = null;
    };
  }, [siteKey, ready, locale]);
  const reset = useCallback(() => {
    setToken(null);
    if (widget.current) window.turnstile?.reset(widget.current);
  }, []);
  return { ref, token, reset, onScriptLoad: () => setReady(true) };
}

export function WaitlistForm({ locale, t, pillars, turnstileSiteKey, nonce }: { locale: Locale; t: T; pillars: { slug: string; title: string }[]; turnstileSiteKey?: string | null; nonce?: string }) {
  const ts = useTurnstile(turnstileSiteKey, locale);
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle');
  const [errors, setErrors] = useState<{ email?: string; consent?: string; form?: string }>({});

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const email = String(fd.get('email') ?? '').trim();
    const consent = fd.get('consent') === 'on';
    const next: typeof errors = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) next.email = t.errors.email;
    if (!consent) next.consent = t.errors.consent;
    setErrors(next);
    if (Object.keys(next).length) {
      // Take the visitor to the first field that needs fixing.
      const first = e.currentTarget.querySelector<HTMLInputElement>(next.email ? '#wl-email' : 'input[name="consent"]');
      first?.focus();
      first?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    setState('sending');
    try {
      const res = await fetch('/api/waitlist', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, consent: true, locale, interests: fd.getAll('interests').map(String), website: String(fd.get('website') ?? ''), ...(ts.token ? { turnstileToken: ts.token } : {}) }),
      });
      ts.reset();
      if (res.status === 202) return setState('done');
      setState('idle');
      setErrors({ form: res.status === 429 ? t.errors.rate : t.errors.generic });
    } catch {
      ts.reset();
      setState('idle');
      setErrors({ form: t.errors.generic });
    }
  }

  if (state === 'done') return <p className="success" role="status">{t.success}</p>;

  return (
    <form onSubmit={onSubmit} noValidate>
      <div className="field">
        <label htmlFor="wl-email">{t.email}</label>
        <input id="wl-email" name="email" type="email" autoComplete="email" inputMode="email" dir="ltr" className="input" required aria-invalid={!!errors.email} aria-describedby={errors.email ? 'wl-email-err' : undefined} />
        {errors.email && <p id="wl-email-err" className="error">{errors.email}</p>}
      </div>
      <fieldset className="field" style={{ border: 0, padding: 0, margin: '0 0 1.5rem' }}>
        <legend>{t.interests}</legend>
        <div className="chips">
          {pillars.map((p) => (
            <label key={p.slug}>
              <input type="checkbox" name="interests" value={p.slug} /> {p.title}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="honeypot" aria-hidden>
        <label htmlFor="wl-website">Website</label>
        <input id="wl-website" name="website" tabIndex={-1} autoComplete="off" />
      </div>
      <div className="field">
        <label className="check">
          <input type="checkbox" name="consent" aria-invalid={!!errors.consent} aria-describedby={errors.consent ? 'wl-consent-err' : undefined} />
          <span>{t.consent}</span>
        </label>
        {errors.consent && <p id="wl-consent-err" className="error">{errors.consent}</p>}
      </div>
      {turnstileSiteKey && (
        <>
          <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" strategy="afterInteractive" nonce={nonce} onReady={ts.onScriptLoad} />
          <div ref={ts.ref} className="field" style={{ minBlockSize: 65 }} />
        </>
      )}
      {errors.form && <p className="error" role="alert">{errors.form}</p>}
      <button className="btn btn-primary" type="submit" disabled={state === 'sending' || (!!turnstileSiteKey && !ts.token)}>
        {state === 'sending' ? t.sending : t.submit}
      </button>
    </form>
  );
}

export function UnsubscribeButton({ t }: { t: Dictionary['unsubscribe'] }) {
  const token = useSearchParams()?.get('token') ?? '';
  const [state, setState] = useState<'idle' | 'done' | 'invalid'>(/^[0-9a-f]{48}$/.test(token) ? 'idle' : 'invalid');
  if (state === 'done') return <p role="status" className="success">{t.done}</p>;
  if (state === 'invalid') return <p role="alert">{t.invalid}</p>;
  return (
    <button
      className="btn btn-primary"
      onClick={async () => {
        const r = await fetch(`/api/waitlist/unsubscribe?token=${encodeURIComponent(token)}`, { method: 'POST' });
        setState(r.ok ? 'done' : 'invalid');
      }}
    >
      {t.confirm}
    </button>
  );
}
