// launch-lane3 (2026-12-26): WHAT A PLAYER SEES OF THE RECOVERY FILE (web/frontier/frecovery-ui.mjs): saving it and reading it back,
// coming back with it on another device, and which device moves the village. The form of the file is the real one (frecovery.mjs).
// KEY-FREE: the browser's store, the page and the world are stand-ins; a "key" is a counting pattern that belongs to nobody, and "it
// fits" means that it is the pattern of that village. The real store: web-frontier-recovery-key.test.mjs.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { addEnglish, setLang } from '../../permutation-server/web/lang.mjs';
import { html } from '../../permutation-server/web/util.mjs';
import { factionName, failureText } from '../../permutation-server/web/frontier/fi18n.mjs';
import EN from '../../permutation-server/web/lang/en-frontier-recovery.mjs';
import * as form from '../../permutation-server/web/frontier/frecovery.mjs';
import * as ui from '../../permutation-server/web/frontier/frecovery-ui.mjs';

const HERE = 'https://world.example', PROGRAM = 'Program'.repeat(6), SEASON = 'Season4'.repeat(6), DAY = 86_400_000;
let count = 0;
const address = what => `${what}${'ABCDEFGHJKLMNPQRSTUVWXYZ'[count % 24]}${'abcdefghijkmnopqrstuvwxyz'[count++ % 25]}`.padEnd(40, 'x');
const keyOf = a => Uint8Array.from({ length: 32 }, (_, i) => a.charCodeAt(i % a.length) * 7 + i * 5 & 255);
const until = async (what, f) => { for (let i = 0; i < 1500; i++) { if (f()) return; await new Promise(r => setTimeout(r, 2)); } assert.fail(`not so: ${what}`); };

// ---- what a browser does with files, and what it logs
const dom = { saved: [], shared: [], picker: null, share: null, coarse: false, vendor: 'Apple Computer, Inc.', log: [], later: [], revoked: [] }, had = {};
let waits = 0;   // how often the page waited three seconds for the world's record
before(() => {
  addEnglish({ late: EN });
  for (const k of ['document', 'location', 'navigator', 'matchMedia']) had[k] = Object.getOwnPropertyDescriptor(globalThis, k);
  const put = (k, value) => Object.defineProperty(globalThis, k, { configurable: true, writable: true, value });
  put('location', { origin: HERE }); put('matchMedia', () => ({ matches: dom.coarse }));
  put('navigator', { get vendor() { return dom.vendor; }, canShare: x => dom.share !== null && x.files.length === 1, share: async x => { if (dom.share instanceof Error) throw dom.share; dom.shared.push(x.files[0]); } });
  put('document', { querySelector: () => null, body: { append: el => { el.here = true; } }, createElement: tag => {
    const el = { tag, on: {}, addEventListener: (k, f) => { el.on[k] = f; }, remove: () => { el.here = false; }, click: () => { assert.equal(el.here, true, 'it is on the page as it is pressed'); if (tag === 'input') dom.picker = el; else dom.saved.push({ name: el.download, url: el.href, file: had.files.get(el.href) }); } };
    return el;
  } });
  had.files = new Map(); had.create = URL.createObjectURL; URL.createObjectURL = f => { const u = `blob:${had.files.size}`; had.files.set(u, f); return u; }; had.revoke = URL.revokeObjectURL; URL.revokeObjectURL = u => { dom.revoked.push(u); };
  had.timer = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...more) => { if (ms === 3_000) waits++; const t = had.timer(f, ms === 3_000 ? 5 : ms, ...more); if (ms > 60_000) { t.unref(); dom.later.push([ms, f]); } return t; };   // (the address of a saved file is given up two minutes later: this file does not wait for that; nor the three seconds until the world is looked at again)
  had.error = console.error; console.error = (...x) => dom.log.push(x.map(String).join(' '));
});
after(() => { console.error = had.error; globalThis.setTimeout = had.timer; URL.createObjectURL = had.create; URL.revokeObjectURL = had.revoke; for (const k of ['document', 'location', 'navigator', 'matchMedia']) if (had[k]) Object.defineProperty(globalThis, k, had[k]); else delete globalThis[k]; });
/** The player chooses a file in the window the last press opened. */
const choose = file => { const p = dom.picker; assert.ok(p, 'the press opened the browser\'s window for files'); dom.picker = null; p.files = file ? [file] : []; p.on.change(); };

// ---- one world, its players and their villages
function world() {
  const w = { players: new Map(), asked: [], down: null };
  w.join = (a, key, home = { p: 2, q: 1, site: 0, tier: 1 }) => w.players.set(a, { faction: 4, session: key, home });
  w.me = async a => { w.asked.push(a); if (w.down) return { ok: false, code: w.down }; const c = w.players.get(a); return c === undefined ? { ok: false, code: 'NotFound' } : c ? { ok: true, citizen: { faction: c.faction, session: c.session }, holdings: c.home ? [c.home] : [] } : { ok: true, citizen: null, holdings: [] }; };
  return w;
}
// ---- one browser: what it keeps of its villages, as frecovery-key.mjs says it
function browser() {
  const b = { open: null, also: [], files: new Map(), plays: new Map(), did: [], broken: null, handed: null };
  b.begin = (w, state = 'copy', at = Date.now()) => { const a = address('V'); b.open = { address: a, bad: false }; b.files.set(a, { state, at }); b.plays.set(a, address('P')); w.join(a, b.plays.get(a)); return a; };
  b.keys = { use: parts => { b.parts = parts; },
    fileState: async (_s, a) => { if (b.broken) throw b.broken; return b.files.get(a) ?? { state: 'before', at: null }; },
    copyBytes: async (_s, a) => (b.files.get(a)?.state === 'copy' ? (b.handed = keyOf(a)) : null),
    fileChecked: async (_s, a) => { b.did.push(['checked', a]); b.files.set(a, { state: 'checked', at: Date.now() }); return true; },
    pairOf: async (key, a) => { b.tried = key; if (b.noKeys) { key.fill(0); throw new TypeError('no such keys'); } const fits = keyOf(a).every((x, i) => x === key[i]); key.fill(0); return fits ? { address: a } : null; },
    villages: async () => { if (b.broken) throw b.broken; return { open: b.open, also: [...b.also] }; },
    openVillage: async (_s, a, { was, seen = null, pair = null }) => {
      b.did.push(['open', a, was?.address ?? null, seen, pair !== null]);
      if ((b.open?.address ?? null) !== (was?.address ?? null)) return false;
      b.also = b.also.filter(x => x.address !== a); if (b.open && !b.open.bad) b.also.unshift({ address: b.open.address, seen });
      if (!b.plays.has(a)) { b.plays.set(a, address('P')); b.files.set(a, { state: 'came', at: Date.now() }); }
      b.open = { address: a, bad: false }; return true;
    } };
  return b;
}
// ---- the page over both. `known`: it opened its browser's village as it started
function page(b, w, { known = true, prize = 'off', notes = {} } = {}) {
  const p = { told: [], sent: [], soon: [], reloads: 0, draws: 0, answer: null, FS: { wallet: null, citizen: null, holdings: [], activeHolding: 0, inFlight: 0, compose: null }, live: null }, FS = p.FS;
  const key = () => (p.live && FS.wallet?.address === p.live.address ? p.live : null);
  const keyHere = () => (b.open ? { address: b.open.address, session: { address: b.plays.get(b.open.address) } } : null);
  p.read = async () => { const m = await w.me(FS.wallet.address); w.asked.pop(); FS.citizen = m.ok ? m.citizen : null; FS.holdings = m.ok ? m.holdings : []; };
  p.adopt = async k => { p.live = k; FS.wallet = { address: k.address }; await p.read(); };
  p.at = {};
  ui.arrive(p.at, { html, icon: () => '', cardHead: ({ title }) => html`<h3>${title}</h3>`, holdingName: h => `Village ${h.p},${h.q},${h.site}`, factionName, words: code => failureText({ code, guest: true }), registeredKey: c => c.session, here: () => notes, reload: () => { p.reloads++; },
    FS, parts: 'the store\'s own parts', key, kept: () => p.live, scope: () => 'scope', where: () => FS.wallet?.address ?? 'nobody', pin: () => ({ cluster: 'devnet', programId: PROGRAM, seasonId: 4, addresses: { season: SEASON } }), me: a => w.me(a), noPrize: () => prize === 'off',
    open: async () => keyHere(), adopt: k => p.adopt(k), draw: () => { p.draws++; }, soon: ms => p.soon.push(ms), busy: text => p.told.push({ busy: true, text }), done: text => p.told.push({ ok: true, text }), failed: r => p.told.push({ ok: false, ...r, text: r.text ?? (() => failureText({ ...r, guest: true })) }),
    // (controller.mjs nameOrderKey: the world's record is read right before, and the key goes in only in place of `from`)
    name: async from => { const k = key(); p.sent.push([from, k.session.address]); if (p.answer) return p.answer(from, k); const c = w.players.get(k.address); if (c.session !== from) return { ok: false, code: 'SponsorActNotSession' }; c.session = k.session.address; FS.citizen = { ...FS.citizen, session: c.session }; return { ok: true }; } }, { ...form, writeRecovery: async (f, k) => (b.written = await form.writeRecovery(f, k)) }, b.keys);
  p.do = (what, more = {}) => p.at.act({ do: what, ...more });
  // (a page begins with nothing of the one before; here they share one module, which forgets when another player is there)
  Object.assign(p, { live: { address: 'x', session: { address: 'x' } } }); Object.assign(FS, { wallet: { address: 'x' }, citizen: { session: 'x' } }); p.at.card(); p.do('stop'); p.do('leave'); p.live = FS.wallet = FS.citizen = null;
  p.ready = (async () => { if (known && keyHere()) await p.adopt(keyHere()); })();
  /** The press that opens the window for files, the choice there, and all it leads to. */
  p.choose = async (what, file) => { p.do(what); choose(file); await until(`${what} is done`, () => !/確かめています/.test(`${p.at.panel()}${p.at.card()}`) && !/ disabled/.test(`${p.at.card()}`)); };
  return p;
}
const plain = x => String(x ?? '').replace(/<[^>]+>/g, ' ').replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&amp;', '&').replace(/\s+/g, ' ').trim();
const shown = new Set();
/** A place of the page as it is drawn now: its Japanese text; both languages are kept for the last tests. */
function see(f) { setLang('en'); const en = plain(f()), raw = String(f() ?? ''); setLang('ja'); const ja = plain(f()); shown.add(JSON.stringify([ja, en, raw])); return ja; }
const told = p => { const n = p.told.at(-1); return n && see(() => (typeof n.text === 'function' ? n.text() : n.text)); };
/** The card once the store was read. */
const card = async p => { await p.ready; await until('the card is there', () => p.at.card() !== ''); return see(p.at.card); };
const fileOf = async (village, over = {}, key = keyOf(village)) => new File([await form.writeRecovery({ cluster: 'devnet', program: PROGRAM, season: SEASON, number: 4, village, page: HERE, ...over }, key)], 'any name.txt');
const bytesOf = async f => new Uint8Array(await f.arrayBuffer());

test('saving: the file is handed over under its name and can be read back; nothing says "saved" before it was, and then the copy goes. The world is asked nothing', async () => {
  const w = world(), b = browser(), v = b.begin(w), p = page(b, w), first = await card(p);
  assert.match(first, /この村の鍵/); assert.match(first, /この村を開けるのは、いまはこのブラウザだけです。/); assert.match(first, /村の様子は巻き戻りません。/); assert.match(first, /だれにも送らないでください。あとから止めることはできません。/); assert.match(first, /このブラウザを使う人なら、だれでもこのファイルを作れます。/);
  assert.equal(b.parts, 'the store\'s own parts', 'the store was handed what it works with');
  const was = String(p.at.card()); await p.do('save'); const s = dom.saved.at(-1);
  assert.equal(s.name, `wylls-world4-recovery-${v.slice(0, 6)}.txt`);
  assert.deepEqual(await form.readRecovery(await bytesOf(s.file)), { ok: true, cluster: 'devnet', program: PROGRAM, season: SEASON, number: '4', village: v, page: HERE, key: keyOf(v) });
  assert.ok(b.handed.every(x => x === 0), 'the key this page held is overwritten'); assert.ok(b.written.length > 600 && b.written.every(x => x === 0), 'and the bytes of the file with it');
  const [ms, giveUp] = dom.later.at(-1); assert.deepEqual([ms, dom.revoked], [120_000, []], 'the browser has two minutes to take it'); giveUp(); assert.deepEqual(dom.revoked, [s.url], 'then its address is given up');
  const now = see(p.at.card); assert.match(now, /確かめるまで、保存できたかは分かりません。/); assert.doesNotMatch(now, /保存しました|確かめました/); assert.match(String(p.at.card()), /data-do="check"/); assert.match(now, /もう一度保存/);
  assert.match(now, /持っている人は、だれでもこの村を動かせます。だれにも送らないでください。/, 'the warning stays as long as it can be saved');
  for (const m of [was, String(p.at.card())]) assert.ok(m.indexOf('だれにも送らないでください') > 0 && m.indexOf('だれにも送らないでください') < m.indexOf('data-do="save"'), 'and stands before every save');
  assert.equal(b.files.get(v).state, 'copy'); assert.deepEqual(b.did, []);
  await p.choose('check', s.file);
  const done = see(p.at.card); assert.match(done, /確かめました。このファイルで、この村に戻れます。/); assert.match(done, /自分の別の場所にも置いてください。/); assert.doesNotMatch(String(p.at.card()), /data-do="(save|share|check)"/);
  assert.deepEqual(b.did, [['checked', v]]); assert.deepEqual(w.asked, []); assert.deepEqual(p.told, []);
  // nobody for a moment, as while the page reads its player anew: as it was. Another player, and this one again: from the store
  const c = p.FS.citizen; p.FS.citizen = null; assert.equal(p.at.card(), ''); p.FS.citizen = c; assert.equal(see(p.at.card), done);
  const live = p.live, x = address('V'); w.join(x, address('P')); await p.adopt({ address: x, session: { address: 'x' } }); p.at.card(); await p.adopt(live); assert.match(await card(p), /保存して確かめてあります。/);
  // the next visit: known from the store
  const q = page(b, w); assert.match(await card(q), /保存して確かめてあります。同じファイルは、もう作れません。/);
});

test('a file that is not the saved one is said to be so, and changes nothing: the copy stays, and the check can be done again', async () => {
  const w = world(), b = browser(), v = b.begin(w), p = page(b, w), other = address('V'); await card(p); await p.do('save'); const good = dom.saved.at(-1).file, text = await good.text();
  for (const [what, file, says] of [['another village', await fileOf(other), /これは別の村の復元ファイルです。/], ['another world', await fileOf(v, { season: 'Season5'.repeat(6) }), /これは別の村の復元ファイルです。/], ['another key', await fileOf(v, {}, keyOf(other)), /鍵は、書いてある村のものではありません。/],
    ['changed', new File([text.replace(/village-key ..../, 'village-key 0000')], 'x'), /途中が変わっているか、欠けています。/], ['twice', new File([text, text], 'x'), /2つ以上入っています。/], ['newer', new File([text.replace('wylls-recovery 1', 'wylls-recovery 2')], 'x'), /新しい版のページで作られました。/],
    ['numbers of a wallet', new File([JSON.stringify([...Array(64).keys()])], 'id.json'), /これは復元ファイルではありません。「wylls-world4-recovery」で始まる名前/], ['a picture', new File([new Uint8Array(form.RECOVERY_MAX + 1)], 'x.png'), /これは復元ファイルではありません。/],
    ['a film, not even read', { size: form.RECOVERY_MAX + 1, arrayBuffer: async () => { throw new Error('too much'); } }, /これは復元ファイルではありません。/], ['gone meanwhile', { size: 9, arrayBuffer: async () => { throw new Error('NotReadableError'); } }, /ファイルを読めませんでした。/]]) {
    await p.choose('check', file); assert.match(see(p.at.card), says, what); assert.match(String(p.at.card()), /data-do="check"/, what); assert.equal(b.files.get(v).state, 'copy', what);
  }
  assert.ok(b.tried.every(x => x === 0)); assert.deepEqual([b.did, w.asked], [[], []]);
  await p.choose('check', good); assert.match(see(p.at.card), /確かめました。/, 'the right one, after all these');
  // the window closed without a choice: nothing
  const q = page(b, w); await card(q); q.do('open'); choose(null); assert.equal(q.at.panel(), null);
});

test('it is offered only where there is something to save and the world says that no prize hangs on the village', async () => {
  const w = world(), none = /data-do="(save|share|check)"/;
  for (const prize of ['on', 'unknown']) for (const state of ['copy', 'none']) { const b = browser(); b.begin(w, state, Date.now() - 3 * DAY); const p = page(b, w, { prize }), c = await card(p); assert.doesNotMatch(String(p.at.card()), none, prize); assert.match(c, /この村を開けるのは、このブラウザだけです。/); assert.doesNotMatch(c, /ファイルを(保存|作れません)/); assert.equal(see(p.at.first), ''); assert.equal(see(p.at.top), ''); assert.equal(p.at.offered(), false); assert.equal(b.files.size, 1, 'the copy stays'); }
  for (const [state, says] of [['none', /このブラウザでは、復元ファイルを作れません。/], ['before', /復元ファイルができる前に始めたので、ファイルを作れません。/], ['came', /復元ファイルで戻りました。そのファイルは、これからも使えます。/], ['checked', /保存して確かめてあります。/]]) {
    const b = browser(); b.begin(w, state, Date.now() - 3 * DAY); const p = page(b, w); assert.match(await card(p), says, state); assert.doesNotMatch(String(p.at.card()), none, state); assert.equal(see(p.at.first), '', state); assert.equal(see(p.at.top), '', state);
  }
  // the store cannot be read: nothing is said of a file; the way in stays
  const b = browser(); b.begin(w); b.broken = new DOMException('of the browser\'s own', 'InvalidStateError'); const p = page(b, w), c = await card(p); assert.equal(dom.log.at(-1), 'frontier recovery file: InvalidStateError', 'the browser\'s own errors have a number for a code: their name is logged'); assert.doesNotMatch(c, /ファイルを保存|作れません/); assert.match(c, /別の村を復元ファイルで開く/);
  // another tab had it checked while this one stood open
  const d = browser(), v = d.begin(w), q = page(d, w); await card(q); d.files.set(v, { state: 'checked', at: 1 }); await q.do('save'); await until('the card knows', () => /保存して確かめてあります/.test(plain(q.at.card()))); assert.doesNotMatch(plain(q.at.card()), /保存できませんでした/);
});

test('under the first card of a village, and from its second day on at the top of its tab', async () => {
  const w = world(), b = browser(), v = b.begin(w), p = page(b, w); await p.ready; await until('it is there', () => String(p.at.first()) !== '');
  assert.match(see(p.at.first), /復元ファイルを保存/); assert.match(see(p.at.first), /村のタブの最後にある「この村の鍵」/); assert.doesNotMatch(String(p.at.first()), /btn primary/, 'the card\'s own button stays the first one'); assert.equal(see(p.at.top), '', 'no reminder on the first day');
  await p.do('save'); await p.choose('check', dom.saved.at(-1).file); assert.match(see(p.at.first), /確かめました。/);
  // saved, and the page closed before it was read back: opened anew it does not know of it, says nothing untrue, and the file can still be checked
  const e = browser(), x = e.begin(w, 'copy', Date.now() - DAY - 60_000), r = page(e, w); await card(r); await r.do('save'); const kept = dom.saved.at(-1).file;
  const s = page(e, w); assert.match(await card(s), /保存してあるファイルを確かめる/); assert.match(see(s.at.top), /この村の復元ファイルは、保存して確かめるところまで、まだ終わっていません。/); assert.doesNotMatch(String(s.at.first()), /data-do="check"/, 'under the first card there is nothing to check yet');
  await s.choose('check', kept); assert.match(see(s.at.card), /確かめました。このファイルで、この村に戻れます。/); assert.equal(e.files.get(x).state, 'checked'); assert.equal(see(s.at.top), '');
  const c = browser(); c.begin(w, 'copy', Date.now() - DAY - 60_000); const q = page(c, w); await card(q);
  assert.match(see(q.at.top), /この村の復元ファイルは、保存して確かめるところまで、まだ終わっていません。/, 'true for both: the page cannot know whether the browser kept a file'); await q.do('save'); assert.equal(see(q.at.top), '', 'being saved right now'); assert.ok(v);
});

test('where a download may do nothing the share sheet stands first, and what it is for is said; a sheet that was closed is no failure', async () => {
  const w = world(), order = p => [...String(p.at.card()).matchAll(/data-do="(save|share)"/g)].map(m => m[1]), open = async notes => { const b = browser(); b.begin(w); const p = page(b, w, { notes }); await card(p); return p; };
  assert.deepEqual(order(await open({})), ['save'], 'a browser that shares no files');
  dom.share = true; assert.deepEqual(order(await open({})), ['save'], 'a desktop');
  dom.coarse = true; const phone = await open({}); assert.deepEqual(order(phone), ['save', 'share']); assert.match(see(phone.at.card), /「ファイルに保存」を選んでください。チャットやメールでほかの人に送らないでください。/);
  // (Android's sheet names no place for a file; there the download is enough)
  for (const vendor of ['Google Inc.', '', undefined]) { dom.vendor = vendor; assert.deepEqual(order(await open({})), ['save'], String(vendor)); } dom.vendor = 'Apple Computer, Inc.';
  assert.deepEqual(order(await open({ fromAnIcon: () => true })), ['share', 'save']);
  const app = await open({ insideAnApp: () => true }); assert.deepEqual(order(app), ['share', 'save']); assert.match(see(app.at.card), /このアプリの中では、ファイルを保存できないことがあります。/);
  dom.share = null; const old = await open({ insideAnApp: () => true }); assert.deepEqual(order(old), ['save']); assert.match(see(old.at.card), /このアプリの中では、ファイルを保存できないことがあります。/); assert.doesNotMatch(see(old.at.card), /しばらく開かない/);
  const safari = await open({ forgetsUnused: () => true }); assert.match(see(safari.at.card), /しばらく開かないと、鍵を自動で消すことがあります。/);
  dom.share = Object.assign(new Error('closed'), { name: 'AbortError' }); const p = await open({}); await p.do('share'); assert.doesNotMatch(see(p.at.card), /保存できませんでした|開いて確かめてください/); assert.doesNotMatch(String(p.at.card()), /data-recovery-step="saved"/);
  dom.share = Object.assign(new Error('no'), { name: 'NotAllowedError' }); await p.do('share'); assert.match(see(p.at.card), /ファイルを保存できませんでした。もう一度押してください。/);
  dom.share = true; await p.do('share'); assert.equal(dom.shared.length, 1); assert.equal((await form.readRecovery(await bytesOf(dom.shared[0]))).ok, true); assert.match(see(p.at.card), /確かめるまで、保存できたかは分かりません。/);
  dom.share = null; dom.coarse = false;
});

test('what became of a chosen file is brought into sight as it is drawn, each state of it once; no other redraw moves the page', async t => {
  // (a phone held sideways, 844x390: the card is shorter while the file is read, its place jumped to the top, and the answer was drawn under the edge)
  const w = world(), b = browser(), p = page(b, w), v = address('V'), empty = address('V'); await p.ready; w.join(v, address('P')); w.join(empty, address('P'), null);
  const frames = [], moved = [], was = document.querySelector; globalThis.requestAnimationFrame = f => frames.push(f);
  document.querySelector = q => (q === '[data-recovery="panel"]' && p.at.panel() ? { scrollIntoView: how => moved.push([/data-recovery-(?:file|code)="([^"]+)"/.exec(String(p.at.panel()))[1], how]) } : null);
  t.after(() => { document.querySelector = was; delete globalThis.requestAnimationFrame; });
  const frame = () => { frames.splice(0).forEach(f => f()); return moved.splice(0); };
  p.do('open'); assert.deepEqual(frame(), [], 'no file yet: nothing to show');
  let read; const slow = new File(['hello'], 'x'); slow.arrayBuffer = () => new Promise(r => { read = r; });
  choose(slow); assert.deepEqual(frame(), [['busy', { block: 'nearest' }]], 'while it is read');
  read(new TextEncoder().encode('hello').buffer); await until('the answer', () => /data-recovery-code/.test(String(p.at.panel())));
  assert.deepEqual(frame(), [['RecoveryNotFile', { block: 'nearest' }]], 'its answer');
  p.at.panel(); assert.deepEqual(frame(), [], 'drawn again by the page itself: whoever has moved it since stays there');
  await p.choose('open', await fileOf(v)); assert.deepEqual(frame(), [['village', { block: 'nearest' }]], '"back to this village?" with its key; the state before it, over by now, is not looked for');
  await p.choose('open', await fileOf(empty)); assert.deepEqual(frame(), [['nobody-home', { block: 'nearest' }]], 'no village there now');
  p.FS.inFlight = 1; await p.do('back'); assert.deepEqual(frame(), [['nobody-home', { block: 'nearest' }]], 'the press came to nothing: why is said over the key'); p.FS.inFlight = 0;
  await p.choose('open', await fileOf(v)); frame(); b.open = { address: address('V'), bad: false };
  await p.do('back'); assert.deepEqual(frame(), [['RecoveryMoved', { block: 'nearest' }]], 'another village was opened in this browser since: that is known only after the press'); b.open = null;
  p.do('stop'); assert.deepEqual(frame(), [], 'the start screen as it was');
});

test('back with the file in a new browser: one press, and this device moves the village; the other one sees that it does not any more, and can take it back', async () => {
  const w = world(), a = browser(), v = a.begin(w), one = page(a, w); await card(one); await one.do('save'); const file = dom.saved.at(-1).file;
  const b = browser(), two = page(b, w); await two.ready;
  assert.equal(two.at.panel(), null); assert.match(see(two.at.way), /^復元ファイルで戻る$/); assert.equal(two.at.card(), ''); assert.equal(two.at.note(), '');
  await two.choose('open', file); const asks = see(two.at.panel);
  assert.match(asks, /Village 2,1,0（.+）に戻りますか？/); assert.match(asks, /戻ると、この端末から動かせます。前の端末（またはブラウザ）は、見るだけになります。/); assert.match(asks, /前の端末を持っている人も、この村を動かせます。/); assert.match(asks, /名前や地図の印、メモは、前のブラウザに残ります。/); assert.doesNotMatch(asks, /別のアドレス|いま開いている村/);
  assert.deepEqual([w.asked, b.did, two.sent, two.told], [[v], [], [], []], 'asked for the player once; nothing changed before the press');
  await two.do('back');
  assert.deepEqual(b.did, [['open', v, null, { nation: null }, true]]); assert.deepEqual(two.sent, [[a.plays.get(v), b.plays.get(v)]]); assert.equal(w.players.get(v).session, b.plays.get(v)); assert.equal(two.reloads, 0);
  assert.equal(told(two), '動かす端末の切り替えを、世界が受け付けました。', 'what the world answered, and not whose the village is'); assert.equal(two.at.panel(), null); assert.equal(two.at.elsewhere(), null);
  assert.match(await card(two), /この村には、復元ファイルで戻りました。/);
  // the first device, at its next reading (one page at a time in this module: it is opened anew)
  const again = page(a, w); await card(again); assert.equal(again.at.elsewhere(), b.plays.get(v)); const note = see(again.at.note); assert.match(note, /いま別の端末（または別のブラウザ）から動かされています。/); assert.match(see(again.at.top), /この端末で動かす/);
  again.do('take'); assert.match(see(again.at.note), /そちらからは動かせなくなります（見ることはできます）。/); assert.deepEqual(again.sent, [], 'asked once more first');
  again.do('leave'); assert.match(see(again.at.note), /いま別の端末/); again.do('take'); await again.do('yes');
  assert.deepEqual(again.sent, [[b.plays.get(v), a.plays.get(v)]]); assert.equal(w.players.get(v).session, a.plays.get(v)); assert.equal(see(again.at.note), '');
});

test('right after the change the world\'s record still shows the other key for a while: neither "another device" nor "yours" is said; the record itself, a third key, a refusal, or two minutes end that', async t => {
  const w = world(), a = browser(), v = a.begin(w), old = address('P'), p = page(a, w); await card(p); w.players.get(v).session = old; await p.read(); assert.equal(p.at.elsewhere(), old);
  p.do('take'); await p.do('yes'); assert.equal(p.at.elsewhere(), null); assert.doesNotMatch(told(p), /あなたの|この端末から動かせます/);
  p.FS.citizen = { ...p.FS.citizen, session: old }; assert.equal(p.at.elsewhere(), null, 'an older answer of the world'); assert.equal(see(p.at.note), '');
  p.FS.citizen = { ...p.FS.citizen, session: address('P') }; assert.notEqual(p.at.elsewhere(), null, 'a third device');
  p.FS.citizen = { ...p.FS.citizen, session: old }; const real = Date.now; t.mock.method(Date, 'now', () => real() + 121_000); assert.equal(p.at.elsewhere(), old, 'two minutes later it is no old answer any more'); t.mock.restoreAll();
  assert.equal(p.at.elsewhere(), null); assert.match(see(() => p.at.stale()()), /いま別の端末（または別のブラウザ）から動かされています。この命令は送れません。動かす端末は、村のタブのいちばん上で替えられます。/); assert.equal(p.at.elsewhere(), old, 'the world refused an order: whatever was believed is over'); assert.deepEqual(p.soon, [], 'known: not asked again');
  p.FS.citizen = { ...p.FS.citizen, session: a.plays.get(v) }; p.at.stale(); assert.deepEqual(p.soon, [300], 'refused although the record names this key: it is read again');
  // once the record has shown the change, the key before it means what it says: the other device took the village back, a moment later
  w.players.get(v).session = old; await p.read(); p.do('take'); await p.do('yes'); assert.equal(p.at.elsewhere(), null); await p.read(); assert.equal(p.at.elsewhere(), null); w.players.get(v).session = old; await p.read(); assert.equal(p.at.elsewhere(), old, 'told at once'); assert.match(see(p.at.note), /いま別の端末/);
});

test('two devices in the same moment, an answer that is lost, a refusal of the operator: said as it is, nothing is sent twice by itself', async () => {
  const w = world(), a = browser(), v = a.begin(w), p = page(a, w); await card(p); const other = address('P'), third = address('P'); w.players.get(v).session = other; await p.read();
  // between the look and the press a third device was named
  w.players.get(v).session = third; p.do('take'); await p.do('yes');
  assert.deepEqual(p.sent, [[other, a.plays.get(v)]]); assert.equal(w.players.get(v).session, third, 'nothing was replaced'); assert.match(told(p), /たったいま替わりました。何も送っていません。/); assert.equal(p.told.at(-1).retry, false); assert.deepEqual(p.soon, [300]);
  await p.read(); assert.match(see(p.at.note), /この端末で動かす/);
  // it went through, and the answer was lost: the world's record is looked at until it shows it
  const mine = a.plays.get(v), before = w.asked.length; const soons = p.soon.length; let late = 2; waits = 0; const me = w.me; w.me = async x => { const r = await me(x); if (late === 1) { late--; throw new Error('boom'); } return late-- > 0 ? { ok: false, code: 'network' } : r; };
  p.answer = async (from, k) => { w.players.get(v).session = k.session.address; return { ok: false, code: 'network' }; };
  p.do('take'); await p.do('yes'); w.me = me; assert.equal(told(p), '動かす端末の切り替えを、世界が受け付けました。'); assert.deepEqual([p.sent.length, w.asked.length - before, waits, p.soon.slice(soons)], [2, 3, 3, [300]], 'three looks, three seconds apart, and then the page reads itself again'); assert.equal(p.at.elsewhere(), null);
  await p.read(); assert.equal(p.at.elsewhere(), null);
  // the same, and the world cannot be read either: nobody knows, and it is said like that (never as "could not be done"), until the next reading shows it
  for (const code of ['network', 'HTTP502', 'RelayOutcomeUnknown', 'Unconfirmed', 'TxUnqueryable']) {
    w.players.get(v).session = third; await p.read(); p.at.stale(); const n = p.sent.length; p.answer = async (from, k) => { w.players.get(v).session = k.session.address; w.down = 'network'; return { ok: false, code }; };
    p.do('take'); await p.do('yes'); const x = p.told.at(-1); assert.deepEqual([x.ok, x.state, x.code, x.retry], [false, 'unknown', 'Unconfirmed', false], code); assert.equal(p.at.elsewhere(), third, 'not known yet'); assert.match(see(p.at.note), /この端末で動かす/, 'the button is back');
    w.down = null; await p.read(); assert.equal(p.at.elsewhere(), null, 'the next reading shows it'); assert.equal(p.sent.length, n + 1);
  }
  // nothing had arrived: it is looked at four times, and nothing is claimed
  w.players.get(v).session = third; await p.read(); p.at.stale(); const asked = w.asked.length; p.answer = async () => ({ ok: false, code: 'network' }); p.do('take'); await p.do('yes'); assert.deepEqual([p.told.at(-1).code, p.told.at(-1).ok, w.asked.length - asked, w.players.get(v).session], ['Unconfirmed', false, 4, third]); assert.notEqual(third, mine);
  // another player's page in the meantime: no further look, and nothing is said to them
  { const n = p.told.length, m = w.asked.length, was = p.FS.wallet; w.me = async x => { const r = await me(x); p.FS.wallet = { address: 'someone else' }; return { ...r, ok: false }; }; p.do('take'); await p.do('yes'); w.me = me; p.FS.wallet = was; assert.equal(w.asked.length - m, 1); assert.deepEqual(p.told.slice(n).map(x => x.busy ?? false), [true], 'only what was said at the press'); }
  // refused for today (a clear answer: the world is not asked about it), and a sender that threw
  w.players.get(v).session = other; await p.read(); const clear = w.asked.length; p.answer = async () => ({ ok: false, code: 'SponsorActDailyCount', retryAt: 99 }); p.do('take'); await p.do('yes'); assert.deepEqual([p.told.at(-1).code, p.told.at(-1).retryAt, w.asked.length - clear], ['SponsorActDailyCount', 99, 0]); assert.match(see(p.at.note), /この端末で動かす/, 'the button is back');
  p.answer = async () => { throw new Error('boom'); }; p.do('take'); await p.do('yes'); assert.equal(p.told.at(-1).code, 'Unavailable');
  // while it is under way: said, and a second press does nothing
  let go; p.answer = () => new Promise(r => { go = r; }); p.do('take'); const run = p.do('yes'); assert.match(see(p.at.note), /この端末から動かせるようにしています…/); const n = p.sent.length; await p.do('yes'); assert.equal(p.sent.length, n); go({ ok: true }); await run; assert.equal(p.at.elsewhere(), null);
  // another player's page by the time it is answered: nothing is said there
  w.players.get(v).session = other; await p.read(); p.at.stale(); const said = p.told.length; p.answer = async () => { p.FS.wallet = { address: address('V') }; return { ok: true }; }; p.do('take'); await p.do('yes'); assert.equal(p.told.length, said + 1); assert.equal(p.told.at(-1).busy, true);
});

test('a file that cannot be used: why, in a sentence; what is wrong with the file itself, or with its key, is found before anybody is asked', async () => {
  const w = world(), v = address('V'), other = address('V'); w.join(v, address('P'));
  const good = await (await fileOf(v)).text(), b = browser(), p = page(b, w); await p.ready;
  for (const [what, file, says] of [['no such file', new File(['hello'], 'x'), /これは復元ファイルではありません。/], ['too large', new File([new Uint8Array(form.RECOVERY_MAX + 1)], 'x'), /これは復元ファイルではありません。/], ['twice', new File([good, good], 'x'), /2つ以上/], ['newer', new File([good.replace('wylls-recovery 1', 'wylls-recovery 9')], 'x'), /新しい版/], ['cut short', new File([good.slice(0, good.indexOf('check '))], 'x'), /欠けています。/],
    ['another program', await fileOf(v, { program: 'Prugram'.repeat(6) }), /別の世界の村のものです。/], ['another season', await fileOf(v, { season: 'Season5'.repeat(6) }), /別の世界の村のものです。/], ['not its key', await fileOf(v, {}, keyOf(other)), /鍵は、書いてある村のものではありません。/], ['unreadable', { size: 5, arrayBuffer: async () => { throw new Error('x'); } }, /ファイルを読めませんでした。/]]) {
    await p.choose('open', file); assert.match(see(p.at.panel), says, what); assert.match(String(p.at.panel()), /data-do="open"/, 'another can be chosen at once'); assert.doesNotMatch(String(p.at.panel()), /data-do="back"/, what); assert.ok(!b.tried || b.tried.every(x => x === 0), what);
  }
  assert.deepEqual([w.asked, b.did, p.sent], [[], [], []]);
  p.do('stop'); assert.equal(p.at.panel(), null); assert.notEqual(see(p.at.way), '');
  await p.choose('open', await fileOf(other)); assert.match(see(p.at.panel), /この世界に見つかりません。/); w.players.set(other, null); await p.choose('open', await fileOf(other)); assert.match(see(p.at.panel), /この世界に見つかりません。/); w.players.delete(other);
  w.down = 'Unavailable'; await p.choose('open', await fileOf(v)); assert.match(see(p.at.panel), /いまは村を確かめられません。/); w.down = null;
  b.noKeys = true; await p.choose('open', await fileOf(v)); assert.match(see(p.at.panel), /Ed25519/); b.noKeys = false;
  b.broken = Object.assign(new Error('x'), { code: 'RecoveryNewer' }); await p.choose('open', await fileOf(v)); assert.match(see(p.at.panel), /新しい版/); b.broken = new Error('x'); await p.choose('open', await fileOf(v)); assert.match(see(p.at.panel), /ここに鍵を覚えておけません/); b.broken = null;
  // stopped while it was being looked at: the late answer opens nothing
  let go; const me = w.me; w.me = a => new Promise(r => { go = () => r(me(a)); }); p.do('open'); choose(await fileOf(v)); await until('it asks', () => go); p.do('stop'); go(); await new Promise(r => setTimeout(r, 20)); assert.equal(p.at.panel(), null); w.me = me;
  // a player whose village is gone comes back all the same
  w.join(v, address('P'), null); await p.choose('open', await fileOf(v)); { const t = see(p.at.panel); assert.match(t, /の住民に戻りますか？いまは村がありません。/); assert.match(t, /この住民に戻る/); assert.doesNotMatch(t, /この村/, 'there is none'); } p.do('stop');
});

test('a file from somewhere else: the address is shown as text, with what it can mean; it can be used all the same', async () => {
  const w = world(), v = address('V'); w.join(v, address('P')); const b = browser(), p = page(b, w); await p.ready;
  await p.choose('open', await fileOf(v, { page: 'https://wor1d.example:8443' })); const s = see(p.at.panel); assert.match(s, /別のアドレス（https:\/\/wor1d\.example:8443）で保存されました。覚えのないアドレスなら、この村は、ほかの人にも動かせるかもしれません。/);
  assert.doesNotMatch(String(p.at.panel()), /<a\b|href=/); assert.match(String(p.at.panel()), /data-do="back"/);
  // … and wraps anywhere: 92 letters without a break pushed the warnings and 「やめる」 off a phone's screen
  assert.match(String(p.at.panel()), /<p class="callout addr" data-recovery-page="other">/); assert.match(readFileSync(new URL('../../permutation-server/web/frontier/frontier.css', import.meta.url), 'utf8'), /^code, \.addr \{ overflow-wrap: anywhere; /m);
  for (const at of ['http://wor1d.example', 'https://a.example/<b>x']) { const text = (await (await fileOf(v)).text()).replace(/page \S+/, `page ${at}`); await p.choose('open', new File([text], 'x')); assert.match(see(p.at.panel), /保存したアドレスは、読めませんでした。自分で保存した覚えのないファイルなら、/, at); assert.doesNotMatch(String(p.at.panel()), /<b>|a\.example|wor1d/, at); }
  await p.do('back'); assert.equal(w.players.get(v).session, b.plays.get(v)); assert.ok(dom.log.every(x => !/example/.test(x)));
});

test('a browser that has a village open keeps it: the page begins anew with the other one, only looks at it, and this device moves it after one press more', async () => {
  const w = world(), b = browser(), mine = b.begin(w), v = address('V'); w.join(v, address('P'), { p: 5, q: 5, site: 1, tier: 0 }); const p = page(b, w); await card(p);
  await p.choose('open', await fileOf(v)); const s = see(p.at.card);
  assert.match(s, /Village 5,5,1（.+）に戻りますか？/); assert.match(s, /開いたあと、「この端末で動かす」を押すと、この端末から動かせます。/); assert.doesNotMatch(s, /戻ると、この端末から動かせます。/); assert.match(s, /いま開いている村も、このブラウザに残ります。/);
  // an order is on its way: not now
  p.FS.inFlight = 1; await p.do('back'); assert.match(see(p.at.card), /送っている命令の結果が出てから、もう一度押してください。/); p.FS.inFlight = 0; p.FS.compose = { sending: true }; await p.do('back'); assert.deepEqual(b.did, []); p.FS.compose = { sending: false };
  await p.do('back'); assert.deepEqual(b.did, [['open', v, mine, { nation: 4, p: 2, q: 1, site: 0, tier: 1 }, true]]); assert.deepEqual([p.reloads, p.sent], [1, []]);
  // that page: who moves it, the other village in the card; back to the first one with one press
  p.do('stop'); const q = page(b, w), c = await card(q); assert.match(see(q.at.note), /いま別の端末/); assert.match(c, /このブラウザにある、ほかの村/); assert.match(c, /Village 2,1,0 この村を開く/); assert.deepEqual(q.sent, []);
  q.FS.inFlight = 1; await q.do('other', { at: mine }); assert.match(see(q.at.card), /送っている命令の結果が出てから/); assert.equal(q.reloads, 0); q.FS.inFlight = 0;
  await q.do('other', { at: mine }); assert.deepEqual(b.did.at(-1), ['open', mine, v, { nation: 4, p: 5, q: 5, site: 1, tier: 0 }, false]); assert.equal(q.reloads, 1); assert.equal(b.open.address, mine);
  // the file of the village that is open; a village put aside, by its file again: opened, with the order key it had
  const r = page(b, w); await card(r); await r.choose('open', await fileOf(mine)); assert.match(see(r.at.card), /いま開いている村の復元ファイルです。何も変えていません。/);
  // another tab opened another village meanwhile
  await r.choose('open', await fileOf(v)); b.open = { address: address('V'), bad: false }; await r.do('back'); assert.match(see(r.at.card), /ほかのタブで、このブラウザの村が変わりました。/); assert.equal(r.reloads, 0); r.do('stop'); assert.doesNotMatch(see(r.at.card), /ほかのタブで/);
  await r.do('other', { at: v }); assert.match(see(r.at.card), /ほかのタブで、このブラウザの村が変わりました。/); r.do('stop');
});

test('the page forgot which key it used, or its record is damaged: the file opens the village it has, or puts the damaged one aside', async () => {
  const w = world(), b = browser(), v = b.begin(w), p = page(b, w, { known: false }); await p.ready;
  await p.choose('open', await fileOf(v)); await p.do('back'); assert.deepEqual(b.did, [], 'it is the open one of this browser already'); assert.equal(p.FS.wallet.address, v); assert.deepEqual(p.sent, [], 'and this device moves it: nothing to change'); assert.equal(p.reloads, 0);
  const c = browser(), x = c.begin(w); c.open = { address: x, bad: true }; const q = page(c, w, { known: false }); await q.ready; await q.choose('open', await fileOf(x)); await q.do('back'); assert.equal(c.did[0][0], 'open'); assert.equal(q.FS.wallet.address, x);
  // the page's own steps fail: said, nothing is left half done on the screen
  const d = browser(), r = page(d, w, { known: false }); r.adopt = async () => { throw new Error('boom'); }; await r.choose('open', await fileOf(v)); await r.do('back'); assert.match(see(r.at.panel), /このブラウザの鍵を用意できませんでした。/); r.do('stop');
});

test('whoever plays with a wallet sees nothing of it', async () => {
  const w = world(), b = browser(), p = page(b, w); p.FS.wallet = { address: address('W') }; p.FS.citizen = { faction: 1, session: address('P') };
  for (const f of ['way', 'first', 'top', 'card', 'note']) assert.equal(String(p.at[f]()), '', f); assert.equal(p.at.panel(), null); assert.equal(p.at.elsewhere(), null);
});

const source = f => readFileSync(new URL(`../../permutation-server/web/frontier/${f}`, import.meta.url), 'utf8');
test('who gets it: the page of a real world, once, and never the public demo; and a file is offered only where the gateway says clearly that there is no prize', () => {
  assert.match(source('frecovery-load.mjs'), /^export function loadRecovery\(use, then\) \{ if \(globalThis\.__wyllsDemo \|\| page\) return; page = use; part\(then\); \}$/m);
  assert.match(source('controller.mjs'), /^const recoveryPage = \{ [^\n]* noPrize: \(\) => prizeFeedState\(\) === 'off',$/m);
});

// ---- the words
const CJK = /[\u3040-\u30ff\u3400-\u9fff]/, BANNED_EN = /\bbell \d|\bsecret|beacon|\bsettle[ds]?\b|settlement|\bseed\b|site ticket|keeper|lamport/i;
const OF_A_WALLET = /ウォレット|署名|チェーン|取引|リレー|ノード|devnet|\bSOL\b|セッション|接続|wallet|\bsign(s|ed|ature)?\b|\bchain\b|transaction|relay|\bnode\b|session|connect/i;
test('every refusal has a sentence of its own, and all that was drawn above is written in both languages, for a player without a wallet; no key stands in it or in the log', async () => {
  const b = browser(), p = page(b, world()); await p.ready;
  for (const code of ui.SAYS) { const s = see(() => ui.sentence(code)); assert.ok(s.length > 12 && !/不明なエラー/.test(s), code); }
  const theirs = ['BrowserKeyNoEd25519', 'BrowserKeyNoIndexedDB', 'BrowserKeyFailed', 'RelayOutcomeUnknown', 'SponsorActDailyCount', 'Unavailable'].flatMap(code => ['ja', 'en'].map(l => { setLang(l); const s = plain(failureText({ code, guest: true })); setLang('ja'); return s; })), without = s => theirs.reduce((x, y) => x.replaceAll(y, ''), s);
  assert.ok(shown.size > 60, String(shown.size));
  for (const x of shown) {
    const [ja, en, raw] = JSON.parse(x); assert.equal(ja === '', en === '');
    assert.doesNotMatch(en, CJK, en); assert.doesNotMatch(without(en), BANNED_EN, en); for (const s of [ja, en]) { assert.doesNotMatch(without(s), OF_A_WALLET, s); assert.doesNotMatch(s, /undefined|null|NaN|\[object|\{\d\}/, s); }
    assert.doesNotMatch(raw, /<(a|script|img)\b/); assert.doesNotMatch(raw, /([0-9A-HJKMNP-TV-Z]{4}-){3}/, 'a key as the file writes it');
  }
  for (const x of dom.log) assert.match(x, /^frontier recovery file: [A-Za-z]+$/, 'an error is logged by its name alone');
});
