# CipherBrief

![CipherBrief — diplomatic dispatch atelier](docs-ref/featured-1280x720.png)

A confidential disclosure sometimes needs three readers who should not share a key. CipherBrief encrypts one dispatch, wraps its content key separately for every named QoreChain recipient, and lets each reader verify who signed it before opening it. Neither the document nor the attachment goes to a server.

**Build Before Q-Day · Encrypted Apps · `qorechain-diana` · Apache-2.0**

## Try it in 90 seconds

Use Node 24.12 or newer with npm. From the repository root:

```sh
npm ci
npm run build
npm start
```

Open **http://127.0.0.1:4188**. No wallet or tokens are needed for the session demonstration; public testnet reads require internet. Stop the server with Ctrl+C.

1. **Seal dossier.** The preloaded treasury-disclosure scenario starts with a real, freshly signed three-slot envelope. Edit the message, select Security Lead, General Counsel and/or External Auditor, optionally attach up to 512 KiB, and **Seal & sign dispatch**. Expand the receipt for the signature digest and wrapped-key hints. Export the ciphertext as `.qseal.json`.
2. **Decrypt & probes.** Open as a named recipient. Switch to External Intruder: no plaintext is returned. Run each negative control; the traces come from actual cryptographic or authorization checks, not a prerecorded terminal.
3. **Key registry.** Rotate a session recipient, reseal and open with the new key. Check the selected public address against Diana, or connect QoreX read-only. A missing wallet or network is reported explicitly. The UI does not ask the wallet to sign a transaction.

**Two different registries:** demo personas are enrolled in an in-memory directory, **not pre-funded testnet accounts**. Their keys disappear on reload. To deliver to real registered recipients, open **Key registry → Enroll a Diana-registered recipient**. Import a public `.card.json`, or choose **Use published Diana recipients** after running the funded team flow. CipherBrief compares both public keys to live chain state at enrollment **and again at seal time**. It refuses mismatches and outages; it does not substitute session keys.

## Produce a real Diana proof

`docs-ref/testnet-proofs.json` is an append-only list of verified CipherBrief receipts. An empty list means **no project transaction has been proven**. The read-only tests verify other public transactions but never copy them into this file.

Use a **disposable testnet-only** BIP-39 mnemonic. Never use a wallet that has held real assets. Put it in a local `.env` as `DIANA_TEST_MNEMONIC`, never in source or a command line. Keep custody locally. The CLI itself never writes a mnemonic, private key or seed.

```sh
# One registered recipient; bootstrap the sender and anchor to itself.
npm run testnet:anchor

# Judge demonstration: sponsor + three different registered recipient addresses.
npm run testnet:anchor -- --team

# No mnemonic? A fresh in-memory wallet waits up to 15 minutes for test tokens.
npm run testnet:anchor -- --team --wait
```

For `--wait`, **keep that terminal running** and fund the precise address it prints at the [Diana faucet](https://dashboard.qorechain.io/faucet). An unfunded ordinary invocation exits without broadcasting. A fresh unsaved wallet is lost on exit; use your own disposable mnemonic if you need to reopen the resulting bundle later.

The team flag derives role accounts at indices 1, 2 and 3. The sponsor (index 0) tops each one up to **1 test QOR** for registration fees; this is opt-in and fixed to Diana. The script registers ML-DSA-87 via `ensurePqcRegistered`, registers ML-KEM-1024 with `MsgRegisterKEMKey`, and refuses to overwrite unrelated keys. It checks the on-chain keys, seals, and opens the dispatch as **every** recipient. Its final hybrid-signed self-transfer of **1 uqor** carries `cipherbrief:v1:sha256:<envelope digest>`. Only the fingerprint appears in the memo.

To count a receipt, REST must return code 0, the expected hash and memo, a positive committed height, `PQCHybridSignature`, and `pqc_hybrid_verify.status=verified`. QoreSign must independently verify the ML-DSA-87 layer against the current signing key. The script checks the signer address before writing the receipt, ciphertext and public cards to `docs-ref/`. On an interrupted run, inspect any printed committed hash before retrying; a new seal has a new fingerprint. Select **Testnet** in the [explorer](https://explore.qore.network) when opening deep links.

### Reopen on a separate machine

Copy the encrypted bundle and **public sender card** to the intended recipient. For the funded team demo, use the original disposable test mnemonic on a trusted machine and choose the appropriate role index (1 = Security Lead, 2 = General Counsel, 3 = External Auditor). This demonstration derives three accounts from a single seed for reproducibility; independent organizations should generate and retain separate seeds.

```sh
npm run dossier:open -- <bundle.qseal.json> <sender.card.json> 1
```

This command verifies the public bindings online, then prints the decrypted structured brief **to the local terminal only**. For a browser-session sender, export its public card from **Envelope anatomy → Inspect signature & wrapped key slots**. Verify its displayed signing-key fingerprint over a separate trusted channel, then append `--sender-pin=<64-hex-SHA256>` to the command. That explicitly replaces the sender’s on-chain trust check; it does **not** bypass the signature or the recipient’s live registration check. Do not take the fingerprint from the same untrusted delivery as the bundle.

## Protocol and security boundaries

| Stage | What is authenticated |
| --- | --- |
| Issue | Official QoreSeal recipient card: the native account signature and ML-DSA-87 bind the Diana address, ML-KEM key hash and X25519 key. An additional ML-DSA endorsement covers the revision, predecessor and key ID. |
| Seal | QoreSeal hybrid mode combines ML-KEM-1024 and X25519. One encrypted payload, one 1,568-byte KEM ciphertext and 48-byte wrapped content key per recipient. The roster is authenticated as additional data. |
| Sign | A domain-separated ML-DSA-87 signature covers SHA-256 hashes of the complete binary envelope and its addressed manifest. The detached signature is 4,627 bytes. The payload fingerprint in the UI hashes **ciphertext**, not guessable plaintext. |
| Open | Require a known sender and valid signature, locate the addressed slot, verify the recipient’s signed card, then use QoreSeal decapsulation and authenticated decryption. The body is rendered as text, never executed as HTML. |
| Rotate | Only a signed direct successor is accepted. Retired key IDs cannot receive new dispatches. A compromised old secret does not open future ciphertext. Rotation cannot revoke plaintext already read or erase old ciphertext. |

| Negative control | Actual rejection |
| --- | --- |
| Change the final payload byte | `TAMPER_DETECTED`: outer signature fails. A separate automated test bypasses that outer check and proves the AEAD also rejects the mutation. |
| Open as an unaddressed persona | `RECIPIENT_NOT_AUTHORIZED`: absent from the verified manifest. |
| Substitute a different valid KEM public key | `KEY_CARD_SIGNATURE_INVALID` before encryption. |
| Use the old secret on a post-rotation envelope | `KEY_ROTATED_UNREADABLE` from a failed real QoreSeal `open`, after the new key opens the same envelope. The probe forks the directory without changing the original. |

**Limits:** routing addresses, recipient count and ciphertext sizes are public. No forward secrecy is claimed for retained recipient keys. Browser demo roles are intentionally under one operator’s control; the role switcher is not a production isolation boundary. Use a trusted client/OS. The session rotate button is local; it does not silently publish or revoke keys on chain. A node outage is not evidence of missing registration. No independent security audit is claimed.

## Implementation and attribution

- [`@qorechain/sdk` 0.14.0](https://docs.qorechain.io/sdk/overview/) — native Diana client, deterministic canonical PQ identity, registration, fee simulation and hybrid-signed transactions.
- [`@qorechain/pqc` 0.2.3](https://docs.qorechain.io/developer-tools/overview/) — real FIPS 204 ML-DSA-87 signatures for dossier and lifecycle records.
- [`@qorechain/qoreseal` 0.1.0](https://docs.qorechain.io/developer-tools/qoreseal/) — FIPS 203 ML-KEM-1024 hybrid envelopes, key derivation, binary parsing, recipient-card issuance and verification.
- [`@qorechain/qoresign` 0.2.0](https://docs.qorechain.io/qoresign/overview/) — address derivation, native key binding, registration lookup and independent committed-transaction inspection. QoreSeal also carries its own version-pinned compatible QoreSign dependency.

`src/crypto/cipherbrief.ts` is shared between browser and CLI. `src/chain/testnet.ts` pins REST to `https://api-testnet.qore.host` and RPC to `https://rpc-testnet.qore.host`. Diana EVM RPC is `https://evm-testnet.qore.host` (9800); the anchor uses the **native Cosmos lane**, not EVM. `server/index.ts` binds loopback only, accepts public GET reads and serves `web/dist`. No secret-bearing HTTP route, external fonts, analytics, storage or CDN is needed.

## Validation

```sh
npm test                 # real crypto, lifecycle, offline hybrid wire checks and mandatory LIVE Diana reads
npm run build            # strict TypeScript + local production client
npm audit --omit=dev     # includes a scoped patched ws override for viem
npx -y impeccable@4.13.0 detect web/src
npm run preview:capture  # while npm start runs; set CHROME_PATH / PREVIEW_DIR on other machines
```

The live tests intentionally fail if the public testnet is unreachable; there is no mock fallback. The browser check covers three viewports, attachments, downloads, all probes, rotation, missing wallet, unavailable telemetry, browser errors and outgoing requests. See [desktop](docs-ref/ui-desktop-1440.png), [probes](docs-ref/ui-probes-1440.png) and [mobile](docs-ref/ui-mobile-390.png). CipherBrief project code and original procedural artwork are licensed under [Apache-2.0](LICENSE).
