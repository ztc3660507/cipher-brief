import { readFile } from 'node:fs/promises';
import {
  Directory,
  identity,
  decryptDossier,
  fingerprint,
  fromBase64Url,
} from '../src/crypto/cipherbrief.ts';
import { matchChain, accountStatus } from '../src/chain/testnet.ts';

async function main() {
  const [bundlePath, senderPath, index = '0'] = process.argv.slice(2);
  if (!bundlePath || !senderPath || !process.env.DIANA_TEST_MNEMONIC)
    throw new Error(
      'Usage: provide DIANA_TEST_MNEMONIC locally and run npm run dossier:open -- <bundle> <sender.card.json> [recipientIndex]',
    );
  const bundle = JSON.parse(await readFile(bundlePath, 'utf8')),
    sender = JSON.parse(await readFile(senderPath, 'utf8'));
  const explicitPin = process.argv
    .find((value) => value.startsWith('--sender-pin='))
    ?.slice('--sender-pin='.length);
  if (explicitPin !== undefined) {
    if (!/^[a-f0-9]{64}$/.test(explicitPin) || fingerprint(fromBase64Url(sender.pq)) !== explicitPin)
      throw new Error('Sender signing-key pin mismatch');
  } else matchChain(sender, await accountStatus(sender.address));
  const person = identity(process.env.DIANA_TEST_MNEMONIC.trim(), Number(index));
  matchChain(person.card, await accountStatus(person.card.address));
  const directory = new Directory();
  directory.register(sender);
  if (sender.address !== person.card.address) directory.register(person.card);
  const dossier = decryptDossier(bundle, person, directory);
  console.log(JSON.stringify(dossier, null, 2));
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
