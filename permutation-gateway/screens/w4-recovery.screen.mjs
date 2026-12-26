// BACK TO A VILLAGE WITH ITS RECOVERY FILE, IN THE SIMULATED WORLD 4 (launch-lane3, 2026-12-26), in real browsers, on a desktop
// and on a phone. Run by hand, from this folder:
//   [W4_SHOTS=<folder>] node --test w4-recovery.screen.mjs            [W4_SAFARI=1: also between Chromium and Safari's engine (WebKit)]
//
// Real: the page as it is, the key it makes for itself, the file it hands to the browser and reads back, the browser's own
// store, and the relay's checks of the change of device (SetSession: signed by the village's key, paid by the operator). A
// "device" is a browser profile of its own, with nothing in it. Stand-ins: the chain and the payer's signature (w4/); the
// player's record and village are put into the world by the test. Nothing leaves this machine; muted.
//
// THE FILE HOLDS A KEY. It is saved into this test's own temporary folder and read back from there; it is never printed, copied or
// kept, and the folder is deleted at the end. Every play ends by looking for that key, in every way it could be written, in all that the
// page showed, logged, sent and stored. What an assertion says when it fails names the place, never the content.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, webkit } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';
import { readRecovery, writeRecovery } from '../../permutation-server/web/frontier/frecovery.mjs';
import { decode, encode } from '../client/src/base58.mjs';
import { startW4 } from './w4/server.mjs';

const SHOTS = process.env.W4_SHOTS ?? null, DEBUG = process.env.W4_SAY === '1', SAFARI = process.env.W4_SAFARI === '1';
let browser, safari = null, dir;
before(async () => { dir = mkdtempSync(join(tmpdir(), 'w4-recovery-')); if (SHOTS) mkdirSync(SHOTS, { recursive: true }); browser = await chromium.launch(muted({ channel: 'chromium' })); if (SAFARI) safari = await webkit.launch(muted({ headless: true })); });
after(async () => { await browser?.close(); await safari?.close(); rmSync(dir, { recursive: true, force: true }); });

const HOME = { nation: 4, p: 2, q: 1, site: 0 }, OTHER = { nation: 4, p: 2, q: 1, site: 1 }, CASTLE = { p: 3, q: 1 }, DAY = 86_400;
const VIEWS = { desktop: { viewport: { width: 1440, height: 900 } }, phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } };
const CARD = '[data-recovery-card]', PANEL = '[data-recovery="panel"]', WAY = '[data-recovery="way"]', FIRST = '[data-recovery="first"]';
const OTHER_DEVICE = /この村は、いま別の端末（または別のブラウザ）から動かされています。見ることはできますが、命令は送れません。/;

/** Ask again until it is so. */
async function until(what, ask, ms = 75_000) {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise(r => setTimeout(r, 250))) if (await ask()) return;
  assert.fail(`not within ${ms / 1000} s: ${what}`);
}
/** Every way the 32 bytes of a key could be written: as the file does, as a number list, hex, base64, base58, and with its address behind it as wallets do. */
function writings(key, own) {
  const A = '0123456789ABCDEFGHJKMNPQRSTVWXYZ', bits = [...key].map(b => b.toString(2).padStart(8, '0')).join('').padEnd(260, '0'), ours = bits.match(/.{5}/g).map(x => A[parseInt(x, 2)]).join('');
  const b64 = Buffer.from(key).toString('base64').slice(0, 40), fours = ours.match(/.{4}/g);
  return { ours, 'ours in fours': fours.join('-'), 'its first half in fours': fours.slice(0, 6).join('-'), hex: Buffer.from(key).toString('hex'), base64: b64, 'base64 for addresses': b64.replaceAll('+', '-').replaceAll('/', '_'), base58: encode(key), 'base58 as wallets have it': encode(Uint8Array.from([...key, ...own])).slice(0, 40), numbers: [...key].slice(0, 12).join(','), 'numbers with blanks': [...key].slice(0, 12).join(', ') };
}
/** In the page: what its store keeps, every value (`f(store)`: a request). */
const STORE = f => `(async () => { const out = []; for (const { name } of await indexedDB.databases()) { const db = await new Promise((r, no) => { const o = indexedDB.open(name); o.onsuccess = () => r(o.result); o.onerror = () => no(o.error); }); for (const st of db.objectStoreNames) out.push(...await new Promise((r, no) => { const q = db.transaction(st).objectStore(st).${f}(); q.onsuccess = () => r(q.result); q.onerror = () => no(q.error); })); db.close(); } return out; })()`;

/** One world and what happens in it: `act({s, w, device, remember, on})`. */
async function story(name, act, { ordersADay = null, prize = false } = {}) {
  const s = await startW4({ turn: 31, ordersADay, prize }), w = s.world, devices = [], keys = []; let shots = 0;
  const ahead = () => Math.round(s.clock.t * 1000 - Date.now());
  /** The world's clock goes on by `secs`, and with it the clock of every device. */
  const on = async secs => { s.forward(secs); for (const d of devices) { await d.ctx.addInitScript(ms => { globalThis.__ahead = ms; }, ahead()); if (!d.page.isClosed()) await d.page.evaluate(ms => { globalThis.__ahead = ms; }, ahead()).catch(() => {}); } };
  /** A device: a browser profile of its own, with nothing in it. */
  const device = async (view, engine = browser) => {
    const ctx = await engine.newContext({ ...VIEWS[view], locale: 'ja-JP', timezoneId: 'Asia/Tokyo', acceptDownloads: true });
    await ctx.addInitScript(ms => {
      for (const [k, v] of Object.entries({ 'ps-lang': 'ja', 'ps-fintro:v1': '1', 'wylls-bgm:v1': '{"v":1,"on":false}', 'ps-ffx:v1': '{"muted":true}' })) localStorage.setItem(k, v);
      const wall = Date.now; globalThis.__ahead = ms; Date.now = () => wall() + globalThis.__ahead;
      // (silent also in the engine that knows no --mute-audio: nothing reaches the machine's sound output)
      if (globalThis.AudioNode) { const connect = AudioNode.prototype.connect; AudioNode.prototype.connect = function (to, ...r) { return to instanceof AudioDestinationNode ? to : connect.call(this, to, ...r); }; }
      const play = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.muted = true; return play.call(this); };
    }, ahead());
    const d = { view, ctx, page: null, n: devices.length + 1, errors: [], said: [], sent: [], refused: [] }; devices.push(d);
    /** Another tab of it, or its first one. */
    d.tab = async () => {
      const page = d.page = await ctx.newPage();
      page.on('pageerror', e => d.errors.push(e.message)); page.on('console', m => d.said.push(m.text()));
      page.on('request', r => d.sent.push(`${r.method()} ${r.url()} ${r.postData() ?? ''}`)); page.on('response', async r => { if (r.status() >= 400 && /\/devnet-play\/|\/f\/relay/.test(r.url())) d.refused.push(`${r.status()} ${new URL(r.url()).pathname} ${(await r.text().catch(() => '')).slice(0, 160)}`); });
      return page;
    };
    await d.tab();
    d.shot = async what => { if (SHOTS) await d.page.screenshot({ path: join(SHOTS, `${name}-${String(++shots).padStart(2, '0')}-${d.n}-${view}-${what}.png`) }); };
    d.text = async () => (await d.page.evaluate(() => document.body.innerText)).replace(/\s*\n\s*/g, ' / ');
    d.says = (what, re, ms) => until(what, async () => re.test(await d.text()), ms);
    d.say = async (...x) => { if (DEBUG) console.log(`\n== ${name}, device ${d.n} (${view}):`, ...x, '\n', (await d.text()).slice(0, 2400)); };
    /** The page's own code makes this browser's key, as at a start; `village`: where the test puts its village. `granted`: as World 4 gives it at a start, so that the first card stands. */
    d.begin = async (village, granted = false) => {
      await d.page.goto(`${s.url}/start`);
      const key = await d.page.evaluate(async ({ programId, seasonAddress }) => {
        const k = await import('/frontier/fbrowserkey.mjs'), h = await k.openBrowserKey({ cluster: 'devnet', scope: k.browserKeyScope({ origin: location.origin, programId, seasonAddress }), create: true });
        localStorage.setItem('ps-wallet', k.BROWSER_KEY_NAME); return { own: h.address, play: h.session.address };
      }, { programId: w.program, seasonAddress: w.address });
      w.join({ wallet: key.own, session: key.play, nation: village.nation, granted }); w.found({ wallet: key.own, ...village });
      return key;
    };
    d.ready = () => d.page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage === 'final');
    d.open = async (tab = null, at = `${HOME.p},${HOME.q},0,1.0`) => { await d.page.goto(`${s.url}/frontier/index.html?at=${at}`); if (tab) { await d.ready(); await d.go(tab); } else await d.page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '')); };
    /** A tab of the game; the one that is open already is left alone (a second press would close it). */
    d.go = async tab => { if (await d.page.evaluate(async () => (await import('/frontier/fstate.mjs')).FS.tab) !== tab) await d.page.locator(`#tabs [data-tab="${tab}"]`).click(); };
    /** Brought into sight in one step of the page: its panels are drawn anew at any moment. */
    d.show = async place => { await d.page.locator(place).first().waitFor(); await d.page.evaluate(q => document.querySelector(q)?.scrollIntoView({ block: 'center' }), place); };
    d.at = (place, what) => d.page.locator(`${place} [data-do="${what}"]`).first();
    /** Press "save"; the browser's download, put into the test's own folder. → its path. */
    d.save = async place => { const got = d.page.waitForEvent('download'); await d.at(place, 'save').click(); const x = await got, to = join(dir, `${name}-${d.n}-${x.suggestedFilename()}`); assert.match(x.suggestedFilename(), /^wylls-world4-recovery-\w{6}\.txt$/); await x.saveAs(to); return to; };
    /** Press what opens the window for files, and choose this one there. */
    d.choose = async (place, what, file) => { const got = d.page.waitForEvent('filechooser'); await d.at(place, what).click(); await (await got).setFiles(file); };
    /** Saved from the card at the end of the village tab, and read back there. */
    d.keep = async own => { const file = await d.save(CARD); await remember(file, own); await d.choose(CARD, 'check', file); await d.says('the file is checked', /確かめました。このファイルで、この村に戻れます。/); return file; };
    /** On the start screen: the file, whose village it is, 「この村に戻る」. */
    d.back = async file => { await d.choose(WAY, 'open', file); await d.at(PANEL, 'back').click(); };
    /** 「この端末で動かす」, and the one more question. */
    d.take = async () => { await d.at('#panel', 'take').click(); await d.at('#panel', 'yes').click(); };
    /** What this browser keeps beside the key: the names of its records, without scope and address. */
    d.keeps = async () => (await d.page.evaluate(STORE('getAllKeys'))).map(String).filter(k => /#(copy|file|also|bad)/.test(k)).map(k => /#(\w+)/.exec(k)[1]).sort();
    d.state = () => d.page.evaluate(async () => { const { FS } = await import('/frontier/fstate.mjs'), k = (await import('/frontier/fbrowserkey.mjs')).currentBrowserKey(); return { address: FS.wallet?.address ?? null, villages: (FS.holdings ?? []).length, play: k?.session.address ?? null }; }).catch(() => ({}));   // (a page that is just being loaded anew)
    d.moves = address => until('its village is on the screen', async () => { const x = await d.state(); return x.address === address && x.villages > 0; });
    /** Whether the page says that another device moves the village. */
    d.told = async () => (await d.page.locator('[data-recovery-mover="other"]').count()) > 0;
    /** An order of this device: the first building that can be chosen. */
    d.build = () => d.page.locator('[data-act="build"]:not([disabled]):not([aria-disabled="true"])').first().click();
    /** All that this device showed, logged, sent and stored, as one text. */
    d.everything = async () => [d.page.isClosed() ? '' : await d.page.evaluate(`(async () => {
      const plain = v => (v instanceof ArrayBuffer ? plain(new Uint8Array(v)) : ArrayBuffer.isView(v) ? Array.from(v).join(',') + ' ' + Array.from(v, b => b.toString(16).padStart(2, '0')).join('') + ' ' + btoa(String.fromCharCode(...v)) : v && typeof v === 'object' ? Object.entries(v).map(([k, x]) => k + ': ' + plain(x)).join('\\n') : String(v));
      const out = [document.documentElement.outerHTML, document.body.innerText, location.href]; for (const st of [localStorage, sessionStorage]) for (let i = 0; i < st.length; i++) out.push(st.key(i), st.getItem(st.key(i)));
      return [...out, ...(await ${STORE('getAllKeys')}).map(String), ...(await ${STORE('getAll')}).map(plain)].join('\\n');
    })()`), ...d.said, ...d.sent].join('\n');
    return d;
  };
  /** The key that a saved file holds, kept in this process for the search at the end, and overwritten there. */
  const remember = async (file, address) => { const f = await readRecovery(new Uint8Array(readFileSync(file))); assert.equal(f.ok, true); assert.equal(f.village, address); keys.push([f.key, address]); return { ...f, key: undefined }; };
  try {
    await act({ s, w, device, remember, on });
    for (const d of devices) { assert.deepEqual(d.errors, [], `device ${d.n}`); const all = await d.everything(), low = all.toLowerCase(); assert.ok(all.length > 5_000); for (const [key, own] of keys) for (const [what, x] of Object.entries(writings(key, decode(own)))) assert.ok(!all.includes(x) && (/base/.test(what) || !low.includes(x.toLowerCase())), `device ${d.n}: the key stands somewhere, written as ${what}`); }
    assert.ok(prize || keys.length > 0);
  } finally {
    for (const [key] of keys) key.fill(0);
    for (const d of devices) { if (SHOTS && !d.page.isClosed()) await d.shot('end').catch(() => {}); await d.ctx.close(); }
    await s.close();
  }
}
/** What the chain got of a player, in order. */
const sent = (s, own) => s.sentBy(own).map(x => [x.name, x.err]), swaps = (s, own) => s.sentBy(own).filter(x => x.name === 'SetSession' && x.err === null).length;

/** From one device to the other, from the first card to the way home. */
const there = ([from, one_], [to, two_]) => async ({ s, w, device, remember }) => {
  const one = await device(from, one_()), key = await one.begin(HOME, true); assert.deepEqual(await one.keeps(), ['copy']);
  s.to(32, 400); await one.open();
  // ---- saved, which nobody claims before it was read back
  await one.page.locator(FIRST).waitFor(); await one.show(FIRST); await one.shot('first-card'); await one.say('first card');
  const file = await one.save(FIRST), f = await remember(file, key.own); assert.deepEqual([f.cluster, f.program, f.season, f.number, f.page], ['devnet', w.program, w.address, '4', s.url]);
  await one.says('it is not called saved yet', /確かめるまで、保存できたかは分かりません。/); await one.shot('not-checked'); assert.deepEqual(await one.keeps(), ['copy']);
  await one.choose(FIRST, 'check', file); await one.says('checked', /確かめました。このファイルで、この村に戻れます。/); await one.show(FIRST); await one.shot('checked'); assert.deepEqual(await one.keeps(), ['file'], 'the copy is gone');
  await one.ready(); await one.page.locator('[data-act="home-begin"]').first().click(); await one.go('holding'); await one.show(CARD); await one.shot('card'); assert.match(await one.page.locator(CARD).innerText(), /この村の鍵[\s\S]*確かめ/); assert.equal(await one.at(CARD, 'save').count(), 0);
  assert.deepEqual(sent(s, key.own), [], 'none of it is an order');
  // ---- a browser that knows nothing
  const two = await device(to, two_()); await two.open(); await two.at(WAY, 'open').waitFor(); await two.show(WAY); await two.shot('start'); assert.match(await two.text(), /復元ファイルを保存できます。/);
  // (an address as long as one may be, without a break: it stays inside the screen, and the question with it)
  { const g = await readRecovery(new Uint8Array(readFileSync(file))), long = join(dir, `long-${to}.txt`); writeFileSync(long, await writeRecovery({ ...g, page: `https://${'a'.repeat(60)}.${'b'.repeat(23)}.example` }, g.key)); g.key.fill(0);
    await two.choose(WAY, 'open', long); await two.says('it is asked about', /別のアドレス（https:\/\/a{60}\.b{23}\.example）/); await two.show('[data-recovery-page]'); await two.shot('long-address');
    // every line of it ends on the plate and in the window; and this looks where it has to: without its one line of style it does not
    assert.deepEqual(await two.page.evaluate(at => {
      const plate = document.querySelector(at), edge = Math.min(innerWidth, plate.getBoundingClientRect().right) + 1, said = plate.querySelector('[data-recovery-page]');
      const over = () => { const r = document.createRange(); r.selectNodeContents(plate); return [...r.getClientRects()].filter(x => x.width > 0 && x.right > edge).length; };
      const now = over(); said.classList.remove('addr'); const without = over(); said.classList.add('addr'); return [now, without > 0];
    }, PANEL), [0, true]); await two.at(PANEL, 'stop').click(); }
  await two.choose(WAY, 'open', file); await two.says('whose village it is', /に戻りますか？/); await two.show(PANEL); await two.shot('asks'); await two.say('asks');
  assert.deepEqual([sent(s, key.own), await two.keeps()], [[], []], 'nothing is changed or kept before the press'); assert.equal(await two.page.locator('[data-recovery-page]').count(), 0, 'saved at this address');
  await two.at(PANEL, 'back').click(); await two.moves(key.own); await until('the world has the new order key', async () => sent(s, key.own).length === 1); await two.ready(); await two.shot('back'); await two.say('back');
  const [x] = s.sentBy(key.own), now = w.player(key.own).session; assert.deepEqual([x.name, x.err, x.signers[1], x.payer === key.own], ['SetSession', null, key.own, false], 'signed by the village\'s key, paid by the operator'); assert.notEqual(now, key.play);
  assert.deepEqual(await two.keeps(), ['also', 'file'], 'no copy of the key: this file is the one there is');
  // (its village has not been used yet: the first card stands here too, without a word of a file that could be made)
  if (await two.page.locator('[data-act="home-begin"]').count()) { assert.equal(await two.at('#panel', 'save').count(), 0); await two.page.locator('[data-act="home-begin"]').first().click(); }
  await two.go('holding'); await two.build(); await until('its order has landed', async () => sent(s, key.own).length === 2); assert.deepEqual(sent(s, key.own)[1], ['Build', null]); assert.equal(s.sentBy(key.own)[1].signers[1], now, 'this device\'s own order key'); await two.shot('built');
  await two.show(CARD); assert.match(await two.page.locator(CARD).innerText(), /復元ファイルで戻りました。/); await two.shot('card');
  // ---- the first device
  await one.says('it says who moves the village', OTHER_DEVICE); await one.show('[data-recovery-mover]'); await one.shot('other-device');
  const posts = one.sent.filter(r => /^POST .*\/(act|relay|march)/.test(r)).length; await one.build(); await one.says('an order is refused in words, with the way out', /この命令は送れません。動かす端末は、村のタブのいちばん上で替えられます。/); await one.shot('refused');
  { const red = one.page.locator('[data-order="notSent"]').first(); await red.waitFor({ state: 'attached' }); const text = await red.innerText(); assert.match(text, /この村は、いまは別の鍵で動いています。このブラウザからは送れません。/); assert.doesNotMatch(text, /ウォレット/); await one.show('[data-order="notSent"]'); await one.shot('red-card'); }
  assert.deepEqual([sent(s, key.own).length, one.sent.filter(r => /^POST .*\/(act|relay|march)/.test(r)).length], [2, posts], 'nothing was sent');
  await one.at('#panel', 'take').click(); await one.says('asked once more', /そちらからは動かせなくなります/); await one.shot('sure'); await one.at('#panel', 'yes').click();
  await until('it is this device\'s again', async () => w.player(key.own).session === key.play); await until('and nothing is said of another', async () => !await one.told()); await one.shot('taken-back');
  await two.says('now the other one is told', OTHER_DEVICE); await two.shot('other-device'); assert.deepEqual(sent(s, key.own).map(y => y[0]), ['SetSession', 'Build', 'SetSession']);
};
const here = () => browser, apple = () => safari;
for (const [from, to] of [['desktop', 'phone'], ['phone', 'desktop']]) test(`${from} to ${to}: the file is saved under the first card and checked; on the other device it opens the village, which moves there from then on; the first one says so, and takes it back`, { timeout: 280_000 }, () => story(`${from}-to-${to}`, there([from, here], [to, here])));
for (const [what, a, b] of [['Safari to Chrome', apple, here], ['Chrome to Safari', here, apple]]) test(`${what}: a file that one engine wrote opens the village in the other`, { timeout: 280_000, skip: SAFARI ? false : 'W4_SAFARI=1: needs WebKit' }, () => story(what.toLowerCase().replaceAll(' ', '-'), there(['phone', a], ['desktop', b])));

// (everywhere else the test calls what makes the key; here a player presses, so what the page says to it at that moment is played too)
for (const prize of [false, true]) test(`Start is pressed ${prize ? 'where the gateway says that the world has a prize: the locked key alone is made, and no file is offered' : 'in a world without a prize: the copy lies beside the key, and the file made of it is the village\'s'}`, { timeout: 280_000 }, () => story(`start-pressed${prize ? '-prize' : ''}`, async ({ s, w, device, remember }) => {
  const d = await device('phone'); await d.open(); await d.at(WAY, 'open').waitFor(); assert.equal(/復元ファイルを保存できます。/.test(await d.text()), !prize); assert.deepEqual(await d.keeps(), [], 'looking makes no key');
  await d.page.locator(`[data-act="pick-faction"][data-f="${HOME.nation}"]`).first().click(); await d.page.locator('[data-act="guest-join"]:not([disabled])').first().click();
  await until('the page goes on with its key', async () => !!(await d.state()).play); assert.deepEqual(await d.keeps(), [prize ? 'file' : 'copy']); await d.shot('pressed');
  const { address: own, play } = await d.state(); w.join({ wallet: own, session: play, nation: HOME.nation, granted: true }); w.found({ wallet: own, ...HOME }); s.to(32, 400); await d.open(); await d.moves(own); await d.ready(); await d.page.locator('[data-act="home-begin"]').first().waitFor();
  if (!prize) { await d.page.locator(FIRST).waitFor(); await remember(await d.save(FIRST), own); return; }
  await d.page.waitForTimeout(3_000); assert.equal(await d.page.locator(FIRST).count(), 0); await d.shot('first-card'); await d.page.locator('[data-act="home-begin"]').first().click(); await d.go('holding'); await d.show(CARD); await d.shot('card');
  const card = await d.page.locator(CARD).innerText(); assert.match(card, /この村を開けるのは、このブラウザだけです。/); assert.doesNotMatch(card, /ファイルを(保存|作れません)/); for (const what of ['save', 'share', 'check', 'show']) assert.equal(await d.page.locator(`#panel [data-do="${what}"]`).count(), 0, what);
}, { prize }));

test('two villages in one browser: a file opens the second, the first is put aside and opens again, and each has its own file; a strange address is asked about; what is no file, or not whole, is said to be so', { timeout: 280_000 }, () => story('two-villages', async ({ s, w, device, remember }) => {
  const one = await device('phone'), a = await one.begin(HOME); s.to(32, 400); await one.open('holding');
  // (saved, and the page is opened anew before the file was read back: it can be checked then too)
  const file = await one.save(CARD); await remember(file, a.own); await one.open('holding'); await one.show(CARD); await one.shot('opened-anew'); assert.deepEqual(await one.keeps(), ['copy']);
  await one.choose(CARD, 'check', file); await one.says('the file is checked', /確かめました。このファイルで、この村に戻れます。/); assert.deepEqual(await one.keeps(), ['file']);
  const two = await device('desktop'), b = await two.begin(OTHER); await two.open('holding'); await two.show(CARD); await two.shot('card');
  // ---- files that open nothing
  const text = readFileSync(file, 'utf8'), put = (what, x) => { const to = join(dir, what); writeFileSync(to, x); return to; }, end = text.lastIndexOf('village-key');
  for (const [what, x, says] of [['a note', put('note.txt', 'Hello'), /これは復元ファイルではありません。「wylls-world4-recovery」で始まる名前のファイルを選んでください。/], ['cut short', put('short.txt', text.slice(0, end + 30)), /この復元ファイルは、途中が変わっているか、欠けています。/], ['two of them', put('two.txt', `${text}\r\n${text}`), /復元ファイルが2つ以上入っています。/]]) {
    await two.choose(CARD, 'open', x); await two.says(what, says); await two.show(`${CARD} [role="alert"]`); await two.shot(what.replaceAll(' ', '-')); await two.at(CARD, 'stop').click();
  }
  // ---- saved at another address: asked, not refused; its address is text and no link
  const f = await readRecovery(new Uint8Array(readFileSync(file))), far = 'https://world4.elsewhere.example', moved = join(dir, 'moved.txt'); writeFileSync(moved, await writeRecovery({ ...f, page: far }, f.key)); f.key.fill(0);
  await two.choose(CARD, 'open', moved); await two.says('it is asked about', /このファイルは、別のアドレス（https:\/\/world4\.elsewhere\.example）で保存されました。覚えのないアドレスなら、この村は、ほかの人にも動かせるかもしれません。/); await two.show('[data-recovery-page]'); await two.shot('another-address'); await two.say('another address');
  assert.equal(await two.page.locator('a[href*="elsewhere"]').count(), 0); assert.ok(!two.said.some(x => x.includes('elsewhere')), 'not in the console');
  assert.match(await two.page.locator(CARD).innerText(), /いま開いている村も、このブラウザに残ります。/); assert.deepEqual(await two.keeps(), ['copy']);
  // ---- the page begins anew as that village's, and takes nothing over by itself
  await two.at(CARD, 'back').click(); await two.moves(a.own); await two.ready(); assert.deepEqual(await two.keeps(), ['also', 'copy', 'file']); assert.deepEqual([sent(s, a.own), sent(s, b.own)], [[], []]);
  await two.go('holding'); await two.says('it says who moves it', OTHER_DEVICE); await two.show('[data-recovery-mover]'); await two.shot('opened'); await two.take(); await until('it is moved from here', async () => swaps(s, a.own) === 1); await until('nothing is said of another', async () => !await two.told());
  // ---- the first village is still here, with its own order key and its own copy
  await two.show(`${CARD} [data-do="other"]`); await two.shot('both'); assert.match(await two.page.locator(CARD).innerText(), /このブラウザにある、ほかの村/); await two.at(CARD, 'other').click(); await two.moves(b.own); await two.ready();
  await two.go('holding'); await two.build(); await until('its order has landed', async () => sent(s, b.own).length === 1); assert.deepEqual(sent(s, b.own), [['Build', null]]); assert.equal(s.sentBy(b.own)[0].signers[1], b.play, 'the order key it began with'); assert.equal(await two.told(), false);
  await two.keep(b.own); assert.deepEqual(await two.keeps(), ['also', 'file', 'file']); await two.shot('own-file');
}));

test('something goes wrong on the way: the day\'s orders are used up, the tab is closed, the answer is lost, the village was taken; each time the page says what is so, and the next press goes on from there', { timeout: 280_000 }, () => story('on-the-way', async ({ s, w, device, on }) => {
  const one = await device('desktop'), key = await one.begin(HOME); s.to(32, 400); await one.open('holding'); const file = await one.keep(key.own);
  await one.build(); await until('the one order of the day is used', async () => sent(s, key.own).length === 1);
  // ---- the operator pays no more today: the village is open here and nothing was sent; when it can go is said
  const two = await device('phone'); await two.open(); await two.back(file); await two.moves(key.own); await two.says('why not now', /運営が手数料を立て替える命令の枠は、いまは空いていません。/); await two.say('used up'); await two.shot('used-up'); assert.equal(swaps(s, key.own), 0);
  await two.ready(); await two.go('holding'); await two.says('another device still moves it', OTHER_DEVICE); await two.shot('still-the-other');
  await on(DAY); await two.take(); await until('the next day it goes', async () => swaps(s, key.own) === 1); await until('and it is said no more', async () => !await two.told()); await two.shot('next-day');
  // ---- the tab is closed after the press, before anything was sent: the village is kept, and nothing is claimed
  await on(DAY); const three = await device('desktop'); await three.open(); await three.ctx.route('**/gw/f/relay', r => (r.request().method() === 'POST' ? three.page.close() : r.fallback())); await three.back(file).catch(() => {}); await until('the tab is closed', () => three.page.isClosed());
  await three.ctx.unroute('**/gw/f/relay'); await three.tab(); await three.open('holding'); await three.moves(key.own); await three.says('the other one moves it', OTHER_DEVICE); assert.deepEqual([await three.keeps(), swaps(s, key.own)], [['also', 'file'], 1]); await three.shot('after-the-closed-tab');
  await three.take(); await until('it goes on from there', async () => swaps(s, key.own) === 2); await until('nothing is said of another', async () => !await three.told());
  // ---- it lands, and the answer is lost: the world's own record is looked at until it tells
  await on(DAY); await two.says('the phone is told', OTHER_DEVICE); let landed = false, unread = 2;
  await two.ctx.route('**/gw/f/relay', async r => { if (r.request().method() !== 'POST') return r.fallback(); await r.fetch(); landed = true; await r.abort('connectionreset'); });
  await two.ctx.route('**/h/me/**', r => (landed && unread-- > 0 ? r.abort('connectionreset') : r.fallback()));
  await two.take(); await until('the world was asked three times', async () => unread < 0); await two.says('it is found out', /動かす端末の切り替えを、世界が受け付けました。/); await two.shot('found-out'); assert.deepEqual([swaps(s, key.own), unread < 0], [3, true]); assert.equal(w.player(key.own).session, (await two.state()).play); assert.equal(await two.told(), false);
  // ---- the same, and the world cannot be read either: nobody knows, which is what the page says, until it can be read again
  await on(DAY); await three.says('the other one is told', OTHER_DEVICE); await three.take(); await until('it is taken there', async () => swaps(s, key.own) === 4); await on(DAY); await two.says('the phone is told again', OTHER_DEVICE);
  landed = false; unread = 1e9; await two.take(); await two.says('nobody knows', /命令が世界に届いたかどうかは、まだわかりません。/); assert.equal(await two.page.locator('.tx-refused').count(), 0, 'it is not called a failure'); await two.shot('nobody-knows'); await two.say('nobody knows');
  unread = 0; await until('the next reading shows it', async () => !await two.told()); await two.shot('it-had-landed'); assert.equal(swaps(s, key.own), 5, 'once'); await two.ctx.unroute('**/h/me/**'); await two.ctx.unroute('**/gw/f/relay');
  // ---- the village was taken: the player's record is still there, and opens
  await on(DAY); w.lose(key.own); const four = await device('phone'); await four.open(); await four.choose(WAY, 'open', file); await four.says('no village', /エンバーの住民に戻りますか？いまは村がありません。/); await four.show(PANEL); await four.shot('no-village'); await four.at(PANEL, 'back').click();
  await until('it lands all the same', async () => swaps(s, key.own) === 6); await until('the page is that player\'s', async () => (await four.state()).address === key.own); await four.say('without a village'); await four.shot('without-a-village'); assert.equal((await four.state()).villages, 0);
}, { ordersADay: 1 }));

test('two devices press in the same moment: the world has one of them, each page says the truth, and the other can take it; a renewal that had begun does not take it back', { timeout: 280_000 }, () => story('same-moment', async ({ s, w, device }) => {
  const one = await device('desktop'), key = await one.begin(HOME); s.to(32, 400); await one.open('holding'); const file = await one.keep(key.own);
  const two = await device('phone'), three = await device('desktop'); for (const d of [two, three]) { await d.open(); await d.choose(WAY, 'open', file); await d.at(PANEL, 'back').waitFor(); }
  await Promise.all([two, three].map(d => d.at(PANEL, 'back').click())); await Promise.all([two, three].map(d => d.moves(key.own)));
  for (const d of [two, three]) { await d.ready(); await d.go('holding'); }
  // (both went out, or the second saw the first in time and sent nothing)
  const holds = async d => (await d.state()).play === w.player(key.own).session; await until('one of the two moves it', async () => (await holds(two)) !== (await holds(three)));
  const [mine, its] = (await holds(two)) ? [two, three] : [three, two]; assert.ok([1, 2].includes(swaps(s, key.own)));
  await its.says('the one says it is the other', OTHER_DEVICE); await one.says('so does the first device', OTHER_DEVICE); await until('and nothing is said here', async () => !await mine.told()); await mine.shot('it-moves-here'); await its.shot('it-moves-there');
  // ---- its order key ends in two days: this page is about to name a later end, on a reading from before the other one took over
  const before = swaps(s, key.own); w.player(key.own).sessionExpiry = Math.floor(s.clock.t) + 2 * DAY; let let_go, held = 0; const gate = new Promise(r => { let_go = r; });
  await mine.ctx.route('**/h/me/**', async r => { if (held++) return r.fallback(); const was = await r.fetch(); await gate; await r.fulfill({ response: was }); }); await until('a reading is under way', () => held > 0);
  await its.take(); await until('the other one took it', async () => swaps(s, key.own) === before + 1); const now = w.player(key.own).session; let_go();
  await mine.says('it is told', OTHER_DEVICE); await new Promise(r => setTimeout(r, 6_000)); assert.deepEqual([swaps(s, key.own), w.player(key.own).session], [before + 1, now], 'nothing was taken back'); assert.ok(w.player(key.own).sessionExpiry > s.clock.t + 25 * DAY); await mine.shot('told');
}));

/** Where a tile of the map is on the screen now, once the map stands still (as in w4-play.screen.mjs). */
const tileAt = (page, at) => page.evaluate(async at => {
  const { FrontierMap } = await import('/frontier/map/fmap.mjs'), { tileHex } = await import('/frontier/fgeo.mjs'), { project } = await import('/map.mjs'), P = FrontierMap.prototype, draw = P.draw;
  if (!window.__map) { P.draw = function (...a) { window.__map = this; return draw.apply(this, a); }; for (let i = 0; i < 80 && !window.__map; i++) { window.dispatchEvent(new Event('resize')); await new Promise(r => setTimeout(r, 50)); } P.draw = draw; }
  const m = window.__map; for (let still = 0, i = 0; still < 10 && i < 300; i++) { await new Promise(r => requestAnimationFrame(r)); still = m.cam.moving || m.reachFly ? 0 : still + 1; }
  const h = tileHex(at.p, at.q, at.tile), c = project(h.q, h.r), x = m.project(c.x, c.y); return { x: x.x, y: x.y, on: document.elementFromPoint(x.x, x.y)?.tagName ?? null };
}, at);
test('an army is on its way when the player changes the device, and the keeper comes late for it: the new device shows it without its goal, then what became of it', { timeout: 280_000 }, () => story('army-under-way', async ({ s, w, device, on }) => {
  const one = await device('desktop'), key = await one.begin(HOME); s.to(32, 400); await one.open('holding', `${HOME.p},${HOME.q},${w.villages()[0].tile},1.0`); const file = await one.keep(key.own);
  await one.go('hosts'); await one.page.locator('[data-act="compose"]').first().click(); await one.page.locator('#mc-title').waitFor({ state: 'attached' });
  const x = await tileAt(one.page, { ...CASTLE, tile: w.castle(CASTLE.p, CASTLE.q).tile }); assert.equal(x.on, 'CANVAS'); await one.page.mouse.move(x.x, x.y); await one.page.mouse.down(); await one.page.waitForTimeout(90); await one.page.mouse.up();
  await one.page.locator('[data-act="march-send"]:not([disabled]), [data-act="march-send-wait"]:not([disabled])').first().click(); await until('it has left', async () => sent(s, key.own).length === 1); assert.deepEqual(sent(s, key.own), [['Depart', null]]); const arrive = w.transits(key.own)[0].arriveBell;
  // ---- the new device
  const two = await device('phone'); await two.open(); await two.back(file); await two.moves(key.own); await until('it is moved from here', async () => swaps(s, key.own) === 1); await two.ready(); await two.go('marches'); await two.says('an army is on its way', /この端末には封の控えがありません。/); await two.shot('on-its-way'); await two.say('on its way');
  // ---- the keeper misses its first round, and comes within its time
  w.late(200); while (s.clock.t < s.clockAt(arrive + 1, 120)) await on(Math.min(60, Math.max(1, s.clockAt(arrive + 1, 120) - s.clock.t))); assert.equal(w.battles.size, 0);
  await until('the page is at that turn', () => two.page.evaluate(async t => (await import('/frontier/fstate.mjs')).FS.nowBell >= t, arrive + 1)); await two.shot('late'); await two.say('late'); assert.doesNotMatch(await two.text(), /失敗しました|開けません/);
  while (s.clock.t < s.clockAt(arrive + 2, 30)) await on(60); assert.ok(w.battles.has(`${CASTLE.p},${CASTLE.q},${arrive}`));
  await two.go('hosts'); await two.says('what is left of it', /槍兵 4\d\d/); await two.shot('what-is-left');
  await two.go('more'); await two.says('what became of it', /進軍の結果：戦場に残った\s*（あなた）/); await two.shot('fought'); await two.say('fought');
}));
