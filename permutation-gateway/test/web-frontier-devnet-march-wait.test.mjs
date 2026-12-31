// devnet-page-war-2 (§6.5 of devnet-page-war): on a verified devnet season the march card no longer stands disabled while
// the page's own read of the home province (the herald's fold) lags the chain — in real time on devnet. With the connected
// wallet (controller.mjs `marchWaitOn`, `FS.marchWaitOn`), a press while ONLY the province's settling blocks the order arms
// ONE waiting send of that exact order (flocalplay-pending.mjs, the same driver as local play's test march and #117's
// pattern): it re-reads the province (one read at a time, at most every DEVNET_WAIT_REFRESH_MS), sends once when every
// check passes — the wallet signs then —, or withdraws and says why. Nothing is signed or sent while it waits.
// Pure rendering and the pure driver; no key, no process, no network.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang, L } from '../../permutation-server/web/lang.mjs';
import { hostId } from '../../permutation-server/web/frontier/faddr.mjs';
import { baseProduction } from '../../permutation-server/web/frontier/fland.mjs';
import { KEEP_4_M1, STANDINGS_BEFORE, keepAt, recordAt } from '../../permutation-server/web/frontier/hud/handdemo-data.mjs';
import { render as marchCard, settleForecast } from '../../permutation-server/web/frontier/hud/marchcard.mjs';
import { compareKey, forecastKey } from '../../permutation-server/web/frontier/hud/forecast.mjs';
import * as P from '../../permutation-server/web/frontier/flocalplay-pending.mjs';
import { tipOptions } from '../../permutation-server/web/frontier/fmarch.mjs';
import { setTurnTerms, setWarLeft } from '../../permutation-server/web/frontier/clock.mjs';
import { setMatch } from '../../permutation-server/web/frontier/matchturn.mjs';
afterEach(() => { setLang('ja'); setTurnTerms(false); setWarLeft(null); setMatch(null); });
const CJK = /[\u3040-\u30ff\u3400-\u9fff]/;
const BANNED_EN = /\bbell \d|\bsecret|beacon|\bsettle[ds]?\b|settlement|\bseed\b|site ticket|keeper|lamport/i;
const HOME = (extra = {}) => ({ p: 2, q: 0, site: 2, gen: 0, tile: 20, faction: 0, state: 2, order: 1, tier: 0, flags: 0, production: baseProduction(0), upkeep: Array(8).fill(0n), stores: [], reserve: Array(8).fill(0), queue: [],
  transit: [{ state: 0 }], explore: { state: 0 }, lastOwnerAction: 1000n, finalTs: 1n, shieldUntil: 0n, ...extra });
const entry = (extra = {}) => ({ id: hostId({ p: 2, q: 0, site: 2, gen: 0, seq: 1 }), unit: 0, state: 1, tile: 20, troops: 500000, staminaValue: 120, staminaBell: 10, readyBell: 10, pendOp: 0, fromBell: 10, ...extra });
const SEASON = { programVersion: 3, layoutVersion: 2, endBell: 96, bellSecs: 600, dormantAfterSecs: 86400, releaseAfterSecs: 172800, minLead: 2, maxLead: 72, conquestParams: { keepBells: 72 },
  minRevealPriorityMilli: 1000, revealCuLimit: 200000, revealLoadedLimit: 64000, marchFee: 0n, sealBond: 0n };
const fs = ({ bell = 10, entries = [entry()], resolvedNext = bell, extra = {} } = {}) => ({ mode: 'play', season: SEASON, citizen: { faction: 0 }, holdings: [HOME()], nowBell: bell, chain: { now: () => 1000 }, land: { stage: 'final' }, inFlight: 0,
  provinces: new Map([['2,0', { province: { p: 2, q: 0, resolvedNext, entries, ticketCohorts: [] } }]]),
  conquest: { status: 'ready', keeps: new Map([['4,-1', keepAt(KEEP_4_M1, bell)]]), history: new Map([['4,-1', recordAt(KEEP_4_M1, bell)]]), standings: STANDINGS_BEFORE, final: null, events: [] }, ...extra });
const route = (hexes, provinces, secs) => ({ hexes, provinces: Array.from({ length: provinces }, (_, i) => i), secs });
const LOCAL = Object.freeze({ address: 'W', programId: 'P', seasonAddress: 'S', cluster: 'localnet' });
// the province is at turn 10 while the world is at turn 12: behind
const LATE = { bell: 12, resolvedNext: 10 };
const withCompose = s => { const k = s.conquest.keeps.get('4,-1');
  s.compose = { holding: s.holdings[0], host: { ...entry(), troops: 500, tile: 20, unit: 0 }, origin: { p: 2, q: 0 }, stance: 1, retreat: 'never', ratio: null, tip: '0', quick: [], dest: { p: 4, q: -1, tile: k.tile }, route: { ...route(13, 3, 1800), dirs: [] }, arriveBell: s.nowBell + 2 }; return s; };
const TRIAL = { localPlay: { ...LOCAL, march: { trialEntry: true }, worldEndsAt: 9e15 }, localMarch: { open: true } };
const card = s => String(marchCard(withCompose(s)));
const footer = m => /<footer class="order-foot">[\s\S]*?<\/footer>/.exec(m)?.[0] ?? '';
// the footer's action buttons (after the order's summary line), in order: act and whether it is off
const acts = f => [...(/<div class="actions order-acts">[\s\S]*$/.exec(f)?.[0] ?? '').matchAll(/<button type="button" class="([^"]*)" data-act="([^"]+)"([^>]*)>/g)].map(x => `${x[2]}${/disabled/.test(x[3]) ? ':off' : ''}`);
const shape = f => acts(f).map(a => a.replace(':off', ''));

// (a whole order: a one-step path and the lowest preset tip, so that only the settling can block it)
const valid = s => { withCompose(s); s.compose.route = { ...s.compose.route, dirs: [0], provinces: [{ p: 2, q: 0 }, { p: 4, q: -1 }] }; s.compose.tip = String(tipOptions(SEASON)[0].lamports); return s; };
const vcard = s => String(marchCard(valid(s)));
const DEVNET = { devnetPlay: { relay: 'http://127.0.0.1:41575', seasonId: '1' }, marchWaitOn: true, localPlay: null };
const src = name => readFileSync(new URL(`../../permutation-server/web/frontier/${name}`, import.meta.url), 'utf8');

test('devnet page: the card waits instead of standing disabled while the home read lags — one footer shape, the main button on', () => {
  const ready = footer(vcard(fs({ extra: DEVNET })));
  const lagging = footer(vcard(fs({ ...LATE, extra: DEVNET })));
  const s = valid(fs({ ...LATE, extra: DEVNET })); s.compose.pending = { intent: 'x', armedBell: 12, untilBell: 14 };
  const waiting = footer(String(marchCard(s)));
  for (const f of [ready, lagging, waiting]) {
    assert.deepEqual(shape(f), ['march-send-wait', 'march-wait-cancel', 'compose-close'], 'the same buttons in the same places');
    assert.match(f, /class="order-irrev order-devnet-rule"/, 'the devnet line: the wallet signs only when it sends');
    assert.doesNotMatch(f, /data-act="march-send"[ >]/);
  }
  assert.deepEqual(acts(lagging), ['march-send-wait', 'march-wait-cancel:off', 'compose-close'], 'the home read lags (NotResident): the main button is ON');
  assert.deepEqual(acts(waiting), ['march-send-wait:off', 'march-wait-cancel', 'compose-close'], 'waiting: main off, cancel on (no second press, no spam)');
  // the same card without the devnet lane (an ordinary page): the seal stays disabled while the province lags, as before
  const general = footer(vcard(fs({ ...LATE })));
  assert.deepEqual(acts(ready), ['march-send-wait', 'march-wait-cancel:off', 'compose-close'], 'ready: on');
  assert.deepEqual(acts(general), ['march-send:off', 'compose-close']);
});

test('devnet page: a problem that is not the settling still blocks (the waiting send is only for NotResident / NotFinal)', () => {
  const s = valid(fs({ extra: DEVNET, entries: [entry({ readyBell: 50 })] })); s.compose.host = { ...s.compose.host, readyBell: 50 };
  const f = footer(String(marchCard(s)));
  assert.equal(acts(f)[0], 'march-send-wait:off', 'Cooldown: not pendable, the main button is off');
  assert.equal(P.pendable(['NotResident']), true); assert.equal(P.pendable(['NotResident', 'Cooldown']), false);
});

test('the driver on a devnet look: waits while only the settling blocks, sends ONCE when the read catches up, reads are bounded', async () => {
  let t = 0, timer = null; const sent = [], withdrawn = [];
  let problems = ['NotResident'], reads = 0;
  const intent = P.intentOf({ world: 'devnet:http://127.0.0.1:41575:1', wallet: 'W', holding: { p: 2, q: 0, site: 2, gen: 0 }, host: { id: 7n, troops: 400, unit: 0, tile: 20 }, origin: { p: 2, q: 0 },
    m: { route: { dirs: [1, 2], provinces: [{ p: 2, q: 0 }] }, dest: { p: 2, q: 0, tile: 30 }, arriveBell: 21, stance: 0, retreat: { choice: 'never', ratio: null }, tip: 1000n } });
  assert.ok(intent, 'a devnet world id makes an intent');
  assert.equal(P.intentOf({ world: null, wallet: 'W', holding: {}, host: {}, origin: {}, m: {} }), null, 'no world: nothing can be armed');
  // the controller's devnet refresh: at most one herald read per DEVNET_WAIT_REFRESH_MS (5 s), whatever the driver's tick
  let last = -Infinity;
  const refresh = () => { if (t - last < 5_000) return Promise.resolve(); last = t; reads += 1; return Promise.resolve(); };
  const d = P.createPendingDriver({
    look: () => ({ intent, problems, nowBell: 19, open: true, held: false, busy: false, sameCard: true, keyAlive: true, endsAt: 1e15 }),
    refresh, send: () => sent.push(t), withdrawn: (_c, why) => withdrawn.push(why), now: () => t,
    setTimer: f => { timer = f; return 1; }, clearTimer: () => { timer = null; },
  });
  assert.equal(d.arm({ id: 'card' }, P.armPending({ intent, nowBell: 19 })), true);
  const flush = () => new Promise(r => setImmediate(r));
  for (; t < 120_000; t += 100) { timer?.(); await flush(); }
  assert.equal(sent.length, 0, 'nothing sent while the home read lags');
  assert.ok(reads <= 25 && reads >= 20, `about one read per 5 s over 2 min, not one per tick: ${reads}`);
  problems = [];
  timer?.();
  assert.equal(sent.length, 1, 'sent once the read caught up');
  for (let i = 0; i < 50; i++) timer?.();
  assert.equal(sent.length, 1, 'never twice');
  assert.deepEqual(withdrawn, []);
});

test('the controller: the devnet lane arms through the same driver; the wallet signs only in the ordinary send', () => {
  const c = src('controller.mjs');
  assert.match(c, /const devnetMarchWait = \(\) => !localPlay && !!devnetPlay && devnetGate\(\)\.ok === true;/);
  assert.match(c, /const world = localPlay \? localPlay\.march\?\.instance \?\? null : devnetPlay \? `devnet:\$\{devnetPlay\.relay\}:\$\{devnetPlay\.seasonId\}` : null;/);
  assert.match(c, /Object\.defineProperty\(FS, 'marchWaitOn', \{ configurable: true, enumerable: false, get: marchWaitOn \}\);/);
  assert.match(c, /send: card => \{ card\.pending = null; FS\.lastAct = \{ kind: 'act', name: 'march-send', data: \{\} \}; return sendTheMarch\(\); \},/, 'the send is the ordinary single send (the devnet sender, one wallet signature)');
  const block = c.slice(c.indexOf('const localMarchTrial = '), c.indexOf('async function sendTheMarch()'));
  assert.doesNotMatch(block, /sign[T]ransaction|send[T]ransaction|\/f\/devnet-play/, 'nothing in the wait signs or sends');
});

test('JA/EN: the devnet waiting texts', () => {
  const ja = [L`このページが読む州の決着が遅れていても、押せば待ちます。送るときにだけウォレットが署名を求めます。待っているあいだは何も署名せず、何も送りません。`,
    L`送信待ちです。このページが読む州のターンの決着が追いつき次第、この命令を1回だけ送ります。そのときウォレットが署名を求めます（ターン ${14} まで。取り消せます）。`,
    L`この州の決着の読み取りが ${3} ターン遅れています（世界の進行とこのページの読み取り先が追いつくのを待っています）。送信待ちはそのまま続け、州が追いつき次第${L`この命令`}を1回だけ送ります。そのときウォレットが署名を求めます。押し直す必要はありません（取り消せます）。`];
  for (const x of ja) assert.match(x, CJK);
  setLang('en');
  const en = [L`このページが読む州の決着が遅れていても、押せば待ちます。送るときにだけウォレットが署名を求めます。待っているあいだは何も署名せず、何も送りません。`,
    L`送信待ちです。このページが読む州のターンの決着が追いつき次第、この命令を1回だけ送ります。そのときウォレットが署名を求めます（ターン ${14} まで。取り消せます）。`,
    L`この州の決着の読み取りが ${3} ターン遅れています（世界の進行とこのページの読み取り先が追いつくのを待っています）。送信待ちはそのまま続け、州が追いつき次第${L`この命令`}を1回だけ送ります。そのときウォレットが署名を求めます。押し直す必要はありません（取り消せます）。`];
  for (const x of en) { assert.doesNotMatch(x, CJK, x); assert.doesNotMatch(x, BANNED_EN, x); }
  assert.match(en[1], /until turn 14/); assert.match(en[2], /3 behind/);
});

test('the lines over the keys begin with the sentence that decides, that a sent order cannot be taken back: a low window shows only the first of them', () => {
  for (const l of ['ja', 'en']) {
    setLang(l);
    const once = l === 'ja' ? '送った命令は取り消せません。' : 'Once sent, an order cannot be taken back.', own = L`このページが読む州の決着が遅れていても、押せば待ちます。送るときにだけウォレットが署名を求めます。待っているあいだは何も署名せず、何も送りません。`;
    const said = m => [...footer(m).matchAll(/<p class="order-irrev[^"]*">[\s\S]*?<span>([^<]*)<\/span><\/p>/g)].map(x => x[1]), waits = s => { s.compose.pending = { untilBell: 14 }; return String(marchCard(s)); };
    for (const [what, m] of [['a wallet\'s own order', vcard(fs({ extra: DEVNET }))], ['… while its province is behind', vcard(fs({ ...LATE, extra: DEVNET }))], ['… while it waits', waits(valid(fs({ ...LATE, extra: DEVNET })))]]) {
      const [first, second, ...more] = said(m); assert.ok(first?.startsWith(once), `${l}, ${what}: the first words over the keys: ${first}`);
      assert.equal(second, own.replaceAll("'", '&#39;'), `${l}, ${what}: then the page's own line`); assert.deepEqual(more, []); assert.equal(footer(m).split(once).length, 2, `${l}, ${what}: said once`);
    }
    const trial = said(card(fs({ extra: TRIAL }))); assert.equal(trial.length, 1); assert.ok(trial[0].startsWith(once), `${l}, the local test march: ${trial[0]}`);
  }
});

test('what the attack would leave stands in the foot beside the seal with the outlook\'s own word for it, in both languages, an estimate as one; without a forecast nothing is said', () => {
  const s = valid(fs({ extra: DEVNET })), c = s.compose;
  // (a host of another nation stands on the goal: with nobody there the outlook has no forecast cell, and the foot no words)
  assert.doesNotMatch(String(marchCard({ ...s, compose: { ...c, forecast: { ok: true, runs: 12, troops: { min: 500, max: 500, start: 500 }, fates: { Stays: 12 }, key: forecastKey(c) } } })), /mo-fc|残る兵 500|os-left|order-left/);
  s.provinces.set('4,-1', { province: { p: 4, q: -1, resolvedNext: 10, sites: [], siteMirror: [], camp: { state: 0, tile: 0, troops: 0 }, entries: [entry({ id: hostId({ p: 4, q: -1, site: 1, gen: 0, seq: 1 }), tile: c.dest.tile, faction: 5, troops: 100000 })], ticketCohorts: [] } });
  const fc = { ok: true, runs: 12, troops: { min: 30, max: 45, start: 500 }, fates: { Stays: 2, Withdrew: 10 }, key: forecastKey(c) };
  const row = f => /<button type="button" class="order-sum"[\s\S]*?<\/button>/.exec(footer(String(marchCard({ ...s, compose: { ...c, forecast: f } }))))?.[0] ?? '';
  const sum = f => row(f).replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() || null, spoken = f => /aria-label="([^"]*)"/.exec(row(f))?.[1];
  assert.match(sum(fc), /\S 予測 残る兵 30〜45 · 互角$/, 'under the outlook\'s own label: a forecast is never read as a result'); assert.match(spoken(fc), /、構えは[^、]+、予測 残る兵 30〜45、互角$/, 'the row is read out by its label: the label says it too');
  // (once in the row, and last: the place, the turn and the stance stand where they stood without it)
  assert.deepEqual([...row(fc).matchAll(/<span class="os-(main|part[^"]*)">/g)].map(m => m[1]), ['main', 'part', 'part', 'part os-left']);
  // (2026-12-28: an attack that every try loses read "Forecast 480-495 troops left", four fifths of the host, over the send key, and "Outmatched" stood below the fold. The foot says the outlook's word
  //  after its number: every try stays, some do, none does; in the row, in its label, in the line of an open sheet)
  const words = (f, lang) => { setLang(lang); const m = String(marchCard({ ...s, compose: { ...c, forecast: f } })), text = x => x.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(); return [/· (\S+)$/.exec(sum(f))?.[1], /(?:、|, )([^、,]+)$/.exec(spoken(f))?.[1], /· (\S+)$/.exec(text(/<p class="order-left">[\s\S]*?<\/p>/.exec(footer(m))[0]))?.[1], text(/<span class="mo-n">((?:(?!<\/span>)[\s\S])*)<\/span><\/div>\s*<div class="mo-cell mo-fc">/.exec(m)[1])]; };
  for (const [fates, ja, en] of [[{ Stays: 12 }, '優勢', 'Favoured'], [{ Stays: 11, Destroyed: 1 }, '互角', 'Even'], [{ Stays: 1, Withdrew: 11 }, '互角', 'Even'], [{ Withdrew: 7, Bounced: 5 }, '不利', 'Outmatched']]) for (const more of [{}, { estimate: true }]) {
    assert.deepEqual(words({ ...fc, ...more, fates }, 'ja'), Array(4).fill(ja), JSON.stringify(fates)); assert.deepEqual(words({ ...fc, ...more, fates }, 'en'), Array(4).fill(en), JSON.stringify(fates)); setLang('ja');
  }
  // (a castle out of sight: only its garrison was counted; the outlook marks that an estimate, owner Q-LP70-2 (a), and so does this line)
  const est = { ...fc, estimate: true }; assert.match(sum(est), /\S 予測（推定） 残る兵 30〜45 · 互角$/); assert.match(spoken(est), /、予測（推定） 残る兵 30〜45、互角$/);
  for (const f of [null, { ...fc, key: 'another order' }, { ...fc, ok: false, why: 'OutOfSight' }, { ...fc, ok: false, why: 'PalisadeOnRoad' }]) {
    const m = String(marchCard({ ...s, compose: { ...c, forecast: f } })); assert.match(row(f), /class="os-part"/, 'the row itself is there'); assert.doesNotMatch(footer(m), /予測|残る兵|推定|互角|os-left|order-left/, JSON.stringify(f));
    assert.deepEqual([...m.matchAll(/<span class="state-tag state-forecast">([^<]*)<\/span>/g)].map(x => x[1]), f ? ['予測'] : [], `the outlook says why under the plain label: no answer is an estimate, ${JSON.stringify(f)}`);
  }
  setLang('en'); assert.match(sum(fc), /[a-z] Forecast 30–45 troops left · Even$/); assert.match(sum(est), /[a-z] Forecast \(estimate\) 30–45 troops left · Even$/); assert.match(spoken(est), /, Forecast \(estimate\) 30–45 troops left, Even$/); for (const x of [sum(fc), sum(est), spoken(est)]) assert.doesNotMatch(x, CJK);
});

test('the host\'s troops change while the card is open: the forecast and the stances compared are made again, and the old number is said nowhere', () => {
  const s = valid(fs({ extra: DEVNET })), c = s.compose, now = { ...c, host: { ...c.host, troops: 250 } };
  s.provinces.set('4,-1', { province: { p: 4, q: -1, resolvedNext: 10, sites: [], siteMirror: [], camp: { state: 0, tile: 0, troops: 0 }, entries: [entry({ id: hostId({ p: 4, q: -1, site: 1, gen: 0, seq: 1 }), tile: c.dest.tile, faction: 5, troops: 100000 })], ticketCohorts: [] } });
  for (const key of [forecastKey, compareKey]) { assert.notEqual(key(now), key(c)); assert.equal(new Set(Array.from({ length: 1001 }, (_, troops) => key({ ...c, host: { ...c.host, troops } }))).size, 1001, 'one soldier less is another order, at every number from 0 to 1,000'); assert.equal(key({ ...now, host: { ...c.host } }), key(c), 'the same troops read again: nothing is made again'); }
  const troops = { min: 480, max: 495, start: 500 }, fates = { Withdrew: 12 }, made = { forecast: { ok: true, runs: 12, troops, fates, key: forecastKey(c) }, compare: { key: compareKey(c), rows: [0, 1, 2, 3].map(stance => ({ stance, ok: true, runs: 8, troops, fates: { Withdrew: 8 } })) } };
  const before = String(marchCard({ ...s, compose: { ...c, ...made } })), after = String(marchCard({ ...s, compose: { ...now, ...made } }));
  assert.match(footer(before), /残る兵 480〜495/); assert.match(before, /class="mcc-left"/); assert.match(after, /<div class="mo-cell mo-fc">(?:(?!<\/div>)[\s\S])*計算中…/); assert.doesNotMatch(after, /480|495|mcc-left|os-left|order-left/);
});

test('the words stand on the screen once: the foot has them where the outlook\'s own are below the fold, asked of the card as it stands without the foot\'s words', () => {
  // a panel as the page has one: the body is `tall` px high, `low` px while the foot has the words, 0 in a folded sheet; the outlook's words end at `end`
  const ask = ({ end, tall, low = tall, was, scrolled = 0 }) => { const did = [], panel = { dataset: was === undefined ? {} : { low: String(was) } };
    const body = { get clientHeight() { return String(panel.dataset.low) === 'true' ? low : tall; }, scrollTop: scrolled, querySelector: q => (q !== '.mo-fc .mo-v' || end === undefined ? null : { offsetTop: Math.max(0, end - 19), offsetHeight: end ? 19 : 0 }) };
    panel.querySelector = q => (q === '.order-body' ? body : null);
    settleForecast(panel, () => { did.push(`rows ${panel.dataset.low}`); if (scrolled) body.scrollTop = Math.min(body.scrollTop, 500 - body.clientHeight); }); return { did, low: panel.dataset.low, at: body.scrollTop }; };
  const seen = ['rows false'];
  assert.deepEqual(ask({ end: 119, tall: 163 }), { did: seen, low: false, at: 0 }, 'in sight: the outlook says it');
  assert.deepEqual(ask({ end: 119, tall: 106 }), { did: [...seen, 'rows true'], low: true, at: 0 }, 'below the fold: the foot does, and the rows are settled again');
  assert.equal(ask({ end: 164, tall: 163 }).low, false, 'down to the last pixel, and the one that rounding takes: in sight'); assert.equal(ask({ end: 165, tall: 163 }).low, true);
  assert.equal(ask({ end: 0, tall: 0 }).low, true, 'a folded sheet has no body: the foot does');
  // (360 x 800 in English: 376 px with the words in the foot, 408 without. Asked of the card as it stood, the last answer decided, and they stood there twice)
  for (const was of [undefined, false, true]) assert.equal(ask({ end: 376, tall: 408, low: 376, was }).low, false, `the last answer was ${was}`);
  assert.equal(ask({ end: 119, tall: 106, low: 77, scrolled: 423 }).at, 423, 'a body scrolled to its end stays there');
  assert.deepEqual(ask({ was: true }), { did: ['rows true'], low: 'true', at: 0 }, 'no forecast in the drawer: only its rows are settled'); let ran = 0; settleForecast(null, () => { ran += 1; }); assert.equal(ran, 1, 'a page without the drawer');
  // the page asks after each draw, resize and move of the sheet
  const app = src('app.mjs'); assert.match(/function settleSoon\(\) \{[\s\S]*?\n\}/.exec(app)[0], /marchCard\.settleForecast\(\$\('panel'\), settleRows\)/);
  assert.match(app, /\n_G\.addEventListener\?\.\('resize', settleSoon\);\n/); assert.match(app, /\n  settleSoon\(\);\n(?:  \/\/[^\n]*\n)*  if \([^\n]*\) setText\('panel-title', drawerTitle\(d\)\);\n/, 'at the end of a draw of the drawer');
  assert.match(app, /new MutationObserver\(\(\) => \{ settleSoon\(\); setTimeout\(settleSoon, 280\); [^\n]*\}\)\.observe\(sheetEl, \{ attributes: true, attributeFilter: \['data-sheet'\] \}\);/, 'at once, and when the sheet has come to rest');
  const s = valid(fs({ extra: DEVNET })); s.compose.forecast = { ok: true, runs: 12, troops: { min: 30, max: 45, start: 500 }, fates: { Withdrew: 12 }, key: forecastKey(s.compose) };
  s.provinces.set('4,-1', { province: { p: 4, q: -1, resolvedNext: 10, sites: [], siteMirror: [], camp: { state: 0, tile: 0, troops: 0 }, entries: [entry({ id: hostId({ p: 4, q: -1, site: 1, gen: 0, seq: 1 }), tile: s.compose.dest.tile, faction: 5, troops: 100000 })], ticketCohorts: [] } });
  const html = String(marchCard(s)); assert.match(html, /<div class="mo-cell mo-fc">(?:(?!<\/div>)[\s\S])*<strong class="mo-v">残る兵 30〜45<\/strong>/);
  // …and its rules read the answer. The foot has the words twice in its markup, and one of them stands: a part of the summary row (a folded sheet, a desktop's drawer), or a line of its own where the row does not stand (an open sheet, a phone held sideways)
  assert.match(footer(html), /<\/button><p class="order-left"><span class="state-tag state-forecast">予測<\/span><span>残る兵 30〜45<\/span><span>· 不利<\/span><\/p>/, 'the word is a part of its own: where the line is too short it goes to the next one whole');
  const css = src('uplift.css').replace(/\/\*[\s\S]*?\*\//g, ''), rules = re => [...css.matchAll(re)].map(m => m[1].trim());
  assert.deepEqual(rules(/\n *([^{}\n]*\.order-left) \{ display: (?:flex|none);/g), ['.order-foot > .order-left', '.panel[data-low="true"]:not([data-sheet="peek"]) .order-foot > .order-left', '.panel[data-low="true"] .order-foot > .order-left'], 'away, but for an open sheet and a phone held sideways while the words are low');
  assert.deepEqual(rules(/\n *([^{}\n]*\.(?:order-sum|os-left)[^{}\n]*)\{ display: [a-z]+; \}/g).filter(x => !x.includes('.mc-guard-foot')), ['.panel:not([data-sheet="peek"]) .order-foot .order-sum:not(.order-sum-empty)', '.panel[data-sheet="peek"] .order-sum:has(.os-left) > .os-part:not(.os-left)', '#panel-body > .order-empty:has(.quick-dest) > .order-foot > .order-sum', '.panel[data-low="false"] .order-foot .os-left', '.order-foot .order-sum'], 'the row is away in those two, its part where the words are in sight; in the lowest folded sheet the words stand and the turn and the stance make room (and the row of an order without a destination, held sideways: it has none of these words)');
  // (what is moved together to make room for the words is moved for them alone: with the outlook in sight the order stands as it did before the foot had them)
  const all = [...css.matchAll(/\n@media ([^{}]+) \{((?:[^{}]*\{[^{}]*\})*)\s*\}|\n *([^{}@\n]+?) \{ ([^{}\n]*) \}/g)].flatMap(([, when, inner, what, how]) => (when ? [...inner.matchAll(/([^{}\n]+?) \{ ([^{}\n]*) \}/g)].map(m => [when, m[1].trim(), m[2]]) : [['', what, how]]));
  const P = '.panel[data-low="true"]', left = '.order:has(.order-left) .order-foot', sheets = `${P}:where([data-sheet="half"], [data-sheet="full"]:not(:has(.order-foot > .order-local-rule)))`;
  assert.deepEqual(all.filter(r => r[1].includes(':has(.order-left)')), [['', `${P} ${left} > .order-irrev`, 'margin-block: 0;'],
    ['(max-width: 759px)', `${sheets} ${left}`, 'gap: 2px; padding-top: 4px;'], ['(max-width: 759px)', `${sheets}:has(#panel-body > .order) ${left} > .order-acts`, 'padding-top: 4px;'], ['(min-width: 760px)', `${P} ${left}`, 'padding-top: 3px;']]);
  // (a wallet's order on an upright phone: its first sentence made one of its paragraphs a line longer at 390 px, and half of the space between the foot's parts pays for it. Before the rules above in
  //  the sheet: a half-open sheet with the words gives more, and the later of two equal rules counts)
  const pays = all.findIndex(r => r[1] === `${P}:not([data-sheet="peek"]) .order-foot:has(> .order-local-rule)`), upright = '(max-width: 759px) and (min-height: 481px)';
  assert.deepEqual(all.slice(pays, pays + 2), [[upright, `${P}:not([data-sheet="peek"]) .order-foot:has(> .order-local-rule)`, 'gap: 4px; padding-top: 4px;'], [upright, `${P}:not([data-sheet="peek"]):has(#panel-body > .order) .order-foot:has(> .order-local-rule) > .order-acts`, 'padding-top: 4px;']]);
  assert.ok(pays < all.findIndex(r => r[1] === `${sheets} ${left}`), 'the half-open sheet\'s own rule comes later');
  // (2026-12-28: a low window has no such space to give. There the order is laid out for the words while they are away too: a forecast comes and goes, the send key stepped up to 54 px with it, and a press
  //  meant for "Cancel" sent the order. Nor does it wait for the first answer: only a body that shows the outlook — "false" — is laid out as in a high window)
  const Q = '.panel:not([data-low="false"])', open = `${Q}:not([data-sheet="peek"])`, id = ':has(#panel-body > .order)', order = '.order:has(.mc-outlook)', side = '(max-width: 759px) and (max-height: 480px)', drawer = '(min-width: 760px) and (max-height: 480px)', bars = '(min-width: 760px) and (max-height: 345px)', two = '(min-width: 760px) and (min-height: 320px) and (max-height: 345px)';
  assert.deepEqual(all.filter(r => r[1].includes(':has(.mc-outlook)') && !r[1].includes('.mc-guard-foot')), [
    [side, `${open} ${order} .order-foot`, 'display: flex; flex-wrap: wrap; align-items: baseline; column-gap: 12px; padding-top: 1px;'], [side, `${open} ${order} .order-foot > .order-irrev`, 'flex: 1 1 0; line-height: 1.35;'],
    [side, `${open} ${order} .order-foot > :is(.order-local-rule + .order-devnet-rule, .order-acts)`, 'flex: 1 0 100%;'], [side, `${open}${id} ${order} .order-foot > .order-acts`, 'padding-top: 4px;'],
    [drawer, `${Q} ${order} .order-foot`, 'gap: 1px; padding-top: 1px;'], [drawer, `${Q}${id} ${order} .order-foot > .order-acts`, 'padding-top: 4px;'], [drawer, `${Q}${id} ${order} .order-body`, 'min-height: 77px;'],
    ['(max-height: 480px)', `${Q} ${order} .c-label:has(+ .mc-dest)`, 'float: left; margin: 5px 10px 0 0;'], ['(max-height: 480px)', `${Q} ${order} .c-label:has(+ .mc-dest)::after`, 'display: none;'],
    [bars, `${Q} ${order} .order-titles > .c-sub`, 'display: none;'], [bars, `${Q} ${order} .order-head .pic-seal`, 'width: 22px; height: 22px;'], [bars, `${Q}${id} ${order} .order-body`, 'min-height: 62px;'],
    // (two lines of words over World 4's three keys: English on 812 x 331. Not lower: on 760 x 304 the first line would come into sight, the number, and the word that judges it not)
    [two, `${Q}${id} #panel-body:has(.mc-outlook)`, 'padding-top: 4px;'], [two, `${Q} ${order} .order-head`, 'margin-bottom: 1px; padding-bottom: 1px;'], [two, `${Q}${id} ${order} .order-body`, 'min-height: 56px;']]);
  // (the word that judges made the words longer. Where they are too long for one line they wrap: a line of their own is never wider than the foot — cut at the right on 320 x 480 —, and in a folded sheet the
  //  small type keeps them on the line they had — one more lay behind the keys, under "Time has moved on")
  const own = all.filter(r => /\.(?:os|order)-left$/.test(r[1])); for (const x of ['.order-foot > .order-left', '.order-foot .os-left']) assert.ok(own.some(r => !r[0] && r[1] === x && / ?flex-wrap: wrap;/.test(r[2])), x);
  assert.deepEqual(own.filter(r => /max-width|font-size/.test(r[2])), [['(max-width: 759px)', '.order-foot .os-left', 'gap: 0 4px; font-size: var(--t1);'], [side, '.order-foot > .order-left', 'flex: none; max-width: 100%; min-height: 24px; font-size: var(--t1);'], [drawer, `${P} .order-foot > .order-left`, 'display: flex; min-height: auto; font-size: var(--t1); line-height: 1.2;']]);
  assert.deepEqual(all.filter(r => /(?:os|order)-left/.test(r[1]) && /white-space|overflow|flex-flow|flex-wrap: (?!wrap;)/.test(r[2])), [], 'nothing keeps the words from the next line');
  // (a row of the foot is never lower than its words: squeezed to the row's least height, two lines of them lay over the long rule of World 4's order)
  assert.deepEqual(all.filter(r => /grid-auto-rows/.test(r[2])), [['', '.order-foot', 'grid-auto-rows: max-content;']]);
  for (const c of ['order-sum', 'os-left', 'order-left', 'order-irrev', 'order-devnet-rule', 'order-local-rule', 'order-acts', 'mc-dest', 'c-label', 'mc-outlook', 'order-titles', 'c-sub', 'order-head']) assert.match(html, new RegExp(`class="[^"]*(?<![\\w-])${c}(?![\\w-])`), `${c}: a name those rules read`);
});

// ---- (launch-lane7, 2026-12-30) A phone held sideways, a place chosen, the card raised: 4 to 52 px were left of its body, and no stance, retreat or other place could be reached. (Measured on the page, with
// every key of the body brought into sight: screens/marchcard-readable.screen.mjs)
test('a small phone held sideways: the raised card has the whole window, its body a floor of its own, and the top bar steps aside only then', () => {
  const css = src('uplift.css').replace(/\/\*[\s\S]*?\*\//g, ''), all = [...css.matchAll(/\n@media ([^{}]+) \{((?:[^{}]*\{[^{}]*\})*)\s*\}/g)].flatMap(([, when, inner]) => [...inner.matchAll(/([^{}\n]+?) \{ ([^{}\n]*) \}/g)].map(m => [when, m[1].trim(), m[2]])), side = '(max-width: 759px) and (max-height: 480px)', up = '.panel:not([data-sheet="peek"])';
  assert.deepEqual(all.filter(r => (r[1].includes('.mc-dest)') && !r[1].includes('.c-label') || r[1].includes('.topbar')) && !r[1].includes('#stale-banner')), [[side, `${up}:has(.mc-dest)`, 'max-height: calc(100% - 4px);'], [side, `${up} .order-body:has(.mc-dest)`, 'min-height: 80px;'], [side, `body:has(${up} .mc-dest) .topbar`, 'visibility: hidden;']]);
  // (no other rule for such a window sets the raised sheet's height: two of them did, each for a line of the foot)
  assert.deepEqual(all.filter(r => r[0].startsWith('(max-width: 759px)') && !r[0].includes('min-height: 481px') && /^\.panel\S*$/.test(r[1]) && /max-height/.test(r[2])).map(r => r[1]), [`${up}:has(.mc-dest)`]);
  // (2026-12-31) the page's own line — turns resolved late, no connection — lay on the raised card's send key there: it stands in the card's title row, one line, over no key of the card: it takes no press itself (the sheet's
  // handle is that whole row), and one that has a button of its own is left alone. The two ids of each selector are what lifts it over frontier.css, which names both lines
  const line = `body:has(#${up.replace('.', '')} .mc-dest)`, own = ':not(:has(button))', red = ':has(#error-line:not([hidden]))', low = '(max-width: 759px) and (orientation: landscape) and (max-height: 480px)', mine = all.filter(r => r[1].includes('#stale-banner'));
  assert.deepEqual(mine.map(r => r.slice(0, 2)), [[low, `${line} :is(#stale-banner, #error-line)${own}`], [low, `${line}${red} #stale-banner${own}`]]);
  assert.match(mine[0][2], /^top: \d\dpx; left: auto; right: 56px; translate: none; max-width: calc\(100% - \d{3}px\); .*overflow: hidden; white-space: nowrap; text-overflow: ellipsis; pointer-events: none;$/); assert.match(mine[1][2], /^top: \d\dpx; max-width: calc\(100% - \d{3}px\);$/);
  for (const x of ['<p class="banner" id="stale-banner" role="status" hidden></p>', '<p class="banner error" id="error-line" role="alert" hidden></p>', '<section class="panel" id="panel" ']) assert.ok(src('index.html').includes(x), x);
  // the name these rules go by stands on every card that has a place, and on none without one
  const s = valid(fs({ extra: DEVNET })), at = () => String(marchCard(s)).split('class="mc-dest"').length - 1; assert.equal(at(), 1); s.compose.dest = null; assert.equal(at(), 0);
});

// ---- (launch-lane7, 2026-12-29) The three keys of a devnet order. In Japanese the sending key shrank to its shorter words when its order began to wait, and "take the waiting send back"
// stood on its right half: the second tap of a double tap took the order back. (Measured on the page, before the press and while it waits: screens/marchcard-readable.screen.mjs)
test('the sending key keeps its place when its order begins to wait, and in a low window the key that takes it back stands over the others, only then', () => {
  const css = src('uplift.css').replace(/\/\*[\s\S]*?\*\//g, ''), rules = [...css.matchAll(/\n@media ([^{}]+) \{((?:[^{}]*\{[^{}]*\})*)\s*\}|\n *([^{}@\n]+?) \{ ([^{}\n]*) \}/g)].flatMap(([, when, inner, what, how]) => (when ? [...inner.matchAll(/([^{}\n]+?) \{ ([^{}\n]*) \}/g)].map(m => [when, m[1].trim(), m[2]]) : [['', what, how]]));
  const take = '[data-act="march-wait-cancel"]', low = '(max-height: 719px) and (min-width: 760px), (max-height: 719px) and (min-height: 481px)';
  assert.deepEqual(rules.filter(r => /march-wait-cancel|order-acts > \.(?:btn|seal)/.test(r[1])), [
    ['(min-width: 760px), (min-height: 481px)', `.order-acts:has(> ${take}) > .seal-btn`, 'flex-basis: 100%;'],
    [low, '.order-acts > .btn.primary.seal-btn', 'flex: 1 1 60%; min-width: 0; padding-inline: 8px;'], [low, `.order-acts:has(> ${take})`, 'flex-wrap: wrap-reverse;'],
    [low, `.order-acts > ${take}`, 'order: 1; flex: 1 0 100%;'], [low, `.order-acts > ${take}:disabled`, 'display: none;'],
    ['(max-width: 345px), (min-width: 760px) and (max-width: 805px) and (max-height: 480px)', '.order-acts > .seal-btn .ic', 'display: none;']]);
  // what those rules read: the third key is off until a send waits, the sending key is the only one that grows, and nothing else in the row may
  const s = valid(fs({ extra: DEVNET })), keys = () => acts(footer(String(marchCard(s)))); assert.deepEqual(keys(), ['march-send-wait', 'march-wait-cancel:off', 'compose-close']);
  s.compose.pending = { untilBell: 12 }; assert.deepEqual(keys(), ['march-send-wait:off', 'march-wait-cancel', 'compose-close']);
  assert.match(src('frontier.css'), /\n\.btn\.primary\.seal-btn \{ flex: 1 1 auto; /); assert.match(footer(String(marchCard(s))), /<div class="actions order-acts"><button type="button" class="btn primary seal-btn" data-act="march-send-wait"/);
  assert.match(src('frontier.css'), /\n\.actions \{ display: flex; flex-wrap: wrap; /);
});

// ---- (launch-lane7, 2026-12-29) What the card warns of over its outlook lay under the edge of a phone's sheet as it opens, and of a desktop's drawer: a tired host, a host on its last march
// were sent off without a word in sight. (Measured on the page: screens/marchcard-readable.screen.mjs)
test('the two warnings stand over the keys while the card\'s own lines are out of sight: the host arrives tired, and this is its last march', () => {
  const s = valid(fs({ extra: DEVNET })), there = entry({ id: hostId({ p: 4, q: -1, site: 1, gen: 0, seq: 1 }), tile: s.compose.dest.tile, faction: 5, troops: 100000 });
  const at = entries => s.provinces.set('4,-1', { province: { p: 4, q: -1, resolvedNext: 10, sites: [], siteMirror: [], camp: { state: 0, tile: 0, troops: 0 }, entries, ticketCohorts: [] } }), lines = () => [...footer(String(marchCard(s))).matchAll(/<p class="mc-moved mc-moved-foot (mc-[a-z]+-foot)" aria-hidden="true">(?:(?!<\/p>)[\s\S])*?<span>([^<]*)<\/span><\/p>/g)].map(m => [m[1], m[2].replaceAll('&#39;', "'")]);
  const worn = { ...s.compose.host, staminaValue: 80 }; s.compose.host = worn;
  at([there]); const tired = ['mc-tired-foot', '疲れて着きます（体力 8）。打撃が下がります。'], last = ['mc-last-foot', 'この軍勢の最後の進軍です。体力が戻る前に、戦争が終わります。'];
  assert.match(String(marchCard(s)), /<p class="mc-tired" role="note">(?:(?!<\/p>)[\s\S])*到着したときの体力は 8 の見込みです。20 未満なので/, 'the card\'s own line, whole, for everybody'); assert.deepEqual(lines(), [tired], 'and the same number over the keys');
  setTurnTerms(true); setWarLeft(() => 3); assert.deepEqual(lines(), [tired, last]);
  const f = footer(String(marchCard(s))); assert.ok(f.indexOf('mc-last-foot') < f.indexOf('class="order-sum"') && f.indexOf('class="order-sum"') < f.indexOf('order-irrev'), 'before all else the foot says');
  setLang('en'); assert.deepEqual(lines().map(x => x[1]), ['Arrives tired (stamina 8): weaker blows.', "This is the host's last march: the war ends before its stamina is back."]); setLang('ja');
  const keep = s.compose.dest; s.compose.dest = { ...keep, tile: (keep.tile + 1) % 61 }; assert.deepEqual(lines(), [last], 'nobody stands on that tile: no blow is struck'); s.compose.dest = keep;
  s.compose.host = { ...worn, staminaValue: 120 }; setWarLeft(() => 999); assert.deepEqual(lines(), [], 'a rested host in a long war'); s.compose.host = worn; assert.deepEqual(lines(), [tired]);
  // (the edge itself: 19 is under 20, 20 is not, in both lines)
  s.compose.host = { ...worn, staminaValue: 91 }; assert.deepEqual(lines(), [['mc-tired-foot', '疲れて着きます（体力 19）。打撃が下がります。']]); assert.match(String(marchCard(s)), /class="mc-tired"/);
  s.compose.host = { ...worn, staminaValue: 92 }; assert.deepEqual(lines(), []); assert.doesNotMatch(String(marchCard(s)), /class="mc-tired"/); s.compose.host = worn;
  s.compose.sending = true; assert.deepEqual(lines(), [], 'an order on its way');

  // which of them the foot says: the page asks of the card as it stands without them (`per`: what one line in the foot takes from the body)
  const ask = ({ tired: a, last: b, tall, per = 19, was = 'last tired' }) => { const panel = { dataset: { warn: was } }, line = end => (end === undefined ? null : { offsetTop: end - 30, offsetHeight: 30 });
    const body = { get clientHeight() { return tall && tall - per * panel.dataset.warn.split(' ').filter(Boolean).length; }, scrollTop: 0, querySelector: q => ({ '.mc-tired': line(a), '.mc-last': line(b) })[q] ?? null };
    panel.querySelector = q => (q === '.order-body' ? body : null); settleForecast(panel, () => {}); return [panel.dataset.warn, panel.dataset.low]; };
  assert.deepEqual(ask({ tired: 241, last: 290, tall: 129 }), ['last tired', undefined], 'both under the edge (390 x 844)'); assert.deepEqual(ask({ tired: 241, last: 290, tall: 0 }), ['last tired', undefined], 'a folded sheet');
  assert.deepEqual(ask({ tired: 241, last: 290, tall: 400 }), ['', undefined], 'both in sight, whatever the last answer was'); assert.deepEqual(ask({ tired: 241, tall: 129 }), ['last tired', undefined]); assert.deepEqual(ask({ last: 129, tall: 129 }), ['', undefined]);
  assert.deepEqual(ask({ tired: 100, last: 140, tall: 130 }), ['last', undefined], 'one of them'); assert.deepEqual(ask({ tired: 120, last: 140, tall: 130 }), ['last tired', undefined], 'the line of the one pushes the other under the edge');

  // the rules that read it: not in a low window (a line more there puts "cannot be taken back" behind the keys), and the sheet and the drawer give the lines their room
  const css = src('uplift.css').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(css, /\n@media \(min-height: 481px\) \{ \.panel\[data-warn~="tired"\] \.mc-tired-foot, \.panel\[data-warn~="last"\] \.mc-last-foot \{ display: flex; \} \}\n/); assert.equal(css.match(/data-warn/g).length, 2, 'nowhere else');
  assert.match(css, /\n@media \(max-height: 480px\) \{ \.panel \.order-foot > \.mc-moved-foot\.mc-tired-foot \{ display: none; \} \}/, 'nor in the folded card there (frontier.css shows what the foot has of these once it is folded)');
  assert.match(css, /@media \(max-width: 759px\) and \(min-height: 481px\) \{\n  \.panel\[data-sheet="half"\]:has\(\.mc-tired-foot, \.mc-last-foot, \.mc-guard-foot\) \{ max-height: min\(54% \+ var\(--more, 0px\) \+ var\(--guard, 0px\), calc\(var\(--vvh\) \* \.5 \+ var\(--more, 0px\) \+ var\(--guard, 0px\)\)\); \}/);
  assert.match(src('frontier.css'), /\n  \.panel\[data-sheet="half"\] \{ max-height: min\(54%, calc\(var\(--vvh\) \* \.5\)\); \}/, 'the height it adds to');
  assert.match(css, /\.panel:has\(#panel-body > \.order :is\(\.mc-tired-foot, \.mc-last-foot, \.mc-guard-foot\)\) \{ min-height: calc\(min\(42vh, 440px\) \+ var\(--more, 0px\) \+ var\(--guard, 0px\) \+ 6px\); \}/); assert.match(src('frontier.css'), /\n    min-height: min\(42vh, 440px\); max-height: calc\(var\(--vvh, 100dvh\)/);
});

// ---- (launch-lane7, 2026-12-30) In the War the third tech only announces the win by science: the own flag castle then has to be held for the turns after it (r0ze, 2026-12-29), and the host that
// stood in it was sent off with nothing said (the check of the science words, chapter 3)
const EMPTY = 'この軍勢は、あなたの旗の城を守っています。出すと、城が空になります。', FEWER = 'この軍勢は、あなたの旗の城を守っています。出すと、守りが減ります。', ONCE = '送ったら取り消せません。', SEAL = `${ONCE}行き先と構えはターン 12 が終わるまで封印されます。`;
const other = extra => entry({ id: hostId({ p: 2, q: 1, site: 1, gen: 0, seq: 1 }), faction: 0, ...extra });
// the castles of the goal record: the own one (nation 0) under the host's feet, two others far away
const war = ({ known = 2, own = {}, others = [], science = { known, need: 3 }, demo = true, guard } = {}) => valid(fs({ entries: [entry({ faction: 0 }), ...others], extra: { sample: { demo, goal: { kind: 'flag-castles', castles: [{ nation: 0, p: 2, q: 0, tile: 20, holder: 0, ...own }, { nation: 1, p: 9, q: 0, tile: 20, holder: 1 }, { nation: 2, p: 9, q: 1, tile: 20, holder: 2 }] } }, demoOutlook: { science }, demoGuard: guard } }));
const says = s => { const f = footer(String(marchCard(s))), one = c => [...f.matchAll(new RegExp(`<p class="[^"]*${c}"[^>]*>(?:(?!</p>)[\\s\\S])*?<span>([^<]*)</span></p>`, 'g'))].map(m => m[1]); return [one('mc-guard-foot'), one('order-irrev')]; };
test('a march that takes the guard out of the player\'s own flag castle says so over the keys: in the War, from the second of three techs on', () => {
  setMatch({ posted: 0, of: 75 });
  // the numbers: the tech before the last, then all of them, the count under way; not before
  for (const [known, want] of [[0, []], [1, []], [2, [EMPTY]], [3, [EMPTY]]]) assert.deepEqual(says(war({ known }))[0], want, `${known} of 3 techs`);
  assert.deepEqual(says(war()), [[EMPTY], [ONCE]], 'the sentence about the seal gives it its place'); assert.deepEqual(says(war({ known: 1 })), [[], [SEAL]]);
  // somebody else of the nation stays on the tile: the castle is not empty, its guard is smaller. One that leaves with this turn does not stay, nor does one that is still forming; one
  // on the next tile, and another nation's, guard nothing
  assert.deepEqual(says(war({ others: [other()] }))[0], [FEWER]);
  for (const pendOp of [2, 3, 4]) assert.deepEqual(says(war({ others: [other({ pendOp })] }))[0], [FEWER], `it stays, whatever is pending (${pendOp})`);
  for (const gone of [{ pendOp: 1 }, { pendOp: 5 }, { pendOp: 6 }, { state: 2 }, { state: 3 }, { tile: 21 }, { faction: 1 }]) assert.deepEqual(says(war({ others: [other(gone)] }))[0], [EMPTY], JSON.stringify(gone));
  // not this castle, or not the player's now; no science in this war, or the war is decided (the goal card's digest then has no numbers of it: goalhud.mjs outlookDigest)
  for (const own of [{ holder: 1 }, { holder: null }, { tile: 21 }, { q: 1 }, { p: 3 }]) assert.deepEqual(says(war({ own })), [[], [SEAL]], JSON.stringify(own));
  const theirs = war(); theirs.sample.goal.castles[0].tile = 21; Object.assign(theirs.sample.goal.castles[1], { p: 2, q: 0, holder: 0 }); theirs.sample.goal.castles.reverse(); assert.deepEqual(says(theirs)[0], [], 'a castle taken from another nation');
  assert.deepEqual(says(war({ science: null })), [[], [SEAL]]);
  // an order that cannot go, or is on its way: no word of what it would do
  for (const f of [s => { s.compose.sending = true; }, s => { s.compose.step = 'sealing'; }, s => { s.compose.route = null; }, s => { s.compose.tip = '0'; }]) { const s = war(); f(s); assert.deepEqual(says(s)[0], []); }
  // over the keys and before the summary, after the two warnings that may stand there; and for everybody: no other line of the card says it
  const s = war(); s.compose.host = { ...s.compose.host, staminaValue: 80 }; setTurnTerms(true); setWarLeft(() => 3);
  const f = footer(String(marchCard(s))), at = ['mc-last-foot', 'mc-guard-foot', 'class="order-sum"', 'order-irrev', 'order-acts'].map(x => f.indexOf(x)); assert.ok(at.every((x, i) => x > (i ? at[i - 1] : 0)), at.join()); assert.match(f, /<p class="mc-moved mc-moved-foot mc-guard-foot">/, 'no aria-hidden');
  setLang('en'); assert.deepEqual(says(war()), [['This host guards your flag castle. If it leaves, nobody guards it.'], ['Once sent, this cannot be taken back.']]); assert.deepEqual(says(war({ others: [other()] }))[0], ['This host guards your flag castle. If it leaves, fewer troops guard it.']); setLang('ja');
  // the classic demo has no war, a real world no goal card
  assert.deepEqual(says(war({ demo: false }))[0], []); const real = war(); delete real.sample; delete real.demoOutlook; assert.deepEqual(says(real), [[], [SEAL]]);
  setMatch(null); assert.deepEqual(says(war()), [[], [SEAL]], '?classic=1');

  // it is never put away, at no height of the sheet, and what makes room for it is moved for it alone (measured on the page: 26 windows, both languages)
  const css = src('uplift.css').replace(/\/\*[\s\S]*?\*\//g, ''), all = [...css.matchAll(/\n@media ([^{}]+) \{((?:[^{}]*\{[^{}]*\})*)\s*\}|\n *([^{}@\n]+?) \{ ([^{}\n]*) \}/g)].flatMap(([, when, inner, what, how]) => (when ? [...inner.matchAll(/([^{}\n]+?) \{ ([^{}\n]*) \}/g)].map(m => [when, m[1].trim(), m[2]]) : [['', what, how]])).filter(r => r[1].includes('.mc-guard-foot'));
  assert.deepEqual(all.filter(r => /\.mc-guard-foot$/.test(r[1])).map(r => [r[0], r[2]]), [['', 'display: flex;']], 'the line itself: no other rule of its own');
  assert.ok(all.every(r => /\.mc-guard-foot/.test(r[1])) && all.length > 8, 'and none of the others without it'); assert.deepEqual(all.filter(r => /display: none/.test(r[2])).map(r => [r[0], r[1].replace(/.*> /, '')]), [['(max-width: 759px) and (max-height: 480px)', '.os-part:not(.os-left)'], ['(max-width: 759px) and (max-height: 359px)', '.mc-last-foot']], 'what gives way in the folded card of a phone held sideways: the turn and the stance; in the lowest the last march too, which the card\'s own line says');
});

// (… and while the goal card itself names that castle as the one to guard, `FS.demoGuard`: Ember's card says to keep every host in it from turn 30 on, and with one tech known a press sent the
// guard off with nothing said: the second look at the science words, A)
test('… or while the goal card names the castle under the host as the one to guard, however many techs are known', () => {
  const POST = { p: 2, q: 0, tile: 20 }; setMatch({ posted: 0, of: 75 });
  for (const science of [{ known: 0, need: 3 }, { known: 1, need: 3 }, { known: 2, need: 3 }, null]) assert.deepEqual(says(war({ science, guard: POST })), [[EMPTY], [ONCE]], JSON.stringify(science));
  assert.deepEqual(says(war({ known: 1, guard: POST, others: [other()] }))[0], [FEWER]);
  // no such castle, or another one: as before, from the second tech on
  for (const guard of [null, undefined, { ...POST, p: 3 }, { ...POST, q: 1 }, { ...POST, tile: 21 }]) assert.deepEqual([says(war({ known: 1, guard })), says(war({ known: 2, guard }))[0]], [[[], [SEAL]], [EMPTY]], JSON.stringify(guard ?? null));
  // the words are the own castle's: not the player's now, or another nation's castle under the host
  for (const own of [{ holder: 1 }, { holder: null }]) assert.deepEqual(says(war({ known: 1, guard: POST, own }))[0], [], JSON.stringify(own));
  const theirs = war({ known: 1, guard: POST }); theirs.sample.goal.castles[0].tile = 21; Object.assign(theirs.sample.goal.castles[1], { p: 2, q: 0, holder: 0 }); assert.deepEqual(says(theirs)[0], []);
  setMatch(null); assert.deepEqual(says(war({ guard: POST }))[0], [], '?classic=1');
});
