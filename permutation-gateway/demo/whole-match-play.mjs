#!/usr/bin/env node
// Plays WHOLE War matches on the built page with nothing but the page's own controls — on a desktop and on a phone —
// and writes down where a person would have been stuck: presses that did nothing, choices that stand in a card but
// cannot be seen or reached, a next-step button under something else, the same suggestion turn after turn.
//
//   node permutation-gateway/demo/build.mjs --out <built>
//   node permutation-gateway/demo/whole-match-play.mjs --dir <built> --out <set>
//        [--tree <checkout>]            the checkout <built> was made from (default: this repository)
//        [--devices desktop,phone] [--seats 0,1,2,3,4,5] [--seeds 1,2,3,4,5,6] [--lang en|ja]
//        [--rotate]                     one nation a world (world 1 with the first, world 2 with the next, …) instead of all six in
//                                       every world: a dozen matches then show six worlds, enough for a comparison with a range
//        [--player guided|curious]      guided: does what the page's next-step button says, and nothing else;
//                                       curious: the same, and on a few turns it presses every control it can see
//        [--pace skip|real]             skip: on to the next turn when the player is done and the page has opened every
//                                       army of theirs that arrived (a match in minutes);
//                                       real: the game's own clock, 12 s a turn (to check that skipping changes nothing)
//        [--turns 90] [--wait 700] [--limit 120] [--shots]     limit: seconds a page may take to answer
//        [--read 700]                   ms a person looks at a card before they press on it. The page takes no press in the first
//                                       450 ms of a card (app.mjs makeDeafness: a double tap): a player quicker than that was never heard
//        [--most 2]                     play two of the missing matches and stop; the same command goes on with the next ones
//
// MUTED twice over: the browser's own --mute-audio (scripts/browser/muted.mjs) and the game's sound, music and bell off
// before the page loads. No key is made or used (whole-match-page.mjs quietPage), nothing leaves the static host (any
// other request is refused and written down), one browser at a time. The match's clock is moved on turn by turn, so a
// match takes a few minutes, not fifteen. Records: scripts/playtest/lib/record.mjs, kind "browser"; the same watch as the
// headless matches runs beside the page. → <set>/matches.jsonl.gz, set.json, summary.md, turns/<match>.jsonl, SHA256SUMS
// A run that was interrupted, or in which a match failed, goes on with the missing matches when the command is given again.
// (`armies` in a record: how many arrived, were opened, were refused and why (the first answer), and were never opened.)
// Exit 1 when a match failed or its page stopped answering (it is played again next time), when a match's world stood still
// (`frozen`: kept, it is a find) and when a page wrote an error (kept in the record).
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { setPriority } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { assertMuted, muted } from '../../scripts/browser/muted.mjs';
import { base, pairKey, sha256 } from '../../scripts/playtest/lib/record.mjs';
import { summarize } from '../../scripts/playtest/lib/report.mjs';
import { appendPartial, MATCHES, pageDigest, readPartial, writeSet, writeSums } from '../../scripts/playtest/lib/store.mjs';
import { describeTree, REPO } from '../../scripts/playtest/lib/tree.mjs';
import { atRest, castleOf, fits, pageNotes, pickOf, samePrompt, stuckWhy, wantsOf } from '../../scripts/playtest/lib/pagenotes.mjs';
import { pageJobs, withBeat } from '../../scripts/playtest/lib/jobs.mjs';
import { serveStatic } from './serve.mjs';
import { playerEyes } from './whole-match-eyes.mjs';
import { quietPage } from './whole-match-page.mjs';

const { values: o } = parseArgs({ options: {
  dir: { type: 'string' }, out: { type: 'string' }, tree: { type: 'string', default: REPO }, devices: { type: 'string', default: 'desktop,phone' }, seats: { type: 'string', default: '0,1,2,3,4,5' },
  seeds: { type: 'string', default: '1' }, rotate: { type: 'boolean', default: false }, lang: { type: 'string', default: 'en' }, player: { type: 'string', default: 'guided' }, pace: { type: 'string', default: 'skip' }, turns: { type: 'string', default: '90' }, wait: { type: 'string', default: '700' }, read: { type: 'string', default: '700' }, limit: { type: 'string', default: '120' }, most: { type: 'string' }, shots: { type: 'boolean', default: false },
} });
const die = text => { console.error(text); process.exit(64); };
const DEVICES = Object.freeze({
  desktop: { viewport: { width: 1440, height: 900 } },
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
});
const list = t => String(t).split(',').map(x => x.trim()).filter(Boolean), nums = t => list(t).map(Number);
if (!o.dir || !o.out) die('--dir <built page> and --out <set> are needed');
if (!existsSync(join(o.dir, 'frontier'))) die(`${o.dir} is not a built page (node permutation-gateway/demo/build.mjs --out <dir>)`);
const devices = list(o.devices), seats = nums(o.seats), seeds = nums(o.seeds), out = resolve(o.out), WAIT = Number(o.wait), READ = Number(o.read), TURNS = Number(o.turns), LIMIT = Number(o.limit) * 1000;
if (devices.some(d => !DEVICES[d])) die(`--devices: ${Object.keys(DEVICES).join(', ')}`);
if (seats.some(n => !(Number.isInteger(n) && n >= 0 && n < 6)) || seeds.some(n => !(Number.isInteger(n) && n > 0))) die('--seats 0 to 5, --seeds 1 and up');
if (!['guided', 'curious'].includes(o.player)) die('--player guided | curious');
if (!['skip', 'real'].includes(o.pace)) die('--pace skip | real');
if (!(LIMIT > 0)) die('--limit takes seconds');
if (!(READ >= 0)) die('--read takes ms, 0 or more');
const MOST = o.most === undefined ? Infinity : Number(o.most);
if (!(MOST >= 1)) die('--most takes a number of matches, 1 or more');
const { jobs, refused } = pageJobs({ seeds, seats, devices, rotate: o.rotate });
if (refused) die(refused);
if (existsSync(join(out, MATCHES))) die(`${out} already holds a finished set: give another --out`);
try { setPriority(10); } catch { /* a courtesy only */ }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const tree = describeTree(o.tree);
/** This player's own code: two sets are compared only when the same player played both. */
const CODE = sha256(['permutation-gateway/demo/whole-match-play.mjs', 'permutation-gateway/demo/whole-match-page.mjs', 'permutation-gateway/demo/whole-match-eyes.mjs', 'scripts/playtest/lib/pagenotes.mjs'].map(f => readFileSync(join(REPO, f), 'utf8')).join('\n'));

/** The controls that send an order, and the ones that stand on the screen the whole match (not worth a line in a log). */
const ORDERS = new Set(['march-send', 'plot-here', 'train', 'muster', 'build', 'harvest', 'dissolve', 'explore-send', 'research-pledge', 'wp:accept', 'wp:extend', 'wp:vote', 'wp:share', 'wp:gift', 'wp:truce', 'wp:decline', 'dg:sci', 'dg:eco', 'dg:aid', 'dg:med', 'dg:vote', 'dg:buy', 'dg:counter', '.village-build']);
const FRAME = new Set(['res-open', 'dial', 'guide-open', 'sound', '.icon-btn', '.map-btn', 'lens', 'tab', 'wait-toggle', 'home-pointer', 'search-toggle', '#demo-rel-btn', 'todo-toggle', 'home']);

const CLOSERS = new Set(['drawer-close', 'compose-close', 'wp:close', 'hand-close', 'mile-close', 'report-close', 'term-close', 'dial-close', 'res-close', 'legend-close', 'intro-close', 'feed-dismiss', 'notice-close']);

/**
 * What runs beside the page: the turn watch of the headless matches (scripts/playtest/lib/watch.mjs: `__wmWatch`), where the
 * other nations' castles stand on the screen now, nearest to the player's armies first (`__wmCastles`), and what became of the
 * player's armies on arrival (`__wmArmies`): the page must open each one itself, or half of it is gone without a battle.
 */
async function watchScript() {
  const at = p => JSON.stringify(join(tree.dir, 'permutation-gateway', p)), web = p => JSON.stringify(join(tree.dir, 'permutation-server/web', p));
  const r = await build({ stdin: { contents: `import { createWatch } from ${JSON.stringify(join(REPO, 'scripts/playtest/lib/watch.mjs'))};
    import * as WAR from ${at('screens/demowar.mjs')}; import * as PE from ${at('screens/demopersona.mjs')}; import * as RULES from ${at('screens/rules.mjs')}; import * as NEXT from ${at('demo/src/nextbtn.mjs')};
    import { hexDistance, tileHex } from ${web('frontier/fgeo.mjs')}; import { project } from ${web('map.mjs')};
    globalThis.__wmCastles = async () => {
      const s = (await globalThis.__wyllsDemo.world()).summary(), g = s.goal, armies = s.me.hosts.filter(h => h.state === 1).map(h => tileHex(h.province[0], h.province[1], h.tile)), map = globalThis.__wyllsMap;
      return g.castles.filter(c => c.nation !== g.player && c.holder !== g.player).map(c => {
        const t = tileHex(c.p, c.q, c.tile), o = project(t.q, t.r), at = map.project(o.x, o.y), e = at.x > 0 && at.y > 0 && at.x < innerWidth && at.y < innerHeight ? document.elementFromPoint(at.x, at.y) : null;
        return { nation: c.nation, far: Math.min(...armies.map(a => hexDistance(a.q, a.r, t.q, t.r))), x: at.x, y: at.y, on: e?.tagName === 'CANVAS' };
      }).sort((a, b) => a.far - b.far);
    };
    const w = createWatch({ WAR, PE, RULES, NEXT }), sent = new Map(), marches = s => { const list = s.me?.marches ?? []; for (const m of list) sent.set(m.host + '|' + m.arriveBell, { host: String(m.host), at: m.arriveBell }); return list; };
    globalThis.__wmWatch = { look: async () => { const live = await globalThis.__wyllsDemo.world(), s = live.summary(); marches(s); w.look(live, s); }, done: (winner, end) => w.done(winner, end) };
    globalThis.__wmArmies = {
      // (an army the world would not open is not opened by waiting; and from the second turn after its arrival nothing can open it)
      waiting: async () => {
        const live = await globalThis.__wyllsDemo.world(), turn = live.goal().turn, tried = m => live.reveals.some(r => String(r.host) === String(m.host) && r.bell >= m.arriveBell);
        return { turn, armies: marches(live.summary()).filter(m => !m.revealed && m.arriveBell <= turn && m.arriveBell >= turn - 1 && !tried(m)).length };
      },
      tally: async () => {
        const live = await globalThis.__wyllsDemo.world(), turn = live.goal().turn, came = [...sent.values()].filter(a => a.at <= turn - 2), tries = a => live.reveals.filter(r => String(r.host) === a.host && r.bell >= a.at && r.bell <= a.at + 2);
        const shut = came.filter(a => tries(a).length && !tries(a).some(r => r.ok)), why = {};
        for (const a of shut) { const c = String(tries(a)[0].code ?? '?'); why[c] = (why[c] ?? 0) + 1; }
        return { arrived: came.length, opened: came.filter(a => tries(a).some(r => r.ok)).length, refused: shut.length, why, unopened: came.filter(a => !tries(a).length).length };
      },
    };`, resolveDir: REPO, loader: 'js' },
    bundle: true, write: false, format: 'iife', platform: 'browser', target: 'es2022', logLevel: 'error', external: ['node:*'] });
  return r.outputFiles[0].text;
}

/** One match on one device. `beat(where)`: called whenever the page has answered (jobs.mjs withBeat). */
async function playMatch(srv, browser, watch, { device, seat, seed }, log, beat) {
  const t0 = Date.now(), phone = device === 'phone', problems = [], offsite = [], turns = [];
  let at = 'the page before the match';
  const ctx = await browser.newContext({ ...DEVICES[device], locale: o.lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await ctx.addInitScript(quietPage);
  await ctx.addInitScript(playerEyes);
  const page = await ctx.newPage(), shots = join(out, 'shots');
  page.on('pageerror', e => problems.push(`page: ${e.message}`.slice(0, 240)));
  page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`.slice(0, 240)); });
  page.on('response', r => { if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${new URL(r.url()).pathname}`); });
  await page.route('**/*', r => { const u = new URL(r.request().url()); if (u.protocol.startsWith('http') && !u.href.startsWith(srv.url)) { offsite.push(u.origin); return r.abort(); } return r.continue(); });
  const shot = async name => { if (o.shots) { mkdirSync(shots, { recursive: true }); await page.screenshot({ path: join(shots, `${device}-${seat}-${seed}-${name}.png`) }).catch(() => {}); } };
  const wm = async (fn, arg) => { const r = await page.evaluate(([f, a]) => globalThis.__wm[f](a), [fn, arg ?? null]); beat(at); return r; };
  const world = () => wm('world');

  // ---- what a person sees change after a press (lines that change by themselves are learned and left out)
  const noise = new Set();
  const lines = s => new Set(s.text);
  const changedLines = (a, b) => { const A = lines(a), B = lines(b); return [...A].filter(x => !B.has(x)).concat([...B].filter(x => !A.has(x))); };
  const see = async () => ({ ...(await wm('sight')), sent: await wm('sent') });
  const learn = async () => { const a = await see(); await sleep(260); const b = await see(); for (const x of changedLines(a, b)) noise.add(x); return b; };
  const differs = (a, b) => (b.sent.posts > a.sent.posts ? 'sent' : changedLines(a, b).some(x => !noise.has(x)) ? 'text' : a.on !== b.on ? 'state' : a.cam !== b.cam ? 'map' : a.focus !== b.focus ? 'focus' : null);
  /**
   * Press a point; → what changed ('sent', 'text', 'state', 'map', 'focus') or null: nothing did. An order's own button
   * (`order`) is given longer: the page seals a march before it sends it.
   */
  async function pressAt({ x, y }, order = false) {
    const a = await see(), t = Date.now();
    if (phone) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
    for (;;) {
      await sleep(140);
      const b = await see(), d = differs(a, b), ms = Date.now() - t;
      if (d === 'sent' || (d && d !== 'focus' && (!order || ms > 2200)) || ms > 2200) return d;
    }
  }

  // ---- in: pick the nation, found the village
  await page.goto(`${srv.url}?lang=${o.lang}&war-seed=${seed}`); beat(at);
  const pick = page.locator('[data-act="pick-faction"]');
  await pick.first().waitFor({ state: 'visible', timeout: 60_000 }); beat(at);
  const ready = { picker: Date.now() - t0 };
  await page.waitForFunction(() => !document.getElementById('demo-cover'), null, { timeout: 20_000 }).catch(() => {});
  await pick.nth(seat).click(); beat(at);
  const go = page.locator('[data-stable="join-go"]:not([disabled])').first();
  await go.waitFor({ state: 'visible', timeout: 20_000 }); ready.join = Date.now() - t0;
  await go.click();
  for (let i = 0; i < 120 && !(await world()).joined; i++) await sleep(150);
  if (!(await world()).joined) throw new Error('the village was never founded');
  ready.joined = Date.now() - t0;
  await page.evaluate(watch);
  await sleep(1200); await learn();
  await shot('T0');

  // ---- the match
  const swept = new Set();
  let end = null, frozen = false, clock = {};
  for (let k = 0; k < TURNS; k++) {
    const w = await world();
    at = `T${w.T}`;
    await page.evaluate(() => globalThis.__wmWatch.look());
    if (w.result) { end = w; break; }
    const row = { T: w.T, prompts: [], presses: [], hidden: [], covered: null, sent: 0, me: w.me, ...clock };
    for (let step = 0; step < 4; step++) {
      let p = await wm('prompt');
      // (the button waits behind an open card: a person puts the card away)
      if (!p || p.how === 'none') { row.closed = (row.closed ?? 0) + await putAway(); p = await wm('prompt'); }
      if (!p || p.how === 'none') { row.prompts.push({ id: null, how: 'none' }); break; }
      row.prompts.push({ id: p.id, kind: p.kind, sub: p.sub, label: p.label, how: p.how, ...(p.by ? { by: p.by } : {}), more: p.more });
      if (p.how !== 'seen') { row.covered = { label: p.label, by: p.by ?? p.how }; break; }
      if (['watch', 'pick', 'result'].includes(p.kind)) break;
      const at = await pressNext(row, p);
      if (at) { row.covered = at; break; }
      const before = (await wm('answers')).n, sentNow = await follow(row, p);
      if (!sentNow) break;
      // (what the page told the player to do can still be refused by the game: "not enough wood", turn after turn)
      await sleep(400);
      const bad = (await wm('answers', before)).refused;
      if (bad.length) { const said = await wm('notices'); (row.refused ??= []).push({ prompt: p.label, kind: p.kind, orders: bad, said }); row.stuck ??= { prompt: p.label, kind: p.kind, why: 'refused', orders: bad, said }; }
      await promptAtRest();
      let q = await wm('prompt');
      // (a guess the page took is followed by the next one, or by none; the same one still standing: it led nowhere)
      if (wantsOf(p).note) { for (let i = 0; i < 10 && samePrompt(p, q); i++) { await sleep(200); q = await wm('prompt'); } if (samePrompt(p, q)) row.stuck ??= { prompt: p.label, kind: p.kind, why: 'nothing' }; }
      if (samePrompt(p, q)) break;
    }
    if (o.player === 'curious' && [2, 8, 16, 28, 40, 50, 62].some(t => w.T === t || (w.T > t && !swept.has(`T${t}`)))) { for (const t of [2, 8, 16, 28, 40, 50, 62]) if (w.T >= t) swept.add(`T${t}`); await sweep(row, swept); }
    // an own army that has arrived is opened by the page itself, once it has read the clock again (every quarter of a turn). Moved
    // on before that, the clock would take half of the army, with no battle: no match of a person's goes that way
    // (… and it waits no longer than the turn lasts: the next one is played like every other)
    if (o.pace === 'skip') {
      const from = Date.now(), look = () => page.evaluate(() => globalThis.__wmArmies.waiting());
      for (let q = await look(), turn = q.turn; q.armies && q.turn === turn && Date.now() - from < 40_000; q = await look()) { beat(at); await sleep(150); }
      if (Date.now() - from > 150) row.landing = Date.now() - from;
    }
    turns.push(row); log(row);
    if ([5, 20, 40, 60].includes(w.T)) await shot(`T${w.T}`);
    // the next turn: the match's clock is moved on to it, then the page is given time to draw it
    // (its own seconds passed while the player pressed: only what is left of the turn is skipped, so no turn is missed)
    // … and the first seconds of the next one, while the provinces are still settling the last (orders are refused then)
    let on = false, jumped = false;
    for (let tries = 0; tries < 3 && !on; tries++) {
      if (o.pace === 'skip' && (await world()).T === w.T) { jumped = true; await page.evaluate(async () => { const s = (await globalThis.__wyllsDemo.world()).summary(); globalThis.__wyllsDemo.skip(Math.ceil(((600 - Math.min(600, s.into ?? 0)) / 600) * 12_000) + 3600); }); }
      for (let i = 0; i < (o.pace === 'skip' ? 40 : 220) && !on; i++) { await sleep(o.pace === 'skip' ? 60 : 100); const q = await world(); on = q.T !== w.T || !!q.result; }
    }
    // (the same turn three times over: the world stands still, and a turn played again is not one more turn)
    if (!on) { frozen = true; problems.push(`the world stands still at T${w.T}`); break; }
    if (o.pace === 'real') await sleep(3600);
    // (the page reads the clock every quarter of a turn and counts on from there. Until it has read it after a jump, it takes the
    // turn before for now: it would send an army for a turn it cannot arrive on, and the world turns that army back)
    // (… and it waits only while enough of the turn is left to play it: a page that is later than that is played as it stands, and told)
    clock = {};
    if (jumped) {
      const from = Date.now(), first = await wm('clock');
      let c = first;
      while (!c.knows && c.turn === first.turn && c.left > 0.25) { await sleep(100); c = await wm('clock'); }
      clock = { clock: Date.now() - from, ...(c.knows ? {} : { late: true }) };
      if (clock.late) continue;
    }
    await sleep(WAIT);
    await promptAtRest();
  }
  end ??= await world();
  at = 'the end of the match';

  /** After the next-step press: do what it opened. → whether an order went out, or the page took the note it asked for. */
  async function follow(row, p) {
    let sentAny = false;
    const did = new Set();
    for (let n = 0; n < 6; n++) {
      const wants = wantsOf(p), cs = (await wm('controls', wants.acts)).filter(c => !c.leaves && c.act !== '#war-next' && fits(c)), f = await wm('focused');
      const can = c => !c.off && !did.has(`${c.act}|${c.text}`);
      // the control the page itself put the focus on, then the wanted ones in the order that finishes an order
      const byFocus = cs.find(c => c.i === f && can(c) && ['seen', 'scroll'].includes(c.how) && wants.focus.test(c.act));
      const open = byFocus ?? wants.acts.map(a => pickOf(cs.filter(c => c.act === a && can(c) && (c.how === 'seen' || c.how === 'scroll')))).find(Boolean);
      if (!open) {
        // (the goal card keeps its own "march here" lines: only a suggestion that speaks of a path sends a person there)
        const hidden = cs.filter(c => can(c) && wants.acts.includes(c.act) && ['cut', 'covered', 'folded'].includes(c.how) && (p.kind === 'path' || c.by !== '.dg-body'));
        const seen = cs.filter(c => !c.off && c.how === 'seen' && !FRAME.has(c.act)).map(c => `${c.act}|${c.text}`);
        const no = cs.filter(c => c.off && wants.acts.includes(c.act) && c.how !== 'cut').map(c => `${c.act}|${c.text}`);
        if (hidden.length) row.hidden.push({ prompt: p.label, kind: p.kind, choices: hidden.slice(0, 6).map(c => `${c.act}|${c.text}`), n: hidden.length, by: hidden[0].by, see: seen.slice(0, 12) });
        // the card asks for a place on the map: a person presses a castle there
        if (wants.acts.includes('march-send') && !did.has('map') && await wm('asksMap')) { did.add('map'); if (await pressMap(row)) continue; }
        // a person looks for a handle to pull the card up
        const pull = cs.find(c => c.how === 'seen' && !c.off && ['sheet-handle', 'panel-expand', '.sheet-handle', '#sheet-handle'].includes(c.act) && !did.has('pull'));
        if (hidden.length && pull) { did.add('pull'); const at = await wm('spot', pull.i); if (at && !at.how) { row.presses.push({ on: pull.act, text: pull.text, gave: await pressAt(at), pull: true }); continue; } }
        // another card stands in front of it: a person closes that one, and presses the suggestion again if it is not there then
        if (hidden.some(c => c.how === 'covered') && !did.has('away') && await closeFront(row)) {
          did.add('away');
          if (!(await wm('controls', wants.acts)).some(c => wants.acts.includes(c.act) && !c.off && c.how === 'seen')) await pressNext(row, p);
          continue;
        }
        if (!sentAny) row.stuck = { prompt: p.label, kind: p.kind, why: stuckWhy({ hidden: hidden.length > 0, map: wants.acts.includes('march-send') && await wm('asksMap'), grey: no.length > 0 }), ...(no.length ? { grey: no.slice(0, 4) } : {}), see: seen.slice(0, 14) };
        break;
      }
      did.add(`${open.act}|${open.text}`);
      const at = await wm('spot', open.i);
      if (!at || at.how) { row.hidden.push({ prompt: p.label, kind: p.kind, choices: [`${open.act}|${open.text}`], n: 1, by: at?.by ?? 'moved' }); continue; }
      const gave = await pressAt(at, ORDERS.has(open.act));
      row.presses.push({ on: open.act, text: open.text, gave });
      if (gave === 'sent') { sentAny = true; row.sent++; if (wants.once) break; }
      if (wants.note && gave && gave !== 'focus') { sentAny = true; break; }
      await sleep(gave && gave !== 'sent' ? Math.max(180, READ) : 180);
    }
    return sentAny;
  }

  /** The castle to press once the map has come to rest: it flies after a press, longer on a busy machine, and a press meanwhile lands beside the castle. */
  async function castleAtRest(looks) {
    let c = null;
    for (let i = 0; i < looks; i++) {
      const was = c;
      c = castleOf(await page.evaluate(() => globalThis.__wmCastles()));
      if (atRest(was, c)) break;
      await sleep(150);
    }
    return c;
  }
  /** The page reads a new turn, and what an order changed, in its own time: its suggestion is taken when it has stood still for a moment. */
  async function promptAtRest() {
    for (let i = 0, was = null, still = 0; i < 14 && still < 3; i++) { const q = await wm('prompt'), k = `${q?.id}|${q?.label}|${q?.how}`; still = k === was ? still + 1 : 0; was = k; await sleep(180); }
  }

  /**
   * The order card asks for a place on the map: press the nearest castle of another nation where it stands on the screen (castleOf);
   * none in the picture: the card's own way to a far place first (it zooms out; pressed once more when the map did not follow;
   * a press there brings the place nearer, the next one chooses it). → whether the card has a destination now.
   */
  async function pressMap(row) {
    let zooms = 0;
    for (let n = 0; n < 5; n++) {
      const c = await castleAtRest(n ? 30 : 5);
      if (c) row.presses.push({ on: 'map', text: `the castle of nation ${c.nation}`, gave: await pressAt(c) });
      else {
        const far = (await wm('controls')).find(x => x.act === 'hand-far' && x.how === 'seen' && !x.off), at = far && zooms++ < 2 ? await wm('spot', far.i) : null;
        if (!at || at.how) return false;
        row.presses.push({ on: far.act, text: far.text, gave: await pressAt(at) });
      }
      await sleep(900);
      if (!(await wm('asksMap'))) return true;
    }
    return false;
  }

  /** Press the next-step button. → null, or what stands in its way. */
  async function pressNext(row, p) {
    const nb = (await wm('controls')).find(c => c.act === '#war-next'), at = nb ? await wm('spot', nb.i) : null;
    if (!at || at.how) return { label: p.label, by: at?.by ?? 'gone' };
    const gave = await pressAt(at);
    row.presses.push({ on: 'next-step', text: p.label, gave });
    if (gave) await sleep(READ);
    return null;
  }

  /** The close button of the card in front, or null. */
  async function closer() {
    const c = (await wm('controls')).find(x => x.how === 'seen' && !x.off && (CLOSERS.has(x.act) || (/^(hand-pop|hand-info)$/.test(x.act) && /^(close|閉じる)$/i.test(x.text))));
    const at = c ? await wm('spot', c.i) : null;
    return at && !at.how ? { c, at } : null;
  }
  /** Close the card that stands in front of the one a suggestion opened. → whether there was one. */
  async function closeFront(row) {
    const x = await closer();
    if (x) row.presses.push({ on: x.c.act, text: x.c.text, gave: await pressAt(x.at), away: true });
    return !!x;
  }
  /** Close what stands open, one card at a time. → how many. */
  async function putAway() {
    let n = 0;
    for (; n < 3; n++) {
      const x = await closer();
      if (!x) break;
      await pressAt(x.at);
    }
    return n;
  }

  /** The curious player: every control in sight, once a match, and what it did. */
  async function sweep(row, seenBefore) {
    row.sweep = [];
    for (let n = 0; n < 60; n++) {
      const cs = await wm('controls'), key = c => `${c.act}|${c.text.replace(/[0-9]+/g, '#')}`;
      const c = cs.find(x => x.how === 'seen' && !x.off && !x.leaves && x.act !== '#war-next' && !seenBefore.has(key(x)));
      if (!c) break;
      seenBefore.add(key(c));
      const at = await wm('spot', c.i);
      if (!at || at.how) continue;
      row.sweep.push({ on: c.act, text: c.text, gave: await pressAt(at) });
    }
    for (let i = 0; i < 3; i++) await page.keyboard.press('Escape').catch(() => {});
    await putAway(); await putAway();
  }

  // ---- the end: is it told, and does it name the winner?
  let told = null;
  if (end.result) {
    await page.locator('#demo-result').waitFor({ state: 'visible', timeout: 20_000 }).catch(() => {});
    await sleep(2500);
    told = await page.evaluate(() => { const b = document.getElementById('demo-result'); return b && b.getClientRects().length ? b.innerText.replace(/\s+/g, ' ').slice(0, 600) : null; });
  }
  await shot('end');
  const R = end.result, winners = R?.winners ?? [], seen = await page.evaluate(([w, T]) => globalThis.__wmWatch.done(w, T), [winners[0] ?? null, R?.T ?? 0]);
  const made = await page.evaluate(async () => { const live = await globalThis.__wyllsDemo.world(), applied = {}, refused = {}; for (const x of live.orders) { if (x.ok) applied[x.name] = (applied[x.name] ?? 0) + 1; else refused[`${x.name}:${x.code}`] = (refused[`${x.name}:${x.code}`] ?? 0) + 1; } return { applied, refused, errors: globalThis.__wyllsDemo.log.errors.slice(0, 10) }; });
  const armies = await page.evaluate(() => globalThis.__wmArmies.tally());
  const log2 = await page.evaluate(async () => { const live = await globalThis.__wyllsDemo.world(), l = live.pactLog?.() ?? [], g = live.goal(); return { pacts: l.filter(x => x.kind === 'pact').length, says: l.filter(x => x.kind === 'say').length, betrayals: l.filter(x => x.kind === 'betray').map(x => ({ by: x.a, on: x.b, T: x.bell - g.posted })), exiled: g.pact?.exiled ?? null, personas: live.personas?.() ?? null }; }).catch(() => null);
  await ctx.close();
  const mine = R?.ranks?.find(x => x.nation === seat)?.rank ?? null;
  return { record: { ...base({ kind: 'browser', tree, style: o.player, seat, seed, device }), lang: o.lang,
    result: R ? (winners.includes(seat) ? 'won' : 'lost') : 'none', timeout: R ? R.timeout : null, T: R?.T ?? null, winners, paths: R && !R.timeout ? [...new Set(R.paths)] : [], shared: R ? winners.length > 1 : null,
    ranks: R?.timeout && R.ranks.length ? R.ranks : null, rank: R ? (winners.includes(seat) ? 1 : mine) : null,
    ...seen, orders: { applied: made.applied, refused: made.refused }, social: log2, page: { ...pageNotes(turns), armies, ready, told, offsite: [...new Set(offsite)] }, frozen,
    errors: [...new Set([...problems, ...made.errors])], ms: Date.now() - t0 }, turns };
}

mkdirSync(join(out, 'turns'), { recursive: true });
const records = readPartial(out), have = new Set(records.map(pairKey)), want = new Set(jobs.map(j => pairKey({ kind: 'browser', style: o.player, ...j })));
// (what an unfinished set was played on: a match of another page, game or player must not slip in beside the first ones)
const PLAYED = join(out, 'played-on.json'), played = { engine: tree.engine, harness: tree.harness, page: pageDigest(o.dir), code: CODE, pace: o.pace, lang: o.lang, turns: TURNS, wait: WAIT, read: READ };
if (records.length && (!existsSync(PLAYED) || readFileSync(PLAYED, 'utf8') !== JSON.stringify(played))) die(`${out} holds matches of another page, game or player: give another --out`);
if ([...have].some(k => !want.has(k))) die(`${out} holds matches this command does not ask for (another run was interrupted there): finish that one, or give another --out`);
writeFileSync(PLAYED, JSON.stringify(played));
/** Lets a browser go; one that does not answer that either ends the run (its process goes with this one). */
const letGo = async browser => { if (await Promise.race([browser.close().then(() => true), new Promise(r => { setTimeout(r, 20_000).unref(); })]) !== true) { console.error('THE BROWSER DID NOT CLOSE: this run ends here. Give the same command again to go on.'); process.exit(1); } };
const srv = await serveStatic({ dir: resolve(o.dir), port: 0, prefix: '/wylls/' }), watch = await watchScript();
console.log(`${jobs.length} matches (${o.player}; ${devices.join(', ')}; seats ${seats.join(',')}${o.rotate ? ' in turn' : ''}; seeds ${seeds.join(',')}) on ${tree.commit?.slice(0, 12)}${tree.dirty ? ' + local changes' : ''}`);
let failed = 0, poor = 0;
for (const j of jobs.filter(j => !have.has(pairKey({ kind: 'browser', style: o.player, ...j }))).slice(0, MOST)) {
  const name = `${o.player}-${j.device}-${j.seat}-${j.seed}`, file = join(out, 'turns', `${name}.jsonl`);
  rmSync(file, { force: true });
  const browser = await chromium.launch(muted({ headless: true }));
  try {
    await assertMuted(browser);
    const { record } = await withBeat(LIMIT, beat => playMatch(srv, browser, watch, j, row => appendFileSync(file, `${JSON.stringify(row)}\n`), beat));
    records.push(record); appendPartial(out, record);
    const P = record.page;
    console.log(`${name}: ${record.result} at T${record.T}${record.timeout ? ' (time)' : ` (${record.paths.join('+')})`}, winners ${record.winners.join(',')}; presses ${P.presses}, dead ${P.dead.length}, hidden ${P.hidden.length}, stuck turns ${P.stuckTurns} of ${P.turns} (${P.stuckButSent} with an order sent all the same) ${JSON.stringify(P.stuckWhy)}, armies ${P.armies.arrived} arrived, ${P.armies.refused} turned back ${JSON.stringify(P.armies.why)}, ${P.armies.unopened} never opened, errors ${record.errors.length}; ${(record.ms / 1000).toFixed(0)} s`);
    if (record.frozen || record.errors.length) { poor++; console.log(`${name}: ${record.frozen ? 'THE WORLD STOOD STILL' : 'ERRORS'} — ${record.errors[0]}`); }
  } catch (e) {
    console.log(`${name}: NOT PLAYED TO THE END — ${String(e?.message ?? e).split('\n')[0]}`);
    writeFileSync(join(out, 'turns', `${name}.failed.txt`), `${e?.stack ?? e}\n`);
    process.exitCode = 1; failed++;
  } finally { await letGo(browser); }
}
await srv.close?.();
const missing = [...want].filter(k => !records.some(r => pairKey(r) === k)), bad = records.filter(r => r.frozen || r.errors.length);
// (over all of them: also what an earlier start of this run played; a part of --most answers for its own matches until the set is whole)
if (bad.length) { if (poor || !missing.length || MOST === Infinity) process.exitCode = 1; console.log(`${bad.length} of ${records.length} matches stood still or had errors on the page: ${bad.map(pairKey).join(', ')}`); }
// (stopped by --most with nothing gone wrong: a part that ended well)
if (missing.length) { console.log(`${failed ? 'NOT FINISHED' : 'SO FAR'}: ${missing.length} of ${jobs.length} matches are missing (${missing.join(', ')}). Give the same command again to play them.`); if (failed || MOST === Infinity) process.exitCode = 1; }
else { rmSync(PLAYED, { force: true }); const set = writeSet(out, records, { kind: 'browser', commit: tree.commit, dirty: tree.dirty, engine: tree.engine, harness: tree.harness, player: o.player, code: CODE, page: played.page, pace: o.pace, devices, seats, seeds: o.seeds, ...(o.rotate ? { rotate: true } : {}), lang: o.lang }); writeFileSync(join(out, 'summary.md'), `${summarize(records, set).text}\n`); writeSums(out); console.log(`${records.length} records, plays ${set.plays}\nwritten: ${out}`); }
