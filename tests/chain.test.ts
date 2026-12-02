import { expect, test } from 'vitest';
import { PQC_HYBRID_TYPE_URL } from '@qorechain/qoresign';
import { telemetry, accountStatus, addressOf, readProof, matchChain } from '../src/chain/testnet.ts';
import { identity, CHAIN } from '../src/crypto/cipherbrief.ts';
const hash = 'AB'.repeat(32),
  memo = 'cipherbrief:v1:sha256:' + '3e'.repeat(32);
const receipt = () => ({
  tx: { body: { memo, extension_options: [{ '@type': PQC_HYBRID_TYPE_URL }] } },
  tx_response: {
    code: 0,
    height: '152',
    txhash: hash,
    events: [{ type: 'pqc_hybrid_verify', attributes: [{ key: 'status', value: 'verified' }] }],
  },
});
test('receipt parser accepts a successful verified event, extension and exact memo', () =>
  expect(readProof(receipt(), hash, memo)).toMatchObject({
    pqc_hybrid_verify: 'verified',
    chainId: CHAIN,
    hash,
  }));
test.each(['event', 'extension', 'memo', 'hash', 'height', 'code', 'status'])(
  'receipt fails closed on wrong %s',
  (part) => {
    const data = receipt();
    if (part === 'event') data.tx_response.events = [];
    if (part === 'extension') data.tx.body.extension_options = [];
    if (part === 'memo') data.tx.body.memo = 'other';
    if (part === 'hash') data.tx_response.txhash = '00'.repeat(32);
    if (part === 'height') data.tx_response.height = '0';
    if (part === 'code') data.tx_response.code = 21;
    if (part === 'status') data.tx_response.events[0].attributes[0].value = 'pending';
    expect(() => readProof(data, hash, memo)).toThrow();
  },
);
test('address validation rejects paths', () => expect(() => addressOf('../status')).toThrow());
test('stored card alone cannot replace live PQ+KEM registration', () => {
  const { card } = identity(),
    status = {
      address: card.address,
      balance: '0',
      denom: 'uqor',
      pqRegistered: true,
      kemRegistered: true,
      pq: card.pq,
      kem: card.kem,
    };
  expect(matchChain(card, status).mlkemPublicKey.length).toBe(1568);
  for (const invalid of [
    { pqRegistered: false },
    { kemRegistered: false },
    { pq: '' },
    { kem: '' },
    { address: '' },
  ])
    expect(() => matchChain(card, { ...status, ...invalid })).toThrow();
});
test('LIVE: RPC and REST report a synced Diana finalized height', async () => {
  const result = await telemetry();
  expect(result.chainId).toBe('qorechain-diana');
  expect(BigInt(result.height)).toBeGreaterThan(0n);
  expect(BigInt(result.rpcHeight)).toBeGreaterThan(0n);
}, 30000);
test('LIVE: fresh disposable address has no on-chain keys or tokens', async () => {
  const status = await accountStatus(identity().card.address);
  expect(status).toMatchObject({ balance: '0', pqRegistered: false, kemRegistered: false });
}, 30000);
