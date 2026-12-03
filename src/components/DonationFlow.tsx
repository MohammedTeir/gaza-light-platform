'use client';
/**
 * Donation flow — rendered ONLY when the server-side legal gate is open.
 * The API independently re-checks the live gate on every request.
 */
import { useMemo, useState } from 'react';
import type { Dictionary } from '@/i18n/dictionaries/en';
import type { Locale } from '@/i18n/config';
import type { AssetMeta } from '@/server/services/crypto/registry';
import { TX_HASH_VALIDATORS, parseUnits, type ChainKind } from '@/server/services/crypto/validate';

type T = Dictionary['donate']['open'];
type Net = { id: string; name: string; kind: ChainKind; chainId?: number; assets: AssetMeta[]; receivingAddress: string; warning: string; walletConnect: boolean };
type Opt = { slug: string; title: string };
type Eip1193 = { request(args: { method: string; params?: unknown[] }): Promise<unknown> };

const PRESETS = [2500, 5000, 10000, 25000];

export function DonationFlow({ locale, t, pillars, projects, networks, initialDesignation = '' }: { locale: Locale; t: T; pillars: Opt[]; projects: Opt[]; networks: Net[]; initialDesignation?: string }) {
  const [tab, setTab] = useState<'card' | 'crypto'>('card');
  const [designation, setDesignation] = useState(initialDesignation);
  const target = useMemo(() => {
    const [kind, slug] = designation.split(':');
    return { pillarSlug: kind === 'pillar' && slug ? slug : null, projectSlug: kind === 'project' && slug ? slug : null };
  }, [designation]);

  return (
    <div className="grid-2">
      <div>
        <div className="field">
          <label htmlFor="designation">{t.designation}</label>
          <select id="designation" className="input" value={designation} onChange={(e) => setDesignation(e.target.value)}>
            <option value="">{t.general}</option>
            <optgroup label={t.groupPillars}>
              {pillars.map((p) => (
                <option key={p.slug} value={`pillar:${p.slug}`}>{p.title}</option>
              ))}
            </optgroup>
            {projects.length > 0 && (
              <optgroup label={t.groupProjects}>
                {projects.map((p) => (
                  <option key={p.slug} value={`project:${p.slug}`}>{p.title}</option>
                ))}
              </optgroup>
            )}
          </select>
        </div>
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'card'} onClick={() => setTab('card')}>{t.card}</button>
          <button role="tab" aria-selected={tab === 'crypto'} onClick={() => setTab('crypto')}>{t.crypto}</button>
        </div>
        {tab === 'card' ? <CardForm t={t} locale={locale} target={target} /> : <CryptoForm t={t} networks={networks} target={target} />}
      </div>
      <aside className="notice">
        <p>{t.taxNote}</p>
        <p className="small">{t.governance}</p>
        <p className="small muted">{t.processorNote}</p>
      </aside>
    </div>
  );
}

function CardForm({ t, locale, target }: { t: T; locale: Locale; target: { pillarSlug: string | null; projectSlug: string | null } }) {
  const [frequency, setFrequency] = useState<'one_time' | 'monthly'>('one_time');
  const [amount, setAmount] = useState(5000);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const fmt = (c: number) => new Intl.NumberFormat(locale === 'ar' ? 'ar-u-nu-latn' : 'en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(c / 100);

  async function go() {
    setBusy(true);
    setErr('');
    const res = await fetch('/api/donations/fiat/checkout', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ amountCents: amount, frequency, locale, ...target }),
    });
    const body = (await res.json().catch(() => ({}))) as { checkoutUrl?: string; message?: string };
    if (res.ok && body.checkoutUrl?.startsWith('https://checkout.stripe.com/')) {
      location.assign(body.checkoutUrl);
      return;
    }
    setBusy(false);
    setErr(body.message ?? 'Error');
  }

  return (
    <div>
      <fieldset className="chips field" style={{ marginBlockEnd: '1rem' }}>
        <legend className="visually-hidden">Frequency</legend>
        {(['one_time', 'monthly'] as const).map((f) => (
          <label key={f}>
            <input type="radio" name="freq" checked={frequency === f} onChange={() => setFrequency(f)} /> {f === 'monthly' ? t.monthly : t.oneTime}
          </label>
        ))}
      </fieldset>
      <fieldset className="chips field">
        <legend>{t.amount}</legend>
        {PRESETS.map((c) => (
          <label key={c}>
            <input type="radio" name="amt" checked={amount === c} onChange={() => setAmount(c)} /> {fmt(c)}
          </label>
        ))}
      </fieldset>
      <div className="field">
        <label htmlFor="amt-custom" className="visually-hidden">{t.amount}</label>
        <input id="amt-custom" className="input" type="number" min={5} step={1} inputMode="numeric" dir="ltr" value={amount / 100} onChange={(e) => setAmount(Math.max(500, Math.round(Number(e.target.value) * 100) || 0))} />
      </div>
      {err && <p className="error" role="alert">{err}</p>}
      <button className="btn btn-primary" onClick={go} disabled={busy}>{busy ? t.processing : t.continue}</button>
    </div>
  );
}

function CryptoForm({ t, networks, target }: { t: T; networks: Net[]; target: { pillarSlug: string | null; projectSlug: string | null } }) {
  const [netId, setNetId] = useState(networks[0]?.id ?? '');
  const net = networks.find((n) => n.id === netId);
  const [assetSym, setAssetSym] = useState(net?.assets[0]?.symbol ?? '');
  const asset = net?.assets.find((a) => a.symbol === assetSym) ?? net?.assets[0];
  const [amount, setAmount] = useState('');
  const [txHash, setTxHash] = useState('');
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  if (!net || !asset) return <p className="muted">{t.noNetworks}</p>;
  const hashValid = txHash === '' || TX_HASH_VALIDATORS[net.kind](txHash.trim());
  const uri = asset.native ? (net.kind === 'utxo' ? `bitcoin:${net.receivingAddress}` : net.kind === 'evm' ? `ethereum:${net.receivingAddress}@${net.chainId}` : null) : null;

  async function submit(hash = txHash.trim()) {
    if (!net || !asset) return;
    if (!TX_HASH_VALIDATORS[net.kind](hash)) return setMsg({ kind: 'err', text: t.txInvalid });
    const res = await fetch('/api/donations/crypto/transactions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ networkId: net.id, asset: asset.symbol, txHash: hash, amount: amount || undefined, ...target }),
    });
    const body = (await res.json().catch(() => ({}))) as { message?: string };
    setMsg(res.ok ? { kind: 'ok', text: t.txRecorded } : { kind: 'err', text: body.message ?? t.txInvalid });
  }

  async function sendWithWallet() {
    const eth = (window as unknown as { ethereum?: Eip1193 }).ethereum;
    if (!eth || !net || !asset) return setMsg({ kind: 'err', text: t.walletNone });
    try {
      const [from] = (await eth.request({ method: 'eth_requestAccounts' })) as string[];
      await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: `0x${net.chainId!.toString(16)}` }] });
      const units = parseUnits(amount, asset.decimals);
      const tx = asset.native
        ? { from, to: net.receivingAddress, value: `0x${units.toString(16)}` }
        : {
            from,
            to: asset.contract,
            // ERC-20 transfer(address,uint256)
            data: `0xa9059cbb${net.receivingAddress.slice(2).toLowerCase().padStart(64, '0')}${units.toString(16).padStart(64, '0')}`,
          };
      const hash = (await eth.request({ method: 'eth_sendTransaction', params: [tx] })) as string;
      setTxHash(hash);
      await submit(hash);
    } catch (e) {
      setMsg({ kind: 'err', text: (e as Error).message });
    }
  }

  return (
    <div>
      <div className="field">
        <label htmlFor="net">{t.network}</label>
        <select id="net" className="input" value={netId} onChange={(e) => { setNetId(e.target.value); setAssetSym(networks.find((n) => n.id === e.target.value)?.assets[0]?.symbol ?? ''); setMsg(null); }}>
          {networks.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor="asset">{t.asset}</label>
        <select id="asset" className="input" value={asset.symbol} onChange={(e) => setAssetSym(e.target.value)}>
          {net.assets.map((a) => <option key={a.symbol} value={a.symbol}>{a.symbol} ({net.name})</option>)}
        </select>
      </div>
      <div className="field">
        <span className="small" style={{ fontWeight: 600 }}>{t.address}: {net.name}, {asset.symbol}</span>
        <div className="address-box">
          <code>{net.receivingAddress}</code>
          <button className="btn btn-secondary" type="button" onClick={async () => { await navigator.clipboard.writeText(net.receivingAddress); setCopied(true); setTimeout(() => setCopied(false), 2000); }}>
            {copied ? t.copied : t.copy}
          </button>
        </div>
        {uri && <a className="small" href={uri}>{t.paymentUri}</a>}
      </div>
      <div className="notice warn" role="note" style={{ marginBlockEnd: '1.5rem' }}>
        <strong>{t.mismatchTitle}: {net.name}</strong>
        <p className="small" style={{ margin: 0 }}>{net.warning}</p>
      </div>
      <div className="field">
        <label htmlFor="amt">{t.amountOptional} ({asset.symbol})</label>
        <input id="amt" className="input" inputMode="decimal" dir="ltr" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} />
      </div>
      {net.walletConnect && (
        <p>
          <button className="btn btn-secondary" type="button" disabled={!amount} onClick={sendWithWallet}>{t.walletConnect}</button>
        </p>
      )}
      <div className="field">
        <label htmlFor="tx">{t.txHash}</label>
        <input id="tx" className="input mono" dir="ltr" value={txHash} onChange={(e) => setTxHash(e.target.value)} aria-invalid={!hashValid} aria-describedby="tx-help" />
        <p id="tx-help" className="small muted" style={{ margin: 0 }}>{t.txHelp}</p>
        {!hashValid && <p className="error">{t.txInvalid}</p>}
      </div>
      <button className="btn btn-primary" type="button" onClick={() => submit()} disabled={!txHash || !hashValid}>{t.txSubmit}</button>
      {msg && <p role="status" className={msg.kind === 'ok' ? 'success' : 'error'} style={{ marginBlockStart: '1rem' }}>{msg.text}</p>}
    </div>
  );
}
