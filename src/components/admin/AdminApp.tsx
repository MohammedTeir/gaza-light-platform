'use client';
/**
 * Governance portal (client). Every action calls the Hono admin API, which
 * enforces auth, RBAC, validation and audit logging server-side; the role
 * checks here only hide controls a user cannot use.
 */
import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import qrcode from 'qrcode-generator';
import { can, type Permission } from '@/server/security/rbac';
import type { AdminRole } from '@/server/db/schema';

type User = { userId: string; email: string; name: string; role: AdminRole };
type ApiResult<T = any> = { ok: boolean; status: number; data: T };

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

const errText = (r: ApiResult) => {
  const d = r.data ?? {};
  if (d.issues) return d.issues.map((i: { path: string; message: string }) => `${i.path}: ${i.message}`).join(' · ');
  if (d.findings) return `${d.error}: ${d.findings.map((f: { kind: string; sample: string }) => `${f.kind} (${f.sample})`).join(', ')}`;
  if (d.gaps) return `${d.error}: ${d.gaps.join(', ')}`;
  return d.message ?? d.error ?? `HTTP ${r.status}`;
};

/* ------------------------------------------------------------------ */
type Stage = { kind: 'loading' } | { kind: 'password' } | { kind: 'code' } | { kind: 'enroll'; user: User } | { kind: 'recovery'; user: User; codes: string[] } | { kind: 'ready'; user: User };

export function AdminApp() {
  const [stage, setStage] = useState<Stage>({ kind: 'loading' });
  useEffect(() => {
    api('GET', '/auth/me').then((r) => {
      if (!r.ok) return setStage({ kind: 'password' });
      setStage(r.data.mfaSetupRequired ? { kind: 'enroll', user: r.data.user } : { kind: 'ready', user: r.data.user });
    });
  }, []);
  switch (stage.kind) {
    case 'loading':
      return <p className="wrap section">Loading…</p>;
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
      <h1 style={{ fontSize: 'var(--step-3)' }}>{title}</h1>
      {children}
    </div>
  );
}

function Login({ onNext }: { onNext: (r: { mfaRequired?: boolean; user: User }) => void }) {
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setBusy(true);
    const r = await api('POST', '/auth/login', { email: fd.get('email'), password: fd.get('password') });
    setBusy(false);
    if (r.ok) onNext(r.data);
    else setErr(r.status === 429 ? 'Too many attempts. Try again later.' : r.data?.error === 'ACCOUNT_LOCKED' ? 'Account temporarily locked.' : 'Invalid email or password.');
  }
  return (
    <AuthCard title="Governance portal">
      <form onSubmit={submit}>
        <div className="field">
          <label htmlFor="a-email">Email</label>
          <input id="a-email" name="email" type="email" className="input" dir="ltr" autoComplete="username" required />
        </div>
        <div className="field">
          <label htmlFor="a-pass">Password</label>
          <input id="a-pass" name="password" type="password" className="input" dir="ltr" autoComplete="current-password" required />
        </div>
        {err && <p className="error" role="alert">{err}</p>}
        <button className="btn btn-primary" disabled={busy}>Sign in</button>
      </form>
    </AuthCard>
  );
}

function CodeStep({ onDone, onRestart }: { onDone: (u: User) => void; onRestart: () => void }) {
  const [err, setErr] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const r = await api('POST', '/auth/mfa/verify', { code: String(new FormData(form).get('code') ?? '') });
    if (r.ok) {
      if (r.data.remainingRecovery <= 3) alert(`Only ${r.data.remainingRecovery} recovery codes left. Generate new ones from the Users tab.`);
      return onDone(r.data.user);
    }
    if (r.data?.error === 'INVALID_CODE') {
      setErr('That code is not valid. Check your authenticator app and try again.');
      form.reset();
    } else onRestart();
  }
  return (
    <AuthCard title="Two-step verification">
      <form onSubmit={submit}>
        <div className="field">
          <label htmlFor="a-code">6-digit code from your authenticator app, or a recovery code</label>
          <input id="a-code" name="code" className="input mono" dir="ltr" autoComplete="one-time-code" inputMode="text" required autoFocus />
        </div>
        {err && <p className="error" role="alert">{err}</p>}
        <button className="btn btn-primary">Verify</button>
      </form>
    </AuthCard>
  );
}

function Enroll({ user, onDone }: { user: User; onDone: (u: User, codes: string[]) => void }) {
  const [data, setData] = useState<{ secret: string; otpauthUri: string } | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    api('POST', '/auth/mfa/setup').then((r) => (r.ok ? setData(r.data) : setErr('Session expired. Reload and sign in again.')));
  }, []);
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
    else setErr(r.data?.error === 'INVALID_CODE' ? 'That code is not valid. Wait for the next code and try again.' : 'Setup expired. Reload the page to start again.');
  }
  return (
    <AuthCard title="Set up two-step verification">
      <p>Every Gaza Light administrator must use an authenticator app (for example Google Authenticator, Microsoft Authenticator, 1Password or Aegis). Signed in as {user.email}.</p>
      {data && (
        <>
          <ol>
            <li>Scan this code with your authenticator app.</li>
            <li>Enter the 6-digit code it shows.</li>
          </ol>
          <img src={qr} alt="QR code for your authenticator app" width={210} height={210} style={{ background: '#fff', padding: 8, borderRadius: 6 }} />
          <p className="small muted">Can't scan? Enter this key manually: <code className="mono" dir="ltr" style={{ overflowWrap: 'anywhere' }}>{data.secret.replace(/(.{4})/g, '$1 ').trim()}</code></p>
          <form onSubmit={submit}>
            <div className="field">
              <label htmlFor="e-code">6-digit code</label>
              <input id="e-code" name="code" className="input mono" dir="ltr" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" required />
            </div>
            <button className="btn btn-primary">Turn on two-step verification</button>
          </form>
        </>
      )}
      {err && <p className="error" role="alert">{err}</p>}
    </AuthCard>
  );
}

function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const [saved, setSaved] = useState(false);
  return (
    <AuthCard title="Save your recovery codes">
      <p>If you lose your phone, each of these codes lets you sign in once. They are shown only now. Store them in a password manager or print them and keep them somewhere safe.</p>
      <pre className="mono notice" dir="ltr" style={{ columns: 2 }}>{codes.join('\n')}</pre>
      <p>
        <button type="button" className="btn btn-secondary" onClick={() => navigator.clipboard.writeText(codes.join('\n'))}>Copy codes</button>
      </p>
      <label className="check field">
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} /> <span>I have saved these codes somewhere safe.</span>
      </label>
      <button className="btn btn-primary" disabled={!saved} onClick={onDone}>Continue</button>
    </AuthCard>
  );
}

type TabDef = { id: string; label: string; perm: Permission; render: (u: User) => ReactNode };

function Shell({ user, onLogout }: { user: User; onLogout: () => void }) {
  const tabs: TabDef[] = useMemo(
    () => [
      { id: 'status', label: 'Legal status & giving', perm: 'content:read', render: (u) => <StatusPanel user={u} /> },
      { id: 'pillars', label: 'Pillars', perm: 'content:read', render: (u) => <ResourcePanel user={u} def={PILLARS} /> },
      { id: 'projects', label: 'Projects', perm: 'content:read', render: (u) => <ResourcePanel user={u} def={PROJECTS} /> },
      { id: 'updates', label: 'Field updates', perm: 'content:read', render: (u) => <ResourcePanel user={u} def={UPDATES} /> },
      { id: 'reports', label: 'Financial reports', perm: 'content:read', render: (u) => <ResourcePanel user={u} def={REPORTS} /> },
      { id: 'crypto', label: 'Crypto', perm: 'content:read', render: (u) => <CryptoPanel user={u} /> },
      { id: 'waitlist', label: 'Waitlist', perm: 'waitlist:read', render: () => <WaitlistPanel /> },
      { id: 'audit', label: 'Audit log', perm: 'audit:read', render: () => <AuditPanel /> },
      { id: 'users', label: 'Users', perm: 'users:manage', render: (u) => <UsersPanel self={u} /> },
    ],
    [],
  );
  const visible = tabs.filter((t) => can(user.role, t.perm));
  const [active, setActive] = useState(visible[0]?.id ?? 'status');
  const current = visible.find((t) => t.id === active) ?? visible[0];
  const [newCodes, setNewCodes] = useState<string[] | null>(null);
  if (newCodes) return <RecoveryCodes codes={newCodes} onDone={() => setNewCodes(null)} />;
  return (
    <div className="wrap section" style={{ paddingBlockStart: '2rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
        <h1 style={{ fontSize: 'var(--step-3)', margin: 0 }}>Governance portal</h1>
        <span className="small muted">
          {user.name} · {user.email} · <strong>{user.role}</strong>{' '}
          <button className="btn btn-secondary" style={{ marginInlineStart: '.75rem' }} onClick={async () => {
            const code = prompt('Enter a current 6-digit code from your authenticator app to generate new recovery codes (old codes stop working):');
            if (!code) return;
            const r = await api('POST', '/auth/mfa/recovery-codes', { code });
            if (r.ok) setNewCodes(r.data.recoveryCodes);
            else alert('That code is not valid.');
          }}>
            New recovery codes
          </button>
          <button className="btn btn-secondary" style={{ marginInlineStart: '.75rem' }} onClick={async () => { await api('POST', '/auth/logout', {}); onLogout(); }}>
            Sign out
          </button>
        </span>
      </div>
      <div className="tabs" role="tablist" style={{ marginBlockStart: '1.5rem' }}>
        {visible.map((t) => (
          <button key={t.id} role="tab" aria-selected={t.id === current?.id} onClick={() => setActive(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel">{current?.render(user)}</div>
    </div>
  );
}

function Flash({ msg }: { msg: { ok: boolean; text: string } | null }) {
  if (!msg) return null;
  return <p role="status" className={msg.ok ? 'success' : 'error'}>{msg.text}</p>;
}

/* ------------------------------------------------------------------ */
/* Legal status & the donation gate                                     */
/* ------------------------------------------------------------------ */
function StatusPanel({ user }: { user: User }) {
  const [data, setData] = useState<any>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirm, setConfirm] = useState('');
  const load = useCallback(() => api('GET', '/status').then((r) => setData(r.data)), []);
  useEffect(() => void load(), [load]);
  if (!data?.status) return <p>Loading…</p>;
  const s = data.status;
  const editable = can(user.role, 'status:write');

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const nul = (k: string) => (String(fd.get(k) ?? '').trim() || null);
    const r = await api('PUT', '/status', {
      einStatus: fd.get('einStatus'),
      einIssuedAt: nul('einIssuedAt'),
      einPublic: nul('einPublic'),
      exemptStatus: fd.get('exemptStatus'),
      irsDeterminationAt: nul('irsDeterminationAt'),
      bankAccountOpen: fd.get('bankAccountOpen') === 'on',
      bankAccountOpenedAt: nul('bankAccountOpenedAt'),
    });
    setMsg(r.ok ? { ok: true, text: r.data.status.donationsEnabled === false && s.donationsEnabled ? 'Saved. Donations were automatically closed because a prerequisite regressed.' : 'Saved.' } : { ok: false, text: errText(r) });
    load();
  }
  async function toggle(enabled: boolean) {
    const r = await api('PUT', '/status/donations', enabled ? { enabled, confirm } : { enabled });
    setMsg(r.ok ? { ok: true, text: enabled ? 'Donations are now OPEN.' : 'Donations are now CLOSED.' } : { ok: false, text: errText(r) });
    setConfirm('');
    load();
  }
  const open = data.envDonationsEnabled && s.donationsEnabled && data.gaps.length === 0;

  return (
    <div className="grid-2">
      <form onSubmit={save}>
        <h2 style={{ fontSize: 'var(--step-2)' }}>Legal milestones</h2>
        <fieldset disabled={!editable} style={{ border: 0, padding: 0, margin: 0 }}>
          <Select name="einStatus" label="EIN status" value={s.einStatus} options={['not_applied', 'applied', 'issued']} />
          <Input name="einIssuedAt" label="EIN issued on" type="date" value={s.einIssuedAt} />
          <Input name="einPublic" label="EIN (NN-NNNNNNN) — public once issued; never upload Form SS-4" value={s.einPublic} />
          <Select name="exemptStatus" label="501(c)(3) status" value={s.exemptStatus} options={['not_applied', 'in_preparation', 'submitted', 'approved', 'denied']} />
          <Input name="irsDeterminationAt" label="IRS determination letter date" type="date" value={s.irsDeterminationAt} />
          <label className="check field">
            <input type="checkbox" name="bankAccountOpen" defaultChecked={s.bankAccountOpen} /> <span>Bank account open (requires EIN)</span>
          </label>
          <Input name="bankAccountOpenedAt" label="Bank account opened on" type="date" value={s.bankAccountOpenedAt} />
          <button className="btn btn-primary">Save milestones</button>
        </fieldset>
        <Flash msg={msg} />
      </form>
      <div>
        <div className={`notice ${open ? 'info' : ''}`}>
          <h2 style={{ fontSize: 'var(--step-2)' }}>Donation gate: {open ? 'OPEN' : 'CLOSED'}</h2>
          <ul className="small">
            <li>Deployment ceiling <code>DONATIONS_ENABLED</code>: {data.envDonationsEnabled ? '✓ true' : '✗ false'}</li>
            <li>Board toggle: {s.donationsEnabled ? '✓ on' : '✗ off'}</li>
            <li>EIN issued: {s.einStatus === 'issued' ? '✓' : '✗'}</li>
            <li>IRS determination letter (501(c)(3) approved): {s.exemptStatus === 'approved' ? '✓' : '✗'}</li>
            <li>Bank account open: {s.bankAccountOpen ? '✓' : '✗'}</li>
          </ul>
          <p className="small muted">The vetting packet forbids accepting or soliciting donations before the IRS determination letter arrives. The server enforces every condition above.</p>
          {can(user.role, 'donations:toggle') &&
            (s.donationsEnabled ? (
              <button className="btn btn-danger" onClick={() => toggle(false)}>Close donations now</button>
            ) : (
              <>
                <div className="field">
                  <label htmlFor="confirm">Type: I CONFIRM THE LEGAL PREREQUISITES ARE MET</label>
                  <input id="confirm" className="input" dir="ltr" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
                </div>
                <button className="btn btn-primary" disabled={confirm !== 'I CONFIRM THE LEGAL PREREQUISITES ARE MET'} onClick={() => toggle(true)}>
                  Open donations
                </button>
              </>
            ))}
        </div>
        <p className="small muted">Last updated {s.updatedAt} by {s.updatedBy ?? 'migration seed'}.</p>
        {open && can(user.role, 'waitlist:read') && <NoticePanel canSend={can(user.role, 'donations:toggle')} />}
      </div>
    </div>
  );
}

/** The single "donations are open" email waitlist subscribers consented to. */
function NoticePanel({ canSend }: { canSend: boolean }) {
  const [p, setP] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = useCallback(() => api('GET', '/notice/donations-open').then((r) => r.ok && setP(r.data)), []);
  useEffect(() => void load(), [load]);
  if (!p) return null;
  async function sendAll() {
    if (!confirm(`Send the one-time "donations are open" email to ${p.remaining} subscribers? Each person receives it at most once, and it cannot be recalled.`)) return;
    setBusy(true);
    setMsg(null);
    let total = 0;
    for (;;) {
      const r = await api('POST', '/notice/donations-open/batch');
      if (!r.ok) {
        setMsg({ ok: false, text: `${errText(r)} — ${total} sent so far. You can retry; nobody will receive it twice.` });
        break;
      }
      total += r.data.sent;
      if (r.data.remaining === 0 || r.data.sent === 0) {
        setMsg({ ok: true, text: `Done. ${total} emails sent.` });
        break;
      }
    }
    setBusy(false);
    load();
  }
  return (
    <div className="notice info" style={{ marginBlockStart: '1.5rem' }}>
      <h3 style={{ fontSize: 'var(--step-1)' }}>Notify the waitlist</h3>
      <p className="small">
        {p.notified} notified · {p.remaining} remaining · {p.subscribed} subscribed{p.startedAt ? ` · started ${p.startedAt.slice(0, 10)}` : ''}
      </p>
      {!p.emailConfigured && <p className="error">Email is not configured (RESEND_API_KEY / EMAIL_FROM).</p>}
      {canSend && p.emailConfigured && p.remaining > 0 && (
        <button className="btn btn-primary" disabled={busy} onClick={sendAll}>{busy ? 'Sending…' : `Send the one-time notice to ${p.remaining}`}</button>
      )}
      <Flash msg={msg} />
    </div>
  );
}

function Input({ name, label, value, type = 'text', dir }: { name: string; label: string; value: unknown; type?: string; dir?: 'rtl' | 'ltr' }) {
  return (
    <div className="field">
      <label htmlFor={`f-${name}`}>{label}</label>
      <input id={`f-${name}`} name={name} type={type} className="input" defaultValue={(value as string) ?? ''} dir={dir} step={type === 'number' ? 'any' : undefined} />
    </div>
  );
}
function Select({ name, label, value, options }: { name: string; label: string; value: string; options: readonly string[] }) {
  return (
    <div className="field">
      <label htmlFor={`f-${name}`}>{label}</label>
      <select id={`f-${name}`} name={name} className="input" defaultValue={value}>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Generic bilingual resource editor                                    */
/* ------------------------------------------------------------------ */
type Field =
  | { name: string; label: string; type: 'text' | 'textarea' | 'date'; dir?: 'rtl' | 'ltr'; nullable?: boolean }
  | { name: string; label: string; type: 'number' | 'money'; nullable?: boolean }
  | { name: string; label: string; type: 'checkbox' }
  | { name: string; label: string; type: 'select'; options: readonly string[] }
  | { name: string; label: string; type: 'lines'; dir?: 'rtl' | 'ltr' }
  | { name: string; label: string; type: 'milestones' };

type ResourceDef = { path: string; title: string; writePerm: Permission; fields: Field[]; columns: string[]; canDelete: boolean; toForm?: (row: any) => any; scan?: boolean };

const REGIONS = ['undisclosed', 'north_gaza', 'gaza_city', 'deir_al_balah', 'khan_younis', 'rafah'] as const;
const bi = (name: string, label: string, type: 'text' | 'textarea' = 'text'): Field[] => [
  { name: `${name}En`, label: `${label} (English)`, type, dir: 'ltr' },
  { name: `${name}Ar`, label: `${label} (العربية)`, type, dir: 'rtl' },
];

const PILLARS: ResourceDef = {
  path: '/pillars',
  title: 'Pillars',
  writePerm: 'content:write',
  canDelete: false,
  columns: ['sortOrder', 'slug', 'titleEn', 'isFlagship', 'published'],
  fields: [
    { name: 'slug', label: 'Slug', type: 'text', dir: 'ltr' },
    { name: 'sortOrder', label: 'Order', type: 'number' },
    { name: 'icon', label: 'Icon', type: 'select', options: ['child', 'water', 'food', 'medical', 'shelter', 'education'] },
    { name: 'isFlagship', label: 'Flagship', type: 'checkbox' },
    ...bi('title', 'Title'),
    ...bi('summary', 'Summary', 'textarea'),
    ...bi('body', 'Body', 'textarea'),
    { name: 'published', label: 'Published', type: 'checkbox' },
  ],
};

const PROJECTS: ResourceDef = {
  path: '/projects',
  title: 'Verified projects',
  writePerm: 'content:write',
  canDelete: true,
  columns: ['slug', 'titleEn', 'status', 'verified', 'published'],
  toForm: (r) => ({ ...r, objectivesEn: safeList(r.objectivesEn), objectivesAr: safeList(r.objectivesAr) }),
  fields: [
    { name: 'slug', label: 'Slug', type: 'text', dir: 'ltr' },
    { name: 'pillarId', label: 'Pillar id (e.g. pil_orphans)', type: 'text', dir: 'ltr' },
    ...bi('title', 'Title'),
    ...bi('summary', 'Summary', 'textarea'),
    { name: 'objectivesEn', label: 'Objectives (English, one per line)', type: 'lines', dir: 'ltr' },
    { name: 'objectivesAr', label: 'Objectives (العربية، سطر لكل هدف)', type: 'lines', dir: 'rtl' },
    { name: 'status', label: 'Status', type: 'select', options: ['planned', 'active', 'completed', 'paused'] },
    { name: 'region', label: 'Region (governorate level only)', type: 'select', options: REGIONS },
    { name: 'fundingGoalCents', label: 'Funding goal (USD)', type: 'money' },
    { name: 'fundingAllocatedCents', label: 'Allocated (USD)', type: 'money' },
    { name: 'fundingSpentCents', label: 'Spent (USD)', type: 'money' },
    { name: 'startDate', label: 'Start date', type: 'date', nullable: true },
    { name: 'endDate', label: 'End date', type: 'date', nullable: true },
    { name: 'verified', label: 'Verified (requires bilingual note)', type: 'checkbox' },
    { name: 'verificationNoteEn', label: 'Verification note (English)', type: 'textarea', dir: 'ltr', nullable: true },
    { name: 'verificationNoteAr', label: 'Verification note (العربية)', type: 'textarea', dir: 'rtl', nullable: true },
    { name: 'milestones', label: 'Milestones — one per line: status | YYYY-MM-DD | English title | العنوان', type: 'milestones' },
    { name: 'published', label: 'Published', type: 'checkbox' },
  ],
};

const UPDATES: ResourceDef = {
  path: '/field-updates',
  title: 'Field updates',
  writePerm: 'content:write',
  canDelete: true,
  scan: true,
  columns: ['eventDate', 'slug', 'titleEn', 'kind', 'status'],
  fields: [
    { name: 'slug', label: 'Slug', type: 'text', dir: 'ltr' },
    { name: 'kind', label: 'Kind', type: 'select', options: ['dispatch', 'distribution'] },
    { name: 'eventDate', label: 'Event date (published after the safety delay)', type: 'date' },
    { name: 'region', label: 'Region (governorate level only)', type: 'select', options: REGIONS },
    { name: 'projectId', label: 'Project id (optional)', type: 'text', dir: 'ltr', nullable: true },
    { name: 'pillarId', label: 'Pillar id (optional)', type: 'text', dir: 'ltr', nullable: true },
    ...bi('title', 'Title'),
    ...bi('body', 'Body', 'textarea'),
    { name: 'beneficiariesCount', label: 'People reached (aggregate count only)', type: 'number', nullable: true },
    { name: 'itemsSummaryEn', label: 'Items distributed (English)', type: 'text', dir: 'ltr', nullable: true },
    { name: 'itemsSummaryAr', label: 'Items distributed (العربية)', type: 'text', dir: 'rtl', nullable: true },
    { name: 'piiReviewed', label: 'I reviewed this for names, faces, exact locations and other identifying details', type: 'checkbox' },
    { name: 'status', label: 'Status', type: 'select', options: ['draft', 'published'] },
  ],
};

const REPORTS: ResourceDef = {
  path: '/reports',
  title: 'Financial reports',
  writePerm: 'reports:write',
  canDelete: true,
  columns: ['periodEnd', 'slug', 'titleEn', 'status'],
  fields: [
    { name: 'slug', label: 'Slug', type: 'text', dir: 'ltr' },
    { name: 'periodStart', label: 'Period start', type: 'date' },
    { name: 'periodEnd', label: 'Period end', type: 'date' },
    ...bi('title', 'Title'),
    ...bi('summary', 'Summary', 'textarea'),
    { name: 'totalReceivedCents', label: 'Total received (USD)', type: 'money' },
    { name: 'programSpentCents', label: 'Program spending (USD)', type: 'money' },
    { name: 'adminSpentCents', label: 'Administration (USD)', type: 'money' },
    { name: 'fundraisingSpentCents', label: 'Fundraising (USD)', type: 'money' },
    { name: 'totalSpentCents', label: 'Total spent (USD) — must equal the three above', type: 'money' },
    { name: 'documentUrl', label: 'Public PDF URL (https)', type: 'text', dir: 'ltr', nullable: true },
    { name: 'status', label: 'Status', type: 'select', options: ['draft', 'published'] },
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

const STRIP = new Set(['id', 'createdAt', 'updatedAt', 'publishedAt', 'verifiedAt', 'piiFlags', 'createdBy', 'currency']);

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
          .filter((p) => p.length >= 4)
          .map(([status, targetDate, titleEn, titleAr]) => ({ status, targetDate: targetDate || null, titleEn, titleAr }));
        break;
      default:
        out[f.name] = str === '' && 'nullable' in f && f.nullable ? null : str;
    }
  }
  return out;
}

function ResourcePanel({ user, def }: { user: User; def: ResourceDef }) {
  const [rows, setRows] = useState<any[]>([]);
  const [editing, setEditing] = useState<any | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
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
      setMsg({ ok: true, text: findings?.length ? `Saved. Privacy scan flagged for review: ${findings.map((f) => f.kind).join(', ')}` : 'Saved. Public cache invalidated.' });
      setEditing(null);
      load();
    } else setMsg({ ok: false, text: errText(r) });
  }
  async function scan(e: React.MouseEvent<HTMLButtonElement>) {
    const form = e.currentTarget.form!;
    const r = await api('POST', `${def.path}/scan`, formToBody(def, new FormData(form)));
    const f = (r.data?.findings ?? []) as { kind: string; sample: string; blocking: boolean }[];
    setMsg(f.length ? { ok: false, text: `Privacy scan: ${f.map((x) => `${x.kind}${x.blocking ? ' (blocks publishing)' : ''} ${x.sample}`).join(' · ')}` } : { ok: true, text: 'Privacy scan: no issues found.' });
  }
  async function remove(id: string) {
    if (!confirm('Delete permanently? This is recorded in the audit log.')) return;
    const r = await api('DELETE', `${def.path}/${id}`);
    setMsg(r.ok ? { ok: true, text: 'Deleted.' } : { ok: false, text: errText(r) });
    load();
  }

  const formValues = editing ? (def.toForm ? def.toForm(editing) : editing) : null;

  return (
    <div>
      <Flash msg={msg} />
      {editing ? (
        <form onSubmit={submit} key={editing.id ?? 'new'} style={{ maxInlineSize: '48rem' }}>
          <h2 style={{ fontSize: 'var(--step-2)' }}>{editing.id ? `Edit ${editing.slug}` : `New — ${def.title}`}</h2>
          {def.fields.map((f) => (
            <FieldInput key={f.name} f={f} value={formValues?.[f.name]} />
          ))}
          <div style={{ display: 'flex', gap: '.75rem', flexWrap: 'wrap' }}>
            <button className="btn btn-primary">Save</button>
            {def.scan && <button type="button" className="btn btn-secondary" onClick={scan}>Run privacy scan</button>}
            <button type="button" className="btn btn-secondary" onClick={() => setEditing(null)}>Cancel</button>
          </div>
        </form>
      ) : (
        <>
          {writable && (
            <p>
              <button className="btn btn-primary" onClick={() => setEditing({})}>New</button>
            </p>
          )}
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  {def.columns.map((c) => <th key={c}>{c}</th>)}
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={def.columns.length + 1} className="muted">None yet.</td>
                  </tr>
                )}
                {rows.map((r) => (
                  <tr key={r.id}>
                    {def.columns.map((c) => <td key={c}>{typeof r[c] === 'boolean' ? (r[c] ? '✓' : '—') : String(r[c] ?? '—')}</td>)}
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {writable && <button className="btn btn-secondary" onClick={() => setEditing(r)}>Edit</button>}{' '}
                      {writable && def.canDelete && <button className="btn btn-secondary" onClick={() => remove(r.id)}>Delete</button>}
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
  const id = `r-${f.name}`;
  if (f.type === 'checkbox')
    return (
      <label className="check field">
        <input type="checkbox" name={f.name} defaultChecked={!!value} /> <span>{f.label}</span>
      </label>
    );
  if (f.type === 'select')
    return (
      <div className="field">
        <label htmlFor={id}>{f.label}</label>
        <select id={id} name={f.name} className="input" defaultValue={value ?? f.options[0]}>
          {f.options.map((o) => <option key={o}>{o}</option>)}
        </select>
      </div>
    );
  const dir = 'dir' in f ? f.dir : 'ltr';
  let def: string = value ?? '';
  if (f.type === 'money') def = value != null && value !== '' ? String(Number(value) / 100) : '';
  if (f.type === 'lines') def = Array.isArray(value) ? value.join('\n') : '';
  if (f.type === 'milestones') def = Array.isArray(value) ? value.map((m: any) => [m.status, m.targetDate ?? '', m.titleEn, m.titleAr].join(' | ')).join('\n') : '';
  const multiline = f.type === 'textarea' || f.type === 'lines' || f.type === 'milestones';
  return (
    <div className="field">
      <label htmlFor={id}>{f.label}</label>
      {multiline ? (
        <textarea id={id} name={f.name} className="input" dir={dir} defaultValue={def} />
      ) : (
        <input id={id} name={f.name} className="input" dir={dir} type={f.type === 'money' || f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'} step={f.type === 'money' ? '0.01' : undefined} defaultValue={def} />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Crypto networks & transactions                                       */
/* ------------------------------------------------------------------ */
function CryptoPanel({ user }: { user: User }) {
  const [nets, setNets] = useState<any[]>([]);
  const [txs, setTxs] = useState<any[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = useCallback(async () => {
    const [n, t] = await Promise.all([api('GET', '/crypto/networks'), api('GET', '/crypto/transactions')]);
    if (n.ok) setNets(n.data);
    if (t.ok) setTxs(t.data);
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
    setMsg(r.ok ? { ok: true, text: `${id} saved.` } : { ok: false, text: errText(r) });
    load();
  }
  async function verify(id: string) {
    const r = await api('POST', `/crypto/transactions/${id}/verify`);
    setMsg(r.ok ? { ok: r.data.outcome.status !== 'rejected', text: `${r.data.outcome.status}: ${r.data.outcome.note}` } : { ok: false, text: errText(r) });
    load();
  }
  async function review(id: string, status: 'verified' | 'rejected') {
    const note = prompt(`Reason for marking ${status}:`);
    if (!note) return;
    const r = await api('POST', `/crypto/transactions/${id}/review`, { status, note });
    setMsg(r.ok ? { ok: true, text: 'Recorded.' } : { ok: false, text: errText(r) });
    load();
  }

  return (
    <div>
      <Flash msg={msg} />
      <p className="notice small">
        Receiving addresses must be controlled by Gaza Light under the dual-signature rule (spending over $1,000 needs two signatures), so use a multi-signature
        wallet. Configure addresses only after the EIN and bank account exist. Addresses are validated for the selected network.
      </p>
      <h2 style={{ fontSize: 'var(--step-2)', marginBlockStart: '2rem' }}>Networks</h2>
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr><th>Network</th><th>Enabled</th><th>Receiving address</th><th>Min. confirmations</th><th /></tr>
          </thead>
          <tbody>
            {nets.map((n) => (
              <tr key={n.id}>
                <td>{n.meta?.name?.en ?? n.id}<div className="muted small">{n.meta?.assets?.map((a: any) => a.symbol).join(', ')}</div></td>
                <td colSpan={4}>
                  <form onSubmit={(e) => saveNet(e, n.id)} style={{ display: 'flex', gap: '.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
                    <input type="checkbox" name="enabled" defaultChecked={n.enabled} disabled={!canNet} aria-label="Enabled" />
                    <input name="receivingAddress" className="input mono" dir="ltr" style={{ flex: '1 1 20rem' }} defaultValue={n.receivingAddress ?? ''} disabled={!canNet} aria-label="Receiving address" />
                    <input name="minConfirmations" type="number" min={1} className="input" style={{ inlineSize: '6rem' }} defaultValue={n.minConfirmations} disabled={!canNet} aria-label="Minimum confirmations" />
                    {canNet && <button className="btn btn-secondary">Save</button>}
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2 style={{ fontSize: 'var(--step-2)', marginBlockStart: '2rem' }}>Submitted transactions</h2>
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr><th>Date</th><th>Network / asset</th><th>Tx hash</th><th>Amount</th><th>Status</th><th /></tr>
          </thead>
          <tbody>
            {txs.length === 0 && <tr><td colSpan={6} className="muted">None yet.</td></tr>}
            {txs.map((t) => (
              <tr key={t.id}>
                <td>{t.createdAt.slice(0, 16).replace('T', ' ')}</td>
                <td>{t.networkId} · {t.asset}</td>
                <td className="mono" style={{ maxInlineSize: '16rem', overflowWrap: 'anywhere' }}>{t.txHash}</td>
                <td>{t.amount ?? '—'}</td>
                <td>{t.status}{t.verificationNote && <div className="small muted">{t.verificationNote}</div>}</td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {canVerify && t.status === 'submitted' && (
                    <>
                      <button className="btn btn-secondary" onClick={() => verify(t.id)}>Verify on-chain</button>{' '}
                      <button className="btn btn-secondary" onClick={() => review(t.id, 'verified')}>Mark verified</button>{' '}
                      <button className="btn btn-secondary" onClick={() => review(t.id, 'rejected')}>Reject</button>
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
  const [rows, setRows] = useState<any[]>([]);
  const [reveal, setReveal] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = useCallback(() => api('GET', `/waitlist${reveal ? '?reveal=1' : ''}`).then((r) => r.ok && setRows(r.data)), [reveal]);
  useEffect(() => void load(), [load]);
  async function erase(id: string) {
    if (!confirm('Permanently erase this subscriber? (right-to-erasure)')) return;
    const r = await api('DELETE', `/waitlist/${id}`);
    setMsg(r.ok ? { ok: true, text: 'Erased.' } : { ok: false, text: errText(r) });
    load();
  }
  const active = rows.filter((r) => r.status === 'subscribed').length;
  return (
    <div>
      <Flash msg={msg} />
      <p>
        {active} subscribed · {rows.length - active} unsubscribed.{' '}
        <label className="small" style={{ marginInlineStart: '1rem' }}>
          <input type="checkbox" checked={reveal} onChange={(e) => setReveal(e.target.checked)} /> Reveal full emails (audited)
        </label>{' '}
        <a className="btn btn-secondary" href="/api/admin/waitlist/export.csv" style={{ marginInlineStart: '1rem' }}>Export CSV (audited)</a>
      </p>
      <div className="table-wrap">
        <table className="data">
          <thead><tr><th>Email</th><th>Lang</th><th>Interests</th><th>Consent</th><th>Status</th><th /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="mono" dir="ltr">{r.email}</td>
                <td>{r.locale}</td>
                <td className="small">{safeList(r.interests).join(', ') || '—'}</td>
                <td className="small">{r.consentVersion} · {r.consentedAt.slice(0, 10)}</td>
                <td>{r.status}</td>
                <td><button className="btn btn-secondary" onClick={() => erase(r.id)}>Erase</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AuditPanel() {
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
        <button className="btn btn-secondary" onClick={async () => { const r = await api('GET', '/audit/verify'); setChain(r.data.ok ? `✓ Hash chain intact (${r.data.count} entries).` : `✗ Chain broken at entry #${r.data.brokenAt}.`); }}>
          Verify hash chain
        </button>{' '}
        <span role="status">{chain}</span>
      </p>
      <div className="table-wrap">
        <table className="data">
          <thead><tr><th>#</th><th>When (UTC)</th><th>Who</th><th>Action</th><th>Entity</th><th>Change</th></tr></thead>
          <tbody>
            {entries.map((e) => (
              <tr key={e.id}>
                <td>{e.id}</td>
                <td className="small">{e.at.replace('T', ' ').slice(0, 19)}</td>
                <td className="small">{e.actorEmail ?? 'system'}</td>
                <td><code>{e.action}</code></td>
                <td className="small">{e.entityType}{e.entityId ? ` · ${e.entityId}` : ''}</td>
                <td><pre className="small mono" style={{ whiteSpace: 'pre-wrap', margin: 0, maxInlineSize: '28rem' }} dir="ltr">{e.diff === '{}' ? '' : e.diff}</pre></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {next && <button className="btn btn-secondary" onClick={() => load(next)}>Load older</button>}
    </div>
  );
}

function UsersPanel({ self }: { self: User }) {
  const [rows, setRows] = useState<any[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = useCallback(() => api('GET', '/users').then((r) => r.ok && setRows(r.data)), []);
  useEffect(() => void load(), [load]);
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const r = await api('POST', '/users', { email: fd.get('email'), name: fd.get('name'), role: fd.get('role'), password: fd.get('password') });
    setMsg(r.ok ? { ok: true, text: 'User created.' } : { ok: false, text: errText(r) });
    if (r.ok) form.reset();
    load();
  }
  async function patch(id: string, body: object) {
    const r = await api('PATCH', `/users/${id}`, body);
    setMsg(r.ok ? { ok: true, text: 'Updated.' } : { ok: false, text: errText(r) });
    load();
  }
  return (
    <div className="grid-2">
      <div className="table-wrap">
        <Flash msg={msg} />
        <table className="data">
          <thead><tr><th>User</th><th>Role</th><th>Active</th><th>2-step</th><th>Last login</th></tr></thead>
          <tbody>
            {rows.map((u) => (
              <tr key={u.id}>
                <td>{u.name}<div className="small muted">{u.email}</div></td>
                <td>
                  <select className="input" value={u.role} disabled={u.id === self.userId} onChange={(e) => patch(u.id, { role: e.target.value })}>
                    {['super_admin', 'editor', 'finance', 'viewer'].map((r) => <option key={r}>{r}</option>)}
                  </select>
                </td>
                <td><input type="checkbox" checked={u.active} disabled={u.id === self.userId} onChange={(e) => patch(u.id, { active: e.target.checked })} aria-label="Active" /></td>
                <td className="small">
                  {u.totpEnabled ? '✓' : 'Not set up'}
                  {u.totpEnabled && u.id !== self.userId && (
                    <button className="btn btn-secondary" style={{ marginInlineStart: '.5rem' }} onClick={async () => {
                      if (!confirm(`Reset two-step verification for ${u.email}? They will be signed out everywhere and must set it up again.`)) return;
                      const r = await api('POST', `/users/${u.id}/reset-mfa`);
                      setMsg(r.ok ? { ok: true, text: 'Two-step verification reset.' } : { ok: false, text: errText(r) });
                      load();
                    }}>Reset</button>
                  )}
                </td>
                <td className="small">{u.lastLoginAt?.slice(0, 16).replace('T', ' ') ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form onSubmit={create}>
        <h2 style={{ fontSize: 'var(--step-2)' }}>Add a user</h2>
        <Input name="name" label="Name" value="" />
        <Input name="email" label="Email" value="" type="email" dir="ltr" />
        <Select name="role" label="Role" value="viewer" options={['viewer', 'editor', 'finance', 'super_admin']} />
        <Input name="password" label="Initial password (14+ characters)" value="" type="password" dir="ltr" />
        <button className="btn btn-primary">Create</button>
        <p className="small muted">New users set up two-step verification at their first sign-in.</p>
      </form>
    </div>
  );
}
