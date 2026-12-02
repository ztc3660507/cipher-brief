import './style.css';
import {
  identity,
  Directory,
  rotate,
  sealDossier,
  decryptDossier,
  verifyBundle,
  flipCiphertextByte,
  forgedKeyCard,
  unauthorizedDecrypt,
  postRotationOldKey,
  anatomy,
  fingerprint,
  CHAIN,
  LIMIT,
  toBase64Url,
  fromBase64Url,
  Rejection,
  type Identity,
  type Card,
  type Dossier,
  type Bundle,
} from '../../src/crypto/cipherbrief.ts';
import { plate } from './engraving.ts';

const markUrl = new URL('./mark.svg?no-inline', import.meta.url).href;
document.querySelector<HTMLLinkElement>('link[rel="icon"]')!.href = markUrl;
document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content = '#090B10';

const escape = (value: unknown) =>
  String(value).replace(
    /[&<>"']/g,
    (chr) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[chr]!,
  );
const byId = <ElementType extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as ElementType;
const directory = new Directory();
type Persona = { name: string; card: Card; person?: Identity; source: 'session' | 'diana' };
const roster: Persona[] = [];
const sender = identity();
directory.register(sender.card);
for (const name of ['Security Lead', 'General Counsel', 'External Auditor', 'External Intruder']) {
  const person = identity();
  directory.register(person.card);
  roster.push({ name, person, card: person.card, source: 'session' });
}
let brief: Dossier = {
  title: 'Q-Day Zero-Day Disclosure & Treasury Migration Dossier',
  classification: 'Restricted',
  body: 'Hold the disclosure until counsel clears the release window.\nMove treasury signing to the post-quantum account before the auditor countersigns.',
};
const selected = new Set([0, 1, 2]);
let bundle = sealDossier(
  sender,
  roster.slice(0, 3).map((item) => item.card),
  brief,
  directory,
);
let active = 0,
  view = 0,
  opened: Dossier | undefined,
  changed = false,
  busy = false;
let registryIndex = 0,
  accountText = '',
  walletText = '',
  txText = '',
  chainText = 'Reading Diana…',
  chainHeight = '',
  proofs: { hash: string; height: string }[] | undefined;
let trace: { code: string; detail: string; index: number } | undefined;
const notes = new Map<number, { text: string; error: boolean }>();
const navNames = ['Seal dossier', 'Decrypt & probes', 'Key registry'];
const routes = ['#seal', '#probes', '#registry'];
const routeView = () => Math.max(0, routes.indexOf(location.hash));
view = routeView();
window.addEventListener('hashchange', () => {
  view = routeView();
  render();
});
const headings = [
  ['Seal a ', 'dossier.'],
  ['Open the ', 'dispatch.'],
  ['The key ', 'registry.'],
];
const blurbs = [
  'Compose a confidential dispatch for named recipients.',
  'Read as a recipient. Test what happens with the wrong key.',
  'Inspect signed key cards and compare them with Diana.',
];
const probeNames = ['Flip one byte', 'Unauthorized recipient', 'Forged key card', 'Old key after rotation'];
const codes = [
  'TAMPER_DETECTED',
  'RECIPIENT_NOT_AUTHORIZED',
  'KEY_CARD_SIGNATURE_INVALID',
  'KEY_ROTATED_UNREADABLE',
];
const icons: Record<string, string> = {
  seal: '<rect x="5" y="10" width="14" height="11" rx="1"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v3"/>',
  down: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  pin: '<path d="m9 14 7-7a3 3 0 0 1 4 4L10 21a5 5 0 0 1-7-7L14 3"/>',
};
const icon = (name: string) =>
  `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
const lattice =
  '<svg viewBox="0 0 80 48" fill="none" stroke="currentColor" stroke-width=".85" aria-hidden="true"><path d="m4 24 18-17 18 17-18 17z m18 0L40 7l18 17-18 17z m18 0L58 7l18 17-18 17z M4 24h72M22 7h36m-36 34h36M13 16h54m-54 16h54M22 7v34m18-34v34M58 7v34"/></svg>';
const title = (_number: string, text: string, stamp = '') =>
  `<div class="sectitle"><h2>${text}</h2>${stamp ? `<span class="stamp">${stamp}</span>` : ''}</div>`;
const metric = (label: string, value: string) => `<div><dt>${label}</dt><dd>${value}</dd></div>`;
const action = (id: string, text: string, style = 'secondary') =>
  `<button type="button" id="${id}" class="${style}">${text}</button>`;
function download(name: string, data: BlobPart, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const cut = (str: string) => `${str.slice(0, 10)}…${str.slice(-7)}`;
const choices = () =>
  roster
    .map((item, index) =>
      index === 3
        ? ''
        : `<label class="pick"><input name="recipient" type="checkbox" value="${index}" ${selected.has(index) ? 'checked' : ''}>${escape(item.name)}</label>`,
    )
    .join('');
function compose() {
  const detail = anatomy(bundle);
  return `<section class="paper">${title('01', 'Dispatch contents')}<div class="twocol"><div class="field"><label for="title">Dossier title</label><input id="title" maxlength="500" value="${escape(brief.title)}"></div><div class="field"><label for="classification">Classification</label><select id="classification">${['Restricted', 'Confidential', 'Internal'].map((value) => `<option ${brief.classification === value ? 'selected' : ''}>${value}</option>`).join('')}</select></div></div><div class="field"><label for="body">Message</label><textarea id="body" maxlength="100000" rows="3">${escape(brief.body)}</textarea></div><fieldset><legend>Recipients</legend><div class="picks">${choices()}</div></fieldset><div class="attach">${icon('pin')}<label for="file">${brief.attachment ? 'Replace attachment' : 'Attach a file'}</label><input id="file" class="sr" type="file"><span id="attachment">${escape(brief.attachment?.name ?? '512 KiB maximum')}</span>${brief.attachment ? action('remove', 'Remove', 'textbtn') : ''}</div><div class="actions">${action('seal', `${icon('seal')} Seal & sign dispatch`, 'primary')}<span class="micro">ML-KEM-1024 + ML-DSA-87</span></div><p class="fine sealpanel">Session keys live in this tab. Reloading discards them.</p></section>
  <aside class="instrument">${title('02', 'Envelope anatomy', 'Signed')}<div class="sigil"><div><span class="micro">QORESEAL / HYBRID</span><strong>${detail.slots.length} recipient ${detail.slots.length === 1 ? 'slot' : 'slots'}</strong></div>${lattice}</div><dl class="metrics">${metric('ML-KEM ciphertext / slot', `${detail.slots[0].kemBytes.toLocaleString('en-US')} B`)}${metric('ML-DSA-87 signature', `${detail.signatureBytes.toLocaleString('en-US')} B`)}${metric('Sealed envelope', `${detail.bytes.toLocaleString('en-US')} B`)}</dl><div class="hashbox"><span class="micro">Payload fingerprint / SHA-256</span><strong class="hash">${detail.payload}</strong></div><details class="details"><summary>Inspect signature & wrapped key slots</summary><p class="hash micro">Signature SHA-256: ${detail.signature}</p><ul>${detail.slots.map((slot, index) => `<li>Slot ${index + 1} · ${slot.wrapBytes} B wrap · ${slot.hint}</li>`).join('')}</ul><p class="hash micro">Sender signing key / SHA-256: ${fingerprint(sender.pq.publicKey)}</p>${action('sendercard', 'Export public sender card', 'textbtn')}<p class="fine">FIPS 203 ML-KEM-1024 · FIPS 204 ML-DSA-87</p></details>${action('export', `${icon('down')} Export .qseal.json`)}<span id="dirty" class="fine">${changed ? ' Last seal; draft has changes.' : ''}</span></aside>`;
}
function decryptView() {
  return `<section class="paper">${title('01', 'Recipient desk')}<div class="field"><label for="persona">Open as</label><select id="persona">${roster.map((item, index) => (item.person ? `<option value="${index}" ${active === index ? 'selected' : ''}>${escape(item.name)}</option>` : '')).join('')}</select></div><div class="actions">${action('decrypt', `${icon('seal')} Decrypt client-side`, 'primary')}<span class="micro">Verify before opening</span></div>${opened ? `<article class="opened"><span class="stamp">Signature verified</span><h3>${escape(opened.title)}</h3><p class="micro">${escape(opened.classification)}</p><p class="bodytext">${escape(opened.body)}</p>${opened.attachment ? action('savefile', `Download ${escape(opened.attachment.name)}`, 'textbtn') : ''}</article>` : '<p class="fine sealpanel">The message stays sealed until this recipient’s key opens it.</p>'}<details class="details"><summary>Import a signed .qseal.json</summary><label class="fine" for="import">Use a sender already trusted in this directory.</label><input class="inlinefile" id="import" type="file" accept=".json"></details></section><aside class="instrument">${title('02', 'Security probes')}<p class="fine">Each probe works on a copy. Your dispatch stays intact.</p>${probeNames.map((name, index) => `<button class="probe" data-probe="${index}" aria-pressed="${trace?.index === index}"><span class="num">0${index + 1}</span>${name}${icon('arrow')}</button>`).join('')}${trace ? `<div class="trace" role="status"><code>${escape(trace.code)}</code><p class="fine">${escape(trace.detail)}</p></div>` : ''}</aside>`;
}
function registryView() {
  const item = roster[registryIndex];
  return `<section class="paper">${title('01', 'Recipient key cards')}<div>${roster.map((entry, index) => `<button class="registry" data-card="${index}" aria-pressed="${registryIndex === index}"><strong>${escape(entry.name)} <span class="tag">${entry.source === 'diana' ? 'Diana' : 'Session'} / v${entry.card.epoch}</span></strong><small>${escape(entry.card.address)}</small></button>`).join('')}</div><p class="idline">ML-KEM-1024 / SHA-256<br>${escape(item.card.keyId)}</p><div class="actions">${item.person ? action('rotate', 'Rotate ML-KEM-1024 key') : ''}${action('exportcard', 'Export card', 'textbtn')}</div><details class="details"><summary>Enroll a Diana-registered recipient</summary><p class="fine">Choose a public CipherBrief key card. Both registered public keys must match Diana now and at seal time.</p>${action('usechain', 'Use published Diana recipients', 'textbtn')}<br><label for="importcard" class="sr">Diana recipient card</label><input id="importcard" type="file" accept=".json" class="inlinefile"></details></section><aside class="instrument">${title('02', 'Diana observatory')}<div class="sigil"><div><span class="micro">FINALIZED BLOCK</span><strong>${chainHeight ? Number(chainHeight).toLocaleString('en-US') : '—'}</strong></div>${lattice}</div><dl class="metrics">${metric('Cosmos chain ID', CHAIN)}${metric('EVM chain ID', '9800')}</dl><div class="actions">${action('chain', 'Refresh telemetry', 'textbtn')}<a class="fine" target="_blank" rel="noopener" href="https://explore.qore.network${chainHeight ? `/block/${encodeURIComponent(chainHeight)}` : ''}">Explorer ↗</a></div><p class="fine">${escape(chainText)} · Explorer: select Testnet.</p><h3 class="subhead">Account binding</h3>${action('account', 'Check selected address')}${accountText ? `<p class="idline">${escape(accountText)}</p>` : ''}<div class="actions">${action('wallet', 'Connect QoreX', 'textbtn')}</div><p class="fine wrap">${escape(walletText)}</p><h3 class="subhead">Anchor receipts</h3>${proofs === undefined ? '<p class="fine">Receipts not loaded.</p>' : proofs.length ? proofs.map((proof) => `<p><a href="https://explore.qore.network/tx/${encodeURIComponent(proof.hash)}" rel="noopener" target="_blank">${escape(cut(proof.hash))}</a> · ${escape(proof.height)}</p>`).join('') : '<p class="fine">No verified CipherBrief anchor has been published.</p>'}<details class="details"><summary>Verify a committed transaction</summary><label for="txhash">Diana transaction hash</label><input id="txhash" maxlength="64">${action('verifytx', 'Check hybrid receipt', 'textbtn')}<p class="fine">${escape(txText)}</p></details></aside>`;
}
function render(focus?: string) {
  const app = byId('app'),
    note = notes.get(view);
  app.innerHTML = `<a href="#workspace" class="skip">Skip to workbench</a><header class="top"><div class="shell topin"><div class="brand"><img src="${markUrl}" alt="">CipherBrief</div><nav aria-label="Workbench">${navNames.map((name, index) => `<button class="navitem" id="nav${index}" data-nav="${index}" ${view === index ? 'aria-current="page"' : ''}><span>0${index + 1}</span>${name}</button>`).join('')}</nav><div class="network"><i class="light ${chainHeight ? 'live' : ''}"></i>${CHAIN}</div></div></header><main><section class="hero"><div class="shell heroin"><div class="hero-copy"><h1>${headings[view][0]}<em>${headings[view][1]}</em></h1><p>${blurbs[view]}</p></div>${plate()}</div></section><div class="shell work" id="workspace" tabindex="-1"><div class="columns">${[compose, decryptView, registryView][view]()}</div><p id="notice" class="notice ${note?.error ? 'error' : ''}" role="status">${escape(note?.text ?? '')}</p></div></main><footer class="shell foot"><span class="folio">CIPHERBRIEF &nbsp;/&nbsp; LOCAL WORKBENCH</span><span class="folio">QORECHAIN DIANA &nbsp;·&nbsp; ${String(view + 1).padStart(2, '0')} / 03</span></footer>`;
  app.setAttribute('aria-busy', 'false');
  if (focus) byId(focus)?.focus({ preventScroll: true });
}
function report(text: string, error = false) {
  notes.set(view, { text, error });
  const notice = byId('notice');
  if (notice) {
    notice.textContent = text;
    notice.classList.toggle('error', error);
  }
}
async function api(path: string) {
  const res = await fetch('/api/' + path, { signal: AbortSignal.timeout(18000) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? 'Diana read unavailable');
  return data;
}
async function chain() {
  try {
    const data = await api('chain');
    chainHeight = data.height;
    chainText = 'Diana REST and RPC verified';
  } catch {
    chainText = 'Live telemetry unavailable';
    chainHeight = '';
  }
  if (view === 2) render();
  else document.querySelector('.light')?.classList.toggle('live', !!chainHeight);
}
async function requireChain(card: Card) {
  const state = await api('account/' + encodeURIComponent(card.address));
  if (
    !state.pqRegistered ||
    !state.kemRegistered ||
    state.address !== card.address ||
    state.pq !== card.pq ||
    state.kem !== card.kem
  )
    throw new Error('CHAIN_BINDING_MISMATCH: both live registered keys must match the card');
}
function enrollDiana(name: string, card: Card) {
  directory.register(card);
  let index = roster.findIndex((item) => item.card.address === card.address);
  if (index < 0) {
    index = roster.length;
    roster.push({ name, card, source: 'diana' });
  } else {
    roster[index].card = card;
    roster[index].source = 'diana';
  }
  return index;
}
type Native = {
  enable: (chain: string) => Promise<void>;
  getKey: (chain: string) => Promise<{ bech32Address: string }>;
};
type Evm = { request: (data: { method: string }) => Promise<string[] | string> };
let evm: Evm | undefined;
window.addEventListener('eip6963:announceProvider', (event) => {
  const info = (event as CustomEvent).detail;
  if (info?.info?.rdns === 'network.qore.qorex') evm = info.provider;
});
window.dispatchEvent(new Event('eip6963:requestProvider'));
async function wallet() {
  const provider = (window as Window & { qorex?: { native?: Native; evm?: Evm } }).qorex;
  if (provider?.native) {
    await provider.native.enable(CHAIN);
    const key = await provider.native.getKey(CHAIN);
    walletText = `QoreX connected · ${key.bech32Address}`;
  } else if (evm ?? provider?.evm) {
    const wallet = (evm ?? provider?.evm)!;
    const chain = await wallet.request({ method: 'eth_chainId' });
    if (Number(chain) !== 9800) throw new Error('Switch QoreX to Diana (EVM 9800) first');
    const accounts = await wallet.request({ method: 'eth_requestAccounts' });
    if (!Array.isArray(accounts) || !accounts[0]) throw new Error('QoreX returned no account');
    walletText = `QoreX EVM · ${accounts[0]} (read-only connection)`;
  } else
    walletText =
      'QoreX not detected. Install the extension or open in QoreX; the local workbench remains available.';
}
function dirty() {
  changed = true;
  const mark = byId('dirty');
  if (mark) mark.textContent = ' Last seal; draft has changes.';
}
document.addEventListener('input', (event) => {
  const field = event.target as HTMLInputElement;
  if (field.id === 'title' || field.id === 'body' || field.id === 'classification') {
    brief = { ...brief, [field.id]: field.value };
    dirty();
  }
});
document.addEventListener('change', async (event) => {
  const input = event.target as HTMLInputElement;
  try {
    if (input.name === 'recipient') {
      const index = Number(input.value);
      if (input.checked) selected.add(index);
      else selected.delete(index);
      dirty();
    }
    if (input.id === 'persona') {
      active = Number(input.value);
      opened = undefined;
      notes.delete(1);
      render('persona');
    }
    const file = input.files?.[0];
    if (!file) return;
    if (input.id === 'file') {
      if (file.size > LIMIT) throw new Error('Attachment exceeds 512 KiB');
      brief.attachment = {
        name: file.name,
        mime: file.type || 'application/octet-stream',
        data: toBase64Url(new Uint8Array(await file.arrayBuffer())),
      };
      dirty();
      render();
    }
    if (input.id === 'import') {
      if (file.size > 6000000) throw new Error('Bundle too large');
      const candidate = JSON.parse(await file.text());
      verifyBundle(candidate, directory);
      bundle = candidate;
      opened = undefined;
      trace = undefined;
      render();
      report('Envelope imported and sender verified.');
    }
    if (input.id === 'importcard') {
      if (file.size > 60000) throw new Error('Public card too large');
      const card: Card = JSON.parse(await file.text());
      await requireChain(card);
      registryIndex = enrollDiana(`Diana ${cut(card.address)}`, card);
      render();
      report('Both registered keys verified against Diana.');
    }
  } catch (err) {
    report((err as Error).message, true);
    input.value = '';
  }
});
document.addEventListener('click', async (event) => {
  const button = (event.target as HTMLElement).closest('button');
  if (!button || busy) return;
  const id = button.id;
  busy = true;
  try {
    if (button.dataset.nav !== undefined) {
      view = Number(button.dataset.nav);
      if (location.hash !== routes[view]) history.pushState(null, '', routes[view]);
      render('nav' + view);
      return;
    }
    if (button.dataset.card !== undefined) {
      registryIndex = Number(button.dataset.card);
      accountText = '';
      render();
      return;
    }
    if (button.dataset.probe !== undefined) {
      const index = Number(button.dataset.probe);
      const addressed = roster.find(
        (item) => item.person && bundle.recipients.some((slot) => slot.address === item.card.address),
      );
      const probeUser = addressed?.person ?? roster[0].person!;
      try {
        if (index === 0) decryptDossier(flipCiphertextByte(bundle), probeUser, directory);
        if (index === 1) unauthorizedDecrypt(bundle, roster[3].person!, directory);
        if (index === 2)
          sealDossier(sender, [forgedKeyCard(probeUser.card, roster[3].card)], brief, directory);
        if (index === 3)
          postRotationOldKey(
            sender,
            probeUser,
            { title: 'Control', classification: 'Test', body: 'Rotation control' },
            directory,
          );
        throw new Error('Probe unexpectedly succeeded');
      } catch (err) {
        if (!(err instanceof Rejection) || err.code !== codes[index]) throw err;
        trace = { code: err.code, detail: err.message, index };
      }
      render();
      return;
    }
    if (id === 'seal') {
      button.disabled = true;
      const members = [...selected].map((index) => roster[index]);
      await Promise.all(
        members.filter((item) => item.source === 'diana').map((item) => requireChain(item.card)),
      );
      bundle = sealDossier(
        sender,
        members.map((item) => item.card),
        brief,
        directory,
      );
      changed = false;
      opened = undefined;
      trace = undefined;
      render('seal');
      report('Dispatch sealed. Recipient slots and signature are ready.');
    }
    if (id === 'export')
      download(
        `cipherbrief-${anatomy(bundle).digest.slice(0, 12)}.qseal.json`,
        JSON.stringify(bundle, null, 2),
      );
    if (id === 'remove') {
      delete brief.attachment;
      dirty();
      render();
    }
    if (id === 'decrypt') {
      opened = undefined;
      try {
        opened = decryptDossier(bundle, roster[active].person!, directory);
      } finally {
        render('decrypt');
      }
      report('Sender signature and recipient key binding verified.');
    }
    if (id === 'savefile' && opened?.attachment)
      download(
        opened.attachment.name,
        Uint8Array.from(fromBase64Url(opened.attachment.data)).buffer,
        'application/octet-stream',
      );
    if (id === 'rotate') {
      const item = roster[registryIndex];
      if (!item.person || item.source !== 'session')
        throw new Error('Rotate testnet registrations with their owner, not the demo directory');
      item.person = rotate(item.person, directory);
      item.card = item.person.card;
      accountText = '';
      opened = undefined;
      dirty();
      render('rotate');
      report(`Epoch ${item.card.epoch} is active. The previous key cannot open future dispatches.`);
    }
    if (id === 'exportcard') {
      const card = roster[registryIndex].card;
      download(`${card.address}.card.json`, JSON.stringify(card, null, 2));
    }
    if (id === 'chain') await chain();
    if (id === 'sendercard') {
      download(`${sender.card.address}.card.json`, JSON.stringify(sender.card, null, 2));
      report('Public sender card exported. Share the signing-key fingerprint separately.');
    }
    if (id === 'usechain') {
      const entries: { name: string; card: Card }[] = await api('registered-cards');
      if (!entries.length)
        throw new Error(
          'No funded directory yet. Run the Diana anchor CLI or import a registered public card.',
        );
      await Promise.all(entries.map((entry) => requireChain(entry.card)));
      const indexes = entries.map((entry) => enrollDiana(`${entry.name} · Diana`, entry.card));
      selected.clear();
      indexes.forEach((index) => selected.add(index));
      view = 0;
      history.pushState(null, '', routes[0]);
      dirty();
      render();
      report('Diana keys verified and selected. Seal to create a new envelope.');
    }
    if (id === 'account') {
      const item = roster[registryIndex];
      const state = await api('account/' + item.card.address);
      accountText = `${state.balance} uqor · ML-DSA ${state.pqRegistered ? 'registered' : 'not registered'} · ML-KEM ${state.kemRegistered ? 'registered' : 'not registered'}`;
      render('account');
    }
    if (id === 'wallet') {
      await wallet();
      render('wallet');
    }
    if (id === 'verifytx') {
      const hash = byId<HTMLInputElement>('txhash').value.trim();
      if (!/^[a-f\d]{64}$/i.test(hash)) throw new Error('Enter a 64-character transaction hash');
      const receipt = await api('tx/' + hash);
      txText = `${receipt.pqc_hybrid_verify} at height ${receipt.height}`;
      report(txText);
    }
  } catch (err) {
    report(`${err instanceof Rejection ? err.code + ': ' : ''}${(err as Error).message}`, true);
  } finally {
    busy = false;
    button.disabled = false;
  }
});
render();
void chain();
void api('proofs')
  .then((records) => {
    proofs = records;
    if (view === 2) render();
  })
  .catch(() => {
    proofs = undefined;
  });
