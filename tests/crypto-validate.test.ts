import { describe, expect, it } from 'vitest';
import { detectAddressKind, isValidBitcoinAddress, isValidEvmAddress, isValidSolanaAddress, isValidTronAddress, parseUnits, TX_HASH_VALIDATORS, toChecksumAddress } from '@/server/services/crypto/validate';
import { NETWORKS } from '@/server/services/crypto/registry';

describe('address validation', () => {
  it('bitcoin: legacy, p2sh, segwit v0 and taproot', () => {
    expect(isValidBitcoinAddress('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa')).toBe(true);
    expect(isValidBitcoinAddress('3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy')).toBe(true);
    expect(isValidBitcoinAddress('bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq')).toBe(true);
    expect(isValidBitcoinAddress('bc1p5d7rjq7g6rdk2yhzks9smlaqtedr4dekq08ge8ztwac72sfr9rusxg3297')).toBe(true);
    expect(isValidBitcoinAddress('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNb')).toBe(false); // checksum
    expect(isValidBitcoinAddress('bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdp')).toBe(false);
  });
  it('evm: enforces EIP-55 on mixed case', () => {
    expect(isValidEvmAddress('0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed')).toBe(true);
    expect(isValidEvmAddress('0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed')).toBe(true);
    expect(isValidEvmAddress('0x5AAeb6053F3E94C9b9A09f33669435E7Ef1BeAed')).toBe(false);
    expect(toChecksumAddress('0xfb6916095ca1df60bb79ce92ce3ea74c37c5d359')).toBe('0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359');
  });
  it('solana and tron', () => {
    expect(isValidSolanaAddress('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v')).toBe(true);
    expect(isValidSolanaAddress('0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed')).toBe(false);
    expect(isValidTronAddress('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t')).toBe(true);
    expect(isValidTronAddress('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6u')).toBe(false);
  });
  it('detects the chain family to warn about network mismatches', () => {
    expect(detectAddressKind('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t')).toBe('tron');
    expect(detectAddressKind('0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed')).toBe('evm');
    expect(detectAddressKind('bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq')).toBe('utxo');
    expect(detectAddressKind('nonsense')).toBeNull();
  });
  it('registry token contracts are valid for their own network', async () => {
    const { ADDRESS_VALIDATORS } = await import('@/server/services/crypto/validate');
    for (const n of NETWORKS) for (const a of n.assets) if (a.contract) expect(ADDRESS_VALIDATORS[n.kind](a.contract), `${n.id}:${a.symbol}`).toBe(true);
  });
});

describe('tx hash formats', () => {
  const hex = 'a'.repeat(64);
  it('distinguishes networks', () => {
    expect(TX_HASH_VALIDATORS.utxo(hex)).toBe(true);
    expect(TX_HASH_VALIDATORS.evm(hex)).toBe(false);
    expect(TX_HASH_VALIDATORS.evm(`0x${hex}`)).toBe(true);
    expect(TX_HASH_VALIDATORS.solana(hex)).toBe(false);
    expect(TX_HASH_VALIDATORS.solana('5VERv8NMvzbJMEkV8xnrLkEaWRtSz9CosKDYjCJjBRnbJLgp8uirBgmQpjKhoR4tjF3ZpRzrFmBV6UjKdiSZkQUW')).toBe(true);
  });
});

describe('parseUnits', () => {
  it('converts decimals exactly', () => {
    expect(parseUnits('1.5', 18)).toBe(1500000000000000000n);
    expect(parseUnits('0.000001', 6)).toBe(1n);
    expect(() => parseUnits('0.0000001', 6)).toThrow();
  });
});
