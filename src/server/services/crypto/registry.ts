/**
 * Extensible multi-chain registry. Static, code-reviewed metadata lives here;
 * per-network operational settings (enabled flag, receiving address, required
 * confirmations) live in D1 (`crypto_networks`) and are managed by admins.
 *
 * To add a network: append an entry with an existing ChainKind (or add a new
 * kind + validators in validate.ts), then insert a disabled row via migration.
 *
 * Token contracts are limited to ISSUER-PUBLISHED addresses, re-verified on
 * 2026-12-02 against:
 *   - Circle (USDC):  https://developers.circle.com/stablecoins/usdc-contract-addresses
 *       Ethereum, Polygon PoS (native, not USDC.e), Arbitrum One (native), Solana — all match.
 *   - Tether (USDT):  https://tether.to/en/supported-protocols/
 *       Ethereum and Tron (TRC-20) — both match.
 * Removed: USDT on BNB Smart Chain (0x55d3…7955). Tether's page lists no BSC
 * USDT contract, so it is a bridged/pegged token, not an issuer contract.
 * Re-check these pages before enabling any network, and whenever adding an asset.
 */
import type { ChainKind } from './validate';

export type AssetMeta = { symbol: string; decimals: number; contract?: string; native: boolean };

export type NetworkMeta = {
  id: string;
  name: { en: string; ar: string };
  kind: ChainKind;
  /** EVM chain id (decimal) for wallet_switchEthereumChain. */
  chainId?: number;
  assets: AssetMeta[];
  explorer: { tx: string; address: string };
  /** Browser wallet connection available (EIP-1193 injected providers). */
  walletConnect: boolean;
  /** Plain-language warning shown next to the address. */
  warning: { en: string; ar: string };
};

const evmWarning = (name: string, nameAr: string) => ({
  en: `Send only on ${name}. This address format is shared by other EVM chains — funds sent on the wrong network may be lost permanently.`,
  ar: `أرسل عبر شبكة ${nameAr} فقط. هذا الشكل من العناوين تشترك فيه شبكات EVM أخرى، وقد تضيع الأموال المرسلة عبر شبكة خاطئة نهائيًا.`,
});

export const NETWORKS: readonly NetworkMeta[] = [
  {
    id: 'bitcoin',
    name: { en: 'Bitcoin', ar: 'بيتكوين' },
    kind: 'utxo',
    assets: [{ symbol: 'BTC', decimals: 8, native: true }],
    explorer: { tx: 'https://mempool.space/tx/{hash}', address: 'https://mempool.space/address/{address}' },
    walletConnect: false,
    warning: { en: 'Send only BTC on the Bitcoin network.', ar: 'أرسل BTC عبر شبكة بيتكوين فقط.' },
  },
  {
    id: 'ethereum',
    name: { en: 'Ethereum', ar: 'إيثريوم' },
    kind: 'evm',
    chainId: 1,
    assets: [
      { symbol: 'ETH', decimals: 18, native: true },
      { symbol: 'USDC', decimals: 6, contract: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', native: false },
      { symbol: 'USDT', decimals: 6, contract: '0xdAC17F958D2ee523a2206206994597C13D831ec7', native: false },
    ],
    explorer: { tx: 'https://etherscan.io/tx/{hash}', address: 'https://etherscan.io/address/{address}' },
    walletConnect: true,
    warning: evmWarning('Ethereum mainnet', 'إيثريوم الرئيسية'),
  },
  {
    id: 'solana',
    name: { en: 'Solana', ar: 'سولانا' },
    kind: 'solana',
    assets: [
      { symbol: 'SOL', decimals: 9, native: true },
      { symbol: 'USDC', decimals: 6, contract: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', native: false },
    ],
    explorer: { tx: 'https://solscan.io/tx/{hash}', address: 'https://solscan.io/account/{address}' },
    walletConnect: false,
    warning: { en: 'Send only SOL or SPL tokens on Solana.', ar: 'أرسل SOL أو رموز SPL عبر شبكة سولانا فقط.' },
  },
  {
    id: 'polygon',
    name: { en: 'Polygon PoS', ar: 'بوليغون' },
    kind: 'evm',
    chainId: 137,
    assets: [
      { symbol: 'POL', decimals: 18, native: true },
      { symbol: 'USDC', decimals: 6, contract: '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359', native: false },
    ],
    explorer: { tx: 'https://polygonscan.com/tx/{hash}', address: 'https://polygonscan.com/address/{address}' },
    walletConnect: true,
    warning: evmWarning('Polygon PoS', 'بوليغون'),
  },
  {
    id: 'arbitrum',
    name: { en: 'Arbitrum One', ar: 'أربيتروم ون' },
    kind: 'evm',
    chainId: 42161,
    assets: [
      { symbol: 'ETH', decimals: 18, native: true },
      { symbol: 'USDC', decimals: 6, contract: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831', native: false },
    ],
    explorer: { tx: 'https://arbiscan.io/tx/{hash}', address: 'https://arbiscan.io/address/{address}' },
    walletConnect: true,
    warning: evmWarning('Arbitrum One', 'أربيتروم ون'),
  },
  {
    id: 'bsc',
    name: { en: 'BNB Smart Chain', ar: 'سلسلة BNB الذكية' },
    kind: 'evm',
    chainId: 56,
    assets: [
      { symbol: 'BNB', decimals: 18, native: true },
    ],
    explorer: { tx: 'https://bscscan.com/tx/{hash}', address: 'https://bscscan.com/address/{address}' },
    walletConnect: true,
    warning: evmWarning('BNB Smart Chain (BEP-20)', 'BNB الذكية (BEP-20)'),
  },
  {
    id: 'tron',
    name: { en: 'Tron', ar: 'ترون' },
    kind: 'tron',
    assets: [
      { symbol: 'TRX', decimals: 6, native: true },
      { symbol: 'USDT', decimals: 6, contract: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t', native: false },
    ],
    explorer: { tx: 'https://tronscan.org/#/transaction/{hash}', address: 'https://tronscan.org/#/address/{address}' },
    walletConnect: false,
    warning: { en: 'Send only TRX or TRC-20 tokens on Tron.', ar: 'أرسل TRX أو رموز TRC-20 عبر شبكة ترون فقط.' },
  },
];

export function getNetwork(id: string): NetworkMeta | undefined {
  return NETWORKS.find((n) => n.id === id);
}

export function explorerTxUrl(n: NetworkMeta, hash: string) {
  return n.explorer.tx.replace('{hash}', encodeURIComponent(hash));
}
export function explorerAddressUrl(n: NetworkMeta, address: string) {
  return n.explorer.address.replace('{address}', encodeURIComponent(address));
}
