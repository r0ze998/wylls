// item 25-3 Privy spike — the page. Drives the REAL web/wallet.mjs (discovery, connect, signMessage/signTransaction)
// and web/frontier/fsession.mjs (the message-signature key derivation) against the provider (mock without an app id),
// then the device-session-key flow of owner decision Q2 a. `?auto=1` runs every step (the Playwright evidence run).
import * as wallet from '../../../permutation-server/web/wallet.mjs';
import * as fsession from '../../../permutation-server/web/frontier/fsession.mjs';
import { verify } from '../../../permutation-server/web/session.mjs';
import { equal } from '../../../permutation-server/web/sdk/bytes.mjs';
import { encode as toBase58 } from '../../../permutation-server/web/sdk/base58.mjs';
import { messageOf, parseTransaction, wireTransaction } from '../../../permutation-server/web/sdk/solana-tx.mjs';
import { loadProvider } from './provider.mjs';
import * as deviceKey from './device-key.mjs';
import { PLACEHOLDER_PROGRAM, actionMessage, joinMessage } from './txshape.mjs';

const CHAIN = 'solana:devnet';
const $ = id => document.getElementById(id);
const prompts = { connect: 0, signMessage: 0, signTransaction: 0 };
const total = () => prompts.connect + prompts.signMessage + prompts.signTransaction;
const log = (...a) => { $('log').textContent += a.map(x => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ') + '\n'; };
function check(name, ok, detail = '') {
  const li = document.createElement('li');
  li.dataset.ok = String(!!ok); li.dataset.check = name;
  li.textContent = `${name}${detail ? ` — ${detail}` : ''}`;
  $('checks').append(li);
  return !!ok;
}
const showPrompts = () => { $('prompts').textContent = `wallet prompts: ${total()} (connect ${prompts.connect}, signMessage ${prompts.signMessage}, signTransaction ${prompts.signTransaction})`; };

let provider = null; let device = null; let operator = null;
const scope = () => ({ cluster: 'devnet', programId: PLACEHOLDER_PROGRAM, worldId: 'spike', wallet: wallet.connected()?.address });

function renderWallets() {
  $('wallets').replaceChildren(...wallet.list(CHAIN).map(e => { const li = document.createElement('li'); li.textContent = `${e.name}: ${e.why ?? 'usable on ' + CHAIN}`; li.dataset.usable = String(!e.why); return li; }));
}

/** A memory-only stand-in for the operator relay's fee-payer key (Q1 b; item 25-1 builds the real one). */
async function operatorKey() {
  const k = await crypto.subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify']);
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey));
  return { publicKey: toBase58(raw), sign: async b => new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, k.privateKey, b)) };
}
/** The relay's half: check the other signatures, then add the payer's. */
async function relayCosign(wire) {
  const t = parseTransaction(wire);
  for (let i = 1; i < t.signers.length; i++) if (!(await verify(t.signers[i], t.message, t.signatures[i]))) throw new Error(`signer ${i} did not sign`);
  const sigs = t.signatures.slice(); sigs[0] = await operator.sign(t.message);
  return wireTransaction(t.message, sigs);
}
async function allSigned(wire) {
  const t = parseTransaction(wire);
  for (let i = 0; i < t.signers.length; i++) if (!(await verify(t.signers[i], t.message, t.signatures[i]))) return false;
  return true;
}

const steps = {
  async login() {
    provider = await loadProvider(window.__spikeConfig, { onPrompt: k => { prompts[k]++; showPrompts(); } });
    await provider.login();
    renderWallets();
    const e = wallet.list(CHAIN).find(x => !x.dev);
    check('web/wallet.mjs discovers the embedded wallet (Wallet Standard events)', !!e, e?.name);
    check(`wallet.mjs unsupported() accepts it on ${CHAIN}`, e && !e.why, e?.why ?? 'no reason to refuse');
    $('b-connect').disabled = false;
  },
  async connect() {
    const e = wallet.list(CHAIN).find(x => !x.dev);
    const c = await wallet.connect(e, { chain: CHAIN });
    check('wallet.connect returns a handle', !!c?.address, c?.address);
    $('b-key').disabled = false;
  },
  async key() {
    device = await deviceKey.getOrCreate(scope());
    check('device key is non-extractable Ed25519 in IndexedDB', device.extractable === false, `${device.publicKey} (${device.created ? 'new' : 'kept'})`);
    const again = await deviceKey.getOrCreate(scope());
    check('the same device key comes back from IndexedDB', again.publicKey === device.publicKey);
    $('b-join').disabled = false;
  },
  async join() {
    operator ??= await operatorKey();
    const before = total();
    const w = wallet.connected();
    const expiry = Math.floor(Date.now() / 1000) + 30 * 86400;
    const message = joinMessage({ payer: operator.publicKey, wallet: w.address, session: device.publicKeyBytes, expiry });
    const t0 = parseTransaction(wireTransaction(message));
    check('join shape: signers [operator payer, wallet]', t0.signers[0] === operator.publicKey && t0.signers[1] === w.address, t0.signers.join(', '));
    const signed = await w.signTransaction(wireTransaction(message));
    check('the wallet returned the message unchanged (fchainio sameMessage rule)', equal(messageOf(signed), message));
    const t1 = parseTransaction(signed);
    check('the wallet signature is Ed25519 over the legacy message bytes', await verify(w.address, message, t1.signatures[1]));
    check('the payer slot is left empty for the relay', t1.signatures[0].every(b => b === 0));
    const done = await relayCosign(signed);
    check('after the relay co-signs, every signature verifies', await allSigned(done));
    check('join cost exactly one wallet prompt', total() - before === 1, `${total() - before}`);
    $('b-play').disabled = false; $('b-msg').disabled = false;
  },
  async play() {
    const before = total();
    let ok = 0;
    for (const what of ['HARVEST', 'BUILD', 'TRAIN', 'MUSTER', 'MARCH']) {
      const message = actionMessage({ payer: operator.publicKey, actor: device.publicKey, what });
      const sigs = [null, await device.sign(message)];
      const wire = await relayCosign(wireTransaction(message, sigs));
      if (await allSigned(wire)) ok++;
    }
    check('5 in-game actions signed by the device key + relay payer', ok === 5, `${ok}/5`);
    check('in-game actions caused no wallet prompt', total() === before, `${total() - before}`);
  },
  async msg() {
    const w = wallet.connected();
    const pin = { cluster: 'devnet', programId: PLACEHOLDER_PROGRAM, seasonId: 'spike' };
    const raw = await w.signMessage(new TextEncoder().encode('Wylls spike: raw signature check'));
    check('signMessage returns a raw 64-byte signature', raw.signature.length === 64, `${raw.signature.length} bytes`);
    check('signedMessage is the exact bytes asked (no prefix)', equal(raw.signedMessage, new TextEncoder().encode('Wylls spike: raw signature check')));
    const a = await fsession.derive({ wallet: w, ...pin });
    const b = await fsession.derive({ wallet: w, ...pin });
    check('fsession.derive accepts it (verify + same text)', !!a?.publicKey, a.publicKey);
    check('two signatures of the same text give the same derived key (deterministic Ed25519)', a.publicKey === b.publicKey);
  },
};

async function run(name) {
  try { await steps[name](); } catch (e) { check(`step ${name} threw`, false, `${e?.code ?? ''} ${e?.message ?? e}`); log(String(e?.stack ?? e)); }
}

async function main() {
  wallet.discover();
  wallet.onChange(renderWallets);
  window.__spikeConfig = await (await fetch('/spike-config.json')).json();
  $('mode').textContent = window.__spikeConfig.provider === 'privy'
    ? 'provider: Privy (app id set by the server environment)'
    : 'provider: MOCK — no app id, no network. Set WYLLS_PRIVY_APP_ID on the spike server for the real one.';
  for (const [id, name] of [['b-login', 'login'], ['b-connect', 'connect'], ['b-key', 'key'], ['b-join', 'join'], ['b-play', 'play'], ['b-msg', 'msg']]) $(id).addEventListener('click', () => run(name));
  renderWallets(); showPrompts();
  if (new URLSearchParams(location.search).get('auto') === '1') {
    for (const n of ['login', 'connect', 'key', 'join', 'play', 'msg']) await run(n);
    document.body.dataset.done = 'true';
  }
}
main();
