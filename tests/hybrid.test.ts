import { expect, test } from 'vitest';
import {
  buildHybridTx,
  generateMnemonic,
  deriveNativeAccount,
  derivePqcCanonical,
  directSignerFromPrivateKey,
  msg,
  qorechainRegistry,
} from '@qorechain/sdk';
import { buildRegisterKemKeyMessage } from '@qorechain/qoreseal';
import { verifyHybridTx } from '@qorechain/qoresign';
import { identity, CHAIN } from '../src/crypto/cipherbrief.ts';
import { REST, verifyTransaction } from '../src/chain/testnet.ts';

test('the three recoverable role keys are distinct; sponsor matches the native SDK account', async () => {
  const phrase = generateMnemonic(256);
  const owners = [0, 1, 2, 3].map((index) => identity(phrase, index));
  expect(new Set(owners.map((owner) => owner.card.address)).size).toBe(4);
  expect(new Set(owners.map((owner) => owner.card.keyId)).size).toBe(4);
  expect(owners[0].card.address).toBe((await deriveNativeAccount(phrase)).address);
  expect(identity(phrase, 2).card.keyId).toBe(owners[2].card.keyId);
});
test('SDK and QoreSeal agree on exact KEM registration protobuf; native anchor signatures verify offline', async () => {
  const phrase = generateMnemonic(256),
    owner = identity(phrase),
    address = owner.card.address;
  const registration = msg.pqc.registerKemKey({
      sender: address,
      algorithmId: 2,
      publicKey: owner.keys.mlkemPublicKey,
    }),
    registry = qorechainRegistry();
  const official = buildRegisterKemKeyMessage({ sender: address, mlkemPublicKey: owner.keys.mlkemPublicKey });
  expect(registration.typeUrl).toBe(official.typeUrl);
  expect(registry.encode(registration)).toEqual(official.value);
  const pq = derivePqcCanonical(address, phrase);
  expect(pq.publicKey).toEqual(owner.pq.publicKey);
  const signer = await directSignerFromPrivateKey(owner.classical.privateKey, 'qor');
  const anchor = msg.bank.send({
    fromAddress: address,
    toAddress: address,
    amount: [{ denom: 'uqor', amount: '1' }],
  });
  for (const message of [registration, anchor]) {
    const tx = await buildHybridTx({
      registry,
      signer,
      pqcKeypair: pq,
      messages: [message],
      fee: { amount: [{ denom: 'uqor', amount: '1' }], gas: '400000' },
      memo: `cipherbrief:v1:sha256:${'ab'.repeat(32)}`,
      chainId: CHAIN,
      accountNumber: 7,
      sequence: 0,
      signBytesVersion: 'v2',
    });
    const args = {
      txBytes: tx.txRawBytes,
      chainId: CHAIN,
      accountNumber: 7,
      classicalPublicKey: owner.classical.publicKey,
      pqPublicKey: pq.publicKey,
    };
    expect(verifyHybridTx(args)).toMatchObject({
      valid: true,
      classical: true,
      pq: { valid: true, signBytesVersion: 'v2' },
    });
    expect(verifyHybridTx({ ...args, chainId: 'qorechain-vladi' }).valid).toBe(false);
  }
});
test('LIVE: independent readback of a public Diana hybrid transaction (not a CipherBrief anchor)', async () => {
  const query = new URLSearchParams({
    query: "pqc_hybrid_verify.status='verified'",
    order_by: 'ORDER_BY_DESC',
    limit: '1',
  });
  const result = await fetch(`${REST}/cosmos/tx/v1beta1/txs?${query}`, {
    signal: AbortSignal.timeout(12000),
  });
  expect(result.ok).toBe(true);
  const hash = (await result.json()).tx_responses[0].txhash;
  const proof = await verifyTransaction(hash);
  expect(proof).toMatchObject({ hash, chainId: CHAIN, pqc_hybrid_verify: 'verified', localPqVerified: true });
}, 45000);
