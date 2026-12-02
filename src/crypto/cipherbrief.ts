import { generateMnemonic, validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { mldsa87 } from '@qorechain/pqc';
import { deriveClassicalKey, addressFromPublicKey, deriveCanonicalPqKey } from '@qorechain/qoresign';
import {
  generateSealKeys,
  deriveSealKeys,
  signRecipientCard,
  verifyRecipientCard,
  seal,
  open,
  parseEnvelope,
  toBase64Url,
  fromBase64Url,
  toHex,
  MAX_RECIPIENTS,
  type RecipientCard,
  type SealKeyPair,
} from '@qorechain/qoreseal';

export const CHAIN = 'qorechain-diana';
const PURPOSE = 'cipherbrief/dossier/v1';
export const LIMIT = 512 * 1024;
const utf8 = new TextEncoder();
export const fingerprint = (bytes: Uint8Array) => toHex(sha256(bytes));
export { fromBase64Url, toBase64Url };
export type Card = {
  address: string;
  epoch: number;
  keyId: string;
  previous: string | null;
  kem: string;
  pq: string;
  binding: RecipientCard;
  endorsement: string;
};
export type Identity = {
  classical: ReturnType<typeof deriveClassicalKey>;
  pq: ReturnType<typeof deriveCanonicalPqKey>;
  keys: SealKeyPair;
  card: Card;
};
export type Dossier = {
  title: string;
  classification: string;
  body: string;
  attachment?: { name: string; mime: string; data: string };
};
type Slot = { address: string; keyId: string; epoch: number };
export type Bundle = {
  format: 'cipherbrief/1';
  chainId: string;
  sender: string;
  recipients: Slot[];
  envelope: string;
  signature: string;
};
export class Rejection extends Error {
  code: string;
  constructor(code: string, detail: string) {
    super(detail);
    this.code = code;
  }
}
function reject(code: string, detail: string): never {
  throw new Rejection(code, detail);
}
const frame = (domain: string, fields: unknown[]) => utf8.encode(JSON.stringify([domain, ...fields]));
const epochBytes = (card: Omit<Card, 'endorsement'>) =>
  frame('CipherBrief:card:1', [
    CHAIN,
    card.address,
    card.epoch,
    card.keyId,
    card.previous,
    card.pq,
    card.binding.mlkemKeySha3,
    card.binding.x25519PublicKey,
  ]);
function issue(
  classical: Identity['classical'],
  pq: Identity['pq'],
  keys: SealKeyPair,
  epoch: number,
  previous: string | null,
): Identity {
  const address = addressFromPublicKey(classical.publicKey, classical.type).bech32;
  const binding = signRecipientCard({ chainId: CHAIN, address, classicalKey: classical, pqKey: pq, keys });
  const fields = {
    address,
    epoch,
    previous,
    keyId: fingerprint(keys.mlkemPublicKey),
    kem: toBase64Url(keys.mlkemPublicKey),
    pq: toBase64Url(pq.publicKey),
    binding,
  };
  return {
    classical,
    pq,
    keys,
    card: {
      ...fields,
      endorsement: toBase64Url(mldsa87.sign(pq.secretKey, epochBytes(fields), { hedged: true })),
    },
  };
}
export function identity(mnemonic = generateMnemonic(wordlist, 256), index = 0): Identity {
  if (!validateMnemonic(mnemonic, wordlist)) throw new Error('Invalid BIP-39 mnemonic');
  if (!Number.isSafeInteger(index) || index < 0 || index >= 2147483648)
    throw new Error('Invalid account index');
  const classical = deriveClassicalKey({ mnemonic, type: 'secp256k1', index });
  const address = addressFromPublicKey(classical.publicKey, classical.type).bech32;
  return issue(
    classical,
    deriveCanonicalPqKey({ mnemonic, address }),
    deriveSealKeys({ mnemonic, index }),
    1,
    null,
  );
}
export function checkCard(card: Card, trustedPq = card.pq) {
  try {
    const pq = fromBase64Url(trustedPq),
      kem = fromBase64Url(card.kem);
    if (
      card.pq !== trustedPq ||
      !Number.isSafeInteger(card.epoch) ||
      card.epoch < 1 ||
      (card.epoch === 1 ? card.previous !== null : !/^[a-f0-9]{64}$/.test(card.previous ?? '')) ||
      fingerprint(kem) !== card.keyId ||
      !mldsa87.verify(pq, epochBytes(card), fromBase64Url(card.endorsement))
    )
      throw new Error('The signed key fingerprint or revision does not match');
    return verifyRecipientCard({
      card: card.binding,
      chainId: CHAIN,
      address: card.address,
      pqPublicKey: pq,
      mlkemPublicKey: kem,
    });
  } catch (err) {
    return reject('KEY_CARD_SIGNATURE_INVALID', err instanceof Error ? err.message : 'Invalid signed card');
  }
}
export class Directory {
  #current = new Map<string, Card>();
  #history = new Map<string, Card>();
  register(card: Card) {
    const prior = this.#current.get(card.address);
    checkCard(card, prior?.pq);
    if (
      prior &&
      prior.keyId === card.keyId &&
      prior.epoch === card.epoch &&
      prior.endorsement === card.endorsement
    )
      return;
    if (
      (!prior && card.epoch !== 1) ||
      (prior && (card.epoch !== prior.epoch + 1 || card.previous !== prior.keyId)) ||
      this.#history.has(card.keyId)
    )
      reject('KEY_REVISION_INVALID', 'Revision is not the next unused key in the signed lineage');
    this.#current.set(card.address, structuredClone(card));
    this.#history.set(card.keyId, structuredClone(card));
  }
  current(address: string) {
    const card = this.#current.get(address);
    return card && structuredClone(card);
  }
  historical(id: string) {
    const card = this.#history.get(id);
    return card && structuredClone(card);
  }
  fork() {
    const directory = new Directory();
    directory.#current = new Map(this.#current);
    directory.#history = new Map(this.#history);
    return directory;
  }
  active(card: Card) {
    const pinned = this.#current.get(card.address);
    if (!pinned) reject('KEY_NOT_REGISTERED', 'No trusted card is enrolled for this address');
    const recipient = checkCard(card, pinned.pq);
    if (pinned.keyId !== card.keyId || pinned.epoch !== card.epoch)
      reject('KEY_REVOKED', 'Retired keys cannot receive new dispatches');
    return recipient;
  }
}
export function rotate(person: Identity, directory: Directory) {
  directory.active(person.card);
  const next = issue(
    person.classical,
    person.pq,
    generateSealKeys(),
    person.card.epoch + 1,
    person.card.keyId,
  );
  directory.register(next.card);
  return next;
}
function payload(brief: Dossier) {
  if (
    typeof brief.title !== 'string' ||
    !brief.title.trim() ||
    brief.title.length > 500 ||
    typeof brief.body !== 'string' ||
    !brief.body.trim() ||
    brief.body.length > 100000 ||
    typeof brief.classification !== 'string' ||
    !brief.classification.trim() ||
    brief.classification.length > 120
  )
    reject('DOSSIER_INVALID', 'A title, body and classification within the field limits are required');
  const attachment = brief.attachment;
  if (
    attachment &&
    (typeof attachment.name !== 'string' ||
      !attachment.name ||
      attachment.name.length > 255 ||
      typeof attachment.mime !== 'string' ||
      attachment.mime.length > 150 ||
      typeof attachment.data !== 'string' ||
      attachment.data.length > Math.ceil((LIMIT * 4) / 3) ||
      !/^[\w-]*$/.test(attachment.data) ||
      fromBase64Url(attachment.data).length > LIMIT)
  )
    reject('ATTACHMENT_INVALID', 'Attachment must fit within 512 KiB');
  return utf8.encode(
    JSON.stringify({
      title: brief.title,
      classification: brief.classification,
      body: brief.body,
      ...(attachment && {
        attachment: { name: attachment.name, mime: attachment.mime, data: attachment.data },
      }),
    }),
  );
}
const header = (sender: string, slots: Slot[]) =>
  frame(PURPOSE, [CHAIN, sender, slots.map((slot) => [slot.address, slot.keyId, slot.epoch])]);
const signed = (sender: string, slots: Slot[], bytes: Uint8Array) =>
  frame('CipherBrief:signature:1', [fingerprint(header(sender, slots)), fingerprint(bytes)]);
export function sealDossier(sender: Identity, cards: Card[], brief: Dossier, directory: Directory): Bundle {
  directory.active(sender.card);
  if (
    !cards.length ||
    cards.length > MAX_RECIPIENTS ||
    new Set(cards.map((card) => card.address)).size !== cards.length
  )
    reject('RECIPIENT_LIST_INVALID', 'Use one current card per distinct recipient');
  const recipients = cards.map((card) => ({ address: card.address, keyId: card.keyId, epoch: card.epoch }));
  const address = sender.card.address;
  const binary = seal({
    chainId: CHAIN,
    purpose: PURPOSE,
    mode: 'hybrid',
    recipients: cards.map((card) => directory.active(card)),
    plaintext: payload(brief),
    aad: header(address, recipients),
  });
  return {
    format: 'cipherbrief/1',
    chainId: CHAIN,
    sender: address,
    recipients,
    envelope: toBase64Url(binary),
    signature: toBase64Url(
      mldsa87.sign(sender.pq.secretKey, signed(address, recipients, binary), { hedged: true }),
    ),
  };
}
export function verifyBundle(bundle: Bundle, directory: Directory) {
  const sender = directory.current(bundle.sender);
  if (!sender) reject('SENDER_UNKNOWN', 'No trusted signing identity for this sender');
  try {
    if (
      bundle.format !== 'cipherbrief/1' ||
      bundle.chainId !== CHAIN ||
      !Array.isArray(bundle.recipients) ||
      !bundle.recipients.length ||
      bundle.recipients.length > MAX_RECIPIENTS ||
      bundle.envelope.length > 4200000
    )
      throw new Error();
    const bytes = fromBase64Url(bundle.envelope);
    if (
      !mldsa87.verify(
        fromBase64Url(sender.pq),
        signed(bundle.sender, bundle.recipients, bytes),
        fromBase64Url(bundle.signature),
      )
    )
      throw new Error();
    if (parseEnvelope(bytes).entries.length !== bundle.recipients.length) throw new Error();
    return bytes;
  } catch {
    return reject('TAMPER_DETECTED', 'ML-DSA-87 verification of the envelope and its addressed slots failed');
  }
}
export function decryptDossier(bundle: Bundle, person: Identity, directory: Directory): Dossier {
  const bytes = verifyBundle(bundle, directory);
  const slot = bundle.recipients.find((entry) => entry.address === person.card.address);
  if (!slot) reject('RECIPIENT_NOT_AUTHORIZED', 'Verified manifest contains no slot for this address');
  const pinned = directory.historical(person.card.keyId);
  if (!pinned || pinned.address !== person.card.address)
    reject('KEY_NOT_REGISTERED', 'Recipient card not enrolled');
  checkCard(person.card, pinned.pq);
  let plain: Uint8Array;
  try {
    plain = open({
      chainId: CHAIN,
      purpose: PURPOSE,
      envelope: bytes,
      keys: person.keys,
      aad: header(bundle.sender, bundle.recipients),
    });
  } catch (err) {
    if (slot.epoch > person.card.epoch && slot.keyId !== person.card.keyId)
      reject(
        'KEY_ROTATED_UNREADABLE',
        `QoreSeal open refused epoch ${person.card.epoch}: ${(err as Error).message}`,
      );
    reject('TAMPER_DETECTED', (err as Error).message);
  }
  if (slot.keyId !== person.card.keyId || slot.epoch !== person.card.epoch)
    reject('TAMPER_DETECTED', 'Addressed key and signed card differ');
  return JSON.parse(new TextDecoder().decode(plain));
}
export function anatomy(bundle: Bundle) {
  const binary = fromBase64Url(bundle.envelope),
    parsed = parseEnvelope(binary),
    sig = fromBase64Url(bundle.signature);
  return {
    bytes: binary.length,
    digest: fingerprint(binary),
    payload: fingerprint(parsed.ciphertext),
    signature: fingerprint(sig),
    signatureBytes: sig.length,
    slots: parsed.entries.map((entry) => ({
      hint: toHex(entry.hint),
      kemBytes: entry.mlkemCiphertext.length,
      wrapBytes: entry.wrappedKey.length,
    })),
  };
}
export function flipCiphertextByte(bundle: Bundle): Bundle {
  const bytes = fromBase64Url(bundle.envelope);
  bytes[bytes.length - 1] ^= 1;
  return { ...bundle, envelope: toBase64Url(bytes) };
}
export const unauthorizedDecrypt = decryptDossier;
export function forgedKeyCard(card: Card, replacement: Card): Card {
  return { ...card, kem: replacement.kem, keyId: replacement.keyId };
}
export function postRotationOldKey(sender: Identity, old: Identity, brief: Dossier, directory: Directory) {
  const isolated = directory.fork();
  const next = rotate(old, isolated);
  const bundle = sealDossier(sender, [next.card], brief, isolated);
  decryptDossier(bundle, next, isolated);
  return decryptDossier(bundle, old, isolated);
}
