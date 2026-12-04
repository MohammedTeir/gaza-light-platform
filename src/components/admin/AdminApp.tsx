'use client';
/**
 * Governance portal (client), English. Every action calls the Hono
 * admin API, which enforces auth, 2FA, RBAC, validation and audit logging
 * server-side; the role checks here only hide controls a user cannot use.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import qrcode from 'qrcode-generator';
import { can, type Permission } from '@/server/security/rbac';
import type { AdminRole } from '@/server/db/schema';
import type { Locale } from '@/i18n/config';
import adminEn, { type AdminDictionary } from '@/i18n/admin/en';
import { CONFIRM_PHRASES } from '@/lib/confirm';
import { SOCIAL_KEYS } from '@/lib/social';

type User = { userId: string; email: string; name: string; role: AdminRole };
type ApiResult<T = any> = { ok: boolean; status: number; data: T };
type Msg = { ok: boolean; text: string } | null;

/* ---------------- i18n ---------------- */
type Ctx = { t: AdminDictionary; locale: Locale };
const I18n = createContext<Ctx>({ t: adminEn, locale: 'en' });
const useT = () => useContext(I18n);
const fmt = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));
type EnumGroup = keyof AdminDictionary['enums'];
const enumLabel = (t: AdminDictionary, group: EnumGroup, v: unknown) => (t.enums[group] as Record<string, string>)[String(v)] ?? String(v ?? '—');

async function api<T = any>(method: string, path: string, body?: unknown): Promise<ApiResult<T>> {
  const res = await fetch(`/api/admin${path}`, {
    method,
    credentials: 'same-origin',
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data: any = text;
  try {
    data = JSON.parse(text);
  } catch {
    /* non-JSON (CSV) */
  }
  return { ok: res.ok, status: res.status, data };
}

function errText(t: AdminDictionary, r: ApiResult): string {
  const d = r.data ?? {};
  const base = (t.errors as Record<string, string>)[d.error] ?? d.message ?? d.error ?? `HTTP ${r.status}`;
  if (d.issues) {
    const fields = t.fields as Record<string, string>;
    const fieldLabel = (path: string) => fields[path] ?? fields[path.replace(/En$/, '')] ?? path;
    const issueText = (i: { code?: string; message: string }) =>
      t.validation.custom[i.message] ?? (i.code && i.code !== 'custom' ? (t.validation as unknown as Record<string, string>)[i.code] : undefined) ?? i.message;
    return `${base} ${d.issues.map((i: { path: string; code?: string; message: string }) => `${fieldLabel(i.path)}: ${issueText(i)}`).join(' · ')}`;
  }
  if (d.findings) return `${base}: ${d.findings.map((f: { kind: string; sample: string }) => `${enumLabel(t, 'pii', f.kind)} (${f.sample})`).join(', ')}`;
  if (d.gaps) return `${base}: ${d.gaps.map((g: string) => enumLabel(t, 'gap', g)).join(', ')}`;
  return base;
}

/** Server verification notes are stored in English (audit record); show them in the UI language. */
function verifyNote(t: AdminDictionary, note: string | null | undefined): string {
  if (!note) return '';
  const v = t.verifyNotes;
  const manual = note.match(/^Manual review: ([\s\S]*)$/);
  if (manual) return fmt(v.manual, { note: manual[1]! });
  if (v.exact[note]) return v.exact[note]!;
  let m: RegExpMatchArray | null;
  if ((m = note.match(/^No (\S+) transfer to Gaza Light found in this transaction\.$/))) return fmt(v.noTokenTransfer, { asset: m[1]! });
  if ((m = note.match(/^Status: (.*)\.$/))) return fmt(v.status, { status: m[1]! });
  if ((m = note.match(/^Verifier error: ([\s\S]*)$/))) return fmt(v.verifierError, { error: m[1]! });
  if ((m = note.match(/^Waiting for (\d+) confirmations\.$/))) return fmt(v.waiting, { n: m[1]! });
  return note;
}

const auditAction = (t: AdminDictionary, a: string) => t.auditActions[a] ?? (a.startsWith('stripe.') ? t.paymentEvent : a);

/* ------------------------------------------------------------------ */
type Stage = { kind: 'loading' } | { kind: 'password' } | { kind: 'code' } | { kind: 'enroll'; user: User } | { kind: 'recovery'; user: User; codes: string[] } | { kind: 'ready'; user: User };

export function AdminApp({ locale = 'en' }: { locale?: Locale }) {
  const value = useMemo(() => ({ t: adminEn, locale }), [locale]);
  return (
    <I18n.Provider value={value}>
      <AdminRoot />
    </I18n.Provider>
  );
}

function AdminRoot() {
  const { t } = useT();
  const [stage, setStage] = useState<Stage>({ kind: 'loading' });
  useEffect(() => {
    api('GET', '/auth/me').then((r) => {
      if (!r.ok) return setStage({ kind: 'password' });
      setStage(r.data.mfaSetupRequired ? { kind: 'enroll', user: r.data.user } : { kind: 'ready', user: r.data.user });
    });
  }, []);
  switch (stage.kind) {
    case 'loading':
      return <p className="wrap section">{t.loading}</p>;
    case 'password':
      return <Login onNext={(r) => setStage(r.mfaRequired ? { kind: 'code' } : { kind: 'enroll', user: r.user })} />;
    case 'code':
      return <CodeStep onDone={(u) => setStage({ kind: 'ready', user: u })} onRestart={() => setStage({ kind: 'password' })} />;
    case 'enroll':
      return <Enroll user={stage.user} onDone={(u, codes) => setStage({ kind: 'recovery', user: u, codes })} />;
    case 'recovery':
      return <RecoveryCodes codes={stage.codes} onDone={() => setStage({ kind: 'ready', user: stage.user })} />;
    case 'ready':
      return <Shell user={stage.user} onLogout={() => setStage({ kind: 'password' })} />;
  }
}

function AuthCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="wrap section" style={{ maxInlineSize: '30rem' }}>
      <img className="auth-logo" src="/brand/logo-stacked.svg" alt="Gaza Light" width={112} height={185} />
      <h1 style={{ fontSize: 'var(--step-3)' }}>{title}</h1>
      {children}
    </div>
  );
}

function Login({ onNext }: { onNext: (r: { mfaRequired?: boolean; user: User }) => void }) {
  const { t } = useT();
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setBusy(true);
    const r = await api('POST', '/auth/login', { email: fd.get('email'), password: fd.get('password') });
    setBusy(false);
    if (r.ok) onNext(r.data);
    else setErr(r.status === 429 ? t.auth.rateLimited : r.data?.error === 'ACCOUNT_LOCKED' ? t.auth.locked : r.data?.error === 'INSECURE_CONFIG' ? t.errors.INSECURE_CONFIG : t.auth.invalid);
  }
  return (
    <AuthCard title={t.portal}>
      <form onSubmit={submit}>
        <div className="field">
          <label htmlFor="a-email">{t.auth.email}</label>
          <input id="a-email" name="email" type="email" className="input" dir="ltr" autoComplete="username" required />
        </div>
        <div className="field">
          <label htmlFor="a-pass">{t.auth.password}</label>
          <input id="a-pass" name="password" type="password" className="input" dir="ltr" autoComplete="current-password" required />
        </div>
        {err && <p className="error" role="alert">{err}</p>}
        <button className="btn btn-primary" disabled={busy}>{t.auth.signIn}</button>
      </form>
    </AuthCard>
  );
}

function CodeStep({ onDone, onRestart }: { onDone: (u: User) => void; onRestart: () => void }) {
  const { t } = useT();
  const [err, setErr] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const r = await api('POST', '/auth/mfa/verify', { code: String(new FormData(form).get('code') ?? '') });
    if (r.ok) {
      if (r.data.remainingRecovery <= 3) alert(fmt(t.auth.fewRecovery, { n: r.data.remainingRecovery }));
      return onDone(r.data.user);
    }
    if (r.data?.error === 'INVALID_CODE') {
      setErr(t.auth.codeInvalid);
      form.reset();
    } else onRestart();
  }
  return (
    <AuthCard title={t.auth.twoStep}>
      <form onSubmit={submit}>
        <div className="field">
          <label htmlFor="a-code">{t.auth.codeLabel}</label>
          <input id="a-code" name="code" className="input mono" dir="ltr" autoComplete="one-time-code" inputMode="text" required autoFocus />
        </div>
        {err && <p className="error" role="alert">{err}</p>}
        <button className="btn btn-primary">{t.auth.verify}</button>
      </form>
    </AuthCard>
  );
}

function Enroll({ user, onDone }: { user: User; onDone: (u: User, codes: string[]) => void }) {
  const { t } = useT();
  const [data, setData] = useState<{ secret: string; otpauthUri: string } | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    api('POST', '/auth/mfa/setup').then((r) => (r.ok ? setData(r.data) : setErr(t.auth.sessionExpired)));
  }, [t]);
  const qr = useMemo(() => {
    if (!data) return '';
    const q = qrcode(0, 'M');
    q.addData(data.otpauthUri);
    q.make();
    return q.createDataURL(5, 2);
  }, [data]);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const r = await api('POST', '/auth/mfa/enable', { code: String(new FormData(e.currentTarget).get('code') ?? '') });
    if (r.ok) onDone(r.data.user, r.data.recoveryCodes);
    else setErr(r.data?.error === 'INVALID_CODE' ? t.auth.setupInvalid : t.auth.setupExpired);
  }
  return (
    <AuthCard title={t.auth.setupTitle}>
      <p>{fmt(t.auth.setupIntro, { email: user.email })}</p>
      {data && (
        <>
          <ol>
            <li>{t.auth.setupScan}</li>
            <li>{t.auth.setupEnter}</li>
          </ol>
          <img src={qr} alt={t.auth.qrAlt} width={210} height={210} style={{ background: 'var(--on-accent)', padding: 8, borderRadius: 6 }} />
          <p className="small muted" style={{ marginBlock: '1rem .4rem' }}>{t.auth.manualKey}</p>
          <CopyKey secret={data.secret} />
          <form onSubmit={submit}>
            <div className="field">
              <label htmlFor="e-code">{t.auth.sixDigit}</label>
              <input id="e-code" name="code" className="input mono" dir="ltr" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" required />
            </div>
            <button className="btn btn-primary">{t.auth.turnOn}</button>
          </form>
        </>
      )}
      {err && <p className="error" role="alert">{err}</p>}
    </AuthCard>
  );
}

/** Setup key in a box; tapping it copies the key (without spaces) to the clipboard. */
function CopyKey({ secret }: { secret: string }) {
  const { t } = useT();
  const [copied, setCopied] = useState(false);
  async function copy(e: React.MouseEvent<HTMLButtonElement>) {
    try {
      await navigator.clipboard.writeText(secret);
    } catch {
      // Fallback for browsers without the async clipboard API: select the text for manual copy.
      const code = e.currentTarget.querySelector('code');
      if (code) getSelection()?.selectAllChildren(code);
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }
  return (
    <button type="button" className="key-box" onClick={copy} aria-label={`${t.auth.copyKeyLabel}: ${secret}`} data-copied={copied}>
      <code dir="ltr">{secret.replace(/(.{4})/g, '$1 ').trim()}</code>
      <span className="key-box-hint" aria-live="polite">{copied ? t.auth.keyCopied : t.auth.tapToCopy}</span>
    </button>
  );
}

function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const { t } = useT();
  const [saved, setSaved] = useState(false);
  return (
    <AuthCard title={t.auth.recoveryTitle}>
      <p>{t.auth.recoveryIntro}</p>
      <pre className="mono notice" dir="ltr" style={{ columns: 2 }}>{codes.join('\n')}</pre>
      <p>
        <button type="button" className="btn btn-secondary" onClick={() => navigator.clipboard.writeText(codes.join('\n'))}>{t.auth.copyCodes}</button>
      </p>
      <label className="check field">
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} /> <span>{t.auth.savedCodes}</span>
      </label>
      <button className="btn btn-primary" disabled={!saved} onClick={onDone}>{t.auth.continue}</button>
    </AuthCard>
  );
}

/** Self-service password change: current password, new password twice, and a fresh authenticator code. */
function ChangePassword({ email, onDone }: { email: string; onDone: (changed: boolean) => void }) {
  const { t } = useT();
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const next = String(fd.get('newPassword') ?? '');
    if (next.length < 14) return setErr(t.auth.pwTooShort);
    if (next !== String(fd.get('confirm') ?? '')) return setErr(t.auth.pwMismatch);
    setBusy(true);
    const r = await api('POST', '/auth/password', { currentPassword: fd.get('currentPassword'), newPassword: next, code: String(fd.get('code') ?? '').replace(/\s/g, '') });
    setBusy(false);
    if (r.ok) return setDone(true);
    const code = r.data?.error as string | undefined;
    setErr(
      r.status === 429 ? t.auth.rateLimited
      : code === 'WRONG_PASSWORD' ? t.auth.pwWrong
      : code === 'ACCOUNT_LOCKED' ? t.auth.locked
      : code === 'SAME_PASSWORD' ? t.auth.pwSame
      : code === 'INVALID_CODE' ? t.auth.codeInvalid
      : r.status === 401 ? t.auth.sessionExpired
      : t.errors.INTERNAL,
    );
  }
  if (done) {
    return (
      <AuthCard title={t.auth.pwTitle}>
        <p className="success" role="status">{t.auth.pwChanged}</p>
        <button className="btn btn-primary" onClick={() => onDone(true)}>{t.auth.continue}</button>
      </AuthCard>
    );
  }
  return (
    <AuthCard title={t.auth.pwTitle}>
      <p>{t.auth.pwIntro}</p>
      <form onSubmit={submit}>
        {/* Lets password managers file the new password under the right account. */}
        <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
        <div className="field">
          <label htmlFor="pw-current">{t.auth.pwCurrent}</label>
          <input id="pw-current" name="currentPassword" type="password" className="input" dir="ltr" autoComplete="current-password" required />
        </div>
        <div className="field">
          <label htmlFor="pw-new">{t.auth.pwNew}</label>
          <input id="pw-new" name="newPassword" type="password" className="input" dir="ltr" autoComplete="new-password" minLength={14} maxLength={256} aria-describedby="pw-new-hint" required />
          <p id="pw-new-hint" className="small muted">{t.auth.pwHint}</p>
        </div>
        <div className="field">
          <label htmlFor="pw-confirm">{t.auth.pwConfirm}</label>
          <input id="pw-confirm" name="confirm" type="password" className="input" dir="ltr" autoComplete="new-password" minLength={14} maxLength={256} required />
        </div>
        <div className="field">
          <label htmlFor="pw-code">{t.auth.sixDigit}</label>
          <input id="pw-code" name="code" className="input" dir="ltr" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required />
        </div>
        {err && <p className="error" role="alert">{err}</p>}
        <p style={{ display: 'flex', gap: '.75rem', flexWrap: 'wrap' }}>
          <button className="btn btn-primary" disabled={busy}>{t.auth.pwSubmit}</button>
          <button type="button" className="btn btn-secondary" onClick={() => onDone(false)}>{t.common.cancel}</button>
        </p>
      </form>
    </AuthCard>
  );
}

type TabId = keyof AdminDictionary['tabs'];
type TabDef = { id: TabId; perm: Permission; render: (u: User) => ReactNode };

const TABS: TabDef[] = [
  { id: 'status', perm: 'content:read', render: (u) => <StatusPanel user={u} /> },
  { id: 'board', perm: 'content:read', render: (u) => <ResourcePanel user={u} def={BOARD} /> },
  { id: 'pillars', perm: 'content:read', render: (u) => <ResourcePanel user={u} def={PILLARS} /> },
  { id: 'projects', perm: 'content:read', render: (u) => <ResourcePanel user={u} def={PROJECTS} /> },
  { id: 'updates', perm: 'content:read', render: (u) => <ResourcePanel user={u} def={UPDATES} /> },
  { id: 'reports', perm: 'content:read', render: (u) => <ResourcePanel user={u} def={REPORTS} /> },
  { id: 'crypto', perm: 'content:read', render: (u) => <CryptoPanel user={u} /> },
  { id: 'waitlist', perm: 'waitlist:read', render: () => <WaitlistPanel /> },
  { id: 'audit', perm: 'audit:read', render: () => <AuditPanel /> },
  { id: 'users', perm: 'users:manage', render: (u) => <UsersPanel self={u} /> },
];

function Shell({ user, onLogout }: { user: User; onLogout: () => void }) {
  const { t } = useT();
  const visible = TABS.filter((x) => can(user.role, x.perm));
  const [active, setActive] = useState<TabId>(visible[0]?.id ?? 'status');
  const current = visible.find((x) => x.id === active) ?? visible[0];
  const [newCodes, setNewCodes] = useState<string[] | null>(null);
  const [changingPw, setChangingPw] = useState(false);
  if (newCodes) return <RecoveryCodes codes={newCodes} onDone={() => setNewCodes(null)} />;
  if (changingPw) return <ChangePassword email={user.email} onDone={() => setChangingPw(false)} />;
  return (
    <div className="wrap section" style={{ paddingBlockStart: '2rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
        <h1 style={{ fontSize: 'var(--step-3)', margin: 0 }}>{t.portal}</h1>
        <span className="small muted" style={{ display: 'flex', flexWrap: 'wrap', gap: '.5rem', alignItems: 'center' }}>
          <span>
            {user.name} · <bdi dir="ltr">{user.email}</bdi> · <strong>{enumLabel(t, 'role', user.role)}</strong>
          </span>
          <button
            className="btn btn-secondary"
            onClick={async () => {
              const code = prompt(t.auth.newRecoveryPrompt);
              if (!code) return;
              const r = await api('POST', '/auth/mfa/recovery-codes', { code });
              if (r.ok) setNewCodes(r.data.recoveryCodes);
              else alert(t.errors.INVALID_CODE);
            }}
          >
            {t.auth.newRecovery}
          </button>
          <button className="btn btn-secondary" onClick={() => setChangingPw(true)}>
            {t.auth.pwButton}
          </button>
          <button className="btn btn-secondary" onClick={async () => { await api('POST', '/auth/logout', {}); onLogout(); }}>
            {t.auth.signOut}
          </button>
        </span>
      </div>
      <div className="tabs" role="tablist" style={{ marginBlockStart: '1.5rem' }}>
        {visible.map((x) => (
          <button key={x.id} role="tab" aria-selected={x.id === current?.id} onClick={() => setActive(x.id)}>
            {t.tabs[x.id]}
          </button>
        ))}
      </div>
      <div role="tabpanel">{current?.render(user)}</div>
    </div>
  );
}

function Flash({ msg }: { msg: Msg }) {
  if (!msg) return null;
  return <p role="status" className={msg.ok ? 'success' : 'error'}>{msg.text}</p>;
}

/* ------------------------------------------------------------------ */
/* Legal status & the donation gate                                     */
/* ------------------------------------------------------------------ */
function StatusPanel({ user }: { user: User }) {
  const { t, locale } = useT();
  const [data, setData] = useState<any>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [confirmText, setConfirmText] = useState('');
  const load = useCallback(() => api('GET', '/status').then((r) => setData(r.data)), []);
  useEffect(() => void load(), [load]);
  if (!data?.status) return <p>{t.loading}</p>;
  const s = data.status;
  const editable = can(user.role, 'status:write');
  const phrase = CONFIRM_PHRASES[locale];

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const nul = (k: string) => String(fd.get(k) ?? '').trim() || null;
    const r = await api('PUT', '/status', {
      einStatus: fd.get('einStatus'),
      einIssuedAt: nul('einIssuedAt'),
      einPublic: nul('einPublic'),
      exemptStatus: fd.get('exemptStatus'),
      irsDeterminationAt: nul('irsDeterminationAt'),
      bankAccountOpen: fd.get('bankAccountOpen') === 'on',
      bankAccountOpenedAt: nul('bankAccountOpenedAt'),
    });
    setMsg(r.ok ? { ok: true, text: r.data.status.donationsEnabled === false && s.donationsEnabled ? t.status.autoClosed : t.common.saved } : { ok: false, text: errText(t, r) });
    load();
  }
  async function toggle(enabled: boolean) {
    const r = await api('PUT', '/status/donations', enabled ? { enabled, confirm: confirmText } : { enabled });
    setMsg(r.ok ? { ok: true, text: enabled ? t.status.nowOpen : t.status.nowClosed } : { ok: false, text: errText(t, r) });
    setConfirmText('');
    load();
  }
  const open = data.envDonationsEnabled && s.donationsEnabled && data.gaps.length === 0;
  const mark = (b: boolean) => (b ? '✓' : '✗');

  return (
    <div className="grid-2">
      <form onSubmit={save}>
        <h2 style={{ fontSize: 'var(--step-2)' }}>{t.status.milestones}</h2>
        <fieldset disabled={!editable} style={{ border: 0, padding: 0, margin: 0 }}>
          <Select name="einStatus" value={s.einStatus} group="einStatus" options={['not_applied', 'applied', 'issued']} />
          <Input name="einIssuedAt" type="date" value={s.einIssuedAt} />
          <Input name="einPublic" value={s.einPublic} dir="ltr" />
          <Select name="exemptStatus" value={s.exemptStatus} group="exemptStatus" options={['not_applied', 'in_preparation', 'submitted', 'approved', 'denied']} />
          <Input name="irsDeterminationAt" type="date" value={s.irsDeterminationAt} />
          <label className="check field">
            <input type="checkbox" name="bankAccountOpen" defaultChecked={s.bankAccountOpen} /> <span>{t.fields.bankAccountOpen}</span>
          </label>
          <Input name="bankAccountOpenedAt" type="date" value={s.bankAccountOpenedAt} />
          <button className="btn btn-primary">{t.status.saveMilestones}</button>
        </fieldset>
        <Flash msg={msg} />
      </form>
      <div>
        <div className={`notice ${open ? 'info' : ''}`}>
          <h2 style={{ fontSize: 'var(--step-2)' }}>{fmt(t.status.gate, { state: open ? t.status.open : t.status.closed })}</h2>
          <ul className="small">
            <li>{t.status.ceiling}: {mark(data.envDonationsEnabled)}</li>
            <li>{t.status.boardToggle}: {mark(s.donationsEnabled)}</li>
            <li>{t.status.einIssued}: {mark(s.einStatus === 'issued')}</li>
            <li>{t.status.irsLetter}: {mark(s.exemptStatus === 'approved')}</li>
            <li>{t.status.bankOpen}: {mark(s.bankAccountOpen)}</li>
          </ul>
          <p className="small muted">{t.status.gateNote}</p>
          {can(user.role, 'donations:toggle') &&
            (s.donationsEnabled ? (
              <button className="btn btn-danger" onClick={() => toggle(false)}>{t.status.closeNow}</button>
            ) : (
              <>
                <div className="field">
                  <label htmlFor="confirm">
                    {t.status.typePhrase} <strong>{phrase}</strong>
                  </label>
                  <input id="confirm" className="input" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} />
                </div>
                <button className="btn btn-primary" disabled={confirmText.trim() !== phrase} onClick={() => toggle(true)}>
                  {t.status.openDonations}
                </button>
              </>
            ))}
        </div>
        <p className="small muted">{fmt(t.status.lastUpdated, { at: s.updatedAt.slice(0, 16).replace('T', ' '), by: s.updatedBy ?? t.status.seed })}</p>
        {open && can(user.role, 'waitlist:read') && <NoticePanel canSend={can(user.role, 'donations:toggle')} />}
      </div>
      <ContactPanel s={s} editable={editable} onSaved={load} />
      <SocialPanel raw={s.socialLinks} editable={editable} onSaved={load} />
    </div>
  );
}

/** Public contact points (footer, contact and giving pages, the notice email, JSON-LD). */
function ContactPanel({ s, editable, onSaved }: { s: any; editable: boolean; onSaved: () => void }) {
  const { t } = useT();
  const [msg, setMsg] = useState<Msg>(null);
  const keys = ['phoneDisplay', 'phoneTel', 'emailGeneral', 'emailPresident', 'mailingAddress'] as const;
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const r = await api('PUT', '/status/contact', Object.fromEntries(keys.map((k) => [k, String(fd.get(k) ?? '').trim()])));
    setMsg(r.ok ? { ok: true, text: t.common.savedCache } : { ok: false, text: errText(t, r) });
    if (r.ok) onSaved();
  }
  return (
    <form onSubmit={save}>
      <h2 style={{ fontSize: 'var(--step-2)' }}>{t.contact.title}</h2>
      <p className="small muted">{t.contact.intro}</p>
      <fieldset disabled={!editable} style={{ border: 0, padding: 0, margin: 0 }}>
        {keys.map((k) => (
          <Input key={k} name={k} type={k.startsWith('email') ? 'email' : k === 'phoneTel' ? 'tel' : 'text'} value={s[k] ?? ''} dir={k === 'mailingAddress' ? undefined : 'ltr'} />
        ))}
        <button className="btn btn-primary">{t.contact.save}</button>
      </fieldset>
      <Flash msg={msg} />
    </form>
  );
}

/** Footer social accounts (shown on the site only once a link is saved). */
function SocialPanel({ raw, editable, onSaved }: { raw: string; editable: boolean; onSaved: () => void }) {
  const { t } = useT();
  const [msg, setMsg] = useState<Msg>(null);
  let current: Record<string, string> = {};
  try {
    current = JSON.parse(raw || '{}');
  } catch {
    current = {};
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const body = Object.fromEntries(SOCIAL_KEYS.map((k) => [k, String(fd.get(k) ?? '').trim() || null]));
    const r = await api('PUT', '/status/social', body);
    setMsg(r.ok ? { ok: true, text: t.common.savedCache } : { ok: false, text: errText(t, r) });
    if (r.ok) onSaved();
  }
  return (
    <form onSubmit={save}>
      <h2 style={{ fontSize: 'var(--step-2)' }}>{t.social.title}</h2>
      <p className="small muted">{t.social.intro}</p>
      <fieldset disabled={!editable} style={{ border: 0, padding: 0, margin: 0 }}>
        {SOCIAL_KEYS.map((k) => (
          <Input key={k} name={k} type="url" value={current[k] ?? ''} dir="ltr" />
        ))}
        <button className="btn btn-primary">{t.social.save}</button>
      </fieldset>
      <Flash msg={msg} />
    </form>
  );
}

/** The single "donations are open" email waitlist subscribers consented to. */
function NoticePanel({ canSend }: { canSend: boolean }) {
  const { t } = useT();
  const [p, setP] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const load = useCallback(() => api('GET', '/notice/donations-open').then((r) => r.ok && setP(r.data)), []);
  useEffect(() => void load(), [load]);
  if (!p) return null;
  async function sendAll() {
    if (!confirm(fmt(t.notice.confirm, { n: p.remaining }))) return;
    setBusy(true);
    setMsg(null);
    let total = 0;
    for (;;) {
      const r = await api('POST', '/notice/donations-open/batch');
      if (!r.ok) {
        setMsg({ ok: false, text: fmt(t.notice.partial, { error: errText(t, r), n: total }) });
        break;
      }
      total += r.data.sent;
      if (r.data.remaining === 0 || r.data.sent === 0) {
        setMsg({ ok: true, text: fmt(t.notice.done, { n: total }) });
        break;
      }
    }
    setBusy(false);
    load();
  }
  return (
    <div className="notice info" style={{ marginBlockStart: '1.5rem' }}>
      <h3 style={{ fontSize: 'var(--step-1)' }}>{t.notice.title}</h3>
      <p className="small">
        {fmt(t.notice.progress, p)}
        {p.startedAt ? ` · ${fmt(t.notice.started, { date: p.startedAt.slice(0, 10) })}` : ''}
      </p>
      {!p.emailConfigured && <p className="error">{t.notice.notConfigured}</p>}
      {canSend && p.emailConfigured && p.remaining > 0 && (
        <button className="btn btn-primary" disabled={busy} onClick={sendAll}>{busy ? t.notice.sending : fmt(t.notice.send, { n: p.remaining })}</button>
      )}
      <Flash msg={msg} />
    </div>
  );
}

type FieldKey = keyof AdminDictionary['fields'];

function Input({ name, label, value, type = 'text', dir }: { name: string; label?: string; value: unknown; type?: string; dir?: 'ltr' }) {
  const { t } = useT();
  return (
    <div className="field">
      <label htmlFor={`f-${name}`}>{label ?? t.fields[name as FieldKey] ?? name}</label>
      <input id={`f-${name}`} name={name} type={type} className="input" defaultValue={(value as string) ?? ''} dir={dir ?? (type === 'date' || type === 'email' || type === 'password' ? 'ltr' : undefined)} />
    </div>
  );
}
function Select({ name, label, value, options, group }: { name: string; label?: string; value: string; options: readonly string[]; group: EnumGroup }) {
  const { t } = useT();
  return (
    <div className="field">
      <label htmlFor={`f-${name}`}>{label ?? t.fields[name as FieldKey] ?? name}</label>
      <select id={`f-${name}`} name={name} className="input" defaultValue={value}>
        {options.map((o) => <option key={o} value={o}>{enumLabel(t, group, o)}</option>)}
      </select>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Generic resource editor                                              */
/* ------------------------------------------------------------------ */
type Field =
  | { name: string; label: FieldKey; type: 'text' | 'textarea' | 'date'; nullable?: boolean; ltr?: boolean }
  | { name: string; label: FieldKey; type: 'number' | 'money'; nullable?: boolean }
  | { name: string; label: FieldKey; type: 'checkbox' }
  | { name: string; label: FieldKey; type: 'select'; group: EnumGroup; options: readonly string[] }
  | { name: string; label: FieldKey; type: 'lines' }
  | { name: string; label: FieldKey; type: 'milestones' };

type ColKey = keyof AdminDictionary['columns'];
type ResourceDef = {
  path: string;
  title: keyof AdminDictionary['resources'];
  writePerm: Permission;
  fields: Field[];
  columns: { key: ColKey; group?: EnumGroup }[];
  canDelete: boolean;
  toForm?: (row: any) => any;
  scan?: boolean;
  /** Photos and video can be attached to saved rows of this resource. */
  media?: 'project' | 'field_update';
};

const REGIONS = ['undisclosed', 'north_gaza', 'gaza_city', 'deir_al_balah', 'khan_younis', 'rafah'] as const;
const PUBLISH = ['draft', 'published'] as const;
/** A content column (stored as `*En`). */
const bi = (name: string, label: FieldKey, type: 'text' | 'textarea' = 'text', nullable = false): Field[] => [{ name: `${name}En`, label, type, nullable }];

const BOARD: ResourceDef = {
  path: '/board',
  title: 'board',
  writePerm: 'status:write',
  canDelete: true,
  columns: [{ key: 'sortOrder' }, { key: 'name' }, { key: 'role' }, { key: 'published' }],
  fields: [
    { name: 'name', label: 'name', type: 'text', ltr: true },
    { name: 'role', label: 'role', type: 'text' },
    { name: 'location', label: 'location', type: 'text', nullable: true },
    { name: 'note', label: 'boardNote', type: 'text', nullable: true },
    { name: 'sortOrder', label: 'sortOrder', type: 'number' },
    { name: 'published', label: 'published', type: 'checkbox' },
  ],
};

const PILLARS: ResourceDef = {
  path: '/pillars',
  title: 'pillars',
  writePerm: 'content:write',
  canDelete: false,
  columns: [{ key: 'sortOrder' }, { key: 'slug' }, { key: 'titleEn' }, { key: 'isFlagship' }, { key: 'published' }],
  fields: [
    { name: 'slug', label: 'slug', type: 'text', ltr: true },
    { name: 'sortOrder', label: 'sortOrder', type: 'number' },
    { name: 'icon', label: 'icon', type: 'select', group: 'icon', options: ['child', 'water', 'food', 'medical', 'shelter', 'education'] },
    { name: 'isFlagship', label: 'isFlagship', type: 'checkbox' },
    ...bi('title', 'title'),
    ...bi('summary', 'summary', 'textarea'),
    ...bi('body', 'body', 'textarea'),
    { name: 'published', label: 'published', type: 'checkbox' },
  ],
};

const PROJECTS: ResourceDef = {
  path: '/projects',
  title: 'projects',
  writePerm: 'content:write',
  canDelete: true,
  media: 'project',
  columns: [{ key: 'slug' }, { key: 'titleEn' }, { key: 'status', group: 'projectStatus' }, { key: 'verified' }, { key: 'published' }],
  toForm: (r) => ({ ...r, objectivesEn: safeList(r.objectivesEn) }),
  fields: [
    { name: 'slug', label: 'slug', type: 'text', ltr: true },
    { name: 'pillarId', label: 'pillarId', type: 'text', ltr: true },
    ...bi('title', 'title'),
    ...bi('summary', 'summary', 'textarea'),
    { name: 'objectivesEn', label: 'objectives', type: 'lines' },
    { name: 'status', label: 'status', type: 'select', group: 'projectStatus', options: ['planned', 'active', 'completed', 'paused'] },
    { name: 'region', label: 'region', type: 'select', group: 'region', options: REGIONS },
    { name: 'fundingGoalCents', label: 'fundingGoalCents', type: 'money' },
    { name: 'fundingAllocatedCents', label: 'fundingAllocatedCents', type: 'money' },
    { name: 'fundingSpentCents', label: 'fundingSpentCents', type: 'money' },
    { name: 'startDate', label: 'startDate', type: 'date', nullable: true },
    { name: 'endDate', label: 'endDate', type: 'date', nullable: true },
    { name: 'verified', label: 'verified', type: 'checkbox' },
    ...bi('verificationNote', 'verificationNote', 'textarea', true),
    { name: 'milestones', label: 'milestones', type: 'milestones' },
    { name: 'published', label: 'published', type: 'checkbox' },
  ],
};

const UPDATES: ResourceDef = {
  path: '/field-updates',
  title: 'updates',
  writePerm: 'content:write',
  canDelete: true,
  scan: true,
  media: 'field_update',
  columns: [{ key: 'eventDate' }, { key: 'slug' }, { key: 'titleEn' }, { key: 'kind', group: 'kind' }, { key: 'status', group: 'publish' }],
  fields: [
    { name: 'slug', label: 'slug', type: 'text', ltr: true },
    { name: 'kind', label: 'kind', type: 'select', group: 'kind', options: ['dispatch', 'distribution'] },
    { name: 'eventDate', label: 'eventDate', type: 'date' },
    { name: 'region', label: 'region', type: 'select', group: 'region', options: REGIONS },
    { name: 'projectId', label: 'projectId', type: 'text', nullable: true, ltr: true },
    { name: 'pillarId', label: 'pillarIdOptional', type: 'text', nullable: true, ltr: true },
    ...bi('title', 'title'),
    ...bi('body', 'body', 'textarea'),
    { name: 'beneficiariesCount', label: 'beneficiariesCount', type: 'number', nullable: true },
    ...bi('itemsSummary', 'itemsSummary', 'text', true),
    { name: 'piiReviewed', label: 'piiReviewed', type: 'checkbox' },
    { name: 'status', label: 'status', type: 'select', group: 'publish', options: PUBLISH },
  ],
};

const REPORTS: ResourceDef = {
  path: '/reports',
  title: 'reports',
  writePerm: 'reports:write',
  canDelete: true,
  columns: [{ key: 'periodEnd' }, { key: 'slug' }, { key: 'titleEn' }, { key: 'status', group: 'publish' }],
  fields: [
    { name: 'slug', label: 'slug', type: 'text', ltr: true },
    { name: 'periodStart', label: 'periodStart', type: 'date' },
    { name: 'periodEnd', label: 'periodEnd', type: 'date' },
    ...bi('title', 'title'),
    ...bi('summary', 'summary', 'textarea'),
    { name: 'totalReceivedCents', label: 'totalReceivedCents', type: 'money' },
    { name: 'programSpentCents', label: 'programSpentCents', type: 'money' },
    { name: 'adminSpentCents', label: 'adminSpentCents', type: 'money' },
    { name: 'fundraisingSpentCents', label: 'fundraisingSpentCents', type: 'money' },
    { name: 'totalSpentCents', label: 'totalSpentCents', type: 'money' },
    { name: 'documentUrl', label: 'documentUrl', type: 'text', nullable: true, ltr: true },
    { name: 'status', label: 'status', type: 'select', group: 'publish', options: PUBLISH },
  ],
};

function safeList(s: unknown): string[] {
  if (Array.isArray(s)) return s;
  try {
    const v = JSON.parse(String(s ?? '[]'));
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

/** Milestone status may be typed as the code or its label. */
const MILESTONE_ALIASES: Record<string, string> = Object.fromEntries(
  (['pending', 'in_progress', 'done'] as const).flatMap((code) => [
    [code, code],
    [adminEn.milestoneStatus[code], code],
  ]),
);

function formToBody(def: ResourceDef, fd: FormData) {
  const out: Record<string, unknown> = {};
  for (const f of def.fields) {
    const raw = fd.get(f.name);
    const str = raw === null ? '' : String(raw).trim();
    switch (f.type) {
      case 'checkbox':
        out[f.name] = raw === 'on';
        break;
      case 'number':
        out[f.name] = str === '' ? (f.nullable ? null : 0) : Number(str);
        break;
      case 'money':
        out[f.name] = str === '' ? 0 : Math.round(Number(str) * 100);
        break;
      case 'lines':
        out[f.name] = str.split('\n').map((l) => l.trim()).filter(Boolean);
        break;
      case 'milestones':
        out[f.name] = str
          .split('\n')
          .map((l) => l.split('|').map((x) => x.trim()))
          .filter((p) => p.length >= 3)
          .map(([status, targetDate, titleEn]) => ({ status: MILESTONE_ALIASES[status!.trim()] ?? status, targetDate: targetDate || null, titleEn }));
        break;
      default:
        out[f.name] = str === '' && 'nullable' in f && f.nullable ? null : str;
    }
  }
  return out;
}

function ResourcePanel({ user, def }: { user: User; def: ResourceDef }) {
  const { t, locale } = useT();
  const [rows, setRows] = useState<any[]>([]);
  const [editing, setEditing] = useState<any | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const writable = can(user.role, def.writePerm);
  const load = useCallback(() => api('GET', def.path).then((r) => r.ok && setRows(r.data)), [def.path]);
  useEffect(() => {
    void load();
    setEditing(null);
    setMsg(null);
  }, [load]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const body = formToBody(def, new FormData(e.currentTarget));
    const r = editing?.id ? await api('PUT', `${def.path}/${editing.id}`, body) : await api('POST', def.path, body);
    if (r.ok) {
      const findings = r.data?.findings as { kind: string }[] | undefined;
      setMsg({ ok: true, text: findings?.length ? fmt(t.resources.savedFlagged, { list: findings.map((f) => enumLabel(t, 'pii', f.kind)).join(', ') }) : t.common.savedCache });
      setEditing(null);
      load();
    } else setMsg({ ok: false, text: errText(t, r) });
  }
  async function scan(e: React.MouseEvent<HTMLButtonElement>) {
    const r = await api('POST', `${def.path}/scan`, formToBody(def, new FormData(e.currentTarget.form!)));
    const f = (r.data?.findings ?? []) as { kind: string; sample: string; blocking: boolean }[];
    setMsg(
      f.length
        ? { ok: false, text: fmt(t.resources.scanFound, { list: f.map((x) => `${enumLabel(t, 'pii', x.kind)}${x.blocking ? ` (${t.resources.blocks})` : ''} ${x.sample}`).join(' · ') }) }
        : { ok: true, text: t.resources.scanClean },
    );
  }
  async function remove(id: string) {
    if (!confirm(t.common.deleteConfirm)) return;
    const r = await api('DELETE', `${def.path}/${id}`);
    setMsg(r.ok ? { ok: true, text: t.common.deleted } : { ok: false, text: errText(t, r) });
    load();
  }

  const formValues = editing ? (def.toForm ? def.toForm(editing) : editing) : null;
  const cell = (r: any, c: ResourceDef['columns'][number]) => {
    const v = r[c.key];
    if (typeof v === 'boolean') return v ? t.common.yes : t.common.no;
    if (c.group) return enumLabel(t, c.group, v);
    return String(v ?? '—');
  };

  return (
    <div>
      <Flash msg={msg} />
      {editing ? (
        <form onSubmit={submit} key={editing.id ?? 'new'} style={{ maxInlineSize: '48rem' }}>
          <h2 style={{ fontSize: 'var(--step-2)' }}>{editing.id ? fmt(t.common.editing, { slug: editing.slug }) : fmt(t.common.newOf, { title: t.resources[def.title] })}</h2>
          {def.fields.map((f) => (
            <FieldInput key={f.name} f={f} value={formValues?.[f.name]} />
          ))}
          <div style={{ display: 'flex', gap: '.75rem', flexWrap: 'wrap' }}>
            <button className="btn btn-primary">{t.common.save}</button>
            {def.scan && <button type="button" className="btn btn-secondary" onClick={scan}>{t.resources.runScan}</button>}
            <button type="button" className="btn btn-secondary" onClick={() => setEditing(null)}>{t.common.cancel}</button>
          </div>
        </form>
      ) : null}
      {editing && def.media && (
        editing.id ? <MediaManager parentType={def.media} parentId={editing.id} writable={writable} /> : <p className="muted">{t.media.saveFirst}</p>
      )}
      {editing ? null : (
        <>
          {writable && (
            <p>
              <button className="btn btn-primary" onClick={() => setEditing({})}>{t.common.new}</button>
            </p>
          )}
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  {def.columns.map((c) => <th key={c.key}>{t.columns[c.key]}</th>)}
                  <th><span className="visually-hidden">{t.common.edit}</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={def.columns.length + 1} className="muted">{t.common.none}</td>
                  </tr>
                )}
                {rows.map((r) => (
                  <tr key={r.id}>
                    {def.columns.map((c) => <td key={c.key} dir={c.key === 'titleEn' ? 'auto' : c.key === 'slug' || c.key === 'eventDate' || c.key === 'periodEnd' ? 'ltr' : undefined} style={c.key === 'eventDate' || c.key === 'periodEnd' ? { whiteSpace: 'nowrap' } : undefined}>{cell(r, c)}</td>)}
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {writable && <button className="btn btn-secondary" onClick={() => setEditing(r)}>{t.common.edit}</button>}{' '}
                      {writable && def.canDelete && <button className="btn btn-secondary" onClick={() => remove(r.id)}>{t.common.delete}</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function FieldInput({ f, value }: { f: Field; value: any }) {
  const { t } = useT();
  const id = `r-${f.name}`;
  const label = t.fields[f.label];
  if (f.type === 'checkbox')
    return (
      <label className="check field">
        <input type="checkbox" name={f.name} defaultChecked={!!value} /> <span>{label}</span>
      </label>
    );
  if (f.type === 'select')
    return (
      <div className="field">
        <label htmlFor={id}>{label}</label>
        <select id={id} name={f.name} className="input" defaultValue={value ?? f.options[0]}>
          {f.options.map((o) => <option key={o} value={o}>{enumLabel(t, f.group, o)}</option>)}
        </select>
      </div>
    );
  const dir: 'ltr' | undefined = ('ltr' in f && f.ltr) || f.type === 'date' || f.type === 'money' || f.type === 'number' ? 'ltr' : undefined;
  let def: string = value ?? '';
  if (f.type === 'money') def = value != null && value !== '' ? String(Number(value) / 100) : '';
  if (f.type === 'lines') def = Array.isArray(value) ? value.join('\n') : '';
  if (f.type === 'milestones') def = Array.isArray(value) ? value.map((m: any) => [t.milestoneStatus[m.status as keyof AdminDictionary['milestoneStatus']] ?? m.status, m.targetDate ?? '', m.titleEn].join(' | ')).join('\n') : '';
  const multiline = f.type === 'textarea' || f.type === 'lines' || f.type === 'milestones';
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {multiline ? (
        <textarea id={id} name={f.name} className="input" dir={dir} defaultValue={def} />
      ) : (
        <input
          id={id}
          name={f.name}
          className="input"
          dir={dir}
          type={f.type === 'money' || f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'}
          step={f.type === 'money' ? '0.01' : undefined}
          defaultValue={def}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Media manager (photos / video on projects and field updates)         */
/* ------------------------------------------------------------------ */
type MediaItem = {
  id: string;
  kind: 'image' | 'video';
  status: 'uploading' | 'ready';
  role: 'gallery' | 'cover';
  sortOrder: number;
  mime: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  altEn: string;
  captionEn: string | null;
  privacyConfirmed: boolean;
  privacyConfirmedBy: string | null;
  sanitizeReport: string;
  hasMain: boolean;
  hasThumb: boolean;
  hasPoster: boolean;
};

const VIDEO_EXT = /\.(mp4|m4v|mov)$/i;
const isVideoFile = (f: File) => f.type.startsWith('video/') || VIDEO_EXT.test(f.name);

/** Raw upload (binary body). Same-origin cookies; the server checks Origin, auth, 2FA and RBAC. */
async function putRaw(path: string, body: Blob): Promise<ApiResult> {
  const res = await fetch(`/api/admin${path}`, { method: 'PUT', credentials: 'same-origin', headers: { 'content-type': 'application/octet-stream' }, body });
  const text = await res.text();
  let data: any = text;
  try {
    data = JSON.parse(text);
  } catch {
    /* ignore */
  }
  return { ok: res.ok, status: res.status, data };
}

/** Decodes a photo and re-encodes it as JPEG (drops all metadata; the server sanitizes again). */
async function toJpeg(file: File, maxEdge: number, quality: number): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxEdge / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale));
  const h = Math.max(1, Math.round(bmp.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, w, h);
  g.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', quality));
  if (!blob || blob.type !== 'image/jpeg') throw new Error('UNSUPPORTED_IMAGE');
  return blob;
}

/** Grabs a frame from an uploaded video (same-origin, so the canvas is not tainted). */
async function grabPoster(src: string): Promise<Blob> {
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  v.src = src;
  await new Promise<void>((ok, fail) => {
    v.onloadedmetadata = () => ok();
    v.onerror = () => fail(new Error('decode'));
    setTimeout(() => fail(new Error('timeout')), 20000);
  });
  v.currentTime = Math.min(1, (v.duration || 2) / 2);
  await new Promise<void>((ok, fail) => {
    v.onseeked = () => ok();
    setTimeout(() => fail(new Error('timeout')), 20000);
  });
  const scale = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(v.videoWidth * scale);
  canvas.height = Math.round(v.videoHeight * scale);
  canvas.getContext('2d')!.drawImage(v, 0, 0, canvas.width, canvas.height);
  v.removeAttribute('src');
  v.load();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.82));
  if (!blob) throw new Error('encode');
  return blob;
}

function MediaManager({ parentType, parentId, writable }: { parentType: 'project' | 'field_update'; parentId: string; writable: boolean }) {
  const { t } = useT();
  const [items, setItems] = useState<MediaItem[]>([]);
  const [available, setAvailable] = useState(true);
  const [max, setMax] = useState(40);
  const [progress, setProgress] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const load = useCallback(async () => {
    const r = await api('GET', `/media?parentType=${parentType}&parentId=${encodeURIComponent(parentId)}`);
    if (r.ok) {
      setItems(r.data.items);
      setAvailable(r.data.available);
      setMax(r.data.limits.maxPerParent);
    }
  }, [parentType, parentId]);
  useEffect(() => {
    void load();
  }, [load]);

  const fail = (r: ApiResult | string) => {
    setMsg({ ok: false, text: typeof r === 'string' ? ((t.errors as Record<string, string>)[r] ?? r) : errText(t, r) });
    setProgress(null);
  };

  async function uploadImage(file: File) {
    setProgress(fmt(t.media.preparing, { name: file.name }));
    let main: Blob;
    let thumb: Blob;
    try {
      main = await toJpeg(file, 2000, 0.85);
      thumb = await toJpeg(file, 640, 0.8);
    } catch {
      return fail('UNSUPPORTED_IMAGE');
    }
    const c = await api('POST', '/media', { parentType, parentId, kind: 'image', sizeBytes: main.size });
    if (!c.ok) return fail(c);
    setProgress(fmt(t.media.uploading, { name: file.name, pct: 50 }));
    const m = await putRaw(`/media/${c.data.item.id}/file/main`, main);
    if (!m.ok) return fail(m);
    await putRaw(`/media/${c.data.item.id}/file/thumb`, thumb);
    return true;
  }

  async function uploadVideo(file: File) {
    const c = await api('POST', '/media', { parentType, parentId, kind: 'video', sizeBytes: file.size });
    if (!c.ok) return fail(c);
    const id = c.data.item.id as string;
    const size = c.data.partBytes as number;
    const total = Math.ceil(file.size / size);
    const parts: { partNumber: number; etag: string }[] = [];
    for (let n = 1; n <= total; n++) {
      setProgress(fmt(t.media.uploading, { name: file.name, pct: Math.round(((n - 1) / total) * 100) }));
      const p = await putRaw(`/media/${id}/parts/${n}`, file.slice((n - 1) * size, n * size));
      if (!p.ok) {
        await api('DELETE', `/media/${id}`);
        return fail(p);
      }
      parts.push(p.data);
    }
    setProgress(t.media.processing);
    const done = await api('POST', `/media/${id}/complete`, { parts });
    if (!done.ok) return fail(done);
    try {
      const poster = await grabPoster(`/api/admin/media/${id}/file/main`);
      await putRaw(`/media/${id}/file/poster`, poster);
    } catch {
      setMsg({ ok: true, text: t.media.posterFailed });
    }
    return true;
  }

  async function onFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = [...(e.currentTarget.files ?? [])];
    e.currentTarget.value = '';
    setMsg(null);
    for (const f of files) {
      const ok = isVideoFile(f) ? await uploadVideo(f) : await uploadImage(f);
      if (ok !== true) break;
      setMsg({ ok: true, text: fmt(t.media.uploaded, { name: f.name }) });
      await load();
    }
    setProgress(null);
    await load();
  }

  async function move(i: number, d: -1 | 1) {
    const a = items[i];
    const b = items[i + d];
    if (!a || !b) return;
    await Promise.all([api('PATCH', `/media/${a.id}`, { sortOrder: i + d }), api('PATCH', `/media/${b.id}`, { sortOrder: i })]);
    await load();
  }

  return (
    <section aria-labelledby="media-h" style={{ maxInlineSize: '48rem', marginBlockStart: 'var(--space-6)', paddingBlockStart: 'var(--space-4)', borderBlockStart: '1px solid var(--line)' }}>
      <h2 id="media-h" style={{ fontSize: 'var(--step-2)' }}>{t.media.title}</h2>
      <p>{t.media.intro}</p>
      <div className="notice info">
        <h3>{t.media.rulesTitle}</h3>
        <ul>{t.media.rules.map((r) => <li key={r}>{r}</li>)}</ul>
      </div>
      <Flash msg={msg} />
      {!available ? (
        <p className="muted">{t.media.unavailable}</p>
      ) : (
        writable && (
          <div className="field">
            <button type="button" className="btn btn-primary" disabled={!!progress || items.length >= max} onClick={() => fileRef.current?.click()}>{t.media.add}</button>
            <input ref={fileRef} type="file" multiple hidden accept="image/*,.heic,.heif,video/mp4,video/quicktime,.mov,.m4v" onChange={onFiles} />
            <p className="muted" style={{ marginBlockStart: '.5rem' }}>{t.media.formats}</p>
            <p className="muted" aria-live="polite">{progress ?? fmt(t.media.count, { n: items.length, max })}</p>
          </div>
        )
      )}
      <ul className="media-admin">
        {items.map((m, i) => (
          <MediaCard key={m.id} m={m} parentType={parentType} writable={writable} first={i === 0} last={i === items.length - 1} onMove={(d) => move(i, d)} onChange={load} onMsg={setMsg} />
        ))}
      </ul>
    </section>
  );
}

function MediaCard({ m, parentType, writable, first, last, onMove, onChange, onMsg }: { m: MediaItem; parentType: 'project' | 'field_update'; writable: boolean; first: boolean; last: boolean; onMove: (d: -1 | 1) => void; onChange: () => void; onMsg: (m: Msg) => void }) {
  const { t } = useT();
  const base = `/api/admin/media/${m.id}/file`;
  const report = useMemo(() => {
    try {
      return JSON.parse(m.sanitizeReport) as { removed?: string[] };
    } catch {
      return {};
    }
  }, [m.sanitizeReport]);
  const removed = (report.removed ?? []).map((r) => t.media.metaNames[r] ?? (m.kind === 'video' ? t.media.metaNames.video : r));
  const status = m.status !== 'ready' ? t.media.statusUploading : m.privacyConfirmed ? t.media.statusConfirmed : t.media.statusPending;

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const s = (k: string) => String(fd.get(k) ?? '').trim();
    const body: Record<string, unknown> = {
      altEn: s('altEn'),
      captionEn: s('captionEn') || null,
      privacyConfirmed: fd.get('privacyConfirmed') === 'on',
    };
    if (parentType === 'project' && m.kind === 'image') body.role = s('role') || 'gallery';
    const r = await api('PATCH', `/media/${m.id}`, body);
    onMsg(r.ok ? { ok: true, text: t.common.savedCache } : { ok: false, text: errText(t, r) });
    onChange();
  }
  async function remove() {
    if (!confirm(t.common.deleteConfirm)) return;
    const r = await api('DELETE', `/media/${m.id}`);
    onMsg(r.ok ? { ok: true, text: t.common.deleted } : { ok: false, text: errText(t, r) });
    onChange();
  }

  return (
    <li className="media-card">
      <div className="media-preview">
        {m.status === 'ready' && m.kind === 'image' && <img src={`${base}/${m.hasThumb ? 'thumb' : 'main'}`} alt="" width={m.width ?? undefined} height={m.height ?? undefined} />}
        {m.status === 'ready' && m.kind === 'video' && <video src={`${base}/main`} poster={m.hasPoster ? `${base}/poster` : undefined} controls preload="metadata" playsInline aria-label={m.altEn || t.media.video} />}
      </div>
      <div>
        <p style={{ margin: 0 }}>
          <span className="chip">{m.kind === 'image' ? t.media.image : t.media.video}</span>{' '}
          <span className="chip" data-state={m.privacyConfirmed ? 'ok' : 'pending'}>{status}</span>
        </p>
        {m.status === 'ready' && <p className="muted" style={{ fontSize: 'var(--step--1)' }}>{removed.length ? fmt(t.media.removed, { list: removed.join(', ') }) : t.media.removedNone}</p>}
        {m.status === 'ready' && (
          <form onSubmit={save}>
            <fieldset disabled={!writable} style={{ border: 0, padding: 0, margin: 0 }}>
              <div className="field">
                <label htmlFor={`alt-en-${m.id}`}>{t.media.altEn}</label>
                <input id={`alt-en-${m.id}`} name="altEn" className="input" dir="ltr" lang="en" defaultValue={m.altEn} maxLength={300} />
              </div>
              <div className="field">
                <label htmlFor={`cap-en-${m.id}`}>{t.media.captionEn}</label>
                <input id={`cap-en-${m.id}`} name="captionEn" className="input" dir="ltr" lang="en" defaultValue={m.captionEn ?? ''} maxLength={500} />
              </div>
              {parentType === 'project' && m.kind === 'image' && (
                <div className="field">
                  <label htmlFor={`role-${m.id}`}>{t.media.role}</label>
                  <select id={`role-${m.id}`} name="role" className="input" defaultValue={m.role}>
                    {['gallery', 'cover'].map((r) => <option key={r} value={r}>{t.media.roles[r]}</option>)}
                  </select>
                </div>
              )}
              <label className="check field">
                <input type="checkbox" name="privacyConfirmed" defaultChecked={m.privacyConfirmed} /> <span>{t.media.confirm}</span>
              </label>
              {writable && (
                <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
                  <button className="btn btn-primary">{t.media.save}</button>
                  <button type="button" className="btn btn-secondary" onClick={() => onMove(-1)} disabled={first}>{t.media.moveUp}</button>
                  <button type="button" className="btn btn-secondary" onClick={() => onMove(1)} disabled={last}>{t.media.moveDown}</button>
                  <button type="button" className="btn btn-secondary" onClick={remove}>{t.common.delete}</button>
                </div>
              )}
            </fieldset>
          </form>
        )}
        {m.status !== 'ready' && writable && (
          <button type="button" className="btn btn-secondary" onClick={remove}>{t.common.delete}</button>
        )}
      </div>
    </li>
  );
}

/* ------------------------------------------------------------------ */
/* Crypto networks & transactions                                       */
/* ------------------------------------------------------------------ */
function CryptoPanel({ user }: { user: User }) {
  const { t, locale } = useT();
  const [nets, setNets] = useState<any[]>([]);
  const [txs, setTxs] = useState<any[]>([]);
  const [msg, setMsg] = useState<Msg>(null);
  const load = useCallback(async () => {
    const [n, x] = await Promise.all([api('GET', '/crypto/networks'), api('GET', '/crypto/transactions')]);
    if (n.ok) setNets(n.data);
    if (x.ok) setTxs(x.data);
  }, []);
  useEffect(() => void load(), [load]);
  const canNet = can(user.role, 'networks:write');
  const canVerify = can(user.role, 'crypto:verify');

  async function saveNet(e: FormEvent<HTMLFormElement>, id: string) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const r = await api('PUT', `/crypto/networks/${id}`, {
      enabled: fd.get('enabled') === 'on',
      receivingAddress: String(fd.get('receivingAddress') ?? '').trim() || null,
      minConfirmations: Number(fd.get('minConfirmations')),
    });
    setMsg(r.ok ? { ok: true, text: fmt(t.crypto.netSaved, { id }) } : { ok: false, text: errText(t, r) });
    load();
  }
  async function verify(id: string) {
    const r = await api('POST', `/crypto/transactions/${id}/verify`);
    setMsg(r.ok ? { ok: r.data.outcome.status !== 'rejected', text: `${enumLabel(t, 'verifyOutcome', r.data.outcome.status)}: ${verifyNote(t, r.data.outcome.note)}` } : { ok: false, text: errText(t, r) });
    load();
  }
  async function review(id: string, status: 'verified' | 'rejected') {
    const note = prompt(t.crypto.reasonPrompt);
    if (!note) return;
    const r = await api('POST', `/crypto/transactions/${id}/review`, { status, note });
    setMsg(r.ok ? { ok: true, text: t.common.recorded } : { ok: false, text: errText(t, r) });
    load();
  }

  return (
    <div>
      <Flash msg={msg} />
      <p className="notice small">{t.crypto.note}</p>
      <h2 style={{ fontSize: 'var(--step-2)', marginBlockStart: '2rem' }}>{t.crypto.networks}</h2>
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>{t.crypto.network}</th>
              <th>{t.crypto.enabled} · {t.crypto.address} · {t.crypto.minConf}</th>
            </tr>
          </thead>
          <tbody>
            {nets.map((n) => (
              <tr key={n.id}>
                <td>
                  {n.meta?.name?.[locale] ?? n.id}
                  <div className="muted small" dir="ltr">{n.meta?.assets?.map((a: any) => a.symbol).join(', ')}</div>
                </td>
                <td>
                  <form onSubmit={(e) => saveNet(e, n.id)} style={{ display: 'flex', gap: '.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
                    <input type="checkbox" name="enabled" defaultChecked={n.enabled} disabled={!canNet} aria-label={t.crypto.enabled} />
                    <input name="receivingAddress" className="input mono" dir="ltr" style={{ flex: '1 1 20rem' }} defaultValue={n.receivingAddress ?? ''} disabled={!canNet} aria-label={t.crypto.address} />
                    <input name="minConfirmations" type="number" min={1} className="input" style={{ inlineSize: '6rem' }} defaultValue={n.minConfirmations} disabled={!canNet} aria-label={t.crypto.minConf} />
                    {canNet && <button className="btn btn-secondary">{t.common.save}</button>}
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2 style={{ fontSize: 'var(--step-2)', marginBlockStart: '2rem' }}>{t.crypto.transactions}</h2>
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr><th>{t.crypto.date}</th><th>{t.crypto.netAsset}</th><th>{t.crypto.hash}</th><th>{t.crypto.amount}</th><th>{t.crypto.status}</th><th><span className="visually-hidden">{t.common.edit}</span></th></tr>
          </thead>
          <tbody>
            {txs.length === 0 && <tr><td colSpan={5} className="muted">{t.common.none}</td></tr>}
            {txs.map((x) => (
              <tr key={x.id}>
                <td dir="ltr">{x.createdAt.slice(0, 16).replace('T', ' ')}</td>
                <td dir="ltr">{x.networkId} · {x.asset}</td>
                <td className="mono" dir="ltr" style={{ maxInlineSize: '16rem', overflowWrap: 'anywhere' }}>{x.txHash}</td>
                <td dir="ltr">{x.amount ?? '—'}</td>
                <td>{enumLabel(t, 'txStatus', x.status)}{x.verificationNote && <div className="small muted">{verifyNote(t, x.verificationNote)}</div>}</td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {canVerify && x.status === 'submitted' && (
                    <>
                      <button className="btn btn-secondary" onClick={() => verify(x.id)}>{t.crypto.verifyOnChain}</button>{' '}
                      <button className="btn btn-secondary" onClick={() => review(x.id, 'verified')}>{t.crypto.markVerified}</button>{' '}
                      <button className="btn btn-secondary" onClick={() => review(x.id, 'rejected')}>{t.crypto.reject}</button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
function WaitlistPanel() {
  const { t } = useT();
  const [rows, setRows] = useState<any[]>([]);
  const [reveal, setReveal] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const load = useCallback(() => api('GET', `/waitlist${reveal ? '?reveal=1' : ''}`).then((r) => r.ok && setRows(r.data)), [reveal]);
  useEffect(() => void load(), [load]);
  async function erase(id: string) {
    if (!confirm(t.waitlist.eraseConfirm)) return;
    const r = await api('DELETE', `/waitlist/${id}`);
    setMsg(r.ok ? { ok: true, text: t.waitlist.erased } : { ok: false, text: errText(t, r) });
    load();
  }
  const active = rows.filter((r) => r.status === 'subscribed').length;
  return (
    <div>
      <Flash msg={msg} />
      <p style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', alignItems: 'center' }}>
        <span>{fmt(t.waitlist.counts, { active, inactive: rows.length - active })}</span>
        <label className="small">
          <input type="checkbox" checked={reveal} onChange={(e) => setReveal(e.target.checked)} /> {t.waitlist.reveal}
        </label>
        <a className="btn btn-secondary" href="/api/admin/waitlist/export.csv">{t.waitlist.export}</a>
      </p>
      <div className="table-wrap">
        <table className="data">
          <thead><tr><th>{t.waitlist.email}</th><th>{t.waitlist.interests}</th><th>{t.waitlist.consent}</th><th>{t.waitlist.status}</th><th><span className="visually-hidden">{t.waitlist.erase}</span></th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={5} className="muted">{t.common.none}</td></tr>}
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="mono" dir="ltr">{r.email}</td>
                <td className="small" dir="ltr">{safeList(r.interests).join(', ') || '—'}</td>
                <td className="small" dir="ltr">{r.consentVersion} · {r.consentedAt.slice(0, 10)}</td>
                <td>{enumLabel(t, 'subStatus', r.status)}</td>
                <td><button className="btn btn-secondary" onClick={() => erase(r.id)}>{t.waitlist.erase}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AuditPanel() {
  const { t } = useT();
  const [entries, setEntries] = useState<any[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [chain, setChain] = useState<string>('');
  const load = useCallback(async (before?: number) => {
    const r = await api('GET', `/audit${before ? `?before=${before}` : ''}`);
    if (r.ok) {
      setEntries((e) => (before ? [...e, ...r.data.entries] : r.data.entries));
      setNext(r.data.nextBefore);
    }
  }, []);
  useEffect(() => void load(), [load]);
  return (
    <div>
      <p>
        <button
          className="btn btn-secondary"
          onClick={async () => {
            const r = await api('GET', '/audit/verify');
            setChain(r.data.ok ? fmt(t.audit.intact, { n: r.data.count }) : fmt(t.audit.broken, { id: r.data.brokenAt }));
          }}
        >
          {t.audit.verify}
        </button>{' '}
        <span role="status">{chain}</span>
      </p>
      <div className="table-wrap">
        <table className="data">
          <thead><tr><th>#</th><th>{t.audit.when}</th><th>{t.audit.who}</th><th>{t.audit.action}</th><th>{t.audit.entity}</th><th>{t.audit.change}</th></tr></thead>
          <tbody>
            {entries.map((e) => (
              <tr key={e.id}>
                <td>{e.id}</td>
                <td className="small" dir="ltr" style={{ whiteSpace: 'nowrap' }}>{e.at.slice(0, 10)}<br />{e.at.slice(11, 19)}</td>
                <td className="small">{e.actorEmail ? <bdi dir="ltr">{e.actorEmail}</bdi> : t.audit.system}</td>
                <td>
                  {auditAction(t, e.action)}
                  <div className="small muted mono" dir="ltr">{e.action}</div>
                </td>
                <td className="small">
                  {t.auditEntities[e.entityType] ?? e.entityType}
                  {e.entityId && <div className="muted mono" dir="ltr" style={{ overflowWrap: 'anywhere', fontSize: '.8em' }}>{e.entityId}</div>}
                </td>
                <td className="audit-diff"><DiffView raw={e.diff} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {next && <button className="btn btn-secondary" onClick={() => load(next)}>{t.audit.older}</button>}
    </div>
  );
}

/** Human-readable audit change: "field: before → after", raw JSON on demand. */
function DiffView({ raw }: { raw: string }) {
  const { t } = useT();
  const arrow = '→';
  let d: any = null;
  try {
    d = JSON.parse(raw);
  } catch {
    d = null;
  }
  if (!d || (typeof d === 'object' && Object.keys(d).length === 0)) return <span className="muted small">{t.audit.noChange}</span>;
  const fields = t.fields as Record<string, string>;
  const label = (k: string) => {
    const base = k.replace(/(En|Ar)$/, '');
    // Entries from before the site became English only can still name the retired Arabic columns.
    const lang = /Ar$/.test(k) && k !== base ? ' (AR, retired)' : '';
    return (t.auditKeys[k] ?? t.auditKeys[base] ?? fields[k] ?? fields[base] ?? k) + lang;
  };
  const show = (v: unknown) => {
    if (typeof v === 'string' && t.auditValues[v]) return t.auditValues[v]!;
    if (typeof v === 'boolean') return v ? '✓' : '✗';
    const s = v === null || v === undefined ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v);
    return s.length > 60 ? `${s.slice(0, 60)}…` : s;
  };
  let summary: ReactNode;
  if ('before' in d && 'after' in d) {
    if (d.before === null && d.after) summary = <span className="small">{fmt(t.audit.created, { n: Object.keys(d.after).length })}</span>;
    else if (d.after === null) summary = <span className="small">{t.audit.deleted}</span>;
    else {
      const keys = Object.keys({ ...(d.before ?? {}), ...(d.after ?? {}) });
      summary = keys.length ? (
        <ul className="small" style={{ margin: 0, paddingInlineStart: '1rem' }}>
          {keys.map((k) => (
            <li key={k}>
              {label(k)}: <bdi dir="auto">{show(d.before?.[k])}</bdi> {arrow} <bdi dir="auto">{show(d.after?.[k])}</bdi>
            </li>
          ))}
        </ul>
      ) : (
        <span className="muted small">{t.audit.noChange}</span>
      );
    }
  } else {
    summary = (
      <ul className="small" style={{ margin: 0, paddingInlineStart: '1rem' }}>
        {Object.entries(d).map(([k, v]) => (
          <li key={k}>
            {label(k)}: <bdi dir="auto">{show(v)}</bdi>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <>
      {summary}
      <details>
        <summary className="small muted">{t.audit.showRaw}</summary>
        <pre dir="ltr">{JSON.stringify(d, null, 2)}</pre>
      </details>
    </>
  );
}

const ROLES = ['viewer', 'editor', 'finance', 'super_admin'] as const;

function UsersPanel({ self }: { self: User }) {
  const { t } = useT();
  const [rows, setRows] = useState<any[]>([]);
  const [msg, setMsg] = useState<Msg>(null);
  const load = useCallback(() => api('GET', '/users').then((r) => r.ok && setRows(r.data)), []);
  useEffect(() => void load(), [load]);
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const r = await api('POST', '/users', { email: fd.get('email'), name: fd.get('name'), role: fd.get('role'), password: fd.get('password') });
    setMsg(r.ok ? { ok: true, text: t.users.created } : { ok: false, text: errText(t, r) });
    if (r.ok) form.reset();
    load();
  }
  async function patch(id: string, body: object) {
    const r = await api('PATCH', `/users/${id}`, body);
    setMsg(r.ok ? { ok: true, text: t.common.updated } : { ok: false, text: errText(t, r) });
    load();
  }
  return (
    <div className="grid-2">
      <div className="table-wrap">
        <Flash msg={msg} />
        <table className="data">
          <thead><tr><th>{t.users.user}</th><th>{t.users.role}</th><th>{t.users.active}</th><th>{t.users.twoStep}</th><th>{t.users.lastLogin}</th></tr></thead>
          <tbody>
            {rows.map((u) => (
              <tr key={u.id}>
                <td>{u.name}<div className="small muted" dir="ltr">{u.email}</div></td>
                <td>
                  <select className="input" value={u.role} disabled={u.id === self.userId} onChange={(e) => patch(u.id, { role: e.target.value })} aria-label={t.users.role}>
                    {ROLES.map((r) => <option key={r} value={r}>{enumLabel(t, 'role', r)}</option>)}
                  </select>
                </td>
                <td><input type="checkbox" checked={u.active} disabled={u.id === self.userId} onChange={(e) => patch(u.id, { active: e.target.checked })} aria-label={t.users.active} /></td>
                <td className="small">
                  {u.totpEnabled ? '✓' : t.users.notSetUp}
                  {u.totpEnabled && u.id !== self.userId && (
                    <button
                      className="btn btn-secondary"
                      style={{ marginInlineStart: '.5rem' }}
                      onClick={async () => {
                        if (!confirm(fmt(t.users.resetConfirm, { email: u.email }))) return;
                        const r = await api('POST', `/users/${u.id}/reset-mfa`);
                        setMsg(r.ok ? { ok: true, text: t.users.resetDone } : { ok: false, text: errText(t, r) });
                        load();
                      }}
                    >
                      {t.users.reset}
                    </button>
                  )}
                </td>
                <td className="small" dir="ltr">{u.lastLoginAt?.slice(0, 16).replace('T', ' ') ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form onSubmit={create}>
        <h2 style={{ fontSize: 'var(--step-2)' }}>{t.users.add}</h2>
        <Input name="name" value="" />
        <Input name="email" value="" type="email" />
        <Select name="role" value="viewer" group="role" options={ROLES} />
        <Input name="password" value="" type="password" />
        <button className="btn btn-primary">{t.users.create}</button>
        <p className="small muted">{t.users.firstSignIn}</p>
      </form>
    </div>
  );
}
