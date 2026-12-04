'use client';
/**
 * Governance portal (client), English. Every action calls the Hono
 * admin API, which enforces auth, 2FA, RBAC, validation and audit logging
 * server-side; the role checks here only hide controls a user cannot use.
 *
 * Layout: a full-screen app shell (navy sidebar with grouped sections, a drawer on phones),
 * styled by admin.css under `.admin-app`. Confirmations and short prompts use one native
 * <dialog> (useDialog), never the browser's alert/confirm/prompt.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import qrcode from 'qrcode-generator';
import {
  ArrowDown,
  ArrowUp,
  BadgeCheck,
  Building2,
  CircleAlert,
  CircleCheck,
  CircleX,
  Coins,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  FolderKanban,
  History,
  Inbox,
  KeyRound,
  Landmark,
  Layers,
  Link2,
  LockKeyhole,
  LogOut,
  Mail,
  Menu,
  Newspaper,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Save,
  ScanSearch,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
  UserCog,
  UserPlus,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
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

/** An icon beside text: decorative, hidden from assistive technology. */
const Ic = ({ i: I, size = 16 }: { i: LucideIcon; size?: number }) => <I aria-hidden="true" focusable="false" size={size} strokeWidth={2} className="ic" />;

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
/* Dialog: one native <dialog> for confirm / prompt / alert             */
/* ------------------------------------------------------------------ */
type DialogOpts = {
  message: string;
  title?: string;
  /** confirm: OK + Cancel (resolves true/false); prompt: a text field (resolves the text or null); alert: OK only. */
  kind?: 'confirm' | 'prompt' | 'alert';
  danger?: boolean;
  confirmLabel?: string;
  input?: { label: string; numeric?: boolean; otp?: boolean };
};
type DialogFn = (o: DialogOpts) => Promise<string | boolean | null>;
const DialogCtx = createContext<DialogFn>(async () => null);
const useDialog = () => {
  const ask = useContext(DialogCtx);
  return useMemo(
    () => ({
      confirm: async (message: string, o: Omit<DialogOpts, 'message' | 'kind'> = {}) => (await ask({ ...o, message, kind: 'confirm' })) === true,
      prompt: async (message: string, o: Omit<DialogOpts, 'message' | 'kind'> & { input: DialogOpts['input'] }) => {
        const v = await ask({ ...o, message, kind: 'prompt' });
        return typeof v === 'string' ? v : null;
      },
      alert: async (message: string, o: Omit<DialogOpts, 'message' | 'kind'> = {}) => {
        await ask({ ...o, message, kind: 'alert' });
      },
    }),
    [ask],
  );
};

function DialogProvider({ children }: { children: ReactNode }) {
  const { t } = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const [opts, setOpts] = useState<DialogOpts | null>(null);
  const resolver = useRef<((v: string | boolean | null) => void) | null>(null);
  const opener = useRef<Element | null>(null);

  const ask = useCallback<DialogFn>((o) => {
    opener.current = document.activeElement;
    setOpts(o);
    return new Promise((res) => {
      resolver.current = res;
    });
  }, []);

  useEffect(() => {
    const d = ref.current;
    if (opts && d && !d.open) d.showModal();
  }, [opts]);

  const finish = (v: string | boolean | null) => {
    const res = resolver.current;
    resolver.current = null;
    ref.current?.close();
    setOpts(null);
    (opener.current as HTMLElement | null)?.focus?.();
    res?.(v);
  };

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (opts?.kind === 'prompt') {
      const v = String(new FormData(e.currentTarget).get('value') ?? '').trim();
      return finish(v || null);
    }
    finish(true);
  }
  const kind = opts?.kind ?? 'confirm';
  return (
    <DialogCtx.Provider value={ask}>
      {children}
      <dialog
        ref={ref}
        className="adm-dialog"
        aria-labelledby="adm-dialog-msg"
        onCancel={(e) => {
          e.preventDefault();
          finish(kind === 'alert' ? true : kind === 'prompt' ? null : false);
        }}
      >
        {opts && (
          <form onSubmit={submit}>
            <div className="adm-dialog-body">
              <span className="adm-dialog-icon" data-tone={opts.danger ? 'danger' : 'info'}>
                <Ic i={opts.danger ? CircleAlert : kind === 'prompt' ? KeyRound : ShieldCheck} size={20} />
              </span>
              <div>
                {opts.title && <h2 className="adm-dialog-title">{opts.title}</h2>}
                <p id="adm-dialog-msg">{opts.message}</p>
                {kind === 'prompt' && opts.input && (
                  <div className="field">
                    <label htmlFor="adm-dialog-input">{opts.input.label}</label>
                    <input
                      id="adm-dialog-input"
                      name="value"
                      className={`input${opts.input.otp ? ' mono' : ''}`}
                      dir="ltr"
                      inputMode={opts.input.numeric ? 'numeric' : 'text'}
                      autoComplete={opts.input.otp ? 'one-time-code' : 'off'}
                      required
                      autoFocus
                    />
                  </div>
                )}
              </div>
            </div>
            <div className="adm-dialog-actions">
              {kind !== 'alert' && (
                <button type="button" className="btn btn-secondary" onClick={() => finish(kind === 'prompt' ? null : false)}>
                  {t.dialog.cancel}
                </button>
              )}
              <button className={`btn ${opts.danger ? 'btn-danger' : 'btn-primary'}`} autoFocus={kind !== 'prompt'}>
                {opts.confirmLabel ?? (kind === 'alert' ? t.dialog.ok : t.dialog.confirm)}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </DialogCtx.Provider>
  );
}

/* ------------------------------------------------------------------ */
type Stage = { kind: 'loading' } | { kind: 'password' } | { kind: 'code' } | { kind: 'enroll'; user: User } | { kind: 'recovery'; user: User; codes: string[] } | { kind: 'ready'; user: User };

export function AdminApp({ locale = 'en' }: { locale?: Locale }) {
  const value = useMemo(() => ({ t: adminEn, locale }), [locale]);
  return (
    <I18n.Provider value={value}>
      <DialogProvider>
        <AdminRoot />
      </DialogProvider>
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
      return (
        <BootSkeleton />
      );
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

/**
 * Sign-in screens: a navy brand panel beside a white card (stacked on phones).
 * `inline` renders just the card, inside the signed-in shell (change password, new recovery codes).
 */
function AuthCard({ title, icon, children, inline = false }: { title: string; icon: LucideIcon; children: ReactNode; inline?: boolean }) {
  const { t } = useT();
  const card = (
    <div className="adm-auth-card">
      <h1 tabIndex={inline ? -1 : undefined}>
        <Ic i={icon} size={24} />
        {title}
      </h1>
      {children}
    </div>
  );
  if (inline) return <div className="adm-narrow">{card}</div>;
  return (
    <div className="adm-auth">
      <div className="adm-auth-brand">
        <img className="auth-logo" src="/brand/logo-stacked-reverse.svg" alt="Gaza Light" width={112} height={185} />
        <p className="adm-auth-portal">{t.portal}</p>
        <p className="adm-auth-note">
          <Ic i={LockKeyhole} size={14} />
          {t.shell.restricted}
        </p>
      </div>
      <div className="adm-auth-main">{card}</div>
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
    <AuthCard title={t.auth.signIn} icon={LockKeyhole}>
      <form onSubmit={submit}>
        <div className="field">
          <label htmlFor="a-email">{t.auth.email}</label>
          <input id="a-email" name="email" type="email" className="input" dir="ltr" autoComplete="username" required />
        </div>
        <div className="field">
          <label htmlFor="a-pass">{t.auth.password}</label>
          <input id="a-pass" name="password" type="password" className="input" dir="ltr" autoComplete="current-password" required />
        </div>
        {err && <p className="error adm-flash" role="alert"><Ic i={CircleAlert} />{err}</p>}
        <button className="btn btn-primary btn-block" disabled={busy}>{t.auth.signIn}</button>
      </form>
    </AuthCard>
  );
}

function CodeStep({ onDone, onRestart }: { onDone: (u: User) => void; onRestart: () => void }) {
  const { t } = useT();
  const dialog = useDialog();
  const [err, setErr] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const r = await api('POST', '/auth/mfa/verify', { code: String(new FormData(form).get('code') ?? '') });
    if (r.ok) {
      if (r.data.remainingRecovery <= 3) await dialog.alert(fmt(t.auth.fewRecovery, { n: r.data.remainingRecovery }));
      return onDone(r.data.user);
    }
    if (r.data?.error === 'INVALID_CODE') {
      setErr(t.auth.codeInvalid);
      form.reset();
    } else onRestart();
  }
  return (
    <AuthCard title={t.auth.twoStep} icon={ShieldCheck}>
      <form onSubmit={submit}>
        <div className="field">
          <label htmlFor="a-code">{t.auth.codeLabel}</label>
          <input id="a-code" name="code" className="input mono input-code" dir="ltr" autoComplete="one-time-code" inputMode="text" required autoFocus />
        </div>
        {err && <p className="error adm-flash" role="alert"><Ic i={CircleAlert} />{err}</p>}
        <button className="btn btn-primary btn-block">{t.auth.verify}</button>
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
    <AuthCard title={t.auth.setupTitle} icon={ShieldCheck}>
      <p className="adm-lead">{fmt(t.auth.setupIntro, { email: user.email })}</p>
      {data && (
        <>
          <ol className="adm-steps">
            <li>{t.auth.setupScan}</li>
            <li>{t.auth.setupEnter}</li>
          </ol>
          <img className="adm-qr" src={qr} alt={t.auth.qrAlt} width={210} height={210} />
          <p className="small muted" style={{ marginBlock: '1rem .4rem' }}>{t.auth.manualKey}</p>
          <CopyKey secret={data.secret} />
          <form onSubmit={submit}>
            <div className="field">
              <label htmlFor="e-code">{t.auth.sixDigit}</label>
              <input id="e-code" name="code" className="input mono input-code" dir="ltr" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" required />
            </div>
            <button className="btn btn-primary btn-block">{t.auth.turnOn}</button>
          </form>
        </>
      )}
      {err && <p className="error adm-flash" role="alert"><Ic i={CircleAlert} />{err}</p>}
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
    <button type="button" className="key-box" onClick={copy} data-copied={copied}>
      <span className="visually-hidden">{t.auth.copyKeyLabel}: </span>
      <code dir="ltr">{secret.replace(/(.{4})/g, '$1 ').trim()}</code>
      <span className="key-box-hint" aria-live="polite">{copied ? t.auth.keyCopied : t.auth.tapToCopy}</span>
    </button>
  );
}

function RecoveryCodes({ codes, onDone, inline = false }: { codes: string[]; onDone: () => void; inline?: boolean }) {
  const { t } = useT();
  const [saved, setSaved] = useState(false);
  return (
    <AuthCard title={t.auth.recoveryTitle} icon={KeyRound} inline={inline}>
      <p className="adm-lead">{t.auth.recoveryIntro}</p>
      <pre className="mono adm-codes" dir="ltr">{codes.join('\n')}</pre>
      <p>
        <button type="button" className="btn btn-secondary" onClick={() => navigator.clipboard.writeText(codes.join('\n'))}>
          <Ic i={Copy} />
          {t.auth.copyCodes}
        </button>
      </p>
      <label className="check field">
        <input type="checkbox" className="switch" checked={saved} onChange={(e) => setSaved(e.target.checked)} /> <span>{t.auth.savedCodes}</span>
      </label>
      <button className="btn btn-primary btn-block" disabled={!saved} onClick={onDone}>{t.auth.continue}</button>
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
      <AuthCard title={t.auth.pwTitle} icon={KeyRound} inline>
        <p className="success adm-flash" role="status"><Ic i={CircleCheck} />{t.auth.pwChanged}</p>
        <button className="btn btn-primary" onClick={() => onDone(true)}>{t.auth.continue}</button>
      </AuthCard>
    );
  }
  return (
    <AuthCard title={t.auth.pwTitle} icon={KeyRound} inline>
      <p className="adm-lead">{t.auth.pwIntro}</p>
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
          <p id="pw-new-hint" className="hint">{t.auth.pwHint}</p>
        </div>
        <div className="field">
          <label htmlFor="pw-confirm">{t.auth.pwConfirm}</label>
          <input id="pw-confirm" name="confirm" type="password" className="input" dir="ltr" autoComplete="new-password" minLength={14} maxLength={256} required />
        </div>
        <div className="field">
          <label htmlFor="pw-code">{t.auth.sixDigit}</label>
          <input id="pw-code" name="code" className="input mono input-code" dir="ltr" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required />
        </div>
        {err && <p className="error adm-flash" role="alert"><Ic i={CircleAlert} />{err}</p>}
        <div className="adm-actions">
          <button className="btn btn-primary" disabled={busy}><Ic i={Save} />{t.auth.pwSubmit}</button>
          <button type="button" className="btn btn-secondary" onClick={() => onDone(false)}>{t.common.cancel}</button>
        </div>
      </form>
    </AuthCard>
  );
}

/* ------------------------------------------------------------------ */
/* App shell                                                            */
/* ------------------------------------------------------------------ */
type TabId = keyof AdminDictionary['tabs'];
type GroupId = keyof AdminDictionary['shell']['groups'];
type TabDef = { id: TabId; perm: Permission; group: GroupId; icon: LucideIcon; render: (u: User) => ReactNode };

const TABS: TabDef[] = [
  { id: 'status', perm: 'content:read', group: 'org', icon: Landmark, render: (u) => <StatusPanel user={u} /> },
  { id: 'board', perm: 'content:read', group: 'org', icon: Building2, render: (u) => <ResourcePanel user={u} def={BOARD} /> },
  { id: 'pillars', perm: 'content:read', group: 'content', icon: Layers, render: (u) => <ResourcePanel user={u} def={PILLARS} /> },
  { id: 'projects', perm: 'content:read', group: 'content', icon: FolderKanban, render: (u) => <ResourcePanel user={u} def={PROJECTS} /> },
  { id: 'updates', perm: 'content:read', group: 'content', icon: Newspaper, render: (u) => <ResourcePanel user={u} def={UPDATES} /> },
  { id: 'reports', perm: 'content:read', group: 'content', icon: FileText, render: (u) => <ResourcePanel user={u} def={REPORTS} /> },
  { id: 'crypto', perm: 'content:read', group: 'giving', icon: Coins, render: (u) => <CryptoPanel user={u} /> },
  { id: 'waitlist', perm: 'waitlist:read', group: 'giving', icon: Mail, render: () => <WaitlistPanel /> },
  { id: 'audit', perm: 'audit:read', group: 'oversight', icon: History, render: () => <AuditPanel /> },
  { id: 'users', perm: 'users:manage', group: 'oversight', icon: Users, render: (u) => <UsersPanel self={u} /> },
];
const GROUPS: GroupId[] = ['org', 'content', 'giving', 'oversight'];

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('') || '·';

function Shell({ user, onLogout }: { user: User; onLogout: () => void }) {
  const { t } = useT();
  const dialog = useDialog();
  const visible = TABS.filter((x) => can(user.role, x.perm));
  const [active, setActive] = useState<TabId>(visible[0]?.id ?? 'status');
  const current = visible.find((x) => x.id === active) ?? visible[0];
  const [newCodes, setNewCodes] = useState<string[] | null>(null);
  const [changingPw, setChangingPw] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const menuBtn = useRef<HTMLButtonElement>(null);
  const sideRef = useRef<HTMLDivElement>(null);
  const moved = useRef(false);

  // Sections are #hash links, so the back button and a reload keep the section.
  useEffect(() => {
    const sync = () => {
      const id = location.hash.slice(1) as TabId;
      if (visible.some((x) => x.id === id)) setActive(id);
    };
    sync();
    addEventListener('hashchange', sync);
    return () => removeEventListener('hashchange', sync);
  }, []);

  // The drawer (phones): Escape or the close button shuts it and focus returns to the menu button
  // (after the re-render that lifts `inert` from the page).
  const refocusMenu = useRef(false);
  const closeNav = () => {
    refocusMenu.current = true;
    setNavOpen(false);
  };
  useEffect(() => {
    if (!navOpen) {
      if (refocusMenu.current) menuBtn.current?.focus();
      refocusMenu.current = false;
      return;
    }
    sideRef.current?.querySelector<HTMLElement>('[aria-current="page"], a')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeNav();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [navOpen]);

  // After choosing a section, move focus to its heading (screen readers hear where they are).
  useEffect(() => {
    if (moved.current) document.querySelector<HTMLElement>('.adm-page h1')?.focus();
  }, [active, changingPw, newCodes]);

  const go = (id: TabId) => {
    moved.current = true;
    setActive(id);
    setChangingPw(false);
    setNewCodes(null);
    setNavOpen(false);
  };

  async function newRecovery() {
    setNavOpen(false);
    const code = await dialog.prompt(t.auth.newRecoveryPrompt, { title: t.auth.newRecovery, input: { label: t.dialog.codeLabel, numeric: true, otp: true }, confirmLabel: t.auth.newRecovery });
    if (!code) return;
    const r = await api('POST', '/auth/mfa/recovery-codes', { code });
    if (r.ok) {
      moved.current = true;
      setNewCodes(r.data.recoveryCodes);
    } else await dialog.alert(t.errors.INVALID_CODE, { danger: true });
  }

  let body: ReactNode;
  if (newCodes) body = <RecoveryCodes inline codes={newCodes} onDone={() => setNewCodes(null)} />;
  else if (changingPw) body = <ChangePassword email={user.email} onDone={() => setChangingPw(false)} />;
  else if (current)
    body = (
      <>
        <header className="adm-page-head">
          <span className="adm-page-icon">
            <Ic i={current.icon} size={22} />
          </span>
          <div>
            <h1 tabIndex={-1}>{t.tabs[current.id]}</h1>
            <p>{t.shell.descriptions[current.id]}</p>
          </div>
        </header>
        <div className="adm-page-body">{current.render(user)}</div>
      </>
    );

  return (
    <div className="adm-shell" data-nav-open={navOpen}>
      <div className="adm-side" id="adm-side" ref={sideRef}>
        <div className="adm-brand">
          <img src="/brand/emblem-reverse.svg" alt="" width={30} height={32} />
          <span>
            <strong>Gaza Light</strong>
            <small>{t.portal}</small>
          </span>
          <button type="button" className="adm-icon-btn adm-close" onClick={closeNav} aria-label={t.shell.closeMenu}>
            <Ic i={X} size={20} />
          </button>
        </div>
        <nav className="adm-nav" aria-label={t.shell.nav}>
          {GROUPS.map((g) => {
            const items = visible.filter((x) => x.group === g);
            if (!items.length) return null;
            return (
              <div key={g} className="adm-nav-group">
                <p className="adm-nav-label" id={`nav-${g}`}>{t.shell.groups[g]}</p>
                <ul aria-labelledby={`nav-${g}`}>
                  {items.map((x) => (
                    <li key={x.id}>
                      <a href={`#${x.id}`} aria-current={!changingPw && !newCodes && x.id === current?.id ? 'page' : undefined} onClick={() => go(x.id)}>
                        <Ic i={x.icon} size={18} />
                        <span>{t.tabs[x.id]}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </nav>
        <div className="adm-user">
          <div className="adm-user-id">
            <span className="adm-avatar" aria-hidden="true">{initials(user.name)}</span>
            <span className="adm-user-text">
              <strong>{user.name}</strong>
              <bdi dir="ltr">{user.email}</bdi>
            </span>
          </div>
          <span className="adm-role">
            <Ic i={BadgeCheck} size={14} />
            {enumLabel(t, 'role', user.role)}
          </span>
          <ul className="adm-user-actions" aria-label={t.shell.account}>
            <li>
              <button type="button" onClick={() => { moved.current = true; setNewCodes(null); setChangingPw(true); setNavOpen(false); }} aria-current={changingPw ? 'page' : undefined}>
                <Ic i={KeyRound} />
                {t.auth.pwButton}
              </button>
            </li>
            <li>
              <button type="button" onClick={newRecovery}>
                <Ic i={RefreshCw} />
                {t.auth.newRecovery}
              </button>
            </li>
            <li>
              <a href="/en" target="_blank" rel="noopener">
                <Ic i={ExternalLink} />
                {t.shell.viewSite}
              </a>
            </li>
            <li>
              <button type="button" onClick={async () => { await api('POST', '/auth/logout', {}); onLogout(); }}>
                <Ic i={LogOut} />
                {t.auth.signOut}
              </button>
            </li>
          </ul>
        </div>
      </div>
      <div className="adm-scrim" aria-hidden="true" onClick={() => setNavOpen(false)} />
      <div className="adm-main" inert={navOpen || undefined}>
        <div className="adm-topbar">
          <button
            ref={menuBtn}
            type="button"
            className="adm-icon-btn"
            aria-expanded={navOpen}
            aria-controls="adm-side"
            onClick={() => setNavOpen(true)}
          >
            <Ic i={Menu} size={22} />
            <span className="visually-hidden">{t.shell.openMenu}</span>
          </button>
          <img src="/brand/emblem.svg" alt="" width={24} height={25} />
          <span className="adm-topbar-title">{changingPw ? t.auth.pwTitle : newCodes ? t.auth.recoveryTitle : current ? t.tabs[current.id] : t.portal}</span>
        </div>
        <div className="adm-page">{body}</div>
      </div>
    </div>
  );
}

/** Runs a panel's first load and reports when it has landed; `key` re-arms it (a new section). */
function useLoad(load: () => Promise<unknown>, key = '') {
  const [done, setDone] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void load().finally(() => live && setDone(key));
    return () => {
      live = false;
    };
  }, [load, key]);
  return done === key;
}

function SkBar({ w, className = '' }: { w?: string; className?: string }) {
  return <span className={`sk ${className}`} style={{ inlineSize: w }} />;
}

/** Placeholder cards while a panel's data loads. */
function PanelSkeleton({ cards = 1 }: { cards?: number }) {
  const { t } = useT();
  return (
    <div className={`adm-grid adm-sk${cards === 1 ? ' adm-grid-wide' : ''}`} role="status">
      <span className="visually-hidden">{t.loading}</span>
      {Array.from({ length: cards }, (_, c) => (
        <div key={c} className="adm-card" aria-hidden="true">
          <div className="adm-sk-head">
            <SkBar className="adm-sk-icon" />
            <SkBar className="adm-sk-title" w="40%" />
          </div>
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="adm-sk-row">
              <SkBar className="adm-sk-avatar" />
              <SkBar className="adm-sk-line" w={`${52 + ((i * 17 + c * 9) % 34)}%`} />
              <SkBar className="adm-sk-pill" />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** The portal's outline while the session check runs. */
function BootSkeleton() {
  const { t } = useT();
  return (
    <div className="adm-sk-boot" role="status">
      <span className="visually-hidden">{t.loading}</span>
      <div className="adm-sk-side" aria-hidden="true">
        <SkBar className="sk-on-ink adm-sk-brand" w="70%" />
        {Array.from({ length: 8 }, (_, i) => (
          <SkBar key={i} className="sk-on-ink adm-sk-nav" w={`${55 + ((i * 11) % 35)}%`} />
        ))}
      </div>
      <div className="adm-sk-top" aria-hidden="true">
        <SkBar className="adm-sk-icon" />
        <SkBar className="adm-sk-line" w="9rem" />
      </div>
      <div className="adm-page" aria-hidden="true">
        <SkBar className="adm-sk-h1" w="min(20rem, 70%)" />
        <SkBar className="adm-sk-line adm-sk-sub" w="min(32rem, 90%)" />
        <PanelSkeleton cards={2} />
      </div>
    </div>
  );
}

function Flash({ msg }: { msg: Msg }) {
  if (!msg) return null;
  return (
    <p role="status" className={`adm-flash ${msg.ok ? 'success' : 'error'}`}>
      <Ic i={msg.ok ? CircleCheck : CircleAlert} />
      <span>{msg.text}</span>
    </p>
  );
}

/** A white panel with a heading, an optional line of help and an optional action on the right. */
function Card({ title, icon, intro, action, children, tone, id }: { title?: string; icon?: LucideIcon; intro?: ReactNode; action?: ReactNode; children: ReactNode; tone?: 'ok' | 'warn'; id?: string }) {
  return (
    <section className="adm-card" data-tone={tone} aria-labelledby={title && id ? id : undefined}>
      {(title || action || intro) && (
        <header className="adm-card-head">
          {icon && (
            <span className="adm-card-icon">
              <Ic i={icon} size={18} />
            </span>
          )}
          <div className="adm-card-titles">
            {title && <h2 id={id}>{title}</h2>}
            {intro && <p>{intro}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

type Tone = 'ok' | 'warn' | 'danger' | 'neutral' | 'info';
function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className="adm-badge" data-tone={tone}>{children}</span>;
}
const TONES: Record<string, Tone> = {
  published: 'ok',
  active: 'ok',
  completed: 'info',
  verified: 'ok',
  subscribed: 'ok',
  draft: 'neutral',
  planned: 'neutral',
  paused: 'warn',
  submitted: 'warn',
  pending: 'warn',
  rejected: 'danger',
  unsubscribed: 'neutral',
};
const toneOf = (v: unknown): Tone => TONES[String(v)] ?? 'neutral';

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
  if (!data?.status) return <PanelSkeleton cards={2} />;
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
  const checks: [string, boolean][] = [
    [t.status.ceiling, !!data.envDonationsEnabled],
    [t.status.boardToggle, !!s.donationsEnabled],
    [t.status.einIssued, s.einStatus === 'issued'],
    [t.status.irsLetter, s.exemptStatus === 'approved'],
    [t.status.bankOpen, !!s.bankAccountOpen],
  ];

  return (
    <div className="adm-grid">
      <Card
        id="gate-h"
        icon={open ? CircleCheck : LockKeyhole}
        tone={open ? 'ok' : 'warn'}
        title={fmt(t.status.gate, { state: open ? t.status.open : t.status.closed })}
        action={<Badge tone={open ? 'ok' : 'warn'}>{open ? t.status.open : t.status.closed}</Badge>}
      >
        <ul className="adm-checklist">
          {checks.map(([label, ok]) => (
            <li key={label} data-ok={ok}>
              <Ic i={ok ? CircleCheck : CircleX} size={18} />
              <span>{label}</span>
              <span className="visually-hidden">: {ok ? t.shell.met : t.shell.notMet}</span>
            </li>
          ))}
        </ul>
        <p className="hint">{t.status.gateNote}</p>
        {can(user.role, 'donations:toggle') &&
          (s.donationsEnabled ? (
            <button className="btn btn-danger" onClick={() => toggle(false)}>
              <Ic i={LockKeyhole} />
              {t.status.closeNow}
            </button>
          ) : (
            <div className="adm-confirm-phrase">
              <div className="field">
                <label htmlFor="confirm">
                  {t.status.typePhrase} <strong className="mono">{phrase}</strong>
                </label>
                <input id="confirm" className="input" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" />
              </div>
              <button className="btn btn-primary" disabled={confirmText.trim() !== phrase} onClick={() => toggle(true)}>
                {t.status.openDonations}
              </button>
            </div>
          ))}
        <p className="hint adm-meta">{fmt(t.status.lastUpdated, { at: s.updatedAt.slice(0, 16).replace('T', ' '), by: s.updatedBy ?? t.status.seed })}</p>
        {open && can(user.role, 'waitlist:read') && <NoticePanel canSend={can(user.role, 'donations:toggle')} />}
      </Card>
      <Card id="ms-h" icon={Landmark} title={t.status.milestones}>
        <form onSubmit={save}>
          <fieldset disabled={!editable} className="adm-fieldset">
            {!editable && <p className="hint adm-readonly"><Ic i={LockKeyhole} size={14} />{t.shell.readOnly}</p>}
            <div className="adm-fields-2">
              <Select name="einStatus" value={s.einStatus} group="einStatus" options={['not_applied', 'applied', 'issued']} />
              <Input name="einIssuedAt" type="date" value={s.einIssuedAt} />
            </div>
            <Input name="einPublic" value={s.einPublic} dir="ltr" />
            <div className="adm-fields-2">
              <Select name="exemptStatus" value={s.exemptStatus} group="exemptStatus" options={['not_applied', 'in_preparation', 'submitted', 'approved', 'denied']} />
              <Input name="irsDeterminationAt" type="date" value={s.irsDeterminationAt} />
            </div>
            <div className="adm-fields-2">
              <label className="check field">
                <input type="checkbox" className="switch" name="bankAccountOpen" defaultChecked={s.bankAccountOpen} /> <span>{t.fields.bankAccountOpen}</span>
              </label>
              <Input name="bankAccountOpenedAt" type="date" value={s.bankAccountOpenedAt} />
            </div>
            <button className="btn btn-primary">
              <Ic i={Save} />
              {t.status.saveMilestones}
            </button>
          </fieldset>
          <Flash msg={msg} />
        </form>
      </Card>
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
    <Card id="contact-h" icon={Phone} title={t.contact.title} intro={t.contact.intro}>
      <form onSubmit={save}>
        <fieldset disabled={!editable} className="adm-fieldset">
          {!editable && <p className="hint adm-readonly"><Ic i={LockKeyhole} size={14} />{t.shell.readOnly}</p>}
          <div className="adm-fields-2">
            {keys.map((k) => (
              <Input key={k} name={k} type={k.startsWith('email') ? 'email' : k === 'phoneTel' ? 'tel' : 'text'} value={s[k] ?? ''} dir={k === 'mailingAddress' ? undefined : 'ltr'} />
            ))}
          </div>
          <button className="btn btn-primary">
            <Ic i={Save} />
            {t.contact.save}
          </button>
        </fieldset>
        <Flash msg={msg} />
      </form>
    </Card>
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
    <Card id="social-h" icon={Link2} title={t.social.title} intro={t.social.intro}>
      <form onSubmit={save}>
        <fieldset disabled={!editable} className="adm-fieldset">
          {!editable && <p className="hint adm-readonly"><Ic i={LockKeyhole} size={14} />{t.shell.readOnly}</p>}
          <div className="adm-fields-2">
            {SOCIAL_KEYS.map((k) => (
              <Input key={k} name={k} type="url" value={current[k] ?? ''} dir="ltr" />
            ))}
          </div>
          <button className="btn btn-primary">
            <Ic i={Save} />
            {t.social.save}
          </button>
        </fieldset>
        <Flash msg={msg} />
      </form>
    </Card>
  );
}

/** The single "donations are open" email waitlist subscribers consented to. */
function NoticePanel({ canSend }: { canSend: boolean }) {
  const { t } = useT();
  const dialog = useDialog();
  const [p, setP] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const load = useCallback(() => api('GET', '/notice/donations-open').then((r) => r.ok && setP(r.data)), []);
  useEffect(() => void load(), [load]);
  if (!p) return null;
  async function sendAll() {
    if (!(await dialog.confirm(fmt(t.notice.confirm, { n: p.remaining }), { title: t.notice.title, confirmLabel: fmt(t.notice.send, { n: p.remaining }) }))) return;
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
    <div className="adm-subcard">
      <h3>
        <Ic i={Send} />
        {t.notice.title}
      </h3>
      <p className="hint">
        {fmt(t.notice.progress, p)}
        {p.startedAt ? ` · ${fmt(t.notice.started, { date: p.startedAt.slice(0, 10) })}` : ''}
      </p>
      {!p.emailConfigured && <p className="error adm-flash"><Ic i={CircleAlert} />{t.notice.notConfigured}</p>}
      {canSend && p.emailConfigured && p.remaining > 0 && (
        <button className="btn btn-primary" disabled={busy} onClick={sendAll}>
          <Ic i={Send} />
          {busy ? t.notice.sending : fmt(t.notice.send, { n: p.remaining })}
        </button>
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
  const { t } = useT();
  const dialog = useDialog();
  const [rows, setRows] = useState<any[]>([]);
  const [editing, setEditing] = useState<any | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const writable = can(user.role, def.writePerm);
  const load = useCallback(() => api('GET', def.path).then((r) => r.ok && setRows(r.data)), [def.path]);
  const ready = useLoad(load, def.path);
  useEffect(() => {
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
    if (!(await dialog.confirm(t.common.deleteConfirm, { danger: true, confirmLabel: t.common.delete }))) return;
    const r = await api('DELETE', `${def.path}/${id}`);
    setMsg(r.ok ? { ok: true, text: t.common.deleted } : { ok: false, text: errText(t, r) });
    load();
  }

  const formValues = editing ? (def.toForm ? def.toForm(editing) : editing) : null;
  const cell = (r: any, c: ResourceDef['columns'][number]): ReactNode => {
    const v = r[c.key];
    if (typeof v === 'boolean') return v ? <Badge tone="ok"><Ic i={CircleCheck} size={13} />{t.shell.yes}</Badge> : <span className="muted">{t.shell.no}</span>;
    if (c.group) return <Badge tone={toneOf(v)}>{enumLabel(t, c.group, v)}</Badge>;
    if (c.key === 'slug') return <span className="mono">{String(v ?? '—')}</span>;
    return String(v ?? '—');
  };

  const title = editing ? (editing.id ? fmt(t.common.editing, { slug: editing.slug }) : fmt(t.common.newOf, { title: t.resources[def.title] })) : '';
  if (!ready) return <PanelSkeleton />;
  return (
    <div className="adm-stack">
      <Flash msg={msg} />
      {editing ? (
        <Card id="edit-h" icon={editing.id ? Pencil : Plus} title={title}>
          <form onSubmit={submit} key={editing.id ?? 'new'} className="adm-form">
            <div className="adm-fields-2">
              {def.fields.map((f) => (
                <FieldInput key={f.name} f={f} value={formValues?.[f.name]} />
              ))}
            </div>
            <div className="adm-actions adm-actions-sticky">
              <button className="btn btn-primary">
                <Ic i={Save} />
                {t.common.save}
              </button>
              {def.scan && (
                <button type="button" className="btn btn-secondary" onClick={scan}>
                  <Ic i={ScanSearch} />
                  {t.resources.runScan}
                </button>
              )}
              <button type="button" className="btn btn-ghost" onClick={() => setEditing(null)}>
                {t.common.cancel}
              </button>
            </div>
          </form>
        </Card>
      ) : null}
      {editing && def.media && (editing.id ? <MediaManager parentType={def.media} parentId={editing.id} writable={writable} /> : <p className="hint">{t.media.saveFirst}</p>)}
      {editing ? null : (
        <Card
          action={
            writable && (
              <button className="btn btn-primary" onClick={() => setEditing({})}>
                <Ic i={Plus} />
                {t.common.new}
              </button>
            )
          }
          intro={<span className="adm-count">{fmt(t.shell.rows, { n: rows.length })}</span>}
        >
          <div className="table-wrap">
            <table className="data stack">
              <thead>
                <tr>
                  {def.columns.map((c) => <th key={c.key}>{t.columns[c.key]}</th>)}
                  <th><span className="visually-hidden">{t.common.edit}</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr className="adm-empty-row">
                    <td colSpan={def.columns.length + 1}>
                      <Empty />
                    </td>
                  </tr>
                )}
                {rows.map((r) => (
                  <tr key={r.id}>
                    {def.columns.map((c) => (
                      <td
                        key={c.key}
                        data-label={t.columns[c.key]}
                        dir={c.key === 'titleEn' ? 'auto' : c.key === 'slug' || c.key === 'eventDate' || c.key === 'periodEnd' ? 'ltr' : undefined}
                        style={c.key === 'eventDate' || c.key === 'periodEnd' ? { whiteSpace: 'nowrap' } : undefined}
                      >
                        {cell(r, c)}
                      </td>
                    ))}
                    <td className="adm-row-actions">
                      {writable && (
                        <button className="btn btn-secondary btn-sm" onClick={() => setEditing(r)}>
                          <Ic i={Pencil} size={14} />
                          {t.common.edit}
                        </button>
                      )}
                      {writable && def.canDelete && (
                        <button className="btn btn-ghost-danger btn-sm" onClick={() => remove(r.id)}>
                          <Ic i={Trash2} size={14} />
                          {t.common.delete}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

function Empty() {
  const { t } = useT();
  return (
    <span className="adm-empty">
      <Ic i={Inbox} size={22} />
      {t.common.none}
    </span>
  );
}

function FieldInput({ f, value }: { f: Field; value: any }) {
  const { t } = useT();
  const id = `r-${f.name}`;
  const label = t.fields[f.label];
  if (f.type === 'checkbox')
    return (
      <label className="check field">
        <input type="checkbox" className="switch" name={f.name} defaultChecked={!!value} /> <span>{label}</span>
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
    <div className={`field${multiline ? ' field-wide' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {multiline ? (
        <textarea id={id} name={f.name} className="input" dir={dir} defaultValue={def} />
      ) : f.type === 'money' ? (
        <span className="input-affix">
          <span aria-hidden="true">$</span>
          <input id={id} name={f.name} className="input" dir="ltr" type="number" step="0.01" defaultValue={def} />
        </span>
      ) : (
        <input
          id={id}
          name={f.name}
          className="input"
          dir={dir}
          type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'}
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
    <Card id="media-h" icon={Upload} title={t.media.title} intro={t.media.intro}>
      <div className="adm-rules">
        <h3>{t.media.rulesTitle}</h3>
        <ul>{t.media.rules.map((r) => <li key={r}>{r}</li>)}</ul>
      </div>
      <Flash msg={msg} />
      {!available ? (
        <p className="hint">{t.media.unavailable}</p>
      ) : (
        writable && (
          <div className="adm-drop">
            <button type="button" className="btn btn-primary" disabled={!!progress || items.length >= max} onClick={() => fileRef.current?.click()}>
              <Ic i={Upload} />
              {t.media.add}
            </button>
            <input ref={fileRef} type="file" multiple hidden accept="image/*,.heic,.heif,video/mp4,video/quicktime,.mov,.m4v" onChange={onFiles} />
            <p className="hint">{t.media.formats}</p>
            <p className="hint" aria-live="polite">{progress ?? fmt(t.media.count, { n: items.length, max })}</p>
          </div>
        )
      )}
      <ul className="media-admin">
        {items.map((m, i) => (
          <MediaCard key={m.id} m={m} parentType={parentType} writable={writable} first={i === 0} last={i === items.length - 1} onMove={(d) => move(i, d)} onChange={load} onMsg={setMsg} />
        ))}
      </ul>
    </Card>
  );
}

function MediaCard({ m, parentType, writable, first, last, onMove, onChange, onMsg }: { m: MediaItem; parentType: 'project' | 'field_update'; writable: boolean; first: boolean; last: boolean; onMove: (d: -1 | 1) => void; onChange: () => void; onMsg: (m: Msg) => void }) {
  const { t } = useT();
  const dialog = useDialog();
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
    if (!(await dialog.confirm(t.common.deleteConfirm, { danger: true, confirmLabel: t.common.delete }))) return;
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
        <p className="adm-badges">
          <Badge tone="info">{m.kind === 'image' ? t.media.image : t.media.video}</Badge>
          <Badge tone={m.status !== 'ready' ? 'neutral' : m.privacyConfirmed ? 'ok' : 'warn'}>{status}</Badge>
        </p>
        {m.status === 'ready' && <p className="hint">{removed.length ? fmt(t.media.removed, { list: removed.join(', ') }) : t.media.removedNone}</p>}
        {m.status === 'ready' && (
          <form onSubmit={save}>
            <fieldset disabled={!writable} className="adm-fieldset">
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
                <input type="checkbox" className="switch" name="privacyConfirmed" defaultChecked={m.privacyConfirmed} /> <span>{t.media.confirm}</span>
              </label>
              {writable && (
                <div className="adm-actions">
                  <button className="btn btn-primary btn-sm">
                    <Ic i={Save} size={14} />
                    {t.media.save}
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => onMove(-1)} disabled={first}>
                    <Ic i={ArrowUp} size={14} />
                    {t.media.moveUp}
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => onMove(1)} disabled={last}>
                    <Ic i={ArrowDown} size={14} />
                    {t.media.moveDown}
                  </button>
                  <button type="button" className="btn btn-ghost-danger btn-sm" onClick={remove}>
                    <Ic i={Trash2} size={14} />
                    {t.common.delete}
                  </button>
                </div>
              )}
            </fieldset>
          </form>
        )}
        {m.status !== 'ready' && writable && (
          <button type="button" className="btn btn-ghost-danger btn-sm" onClick={remove}>
            <Ic i={Trash2} size={14} />
            {t.common.delete}
          </button>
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
  const dialog = useDialog();
  const [nets, setNets] = useState<any[]>([]);
  const [txs, setTxs] = useState<any[]>([]);
  const [msg, setMsg] = useState<Msg>(null);
  const load = useCallback(async () => {
    const [n, x] = await Promise.all([api('GET', '/crypto/networks'), api('GET', '/crypto/transactions')]);
    if (n.ok) setNets(n.data);
    if (x.ok) setTxs(x.data);
  }, []);
  const ready = useLoad(load);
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
    const note = await dialog.prompt(t.crypto.reasonPrompt, {
      title: status === 'verified' ? t.crypto.markVerified : t.crypto.reject,
      danger: status === 'rejected',
      input: { label: t.dialog.reasonLabel },
      confirmLabel: status === 'verified' ? t.crypto.markVerified : t.crypto.reject,
    });
    if (!note) return;
    const r = await api('POST', `/crypto/transactions/${id}/review`, { status, note });
    setMsg(r.ok ? { ok: true, text: t.common.recorded } : { ok: false, text: errText(t, r) });
    load();
  }

  if (!ready) return <PanelSkeleton />;
  return (
    <div className="adm-stack">
      <Flash msg={msg} />
      <p className="adm-callout">
        <Ic i={CircleAlert} size={18} />
        <span>{t.crypto.note}</span>
      </p>
      <Card id="nets-h" icon={Coins} title={t.crypto.networks}>
        <ul className="adm-net-list">
          {nets.map((n) => (
            <li key={n.id}>
              <form onSubmit={(e) => saveNet(e, n.id)} className="adm-net">
                <div className="adm-net-name">
                  <strong>{n.meta?.name?.[locale] ?? n.id}</strong>
                  <span className="hint mono" dir="ltr">{n.meta?.assets?.map((a: any) => a.symbol).join(', ')}</span>
                </div>
                <label className="check adm-net-toggle">
                  <input type="checkbox" className="switch" name="enabled" defaultChecked={n.enabled} disabled={!canNet} /> <span>{t.crypto.enabled}</span>
                </label>
                <div className="field adm-net-addr">
                  <label htmlFor={`addr-${n.id}`}>{t.crypto.address}</label>
                  <input id={`addr-${n.id}`} name="receivingAddress" className="input mono" dir="ltr" defaultValue={n.receivingAddress ?? ''} disabled={!canNet} />
                </div>
                <div className="field adm-net-conf">
                  <label htmlFor={`conf-${n.id}`}>{t.crypto.minConf}</label>
                  <input id={`conf-${n.id}`} name="minConfirmations" type="number" min={1} className="input" defaultValue={n.minConfirmations} disabled={!canNet} />
                </div>
                {canNet && (
                  <button className="btn btn-secondary">
                    <Ic i={Save} />
                    {t.common.save}
                  </button>
                )}
              </form>
            </li>
          ))}
        </ul>
      </Card>
      <Card id="tx-h" icon={ShieldCheck} title={t.crypto.transactions}>
        <div className="table-wrap">
          <table className="data stack">
            <thead>
              <tr><th>{t.crypto.date}</th><th>{t.crypto.netAsset}</th><th>{t.crypto.hash}</th><th>{t.crypto.amount}</th><th>{t.crypto.status}</th><th><span className="visually-hidden">{t.common.edit}</span></th></tr>
            </thead>
            <tbody>
              {txs.length === 0 && <tr className="adm-empty-row"><td colSpan={6}><Empty /></td></tr>}
              {txs.map((x) => (
                <tr key={x.id}>
                  <td data-label={t.crypto.date} dir="ltr">{x.createdAt.slice(0, 16).replace('T', ' ')}</td>
                  <td data-label={t.crypto.netAsset} dir="ltr">{x.networkId} · {x.asset}</td>
                  <td data-label={t.crypto.hash} className="mono" dir="ltr" style={{ maxInlineSize: '16rem', overflowWrap: 'anywhere' }}>{x.txHash}</td>
                  <td data-label={t.crypto.amount} dir="ltr">{x.amount ?? '—'}</td>
                  <td data-label={t.crypto.status}>
                    <Badge tone={toneOf(x.status)}>{enumLabel(t, 'txStatus', x.status)}</Badge>
                    {x.verificationNote && <div className="hint">{verifyNote(t, x.verificationNote)}</div>}
                  </td>
                  <td className="adm-row-actions">
                    {canVerify && x.status === 'submitted' && (
                      <>
                        <button className="btn btn-secondary btn-sm" onClick={() => verify(x.id)}><Ic i={ScanSearch} size={14} />{t.crypto.verifyOnChain}</button>
                        <button className="btn btn-secondary btn-sm" onClick={() => review(x.id, 'verified')}><Ic i={CircleCheck} size={14} />{t.crypto.markVerified}</button>
                        <button className="btn btn-ghost-danger btn-sm" onClick={() => review(x.id, 'rejected')}><Ic i={CircleX} size={14} />{t.crypto.reject}</button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
function WaitlistPanel() {
  const { t } = useT();
  const dialog = useDialog();
  const [rows, setRows] = useState<any[]>([]);
  const [reveal, setReveal] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const load = useCallback(() => api('GET', `/waitlist${reveal ? '?reveal=1' : ''}`).then((r) => r.ok && setRows(r.data)), [reveal]);
  const ready = useLoad(load);
  async function erase(id: string) {
    if (!(await dialog.confirm(t.waitlist.eraseConfirm, { danger: true, confirmLabel: t.waitlist.erase }))) return;
    const r = await api('DELETE', `/waitlist/${id}`);
    setMsg(r.ok ? { ok: true, text: t.waitlist.erased } : { ok: false, text: errText(t, r) });
    load();
  }
  const active = rows.filter((r) => r.status === 'subscribed').length;
  if (!ready) return <PanelSkeleton />;
  return (
    <div className="adm-stack">
      <Flash msg={msg} />
      <Card
        intro={<span className="adm-count">{fmt(t.waitlist.counts, { active, inactive: rows.length - active })}</span>}
        action={
          <div className="adm-toolbar">
            <label className="check">
              <input type="checkbox" className="switch" checked={reveal} onChange={(e) => setReveal(e.target.checked)} /> <span><Ic i={Eye} size={14} /> {t.waitlist.reveal}</span>
            </label>
            <a className="btn btn-secondary btn-sm" href="/api/admin/waitlist/export.csv">
              <Ic i={Download} size={14} />
              {t.waitlist.export}
            </a>
          </div>
        }
      >
        <div className="table-wrap">
          <table className="data stack">
            <thead><tr><th>{t.waitlist.email}</th><th>{t.waitlist.interests}</th><th>{t.waitlist.consent}</th><th>{t.waitlist.status}</th><th><span className="visually-hidden">{t.waitlist.erase}</span></th></tr></thead>
            <tbody>
              {rows.length === 0 && <tr className="adm-empty-row"><td colSpan={5}><Empty /></td></tr>}
              {rows.map((r) => (
                <tr key={r.id}>
                  <td data-label={t.waitlist.email} className="mono" dir="ltr">{r.email}</td>
                  <td data-label={t.waitlist.interests} dir="ltr">{safeList(r.interests).join(', ') || '—'}</td>
                  <td data-label={t.waitlist.consent} dir="ltr">{r.consentVersion} · {r.consentedAt.slice(0, 10)}</td>
                  <td data-label={t.waitlist.status}><Badge tone={toneOf(r.status)}>{enumLabel(t, 'subStatus', r.status)}</Badge></td>
                  <td className="adm-row-actions">
                    <button className="btn btn-ghost-danger btn-sm" onClick={() => erase(r.id)}>
                      <Ic i={Trash2} size={14} />
                      {t.waitlist.erase}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function AuditPanel() {
  const { t } = useT();
  const [entries, setEntries] = useState<any[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [chain, setChain] = useState<{ ok: boolean; text: string } | null>(null);
  const load = useCallback(async (before?: number) => {
    const r = await api('GET', `/audit${before ? `?before=${before}` : ''}`);
    if (r.ok) {
      setEntries((e) => (before ? [...e, ...r.data.entries] : r.data.entries));
      setNext(r.data.nextBefore);
    }
  }, []);
  const ready = useLoad(load);
  if (!ready) return <PanelSkeleton />;
  return (
    <div className="adm-stack">
      <Card
        action={
          <div className="adm-toolbar">
            <span role="status" className="adm-chain" data-ok={chain?.ok}>
              {chain && <Ic i={chain.ok ? ShieldCheck : CircleAlert} size={16} />}
              {chain?.text}
            </span>
            <button
              className="btn btn-secondary btn-sm"
              onClick={async () => {
                const r = await api('GET', '/audit/verify');
                setChain(r.data.ok ? { ok: true, text: fmt(t.audit.intact, { n: r.data.count }) } : { ok: false, text: fmt(t.audit.broken, { id: r.data.brokenAt }) });
              }}
            >
              <Ic i={ShieldCheck} size={14} />
              {t.audit.verify}
            </button>
          </div>
        }
      >
        <div className="table-wrap">
          <table className="data stack adm-audit">
            <thead><tr><th>#</th><th>{t.audit.when}</th><th>{t.audit.who}</th><th>{t.audit.action}</th><th>{t.audit.entity}</th><th>{t.audit.change}</th></tr></thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id}>
                  <td data-label="#" className="mono">{e.id}</td>
                  <td data-label={t.audit.when} dir="ltr" style={{ whiteSpace: 'nowrap' }}>{e.at.slice(0, 10)}<br /><span className="hint">{e.at.slice(11, 19)}</span></td>
                  <td data-label={t.audit.who}>{e.actorEmail ? <bdi dir="ltr">{e.actorEmail}</bdi> : t.audit.system}</td>
                  <td data-label={t.audit.action}>
                    {auditAction(t, e.action)}
                    <div className="hint mono" dir="ltr">{e.action}</div>
                  </td>
                  <td data-label={t.audit.entity}>
                    {t.auditEntities[e.entityType] ?? e.entityType}
                    {e.entityId && <div className="hint mono" dir="ltr" style={{ overflowWrap: 'anywhere' }}>{e.entityId}</div>}
                  </td>
                  <td data-label={t.audit.change} className="audit-diff"><DiffView raw={e.diff} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {next && (
          <p className="adm-more">
            <button className="btn btn-secondary btn-sm" onClick={() => load(next)}>
              <Ic i={History} size={14} />
              {t.audit.older}
            </button>
          </p>
        )}
      </Card>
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
  const dialog = useDialog();
  const [rows, setRows] = useState<any[]>([]);
  const [msg, setMsg] = useState<Msg>(null);
  const load = useCallback(() => api('GET', '/users').then((r) => r.ok && setRows(r.data)), []);
  const ready = useLoad(load);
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
  if (!ready) return <PanelSkeleton />;
  return (
    <div className="adm-stack">
      <Flash msg={msg} />
      <div className="adm-grid adm-grid-wide">
        <Card intro={<span className="adm-count">{fmt(t.shell.rows, { n: rows.length })}</span>}>
          <div className="table-wrap">
            <table className="data stack">
              <thead><tr><th>{t.users.user}</th><th>{t.users.role}</th><th>{t.users.active}</th><th>{t.users.twoStep}</th><th>{t.users.lastLogin}</th></tr></thead>
              <tbody>
                {rows.map((u) => (
                  <tr key={u.id}>
                    <td data-label={t.users.user}>
                      <span className="adm-user-cell">
                        <span className="adm-avatar adm-avatar-sm" aria-hidden="true">{initials(u.name)}</span>
                        <span>
                          {u.name}
                          <span className="hint" dir="ltr" style={{ display: 'block' }}>{u.email}</span>
                        </span>
                      </span>
                    </td>
                    <td data-label={t.users.role}>
                      <select className="input input-sm" value={u.role} disabled={u.id === self.userId} onChange={(e) => patch(u.id, { role: e.target.value })} aria-label={`${t.users.role}: ${u.name}`}>
                        {ROLES.map((r) => <option key={r} value={r}>{enumLabel(t, 'role', r)}</option>)}
                      </select>
                    </td>
                    <td data-label={t.users.active}>
                      <input type="checkbox" className="switch" checked={u.active} disabled={u.id === self.userId} onChange={(e) => patch(u.id, { active: e.target.checked })} aria-label={`${t.users.active}: ${u.name}`} />
                    </td>
                    <td data-label={t.users.twoStep}>
                      <span className="adm-inline">
                        {u.totpEnabled ? <Badge tone="ok"><Ic i={ShieldCheck} size={13} />{t.shell.yes}</Badge> : <Badge tone="warn">{t.users.notSetUp}</Badge>}
                        {u.totpEnabled && u.id !== self.userId && (
                          <button
                            className="btn btn-ghost-danger btn-sm"
                            onClick={async () => {
                              if (!(await dialog.confirm(fmt(t.users.resetConfirm, { email: u.email }), { danger: true, confirmLabel: t.users.reset }))) return;
                              const r = await api('POST', `/users/${u.id}/reset-mfa`);
                              setMsg(r.ok ? { ok: true, text: t.users.resetDone } : { ok: false, text: errText(t, r) });
                              load();
                            }}
                          >
                            <Ic i={RefreshCw} size={14} />
                            {t.users.reset}
                          </button>
                        )}
                      </span>
                    </td>
                    <td data-label={t.users.lastLogin} dir="ltr">{u.lastLoginAt?.slice(0, 16).replace('T', ' ') ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card id="add-user-h" icon={UserPlus} title={t.users.add}>
          <form onSubmit={create}>
            <Input name="name" value="" />
            <Input name="email" value="" type="email" />
            <Select name="role" value="viewer" group="role" options={ROLES} />
            <Input name="password" value="" type="password" />
            <button className="btn btn-primary">
              <Ic i={UserCog} />
              {t.users.create}
            </button>
            <p className="hint">{t.users.firstSignIn}</p>
          </form>
        </Card>
      </div>
    </div>
  );
}
