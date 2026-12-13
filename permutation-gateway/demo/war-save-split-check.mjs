#!/usr/bin/env node
// war-save-split (owner Q-VSW6-3 (b), r0ze 2026-12-13 10:35): the classic demo and the war keep SEPARATE saves, and a war
// replaced by another seed is told as that — not as "an earlier version". Headless Chromium (muted: --mute-audio AND the
// game's own sound, music and bell off) on the built bundle as deployed (the war at the bare address):
//
//   node war-save-split-check.mjs [--dir dist-war] [--port 41733] [--prefix /wylls/] [--lang en|ja] [--phone] [--width 1440 --height 900] [--shots DIR]
//
//   1 the bare address: the war — join, an order, three turns on
//   2 ?classic=1: a fresh classic world with NO note; the war's save is byte for byte where it was; join, an order, turns
//   3 the bare address again: the war RESUMES (same seed, village, orders, in-game key), no note; an order is accepted;
//     the classic save is byte for byte where it was
//   4 ?classic=1 again: the classic game resumes with its own village and key
//   5 a challenge link ?war=1&seed=N of ANOTHER war: the picker says "You opened a different war, so the war you were
//     playing was replaced" (EN / JA), on screen and uncovered, never "earlier version"; a reload says nothing; the
//     classic game is still there
//   6 the genuine old case: a war save of another world build → "from an earlier version of the demo", as before
//   7 a war nobody joined (only looked at), then another war's link: nothing is said (nothing was lost)
// Every step: no request off the static host, no console / page / HTTP error.
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { serveStatic } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist-war', import.meta.url).pathname }, port: { type: 'string', default: '0' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en' }, phone: { type: 'boolean', default: false }, width: { type: 'string', default: '1440' }, height: { type: 'string', default: '900' },
  shots: { type: 'string' }, seed: { type: 'string', default: '4242' },
} });
const JA = opt.lang === 'ja', OTHER = Number(opt.seed);
const say = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); return ok; };
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const tag = `${opt.lang}-${opt.width}x${opt.height}`;

const srv = await serveStatic({ dir: opt.dir, port: Number(opt.port), prefix: opt.prefix });
const browser = await chromium.launch(muted({ headless: true }));
// (r0ze 2026-12-08 20:12: the game's own sound, music and bell off too — before the page's first script, on every load)
const MUTE_GAME = () => { try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* no storage */ } };
const view = { viewport: { width: Number(opt.width), height: Number(opt.height) }, ...(opt.phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) };
const context = await browser.newContext({ ...view, locale: JA ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
await context.addInitScript(MUTE_GAME);
// (step 6: a save put in place once, before the page's first script)
await context.addInitScript(() => { const t = sessionStorage.getItem('wss-inject'); if (t !== null) { const [k, v] = JSON.parse(t); localStorage.setItem(k, v); sessionStorage.removeItem('wss-inject'); } });
const page = await context.newPage();
const problems = [], offsite = [];
page.on('pageerror', e => problems.push(`page error: ${e.message}`));
page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
page.on('response', r => { if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${r.url()}`); });
page.on('request', r => { const u = new URL(r.url()); if (!(u.protocol === 'data:' || u.protocol === 'blob:' || u.href.startsWith(srv.url))) offsite.push(u.href); });

const url = q => `${srv.url}?${[q, `lang=${opt.lang}`].filter(Boolean).join('&')}`;
const shot = async name => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${tag}-${name}.png` }); };
const demo = () => page.evaluate(() => ({ save: globalThis.__wyllsDemo.save(), mode: globalThis.__wyllsDemo.mode, war: globalThis.__wyllsDemo.war }));
const summary = () => page.evaluate(async () => (await globalThis.__wyllsDemo.world()).summary());
const orders = () => page.evaluate(async () => (await globalThis.__wyllsDemo.world()).orders.map(o => `${o.name}:${o.ok}:${o.code ?? ''}`));
const stored = () => page.evaluate(() => Object.fromEntries(Object.keys(localStorage).map(k => [k, localStorage.getItem(k)])));
const muteOk = async what => { const m = await page.evaluate(() => [localStorage.getItem('ps-ffx:v1'), localStorage.getItem('wylls-bgm:v1'), localStorage.getItem('wylls-bell:v1')].join(' ')); check(/"muted":true/.test(m) && /"on":false.*"on":false/.test(m), `${what}: the game's sound, music and bell are off`); };
const picker = () => page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 }).then(() => true, () => false);
const uncovered = () => page.waitForFunction(() => !document.getElementById('demo-cover'), null, { timeout: 20_000 }).catch(() => {});
async function open(q) {
  await page.goto(url(q));
  await page.waitForFunction(() => !!globalThis.__wyllsDemo?.save, null, { timeout: 30_000 });
}
async function join(nation) {
  await picker();
  await page.locator('[data-act="pick-faction"]').nth(nation).click();
  const go = page.locator('[data-stable="join-go"]:not([disabled])').first();
  await go.waitFor({ state: 'visible', timeout: 30_000 });
  await go.click();
  let me = null;
  for (let i = 0; i < 200 && !me; i++) { await sleep(250); me = (await summary()).me; }
  return me;
}
/** The village is the page's again (a resumed world): `me` in the world, and the picker gone. */
async function village() {
  let me = null;
  for (let i = 0; i < 240 && !me; i++) { await sleep(250); me = (await summary().catch(() => ({}))).me ?? null; }
  await uncovered();
  return me;
}
/** Train n spearmen through the village drawer (the page's own form and button; smoke-save.mjs train). */
async function train(n) {
  const before = (await orders()).length, t0 = Date.now();
  for (;;) {
    await page.locator('#tabs [data-tab="holding"]').first().click({ timeout: 2_000 }).catch(() => {});
    await page.evaluate(() => { const d = document.querySelector('details[data-fold="v-train"]'); if (d && !d.open) d.open = true; });
    const ok = await page.evaluate(n => {
      const f = document.getElementById('hp-train'); if (!f) return false;
      const r = f.querySelector('input[name="unit"][value="0"]'); if (!r) return false;
      r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true }));
      f.elements.n.value = String(n); f.elements.n.dispatchEvent(new Event('input', { bubbles: true }));
      const b = f.querySelector('button[type="submit"]'); if (!b || b.disabled) return false;
      b.click(); return true;
    }, n);
    if (ok) break;
    if (Date.now() - t0 > 25_000) return null;
    await sleep(300);
  }
  for (let i = 0; i < 80; i++) { if ((await orders()).length > before) break; await sleep(100); }
  return (await orders()).slice(before).find(o => o.startsWith('Train:')) ?? null;
}
/** `turns` turns on (the world's own clock moved, as the save's tests move it), then the page has seen the new turn. */
async function play(turns) {
  const t0 = (await summary()).turn;
  await page.evaluate(ms => globalThis.__wyllsDemo.skip(ms), turns * 12_000);
  for (let i = 0; i < 120; i++) { if ((await summary()).turn >= t0 + turns) break; await sleep(250); }
  await sleep(1_200);
  return (await summary()).turn;
}
const keyOf = s => Object.entries(s).filter(([k]) => /^ps-(fsession|dev-wallet|wallet)/.test(k)).map(([k, v]) => `${k}=${v.length}:${v.slice(0, 24)}`).sort().join(' ');
const note = () => page.locator('[data-demo-restore]');
/** The same game: the same world and inputs (a page that is left writes its save once more — the clock reading and the time of day differ). */
const sameGame = (a, b) => { try { const x = JSON.parse(a), y = JSON.parse(b); return x.world === y.world && JSON.stringify(x.events) === JSON.stringify(y.events) && JSON.stringify(x.sections ?? null) === JSON.stringify(y.sections ?? null); } catch { return false; } };

try {
  // ---------------------------------------------------------------- 1 the war at the bare address
  say(`\n[1] the bare address: the war (${tag})`);
  await open('');
  let d = await demo();
  check(d.war === true && d.save.key === 'wylls-demo-save:war' && d.save.restore === 'none', `the war, saved under its own key (${d.save.key}, restore ${d.save.restore}, seed ${d.mode.seed})`);
  const SEED = d.mode.seed;
  const meW = await join(1);
  check(!!meW, `joined the war (village ${meW?.village})`);
  await uncovered();
  const tr1 = await train(40);
  check(tr1 === 'Train:true:', `an order in the war is accepted (${tr1})`);
  const turnW = await play(3);
  await muteOk('the war');
  await shot('1-war-playing');
  const ordersW = await orders(), lsW = await stored(), warText = lsW['wylls-demo-save:war'];
  check(!!warText && JSON.parse(warText).world.endsWith(`:war:s${SEED}`) && lsW['wylls-demo-slot'] === 'war' && !lsW['wylls-demo-save'], `the war's save names seed ${SEED}; no classic save yet; live slot '${lsW['wylls-demo-slot']}'`);

  // ---------------------------------------------------------------- 2 the classic demo
  say('\n[2] ?classic=1 mid-war');
  await open('classic=1');
  d = await demo();
  check(await picker(), 'the classic demo opens at its nation picker');
  await uncovered();
  check(d.war === false && d.save.key === 'wylls-demo-save' && d.save.restore === 'none' && (await note().count()) === 0, `a fresh classic world, nothing said (restore ${d.save.restore}, notes ${await note().count()})`);
  let ls = await stored();
  const warKept = ls['wylls-demo-save:war'];
  check(!!warKept && JSON.parse(warKept).world === JSON.parse(warText).world && JSON.parse(warKept).events.length >= JSON.parse(warText).events.length, `the war's save is still there (${JSON.parse(warKept ?? '{"events":[]}').events.length} inputs, world ${JSON.parse(warKept ?? '{}').world})`);
  check(!!ls['wylls-demo-page:war'] && keyOf(JSON.parse(ls['wylls-demo-page:war'])) === keyOf(lsW) && ls['wylls-demo-slot'] === 'classic', `the war's guest and in-game key wait in its stash (${Object.keys(JSON.parse(ls['wylls-demo-page:war'] ?? '{}')).length} keys)`);
  await shot('2-classic-fresh');
  const meC = await join(3);
  check(!!meC, `joined the classic demo (village ${meC?.village})`);
  await uncovered();
  const tr2 = await train(30);
  check(tr2 === 'Train:true:', `an order in the classic demo is accepted (${tr2})`);
  await play(2);
  await muteOk('the classic demo');
  await shot('2-classic-playing');
  const ordersC = await orders(), lsC = await stored(), classicText = lsC['wylls-demo-save'];
  check(lsC['wylls-demo-save:war'] === warKept, 'the war\'s save is byte for byte the same after the classic play');

  // ---------------------------------------------------------------- 3 back to the bare address: the war resumes
  say('\n[3] the bare address again');
  await open('');
  d = await demo();
  const meW2 = await village();
  check(d.war === true && d.save.restore === 'resume' && d.mode.seed === SEED && d.mode.seedFrom === 'save', `the war resumes (restore ${d.save.restore}, seed ${d.mode.seed} from ${d.mode.seedFrom})`);
  check(!!meW2 && String(meW2.village) === String(meW.village) && meW2.nation === meW.nation, `the same village and nation (${meW2?.village}, nation ${meW2?.nation})`);
  const s3 = await summary(), o3 = await orders();
  check(s3.turn >= turnW && JSON.stringify(o3.slice(0, ordersW.length)) === JSON.stringify(ordersW), `the turn went on from ${turnW} (${s3.turn}); the ${ordersW.length} orders taken are the same`);
  check((await note().count()) === 0, 'no note');
  ls = await stored();
  check(keyOf(ls) === keyOf(lsW) && !ls['wylls-demo-page:war'], 'the war\'s guest and in-game key are back');
  check(sameGame(ls['wylls-demo-save'], classicText) && keyOf(JSON.parse(ls['wylls-demo-page:classic'] ?? '{}')) === keyOf(lsC), 'the classic save holds the same game (world, every input); its guest waits in its stash');
  const classicLeft = ls['wylls-demo-save'];
  const tr3 = await train(10);
  check(tr3 === 'Train:true:', `an order after the resume is accepted (${tr3})`);
  await play(1);
  await shot('3-war-resumed');
  const lsW3 = await stored(), ordersW3 = await orders();
  check(lsW3['wylls-demo-save'] === classicLeft, 'while the war is played the classic save is byte for byte the same');
  await page.reload();
  await page.waitForFunction(() => !!globalThis.__wyllsDemo?.save, null, { timeout: 30_000 });
  const meW3 = await village();
  check((await demo()).save.restore === 'resume' && String(meW3?.village) === String(meW.village) && JSON.stringify((await orders()).slice(0, ordersW3.length)) === JSON.stringify(ordersW3), 'a reload resumes the war again, the order after the resume included');

  // ---------------------------------------------------------------- 4 the classic game resumes too
  say('\n[4] ?classic=1 again');
  await open('classic=1');
  d = await demo();
  const meC2 = await village();
  check(d.war === false && d.save.restore === 'resume' && String(meC2?.village) === String(meC.village) && meC2?.nation === meC.nation, `the classic game resumes (restore ${d.save.restore}, village ${meC2?.village})`);
  check(JSON.stringify((await orders()).slice(0, ordersC.length)) === JSON.stringify(ordersC) && (await note().count()) === 0, 'the same orders, no note');
  ls = await stored();
  check(keyOf(ls) === keyOf(lsC), 'with its own guest and in-game key');
  const tr4 = await train(10);
  check(tr4 === 'Train:true:', `an order after the classic resume is accepted (${tr4})`);
  await sleep(600);
  const classicText4 = (await stored())['wylls-demo-save'];

  // ---------------------------------------------------------------- 5 a challenge link of another war
  say(`\n[5] a challenge link: ?war=1&seed=${OTHER}`);
  await open(`war=1&seed=${OTHER}`);
  check(await picker(), 'the other war opens at its nation picker');
  let st = null;
  for (let i = 0; i < 40; i++) { st = (await demo()).save; if (st.restore === 'replaced') break; await sleep(150); }
  check(st.restore === 'replaced' && st.was === SEED && st.seed === OTHER && st.world.endsWith(`:war:s${OTHER}`), `the save is told 'replaced' (${st.restore}: seed ${st.was} → ${st.seed})`);
  const n = page.locator('[data-demo-restore="replaced"]');
  await n.first().waitFor({ state: 'visible', timeout: 10_000 }).catch(() => {});
  await uncovered();
  const text = (await n.count()) ? (await n.first().innerText()).replace(/\s+/g, ' ').trim() : '';
  const want = JA ? '別の戦争を開いたので、遊んでいた戦争は置き換わりました。新しい戦争を始めます。' : 'You opened a different war, so the war you were playing was replaced. A new war starts here.';
  const nums = (await n.count()) ? await n.first().evaluate(el => [Number(el.dataset.warSeed), Number(el.dataset.warWas)]) : [];
  check((await note().count()) === 1 && text === want && nums[0] === OTHER && nums[1] === SEED, `the picker says so once: "${text}" (the element names both wars: ${nums.join(' over ')})`);
  check(!/earlier version|新しくなる前|season|シーズン/i.test(text), 'not "an earlier version", no "season"');
  if (await n.count()) {
    await n.first().scrollIntoViewIfNeeded().catch(() => {});
    const hit = await n.first().evaluate(el => {
      const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + Math.min(r.height / 2, 12);
      const top = document.elementFromPoint(x, y);
      return { inView: r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight + 1 && r.left >= 0 && r.right <= innerWidth + 1, mine: !!top && (top === el || el.contains(top)), box: [r.left, r.top, r.width, r.height].map(Math.round), wide: el.scrollWidth > el.clientWidth + 1 };
    });
    check(hit.inView && hit.mine && !hit.wide, `the note is on screen, uncovered and not cut (box ${hit.box.join(',')})`);
  }
  await shot('5-replaced-note');
  ls = await stored();
  check(sameGame(ls['wylls-demo-save'], classicText4) && !!ls['wylls-demo-page:classic'], 'the classic game is untouched by the challenge link (the same world, every input)');
  check((await summary()).me === null && keyOf(ls) !== keyOf(lsW3), 'a new war: no village, a fresh guest');
  await page.reload();
  await page.waitForFunction(() => !!globalThis.__wyllsDemo?.save, null, { timeout: 30_000 });
  await picker(); await uncovered(); await sleep(500);
  st = (await demo()).save;
  check((await note().count()) === 0 && ['none', 'resume'].includes(st.restore) && st.was === undefined, `a reload: nothing said again (restore ${st.restore})`);
  const meN = await join(2);
  check(!!meN, `the new war can be joined (village ${meN?.village})`);
  await uncovered();
  await open('classic=1');
  const meC3 = await village();
  check((await demo()).save.restore === 'resume' && String(meC3?.village) === String(meC.village), 'and the classic game still resumes afterwards');

  // ---------------------------------------------------------------- 6 the genuine old case keeps its message
  say('\n[6] a war save of another world build');
  await open('');
  await village();
  const cur = (await stored())['wylls-demo-save:war'];
  const oldSave = JSON.stringify({ ...JSON.parse(cur), world: `0000000000000000:war:s${OTHER}` });
  await page.evaluate(t => sessionStorage.setItem('wss-inject', JSON.stringify(['wylls-demo-save:war', t])), oldSave);
  await page.reload();
  await page.waitForFunction(() => !!globalThis.__wyllsDemo?.save, null, { timeout: 30_000 });
  check(await picker(), 'the picker shows');
  for (let i = 0; i < 40; i++) { st = (await demo()).save; if (st.restore === 'old') break; await sleep(150); }
  const o = page.locator('[data-demo-restore="old"]');
  await o.first().waitFor({ state: 'visible', timeout: 10_000 }).catch(() => {});
  await uncovered();
  const oldText = (await o.count()) ? (await o.first().innerText()).replace(/\s+/g, ' ').trim() : '';
  check(st.restore === 'old' && st.was === undefined && (JA ? /体験版が新しくなる前/ : /earlier version of the demo/).test(oldText) && (await note().count()) === 1, `an earlier build's war save keeps its message: "${oldText}"`);
  await shot('6-old-note');

  // ---------------------------------------------------------------- 7 a war only LOOKED at is no "war you were playing"
  // (verify-war-save-split F-1: the picker opened, no nation joined — its save has no input; another war opened over it
  //  loses nothing, so the picker says nothing: neither "replaced" nor "an earlier version")
  say('\n[7] another war over a war nobody joined');
  await sleep(600);
  await open('');
  await picker(); await uncovered();
  const looked = JSON.parse((await stored())['wylls-demo-save:war'] ?? 'null');
  check(!!looked && !looked.events.some(e => e.k === 'post') && (await summary()).me === null, `a war that was only looked at is saved without an input (${looked?.world}, ${looked?.events.length} events)`);
  await open(`war=1&seed=${OTHER + 1}`);
  check(await picker(), 'the other war opens at its nation picker');
  await uncovered(); await sleep(800);
  st = (await demo()).save;
  check(st.restore === 'none' && st.was === undefined && st.world.endsWith(`:war:s${OTHER + 1}`) && (await note().count()) === 0, `nothing is said (restore ${st.restore}, notes ${await note().count()})`);
  await shot('7-looked-only-no-note');

  check(offsite.length === 0, `no request left the static host (${offsite.length})`);
  const log = await page.evaluate(() => ({ blocked: globalThis.__wyllsDemo.log.blocked, errors: globalThis.__wyllsDemo.log.errors }));
  check(log.blocked.length === 0 && log.errors.length === 0, `the in-page world answered every read (${[...log.blocked, ...log.errors].join(' | ') || 'none'})`);
  check(problems.length === 0, `no console / page / HTTP errors${problems.length ? `: ${[...new Set(problems)].slice(0, 4).join(' | ')}` : ''}`);
} catch (e) {
  check(false, `the check ran to its end (${e?.stack ?? e})`);
  await shot('error').catch(() => {});
} finally {
  await context.close().catch(() => {});
  await browser.close().catch(() => {});
  await srv.close?.();
}
say(fails.length ? `\n${fails.length} FAILED:\n- ${fails.join('\n- ')}` : '\nall checks passed');
process.exit(fails.length ? 1 : 0);
