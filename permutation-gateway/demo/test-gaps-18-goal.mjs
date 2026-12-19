#!/usr/bin/env node
// test-gaps-18 (#365 fix-loop37, #369 fix-loop38): the walletless demo's goal card, on screen, over a REAL game.
//
//   node test-gaps-18-goal.mjs --dir dist-pages [--origin https://r0ze998.github.io --prefix /wylls/]
//
// What verify-pr365 / verify-pr369 saw in their own browser runs and no PR-CI check did: #365/#369's tests check TEXT
// functions and pin source lines; the card's poll (startGoalHud: the record → the card, the warnings, the chronicle's
// castle lines) never ran in CI with a record that changes.
// The page is the BUILT game page (dist/frontier/index.html, its CSS) with every <script> removed — the page's app never
// runs: nothing is signed, no key, no wallet, no socket (as test-gaps-16-phone.mjs). One module starts the real goal card
// (goalhud.mjs startGoalHud) from the repo's sources, routed read-only, with a page state object FS, over a world stub
// whose goal() returns the record this script sets. The records are a real game of the demo's world, played here in Node
// (screens/liveworld.mjs createLive with boot.mjs's options, keyless, the player passive), seen from a nation's view.
// The card's 700 ms poll runs every 120 ms here (setInterval wrapped for that one period); the poll itself is the page's.
//
//   P  every record shown: the header pill is "Held long k/3" / 「守り切った k/3」 with k = the win rule's count from the
//      castles alone (holder, since, posted, holdBells) — "Held long 3/3 ✓ Confirming…" / 「守り切った 3/3 ✓ 確認中…」 while
//      all need are held long and no result yet; the card line, the confirming line iff confirming; the pill on screen.
//   R  at the result: the result screen (Victory/Defeat in the page's language) and the pill "You won — Play again" /
//      "You lost — Play again" (demo-endgame-notices, Q-LP38-1 (a); it was the winner's "Held long 3/3").
//   V  the wave line and the rival lines read "in 1 turn" / "this turn" / 「このターン」, never "1 turns" / "in 0 turns" /
//      「まで 0 ターン」, troops with the thousands separator ("2,308", a record with 2308 troops a host).
//   L  every castle the view's nation lost is told in the page's notices ONCE, with the turn it changed hands (the new
//      holder's since; "(turn N)" / 「（ターン N）」), 'your nation's castle' for the own one; a reload over a record after
//      a loss tells nothing.
//   C  FS.demoCastles (the chronicle's castle lines) holds exactly one line per change of hands shown.
// Only GET to the site; nothing signed, nothing stored.
import { chromium } from 'playwright-core';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { TYPES } from './serve.mjs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { TEXT, confirmIn } from './src/goalhud.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
} });
const fails = [];
let oks = 0;
const check = (ok, what) => { if (ok) oks++; else { console.log(`FAIL ${what}`); fails.push(what); } };
const say = what => console.log(`ok   ${what}`);
const D = resolve(opt.dir) + sep, REPO = fileURLToPath(new URL('../../', import.meta.url));
// (fix-loop40: goalhud.mjs reads the goal rule's pure progressOf from screens/demogoal.mjs — that one file, no import)
const SRC_OK = ['permutation-gateway/demo/src/', 'permutation-server/web/', 'permutation-gateway/screens/demoeconomy.mjs', 'permutation-gateway/screens/demogoal.mjs', 'permutation-gateway/screens/rules.mjs', 'permutation-gateway/screens/demowin.mjs', 'permutation-gateway/screens/demopot.mjs'];   // (fix-450: goalhud.mjs reads the science rate from rules.mjs and NATION_PATHS from demowin.mjs, #450)   // (item ㉑ economy: goalhud.mjs reads the great work's load rule from it — pure, imports fgeo.mjs only)   // (Pot PR 1: goalhud.mjs's pothud.mjs reads USDC_UNIT from demopot.mjs — pure, no imports)
const o = new URL(opt.origin).origin, pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const FIXTURE = `${pre}frontier/test-gaps-18-goal.html`, BOOT = `${pre}__tg18/boot.mjs`, SRC = `${pre}__src/`;
const SEASON = /season|シーズン/i;
const NATIONS = 6;

// ------------------------------------------------------------------ a real game (Node, keyless)
async function game(nation) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    travelers: true, camps: true, goal: true, turn: 12, delay: 3, landMs: 400, wall: () => real });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4000);
  if (!live.testPlay.join(nation).ok) throw new Error('join');
  const recs = [];
  for (let k = 0; k < 400; k++) { step(12_000); const g = live.goal(); recs.push(g); if (g.result) { step(12_000); recs.push(live.goal()); break; } }
  return recs;
}
const longOf = (g, n) => g.castles.filter(c => c.holder === n && c.nation !== n && Math.max(Number(c.since), g.posted) + g.rules.holdBells <= g.turn).length;
const capOf = (g, n) => g.castles.filter(c => c.holder === n && c.nation !== n).length;
const changed = (a, b) => b.castles.filter(c => { const w = a.castles.find(k => k.nation === c.nation); return w && (w.holder !== c.holder || Number(w.since) !== Number(c.since)); });
/** The game seen from nation P (the record's player and its result, as the world writes them for its player). */
const viewOf = (g, P) => ({ ...g, player: P, leader: (P + 2) % NATIONS, result: g.result ? { ...g.result, state: g.result.nations.includes(P) ? 'won' : 'lost' } : null });
/** The records worth showing: around every change of hands, the confirm window, the result; in order. */
function pick(recs) {
  const keep = new Set();
  const posted = recs.findIndex(g => g.posted !== null && g.posted !== undefined);
  keep.add(posted);
  for (let i = posted + 1; i < recs.length; i++) {
    if (changed(recs[i - 1], recs[i]).length) { keep.add(i - 1); keep.add(i); keep.add(Math.min(recs.length - 1, i + 1)); }
    const reach = [...Array(NATIONS).keys()].some(n => longOf(recs[i], n) >= recs[i].need);
    if (reach || recs[i].result) { keep.add(i - 1); keep.add(i); }
    const w = recs[i].nextWave === null ? null : recs[i].nextWave - recs[i].turn;
    if (w === 0 || w === 1) keep.add(i);
  }
  return [...keep].filter(i => i >= posted).sort((a, b) => a - b).map(i => recs[i]);
}

// ------------------------------------------------------------------ the page
const shell = (await readFile(join(D, 'frontier', 'index.html'), 'utf8')).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
  // (fix-loop43: the load cover goes with the scripts — the page bundle takes it away, src/loadcover.mjs)
  .replace(/<style id="demo-cover-css">[\s\S]*?<\/style>/, '').replace(/<div id="demo-cover"[\s\S]*?<\/p><\/div>/, '');
check(shell.includes('id="feed"') && !/<script/i.test(shell), 'the built game page, with no script left in the copy');
const page = lang => shell.replace(/<html lang="[^"]*"/, `<html lang="${lang}"`).replace('</body>', `<script type="module" src="${BOOT}"></script></body>`);
const boot = `
globalThis.__tg18 = { rec: null, polls: 0, ready: false, FS: { feed: [] } };
const si = globalThis.setInterval;
globalThis.setInterval = (f, ms, ...a) => si(f, ms === 700 ? 120 : ms, ...a);
const live = { goal: () => { globalThis.__tg18.polls++; return globalThis.__tg18.rec; }, records: () => [] };
globalThis.__wyllsDemo = { world: async () => live, section: { get: () => null, set: () => {} } };
const { startGoalHud } = await import('${SRC}permutation-gateway/demo/src/goalhud.mjs');
startGoalHud(document, { FS: globalThis.__tg18.FS, read: async () => null });
globalThis.__tg18.ready = true;
`;

const off = [], nonGet = [];
const browser = await chromium.launch(muted());
async function open({ w, h, touch, lang }) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1, locale: lang === 'ja' ? 'ja-JP' : 'en-US', serviceWorkers: 'block' });
  await ctx.route('**/*', async r => {
    const u = new URL(r.request().url());
    if (r.request().method() !== 'GET') { nonGet.push(`${r.request().method()} ${u.href}`); return r.abort('blockedbyclient'); }
    if (u.origin !== o) { if (!/^(?:data|blob):/.test(u.protocol)) off.push(u.href); return r.abort('blockedbyclient'); }
    if (u.pathname === FIXTURE) return r.fulfill({ status: 200, contentType: 'text/html', body: page(lang) });
    if (u.pathname === BOOT) return r.fulfill({ status: 200, contentType: 'text/javascript', body: boot });
    if (u.pathname.startsWith(SRC)) {
      const rel = decodeURIComponent(u.pathname.slice(SRC.length)), full = normalize(join(REPO, rel));
      if (full.startsWith(REPO) && SRC_OK.some(d => full.startsWith(join(REPO, d))) && full.endsWith('.mjs') && (await stat(full).catch(() => null))?.isFile()) return r.fulfill({ status: 200, contentType: 'text/javascript', body: await readFile(full) });
      off.push(`(outside the allowed sources) ${u.pathname}`);
      return r.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
    }
    const rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null, full = rel === null ? null : normalize(join(D, rel));
    if (full && full.startsWith(D) && (await stat(full).catch(() => null))?.isFile()) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
    return r.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
  });
  await ctx.addInitScript(() => {
    globalThis.__tg18signs = 0; globalThis.__tg18stored = 0;
    const S = globalThis.SubtleCrypto?.prototype;
    if (S?.sign) { const sign = S.sign; S.sign = function (...a) { globalThis.__tg18signs++; return sign.apply(this, a); }; }
    for (const k of ['localStorage', 'sessionStorage']) { try { const st = globalThis[k], set = st.setItem.bind(st); st.setItem = (a, b) => { globalThis.__tg18stored++; return set(a, b); }; } catch { /* none */ } }
  });
  const p = await ctx.newPage(), errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.goto(`${o}${FIXTURE}`, { waitUntil: 'load' });
  await p.waitForFunction(() => globalThis.__tg18?.ready === true, null, { timeout: 15_000 });
  return { ctx, p, errors };
}
/** Show a record and wait for two of the card's polls after it (one whole poll read it, warned and rendered). */
async function show(p, rec) {
  const n = await p.evaluate(r => { globalThis.__tg18.rec = r; return globalThis.__tg18.polls; }, rec);
  await p.waitForFunction(n => globalThis.__tg18.polls >= n + 2, n, { timeout: 10_000 });
  await p.evaluate(() => new Promise(r => requestAnimationFrame(() => r())));
}
const readCard = p => p.evaluate(() => {
  const card = document.getElementById('demo-goal'), pill = card?.querySelector('.dg-pill'), r = pill?.getBoundingClientRect();
  const hit = r && r.width > 0 ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
  const me = card?.querySelector('.dg-me[data-dg-long]');
  const res = document.getElementById('demo-result');
  return { hidden: !card || card.hidden, pill: pill?.textContent ?? null, pillOnScreen: !!hit && card.contains(hit), long: me ? Number(me.dataset.dgLong) : null, me: me?.textContent ?? null,
    confirming: card?.querySelector('.dg-confirming')?.textContent ?? null, muted: [...(card?.querySelectorAll('.dg-muted') ?? [])].map(e => e.textContent), rivals: [...(card?.querySelectorAll('.dg-rival') ?? [])].map(e => e.textContent),
    text: card?.textContent ?? '', result: res ? { state: res.dataset.result, h2: res.querySelector('h2')?.textContent } : null,
    feed: globalThis.__tg18.FS.feed.map(x => ({ id: x.id, text: x.text, en: x.words?.en, ja: x.words?.ja })), castles: (globalThis.__tg18.FS.demoCastles ?? []).map(e => e.key).filter(k => k.startsWith('castle:')), goalLines: (globalThis.__tg18.FS.demoCastles ?? []).map(e => e.key).filter(k => !k.startsWith('castle:')) };
});
async function finish({ ctx, p, errors }, tag) {
  const s = await p.evaluate(() => [globalThis.__tg18signs, globalThis.__tg18stored]);
  check(s[0] === 0, `${tag} nothing signed (${s[0]})`);
  check(s[1] === 0, `${tag} nothing stored (${s[1]} writes)`);
  check(errors.length === 0, `${tag} no page error ${errors.slice(0, 2).join(' | ')}`);
  await ctx.close();
}

const KNOWN0 = { en: /wins in 0 turns if nothing changes$/, ja: /（このままだと0ターン後に勝利）$/ };
const BAD_TURNS = { en: /\b1 turns\b|\bin 0 turns?\b/, ja: /まで 0 ターン|(?<!\d)0ターン後/ };
async function play({ nation, P, lang, w, h, touch }) {
  const recs = await game(nation), shown = pick(recs).map(g => viewOf(g, P));
  const winners = recs.find(g => g.result).result.nations, tag = `[${lang} ${w}x${h} game ${nation} view ${P}${winners.includes(P) ? ' (winner)' : ''}]`;
  const t = TEXT[lang], x = await open({ w, h, touch, lang });
  // V: the separator and "this turn" (the record before the first one shown, with a wave of 2308 troops due this turn)
  // (fix-bh7, owner Q-BH7-2 (b): the card names the leader's size too — 2770 = round(2308 × 1.2))
  const sep0 = { ...shown[0], nextWave: shown[0].turn, waveTroops: 2308, waveLeaderTroops: 2770 };
  await show(x.p, sep0);
  let c = await readCard(x.p);
  check(c.muted.includes(t.wave(0, 2308, 2770)) && c.text.includes(lang === 'en' ? 'this turn (rival hosts about 2,308; their leader about 2,770)' : 'このターン（ほかの国の軍勢 約2,308兵・ライバル 約2,770兵）'), `${tag} V the wave due now reads "${t.wave(0, 2308, 2770)}" (${JSON.stringify(c.muted)})`);
  const told = new Map(), expectLost = new Map(), expectCastles = new Set();
  let prev = sep0, n = { pill: 0, confirm: 0, wave1: 0, wave0: 0, rival1: 0, known0: 0 };
  for (const g of shown) {
    await show(x.p, g);
    c = await readCard(x.p);
    const long = longOf(g, P), confirming = !g.result && long >= g.need, at = `${tag} turn ${g.turn}`;
    // (demo-endgame-notices, owner r0ze 2026-11-30 Q-LP38-1 (a): at a result the pill is the "You won/lost — Play again" button)
    // (fix-rwp, owner Q-RWP-4 (a): the confirm window says when the result comes — the record's judgeTurn, goalhud confirmIn)
    const ci = confirming ? confirmIn(g, g.progress?.find(x => x.nation === g.player)?.reachAt ?? null) : null;
    const pill = g.result ? t.result(g.result.state) : confirming ? t.pillConfirming(g.need, ci) : t.pill(long, g.need);
    check(!c.hidden && c.pill === pill, `${at} P pill "${c.pill}" = "${pill}"`);
    // (at the result its screen lies over the page: the pill is under it)
    if (!g.result) check(c.pillOnScreen, `${at} P the pill is on screen`);
    // (fix-loop40, owner r0ze 2026-11-30 Q-LP40-5 (a): once the game has a result the card line stands as judged, at the result's turn)
    if (g.result) check(c.me.includes(lang === 'en' ? `Castles held long at the end (turn ${g.result.bell}): ` : `終わったとき（ターン ${g.result.bell}）に守り切った城：`), `${at} P the card line as judged "${c.me}"`);
    else check(c.long === long && c.me === t.yours(long, g.need, capOf(g, P)), `${at} P the card line "${c.me}"`);
    check((c.confirming !== null) === confirming && (!confirming || c.confirming === t.confirming(g.need, ci)), `${at} P confirming line ${c.confirming}`);
    n.pill++; if (confirming) n.confirm++;
    // V: the wave line and the rival lines
    const wv = g.nextWave === null || g.result ? null : g.nextWave - g.turn;
    if (wv !== null) { check(c.muted.includes(t.wave(wv, g.waveTroops, g.waveLeaderTroops)), `${at} V wave "${t.wave(wv, g.waveTroops, g.waveLeaderTroops)}" in ${JSON.stringify(c.muted)}`); if (wv === 1) n.wave1++; if (wv === 0) n.wave0++; }
    // (test-gaps-18 BREAK-1, Q-TG18-1: answered by owner r0ze 2026-11-30 Q-LP38-3 (a) — a rival's confirm window reads
    //  "Rival X has held 3 — the result comes in a few turns"; no "wins in 0 turns" is left, so none is tolerated)
    const zero = c.rivals.filter(r => KNOWN0[lang].test(r));
    n.known0 += zero.length;
    check(zero.length === 0 && !BAD_TURNS[lang].test(c.text) && !SEASON.test(c.text), `${at} V no "1 turns" / "0 turns" / season`);
    if (g.result) check(c.rivals.length === 0, `${at} V no rival line after the result (Q-LP38-1 (a))`);
    for (const r of c.rivals) if (/ 1 turn | 1ターン後/.test(r)) n.rival1++;
    // R: the result
    if (g.result) {
      const won = g.result.state === 'won';
      check(c.result?.state === g.result.state && c.result?.h2 === (won ? t.won : t.lost), `${at} R the result screen ${JSON.stringify(c.result)}`);
      check(c.pill === t.result(g.result.state), `${at} R the pill at the result "${c.pill}" (Q-LP38-1 (a))`);
    }
    // L: the losses since the last record shown (the view's nation held it then, another nation now), told once, at since
    if (!g.result) for (const k of g.castles) {
      const was = prev.castles.find(y => y.nation === k.nation);
      if (was.holder === P && k.holder !== P && k.holder !== null) expectLost.set(`lost:${k.nation}:${k.since}`, k);
    }
    for (const f of c.feed) for (const key of String(f.id).replace(/^dg:/, '').split('+')) if (key.startsWith('lost:')) told.set(key, (told.get(key) ?? new Set()).add(f.id));
    for (const k of changed(prev, g)) if (k.holder !== null) expectCastles.add(`castle:${k.nation}:${k.holder}:${k.since}`);
    prev = g;
  }
  check(n.confirm > 0 === winners.includes(P), `${tag} P the confirm window was shown to the winner only (${n.confirm} records)`);
  say(`${tag} P/R/V ${n.pill} records shown (${n.confirm} confirming, wave in 1 turn ×${n.wave1}, this turn ×${n.wave0}, rival "1 turn" ×${n.rival1})${n.known0 ? `; known BREAK-1: ${n.known0} rival line(s) "wins in 0 turns"` : ''}`);
  // L: exactly the losses, once each, with their since
  const feed = (await readCard(x.p)).feed;
  check([...told.keys()].sort().join() === [...expectLost.keys()].sort().join(), `${tag} L the losses told = the losses shown (${[...told.keys()]} / ${[...expectLost.keys()]})`);
  for (const [key, k] of expectLost) {
    const notes = feed.filter(f => String(f.id).replace(/^dg:/, '').split('+').includes(key));
    check(notes.length === 1, `${tag} L ${key} told once (${notes.length})`);
    const f = notes[0] ?? {}, own = k.nation === P;
    check(String(f.en).includes(`(turn ${k.since})`) && String(f.ja).includes(`（ターン ${k.since}）`), `${tag} L ${key} says the turn it changed hands: "${f.en}"`);
    check(own ? /your nation's castle/.test(String(f.en)) && String(f.ja).includes('自分の国の城') : /^You lost|You lost /.test(String(f.en)), `${tag} L ${key} ${own ? 'own' : 'lost'} wording`);
    check(f.text === (lang === 'en' ? f.en : f.ja), `${tag} L ${key} in the page's language`);
  }
  say(`${tag} L ${expectLost.size} losses told once each, with the turn they changed hands`);
  // C: the chronicle's castle lines
  const castles = (await readCard(x.p)).castles;
  check(castles.length === new Set(castles).size && [...castles].sort().join() === [...expectCastles].sort().join(), `${tag} C one chronicle line per change of hands (${castles.length} / ${expectCastles.size})`);
  say(`${tag} C ${castles.length} chronicle castle lines`);
  // (fix-loop40, Q-LP40-4 (b): with them, the castles held long and the end — one line each)
  { const gl = (await readCard(x.p)).goalLines; check(gl.length === new Set(gl).size && gl.filter(k => k.startsWith('end:')).length === (shown.some(g => g.result) ? 1 : 0), `${tag} C the goal's own chronicle lines: ${gl.join(', ')}`); }
  await finish(x, tag);
  // L: a reload over a record after a loss: nothing told
  const after = shown.find(g => !g.result && g.castles.some(k => k.holder !== P && recs.some(r => r.castles.find(y => y.nation === k.nation)?.holder === P)));
  if (after) {
    const y = await open({ w, h, touch, lang });
    await show(y.p, after); await show(y.p, after);
    const r = await readCard(y.p);
    check(r.feed.length === 0, `${tag} L a reload over turn ${after.turn} (after a loss) tells nothing (${r.feed.map(f => f.id)})`);
    say(`${tag} L reload at turn ${after.turn}: nothing told`);
    await finish(y, `${tag} reload`);
  }
  return { losses: expectLost.size, confirm: n.confirm, wave1: n.wave1 };
}

try {
  // game 2 (the player Cinder, passive): Ember (4) wins — its view has the confirm window, the win, a castle lost;
  // Cinder's view (2) has its own castle taken and the defeat. Game 0: Cinder (2) wins.
  const runs = [
    { nation: 2, P: 4, lang: 'en', w: 1280, h: 800, touch: false },
    { nation: 2, P: 2, lang: 'ja', w: 390, h: 844, touch: true },
    { nation: 0, P: 2, lang: 'ja', w: 1280, h: 800, touch: false },
    { nation: 0, P: 0, lang: 'en', w: 390, h: 844, touch: true },
  ];
  const sum = { losses: 0, confirm: 0, wave1: 0 };
  for (const r of runs) { const s = await play(r); for (const k of Object.keys(sum)) sum[k] += s[k]; }
  check(sum.losses >= 2 && sum.confirm >= 2 && sum.wave1 >= 1, `the runs covered losses (${sum.losses}), confirm windows (${sum.confirm}) and a wave in 1 turn (${sum.wave1})`);
} finally {
  await browser.close();
}
check(off.length === 0, `no request left the site or the allowed sources (${off.length}) ${off.slice(0, 3).join(' ')}`);
check(nonGet.length === 0, `no request but GET (${nonGet.length})`);
console.log(fails.length ? `\n${fails.length} goal card check(s) FAILED (${oks} ok)` : `\nall goal card checks passed (${oks} ok)`);
process.exit(fails.length ? 1 : 0);
