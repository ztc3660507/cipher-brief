import { parseAddress } from '@qorechain/qoresign';
import { fetchPqKeyStatus, inspectTransaction } from '@qorechain/qoresign/network';
import { fetchKemKey } from '@qorechain/qoreseal/network';
import { CHAIN, checkCard, toBase64Url, type Card } from '../crypto/cipherbrief.ts';

export const REST = 'https://api-testnet.qore.host',
  RPC = 'https://rpc-testnet.qore.host',
  EXPLORER = 'https://explore.qore.network',
  EVM_RPC = 'https://evm-testnet.qore.host';
const timed: typeof fetch = (url, opts) => fetch(url, { ...opts, signal: AbortSignal.timeout(12000) });
async function json(url: string) {
  const res = await timed(url);
  if (!res.ok) throw new Error(`Diana HTTP ${res.status}`);
  return res.json();
}
export function addressOf(input: string) {
  const addr = parseAddress(input).bech32;
  if (addr !== input) throw new Error('Expected a canonical qor1 address');
  return addr;
}
export async function telemetry() {
  const [rpc, rest] = await Promise.all([
    json(RPC + '/status'),
    json(REST + '/cosmos/base/tendermint/v1beta1/blocks/latest'),
  ]);
  const header = rest.block?.header,
    info = rpc.result;
  if (
    header?.chain_id !== CHAIN ||
    info?.node_info?.network !== CHAIN ||
    info.sync_info.catching_up ||
    !/^[1-9]\d*$/.test(header.height)
  )
    throw new Error('Diana chain ID, final height or RPC sync check failed');
  return {
    chainId: CHAIN,
    height: String(header.height),
    time: header.time as string,
    rpcHeight: String(info.sync_info.latest_block_height),
    explorer: EXPLORER + '/block/' + header.height,
    evmChainId: 9800,
  };
}
export async function accountStatus(input: string) {
  const address = addressOf(input),
    opts = { address, rest: REST, fetch: timed };
  const [balance, pq, kem] = await Promise.all([
    json(`${REST}/cosmos/bank/v1beta1/balances/${address}/by_denom?denom=uqor`),
    fetchPqKeyStatus(opts),
    fetchKemKey(opts),
  ]);
  return {
    address,
    balance: String(balance.balance?.amount ?? '0'),
    denom: 'uqor',
    pqRegistered: pq.registered,
    kemRegistered: kem.registered,
    pq: pq.publicKey && toBase64Url(pq.publicKey),
    kem: kem.publicKey && toBase64Url(kem.publicKey),
  };
}
export function matchChain(card: Card, account: Awaited<ReturnType<typeof accountStatus>>) {
  if (
    account.address !== card.address ||
    !account.pqRegistered ||
    !account.kemRegistered ||
    account.pq !== card.pq ||
    account.kem !== card.kem
  )
    throw new Error('CHAIN_BINDING_MISMATCH: current on-chain keys must match this card');
  return checkCard(card, account.pq);
}
type ChainReceipt = {
  tx: {
    body: {
      memo: string;
      extension_options?: { '@type': string }[];
      non_critical_extension_options?: { '@type': string }[];
    };
  };
  tx_response: {
    code: number;
    txhash: string;
    height: string;
    events: { type: string; attributes: { key: string; value: string }[] }[];
  };
};
export function readProof(receipt: ChainReceipt, expectedHash: string, expectedMemo?: string) {
  const { tx, tx_response: response } = receipt;
  const extension = [
    ...(tx.body.extension_options ?? []),
    ...(tx.body.non_critical_extension_options ?? []),
  ].some((item) => item['@type'] === '/qorechain.pqc.v1.PQCHybridSignature');
  const verified = response.events.some(
    (event) =>
      event.type === 'pqc_hybrid_verify' &&
      event.attributes.some((attr) => attr.key === 'status' && attr.value === 'verified'),
  );
  if (
    response.code !== 0 ||
    response.txhash.toUpperCase() !== expectedHash.toUpperCase() ||
    !/^[1-9]\d*$/.test(response.height) ||
    !extension ||
    !verified ||
    (expectedMemo !== undefined && tx.body.memo !== expectedMemo)
  )
    throw new Error('Committed hybrid signature, verified event, transaction ID or memo did not match');
  return {
    chainId: CHAIN,
    hash: response.txhash,
    height: response.height,
    memo: tx.body.memo,
    pqc_hybrid_verify: 'verified',
    explorer: `${EXPLORER}/tx/${response.txhash}`,
    rest: `${REST}/cosmos/tx/v1beta1/txs/${response.txhash}`,
  };
}
export async function verifyTransaction(hash: string, memo?: string) {
  if (!/^[a-f\d]{64}$/i.test(hash)) throw new Error('Expected a 32-byte transaction hash');
  const [raw, inspected] = await Promise.all([
    json(`${REST}/cosmos/tx/v1beta1/txs/${hash}`),
    inspectTransaction({ chainId: CHAIN, rest: REST, rpc: RPC, txhash: hash, fetch: timed }),
  ]);
  const proof = readProof(raw, hash, memo);
  if (
    !inspected?.pqLayer.present ||
    inspected.pqLayer.count !== 1 ||
    inspected.pqLayer.algorithmId !== 1 ||
    inspected.pqLayer.verified !== true
  )
    throw new Error(
      'QoreSign could not verify this signature against the currently registered ML-DSA-87 key',
    );
  return {
    ...proof,
    signer: inspected.signer?.address,
    signBytesVersion: inspected.pqLayer.signBytesVersion,
    localPqVerified: true,
  };
}
