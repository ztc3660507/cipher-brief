import { readFile, writeFile, rename } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  createClient,
  generateMnemonic,
  derivePqcCanonical,
  directSignerFromPrivateKey,
  ensurePqcRegistered,
  msg,
  type TxClient,
} from '@qorechain/sdk';
import {
  identity,
  Directory,
  sealDossier,
  anatomy,
  decryptDossier,
  CHAIN,
  type Identity,
} from '../src/crypto/cipherbrief.ts';
import { telemetry, REST, accountStatus, matchChain, verifyTransaction } from '../src/chain/testnet.ts';

async function register(person: Identity, tx: TxClient) {
  const address = person.card.address;
  const registration = await ensurePqcRegistered(tx, {
    pqcKeypair: tx.pqcKeypair!,
    ecdsaPubkey: person.classical.publicKey,
    chainId: CHAIN,
    rest: REST,
  });
  const status = await accountStatus(address);
  if (status.kemRegistered && status.kem !== person.card.kem)
    throw new Error('Refusing to overwrite a different registered KEM key');
  let kemTx: string | undefined;
  if (!status.kemRegistered)
    kemTx = (
      await tx.signAndBroadcast(
        [msg.pqc.registerKemKey({ sender: address, algorithmId: 2, publicKey: person.keys.mlkemPublicKey })],
        'auto',
      )
    ).transactionHash;
  matchChain(person.card, await accountStatus(address));
  return { address, registrationTx: registration.txHash, kemRegistrationTx: kemTx };
}
async function main() {
  const envFile = new URL('../.env', import.meta.url);
  let mnemonic = process.env.DIANA_TEST_MNEMONIC?.trim();
  if (!mnemonic) {
    mnemonic = generateMnemonic(256);
    await writeFile(envFile, `DIANA_TEST_MNEMONIC="${mnemonic}"\n`, 'utf8');
  }
  const person = identity(mnemonic),
    address = person.card.address;
  const client = createClient({ network: 'testnet' });
  if ((await telemetry()).chainId !== CHAIN || client.network.endpoints.rest !== REST)
    throw new Error('Refusing any network other than Diana');
  console.log(`Diana disposable address: ${address}`);
  let balance = '0';
  try {
    balance = (await accountStatus(address)).balance;
  } catch {}
  if (balance === '0' && process.argv.includes('--wait')) {
    console.log(
      'Fund this address with testnet QOR. Disposable key saved locally in gitignored .env; polling safely every 5s.',
    );
    const until = Date.now() + 900000;
    while (balance === '0' && Date.now() < until) {
      await sleep(5000);
      try {
        balance = (await accountStatus(address)).balance;
      } catch (err) {
        console.warn('Transient RPC poll warning (retrying):', err instanceof Error ? err.message : String(err));
      }
    }
  }
  if (balance === '0')
    throw new Error(
      'FUNDING_REQUIRED: no broadcast. Supply a funded disposable DIANA_TEST_MNEMONIC in .env, or rerun with -- --wait and fund the NEW address while it is running.',
    );
  const connect = async (owner: Identity) =>
    client.connectTx(await directSignerFromPrivateKey(owner.classical.privateKey, 'qor'), {
      pqcKeypair: derivePqcCanonical(owner.card.address, mnemonic),
    });
  const tx = await connect(person);
  try {
    const registration = await register(person, tx);
    const directory = new Directory();
    directory.register(person.card);
    const members = [],
      bindings = [];
    if (process.argv.includes('--team')) {
      for (const [offset, name] of ['Security Lead', 'General Counsel', 'External Auditor'].entries()) {
        const owner = identity(mnemonic, offset + 1),
          state = await accountStatus(owner.card.address);
        if (BigInt(state.balance) < 1000000n)
          await tx.bankSend(
            owner.card.address,
            [{ denom: 'uqor', amount: (1000000n - BigInt(state.balance)).toString() }],
            { memo: 'CipherBrief Diana registration fees' },
          );
        const memberTx = await connect(owner);
        try {
          bindings.push({ name, ...(await register(owner, memberTx)) });
        } finally {
          memberTx.disconnect();
        }
        directory.register(owner.card);
        members.push(owner);
      }
    } else {
      members.push(person);
      bindings.push({ name: 'Diana operator', ...registration });
    }
    for (const member of members) matchChain(member.card, await accountStatus(member.card.address));
    const bundle = sealDossier(
      person,
      members.map((member) => member.card),
      {
        title: 'Diana dispatch receipt',
        classification: 'Restricted',
        body: 'Validate the recipient before committing the sealed dispatch fingerprint.',
      },
      directory,
    );
    for (const member of members) decryptDossier(bundle, member, directory);
    const digest = anatomy(bundle).digest,
      memo = `cipherbrief:v1:sha256:${digest}`;
    const anchored = await tx.bankSend(address, [{ denom: 'uqor', amount: '1' }], { memo });
    console.log(`Committed ${anchored.transactionHash}; checking REST event and memo.`);
    let proof;
    for (let attempt = 0; attempt < 8; attempt++) {
      try {
        proof = await verifyTransaction(anchored.transactionHash, memo);
        break;
      } catch (error) {
        if (attempt === 7) throw error;
        await sleep(2000);
      }
    }
    if (!proof || proof.signer !== address) throw new Error('No verified receipt for this signer');
    const root = new URL('../docs-ref/', import.meta.url),
      ledger = new URL('testnet-proofs.json', root);
    const existing = JSON.parse(await readFile(ledger, 'utf8'));
    await writeFile(new URL(`${digest}.qseal.json`, root), JSON.stringify(bundle, null, 2));
    await writeFile(new URL(`${address}.card.json`, root), JSON.stringify(person.card, null, 2));
    for (const member of members)
      await writeFile(
        new URL(`${member.card.address}.card.json`, root),
        JSON.stringify(member.card, null, 2),
      );
    existing.push({ ...proof, ...registration, recipients: bindings, envelopeSha256: digest });
    const temporary = new URL('testnet-proofs.tmp', root);
    await writeFile(temporary, JSON.stringify(existing, null, 2) + '\n');
    await rename(temporary, ledger);
    console.log(`Verified ${proof.hash}; wrote public proof and encrypted bundle only.`);
  } finally {
    tx.disconnect();
  }
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
