import { beforeAll, describe, expect, test } from 'vitest';
import { mldsa87 } from '@qorechain/pqc';
import { open, parseEnvelope, recipientCardSignBytes } from '@qorechain/qoreseal';
import { verifyMessage, parseAddress } from '@qorechain/qoresign';
import {
  CHAIN,
  LIMIT,
  Directory,
  identity,
  checkCard,
  sealDossier,
  decryptDossier,
  flipCiphertextByte,
  forgedKeyCard,
  unauthorizedDecrypt,
  postRotationOldKey,
  verifyBundle,
  rotate,
  fromBase64Url,
  toBase64Url,
  anatomy,
  type Identity,
  type Bundle,
  type Card,
} from '../src/crypto/cipherbrief.ts';

const body = {
  title: 'Embargoed board minutes',
  classification: 'Board only',
  body: '**迁移** at 03:00. Do not circulate.',
  attachment: {
    name: 'record.bin',
    mime: 'application/octet-stream',
    data: toBase64Url(Uint8Array.of(0, 255, 10, 1)),
  },
};
let sender: Identity,
  lead: Identity,
  counsel: Identity,
  outsider: Identity,
  directory: Directory,
  bundle: Bundle;
beforeAll(() => {
  [sender, lead, counsel, outsider] = Array.from({ length: 4 }, () => identity());
  directory = new Directory();
  for (const item of [sender, lead, counsel, outsider]) directory.register(item.card);
  bundle = sealDossier(sender, [lead.card, counsel.card], body, directory);
});
function fails(run: () => unknown, code: string) {
  expect(run).toThrowError(expect.objectContaining({ code }));
}
const changed = (str: string) => {
  const bytes = fromBase64Url(str);
  bytes[0] ^= 1;
  return toBase64Url(bytes);
};
describe('Identity and registry', () => {
  test('valid native bech32 identity with 20 bytes', () =>
    expect(parseAddress(lead.card.address).bytes).toHaveLength(20));
  test('distinct classical addresses and PQ/KEM identities', () => {
    for (const field of ['address', 'pq', 'keyId'] as const)
      expect(lead.card[field]).not.toBe(counsel.card[field]);
  });
  test('uses level-five keys', () => {
    expect(lead.pq.publicKey).toHaveLength(2592);
    expect(lead.keys.mlkemPublicKey).toHaveLength(1568);
  });
  test('official ADR-36 and registered ML-DSA verify independently', () => {
    expect(() =>
      verifyMessage({
        chainId: CHAIN,
        signer: lead.card.address,
        data: recipientCardSignBytes(lead.card.binding),
        signature: lead.card.binding.signature,
        pqPublicKey: lead.pq.publicKey,
        requirePq: true,
      }),
    ).not.toThrow();
  });
  test('does not accept a different trusted PQ identity', () =>
    fails(() => checkCard(lead.card, outsider.card.pq), 'KEY_CARD_SIGNATURE_INVALID'));
  test.each(['chain', 'address', 'kem', 'dsa', 'classical', 'x25519', 'revision', 'parent', 'endorsement'])(
    'rejects changed %s in a public card',
    (part) => {
      const card = structuredClone(lead.card);
      if (part === 'chain') card.binding.chainId = 'qorechain-vladi';
      if (part === 'address') card.address = counsel.card.address;
      if (part === 'kem') card.kem = counsel.card.kem;
      if (part === 'dsa') card.binding.signature.pq!.signature = counsel.card.binding.signature.pq!.signature;
      if (part === 'classical')
        card.binding.signature.classical.signature = counsel.card.binding.signature.classical.signature;
      if (part === 'x25519') card.binding.x25519PublicKey = counsel.card.binding.x25519PublicKey;
      if (part === 'revision') card.epoch++;
      if (part === 'parent') card.previous = counsel.card.keyId;
      if (part === 'endorsement') card.endorsement = changed(card.endorsement);
      fails(() => checkCard(card), 'KEY_CARD_SIGNATURE_INVALID');
    },
  );
  test('directory does not expose mutable trust pins', () => {
    directory.current(lead.card.address)!.pq = '';
    expect(directory.current(lead.card.address)!.pq).toBe(lead.card.pq);
  });
  test('unregistered self-signed recipient is not silently accepted', () => {
    const empty = new Directory();
    empty.register(sender.card);
    fails(() => sealDossier(sender, [lead.card], body, empty), 'KEY_NOT_REGISTERED');
  });
});
describe('Dispatch protocol', () => {
  test.each([0, 1])('opens for addressed recipient %i', (index) => {
    expect(decryptDossier(bundle, [lead, counsel][index], directory)).toEqual(body);
  });
  test('arbitrary binary and UTF-8 survive JSON transport', () =>
    expect(decryptDossier(JSON.parse(JSON.stringify(bundle)), lead, directory)).toEqual(body));
  test('official parser finds the two ML-KEM ciphertexts and wraps', () => {
    const entries = parseEnvelope(fromBase64Url(bundle.envelope)).entries;
    expect(entries.map((entry) => [entry.mlkemCiphertext.length, entry.wrappedKey.length])).toEqual([
      [1568, 48],
      [1568, 48],
    ]);
  });
  test('only encrypted content and public routing metadata leave the client', () => {
    const wire = JSON.stringify(bundle);
    for (const secret of [
      body.title,
      body.body,
      body.attachment.name,
      'secretKey',
      'mnemonic',
      toBase64Url(lead.keys.seed),
    ])
      expect(wire).not.toContain(secret);
  });
  test('independent seals produce different commitments', () =>
    expect(anatomy(sealDossier(sender, [lead.card, counsel.card], body, directory)).digest).not.toBe(
      anatomy(bundle).digest,
    ));
  test('signed empty attachment is supported', () => {
    const empty = { ...body, attachment: { ...body.attachment, data: '' } };
    expect(decryptDossier(sealDossier(sender, [lead.card], empty, directory), lead, directory)).toEqual(
      empty,
    );
  });
  test('optional attachment is not required', () => {
    const text = { title: 'T', body: 'B', classification: 'C' };
    expect(decryptDossier(sealDossier(sender, [lead.card], text, directory), lead, directory)).toEqual(text);
  });
  test('rejects oversized attachment', () =>
    fails(
      () =>
        sealDossier(
          sender,
          [lead.card],
          { ...body, attachment: { ...body.attachment, data: 'A'.repeat(LIMIT * 2) } },
          directory,
        ),
      'ATTACHMENT_INVALID',
    ));
  test('rejects blank title', () =>
    fails(() => sealDossier(sender, [lead.card], { ...body, title: ' ' }, directory), 'DOSSIER_INVALID'));
  test.each(['empty', 'duplicate'])('rejects %s recipient list', (mode) =>
    fails(
      () => sealDossier(sender, mode === 'empty' ? [] : [lead.card, lead.card], body, directory),
      'RECIPIENT_LIST_INVALID',
    ),
  );
  test('unknown senders cannot bootstrap trust from a dossier', () =>
    fails(() => verifyBundle(bundle, new Directory()), 'SENDER_UNKNOWN'));
  test.each(['signature', 'address', 'keyId', 'epoch', 'sender', 'chain', 'version', 'order'])(
    'authenticates %s',
    (part) => {
      const copy = structuredClone(bundle);
      if (part === 'signature') copy.signature = changed(copy.signature);
      if (part === 'address') copy.recipients[0].address = outsider.card.address;
      if (part === 'keyId') copy.recipients[0].keyId = counsel.card.keyId;
      if (part === 'epoch') copy.recipients[0].epoch++;
      if (part === 'sender') copy.sender = counsel.card.address;
      if (part === 'chain') copy.chainId = 'other';
      if (part === 'version') Object.assign(copy, { format: 'other' });
      if (part === 'order') copy.recipients.reverse();
      fails(() => decryptDossier(copy, lead, directory), 'TAMPER_DETECTED');
    },
  );
  test('signature is exactly 4627 bytes, digest is over ciphertext', () => {
    expect(anatomy(bundle).signatureBytes).toBe(4627);
    expect(anatomy(bundle).payload).toMatch(/^[a-f0-9]{64}$/);
    expect(mldsa87.verify(outsider.pq.publicKey, new Uint8Array(), fromBase64Url(bundle.signature))).toBe(
      false,
    );
  });
});
describe('Negative controls and rotation', () => {
  test('flipCiphertextByte changes exactly one byte and is rejected', () => {
    const bad = flipCiphertextByte(bundle),
      original = fromBase64Url(bundle.envelope);
    expect(fromBase64Url(bad.envelope).filter((byte, index) => byte !== original[index])).toHaveLength(1);
    fails(() => decryptDossier(bad, lead, directory), 'TAMPER_DETECTED');
  });
  test('official AEAD also rejects a flipped payload without the outer signature check', () => {
    const aad = new TextEncoder().encode(
      JSON.stringify([
        'cipherbrief/dossier/v1',
        CHAIN,
        bundle.sender,
        bundle.recipients.map((slot) => [slot.address, slot.keyId, slot.epoch]),
      ]),
    );
    const args = { chainId: CHAIN, purpose: 'cipherbrief/dossier/v1', keys: lead.keys, aad };
    expect(open({ ...args, envelope: fromBase64Url(bundle.envelope) }).length).toBeGreaterThan(0);
    expect(() => open({ ...args, envelope: fromBase64Url(flipCiphertextByte(bundle).envelope) })).toThrow();
  });
  test('unauthorizedDecrypt refuses unaddressed enrolled identity', () =>
    fails(() => unauthorizedDecrypt(bundle, outsider, directory), 'RECIPIENT_NOT_AUTHORIZED'));
  test('forgedKeyCard rejected before QoreSeal can seal', () =>
    fails(
      () => sealDossier(sender, [forgedKeyCard(lead.card, outsider.card)], body, directory),
      'KEY_CARD_SIGNATURE_INVALID',
    ));
  test('postRotationOldKey fails after a successful new-key open', () =>
    fails(() => postRotationOldKey(sender, lead, body, directory), 'KEY_ROTATED_UNREADABLE'));
  test('signed revision points to former key and retains address/DSA', () => {
    const next = rotate(lead, directory.fork());
    expect(next.card).toMatchObject({
      address: lead.card.address,
      pq: lead.card.pq,
      epoch: 2,
      previous: lead.card.keyId,
    });
    expect(next.card.keyId).not.toBe(lead.card.keyId);
  });
  test('stale cards cannot be targets or roll the directory back', () => {
    const fork = directory.fork();
    rotate(lead, fork);
    fails(() => sealDossier(sender, [lead.card], body, fork), 'KEY_REVOKED');
    fails(() => fork.register(lead.card), 'KEY_REVISION_INVALID');
  });
  test('valid third revision opens; old ciphertext still opens with archived original keys', () => {
    const fork = directory.fork(),
      next = rotate(rotate(lead, fork), fork);
    expect(next.card.epoch).toBe(3);
    expect(decryptDossier(bundle, lead, fork)).toEqual(body);
    expect(decryptDossier(sealDossier(sender, [next.card], body, fork), next, fork)).toEqual(body);
  });
  test('old secrets cannot open new envelope even when supplied with new public identifiers', () => {
    const fork = directory.fork(),
      next = rotate(lead, fork),
      fresh = sealDossier(sender, [next.card], body, fork);
    const impostor = {
      ...next,
      keys: {
        ...next.keys,
        mlkemSecretKey: lead.keys.mlkemSecretKey,
        x25519SecretKey: lead.keys.x25519SecretKey,
      },
    };
    fails(() => decryptDossier(fresh, impostor, fork), 'TAMPER_DETECTED');
  });
  test('a future epoch or missing lineage cannot bootstrap an empty directory', () => {
    const next = rotate(lead, directory.fork());
    fails(() => new Directory().register(next.card), 'KEY_REVISION_INVALID');
  });
});
