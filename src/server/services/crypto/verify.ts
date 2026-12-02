/**
 * On-chain verification of donor-submitted transaction hashes.
 *
 * A transaction is "verified" only when it (1) succeeded, (2) paid OUR
 * configured receiving address for the selected network/asset, and (3) has
 * at least `minConfirmations`. Anything else stays "submitted" (pending) or is
 * "rejected" with a reason. Networks without an RPC configured fall back to
 * manual review by a finance admin; nothing is auto-verified on trust.
 */
import type { AssetMeta, NetworkMeta } from './registry';

export type VerifyOutcome =
  | { status: 'verified'; confirmations: number; note: string }
  | { status: 'pending'; confirmations: number; note: string }
  | { status: 'rejected'; note: string }
  | { status: 'manual'; note: string };

export type VerifyInput = {
  network: NetworkMeta;
  asset: AssetMeta;
  txHash: string;
  receivingAddress: string;
  minConfirmations: number;
  env: Partial<CloudflareEnv>;
  fetchImpl?: typeof fetch;
};

const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

const EVM_RPC_ENV: Record<string, keyof CloudflareEnv> = {
  ethereum: 'EVM_RPC_ETHEREUM',
  polygon: 'EVM_RPC_POLYGON',
  arbitrum: 'EVM_RPC_ARBITRUM',
  bsc: 'EVM_RPC_BSC',
};

async function rpc<T>(f: typeof fetch, url: string, method: string, params: unknown[]): Promise<T> {
  const res = await f(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  if (!res.ok) throw new Error(`RPC ${method} HTTP ${res.status}`);
  const body = (await res.json()) as { result?: T; error?: { message: string } };
  if (body.error) throw new Error(`RPC ${method}: ${body.error.message}`);
  return body.result as T;
}

const lc = (s: string | null | undefined) => (s ?? '').toLowerCase();
const pad32 = (addr: string) => '0x' + lc(addr).replace(/^0x/, '').padStart(64, '0');

async function verifyEvm(i: VerifyInput, f: typeof fetch): Promise<VerifyOutcome> {
  const url = i.env[EVM_RPC_ENV[i.network.id]!] as string | undefined;
  if (!url) return { status: 'manual', note: 'No RPC configured; finance review required.' };
  type Tx = { to: string | null; value: string; blockNumber: string | null; chainId?: string };
  type Receipt = { status: string; blockNumber: string; to: string | null; logs: { address: string; topics: string[]; data: string }[] };
  const [tx, receipt, head] = await Promise.all([
    rpc<Tx | null>(f, url, 'eth_getTransactionByHash', [i.txHash]),
    rpc<Receipt | null>(f, url, 'eth_getTransactionReceipt', [i.txHash]),
    rpc<string>(f, url, 'eth_blockNumber', []),
  ]);
  if (!tx) return { status: 'pending', confirmations: 0, note: 'Transaction not found yet on this network.' };
  if (tx.chainId && i.network.chainId && Number(BigInt(tx.chainId)) !== i.network.chainId) {
    return { status: 'rejected', note: 'Transaction belongs to a different chain.' };
  }
  if (!receipt || !tx.blockNumber) return { status: 'pending', confirmations: 0, note: 'Awaiting inclusion in a block.' };
  if (receipt.status !== '0x1') return { status: 'rejected', note: 'Transaction reverted on-chain.' };

  if (i.asset.native) {
    if (lc(tx.to) !== lc(i.receivingAddress)) return { status: 'rejected', note: 'Recipient does not match Gaza Light address.' };
    if (BigInt(tx.value) === 0n) return { status: 'rejected', note: 'Zero-value transfer.' };
  } else {
    const paid = receipt.logs.some(
      (l) => lc(l.address) === lc(i.asset.contract) && l.topics[0] === TRANSFER_TOPIC && lc(l.topics[2]) === pad32(i.receivingAddress),
    );
    if (!paid) return { status: 'rejected', note: `No ${i.asset.symbol} transfer to Gaza Light found in this transaction.` };
  }
  const confirmations = Number(BigInt(head) - BigInt(receipt.blockNumber) + 1n);
  return confirmations >= i.minConfirmations
    ? { status: 'verified', confirmations, note: 'Verified on-chain.' }
    : { status: 'pending', confirmations, note: `Waiting for ${i.minConfirmations} confirmations.` };
}

async function verifyBitcoin(i: VerifyInput, f: typeof fetch): Promise<VerifyOutcome> {
  const base = (i.env.BITCOIN_API_URL || 'https://mempool.space/api').replace(/\/$/, '');
  const res = await f(`${base}/tx/${i.txHash}`);
  if (res.status === 404 || res.status === 400) return { status: 'pending', confirmations: 0, note: 'Transaction not found yet.' };
  if (!res.ok) throw new Error(`Bitcoin API HTTP ${res.status}`);
  const tx = (await res.json()) as { vout: { scriptpubkey_address?: string; value: number }[]; status: { confirmed: boolean; block_height?: number } };
  const paid = tx.vout.some((o) => o.scriptpubkey_address === i.receivingAddress && o.value > 0);
  if (!paid) return { status: 'rejected', note: 'No output pays the Gaza Light address.' };
  if (!tx.status.confirmed || !tx.status.block_height) return { status: 'pending', confirmations: 0, note: 'In mempool, unconfirmed.' };
  const tip = Number(await (await f(`${base}/blocks/tip/height`)).text());
  const confirmations = tip - tx.status.block_height + 1;
  return confirmations >= i.minConfirmations
    ? { status: 'verified', confirmations, note: 'Verified on-chain.' }
    : { status: 'pending', confirmations, note: `Waiting for ${i.minConfirmations} confirmations.` };
}

async function verifySolana(i: VerifyInput, f: typeof fetch): Promise<VerifyOutcome> {
  const url = i.env.SOLANA_RPC_URL;
  if (!url) return { status: 'manual', note: 'No Solana RPC configured; finance review required.' };
  type Tx = {
    meta: { err: unknown; postTokenBalances?: { owner?: string; mint: string; uiTokenAmount: { amount: string } }[]; preTokenBalances?: { owner?: string; mint: string; uiTokenAmount: { amount: string } }[]; preBalances: number[]; postBalances: number[] } | null;
    transaction: { message: { accountKeys: ({ pubkey: string } | string)[] } };
  } | null;
  const [tx, statuses] = await Promise.all([
    rpc<Tx>(f, url, 'getTransaction', [i.txHash, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0, commitment: 'confirmed' }]),
    rpc<{ value: ({ confirmationStatus: string; err: unknown } | null)[] }>(f, url, 'getSignatureStatuses', [[i.txHash], { searchTransactionHistory: true }]),
  ]);
  const st = statuses.value[0];
  if (!tx || !st) return { status: 'pending', confirmations: 0, note: 'Transaction not found yet.' };
  if (tx.meta?.err || st.err) return { status: 'rejected', note: 'Transaction failed on-chain.' };
  const keys = tx.transaction.message.accountKeys.map((k) => (typeof k === 'string' ? k : k.pubkey));
  let paid = false;
  if (i.asset.native) {
    const idx = keys.indexOf(i.receivingAddress);
    paid = idx >= 0 && (tx.meta?.postBalances[idx] ?? 0) > (tx.meta?.preBalances[idx] ?? 0);
  } else {
    const amt = (arr?: { owner?: string; mint: string; uiTokenAmount: { amount: string } }[]) =>
      (arr ?? []).filter((b) => b.owner === i.receivingAddress && b.mint === i.asset.contract).reduce((s, b) => s + BigInt(b.uiTokenAmount.amount), 0n);
    paid = amt(tx.meta?.postTokenBalances) > amt(tx.meta?.preTokenBalances);
  }
  if (!paid) return { status: 'rejected', note: 'No transfer to the Gaza Light address found.' };
  return st.confirmationStatus === 'finalized'
    ? { status: 'verified', confirmations: 1, note: 'Finalized on Solana.' }
    : { status: 'pending', confirmations: 0, note: `Status: ${st.confirmationStatus}.` };
}

export async function verifyOnChain(i: VerifyInput): Promise<VerifyOutcome> {
  const f = i.fetchImpl ?? fetch;
  try {
    switch (i.network.kind) {
      case 'evm':
        return await verifyEvm(i, f);
      case 'utxo':
        return await verifyBitcoin(i, f);
      case 'solana':
        return await verifySolana(i, f);
      default:
        return { status: 'manual', note: 'Automatic verification not available for this network; finance review required.' };
    }
  } catch (e) {
    return { status: 'manual', note: `Verifier error: ${(e as Error).message}` };
  }
}
