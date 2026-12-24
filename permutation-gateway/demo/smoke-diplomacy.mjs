#!/usr/bin/env node
// item ㉑ — the walletless demo's DIPLOMACY win path (the world council), played to its end in headless Chromium
// (playwright-core): the built dist/ AT the Pages host name (routed in the browser, as smoke-exploration.mjs), a fresh
// profile, no wallet extension.
//
//   node smoke-diplomacy.mjs [--nation 5] [--lang en|ja] [--fast 4] [--shots DIR] [--reload] [--mobile] [--idle] [--view 360x640] [--stand-in 3]
//
// (fix-dip, Q-VDIP-1..3 provisional: the castle rival never votes for the player, so the scripted diplomat wins as
//  Aster (0) or Fjordal (5), no longer as Borealis (1). `--idle` (as Dunmar, 3): the player does nothing and the result
//  screen says Defeat · Win path: Diplomacy — Aster chosen by the council at turns 75 and 100, Q-VDIP-3 b.)
// (finish-392, r0ze 2026-12-02 omakase, Q-FDIP-1 (c): councils at 40 and every 30 → the scripted diplomat wins at 70 as
//  Aster (0), Borealis (1) or Ember (4) in goal-playtest's bare world; Fjordal now loses to castles at 94. In the page's
//  own world (the councils count from the village, 40 turns after it) the browser diplomat lost as Ember (Aster's castles
//  at 73) and Borealis (Ember's science at 107) and won as Aster at 100: default nation 0. `--idle`: Aster chosen at 70
//  and 100 after the village.)
// (finish-392b, Q-V392B-1 (b): the first council at 50, then every 30 → the earliest diplomacy win is at 80; Aster's
//  council no longer beats the castles in an idle game, so `--idle` checks a defeat by whatever path came first. Q-V392B-2
//  (a): after the result, Keep looking — the council part stands as at the result (data-dg-dip-frozen, no aid / peace /
//  vote / favour button) for 6 more turns and, with --reload, after a reload.)
// (smoke-diplo, 2026-12-03: with the council at 50/30 the browser diplomat had stopped winning reliably — on main 0872b33b6
//  it lost as Aster at --fast 4 (science at 107, chosen at 1 of 2 councils) and won at --fast 8. The game is not at
//  fault: replayed in Node on the page's own world, the same decisions win or lose with nothing but how many turns pass
//  between two looks, and the council race against the castle rival's aid is that close (the rival aids the nations that
//  would vote for the player). Two changes to the play, no rule change: (1) aid goes first to the nations that do not
//  yet lean to the player, the castle rival's requests last (it never votes for the player); (2) a Build button the
//  page shows disabled is not pressed (three press attempts cost ≈ 13 s of the real-time clock a look). Measured in
//  Node for (1) (goal-playtest's world with this script's decisions, looks 2–4 turns apart, 15 seeds × 6 nations): wins
//  29/90 → 53/90; Aster 15/15 either way (the Node model does not catch the browser's within-turn timing, where Aster
//  did lose). Ember cannot win by the council at all — Aster's castles end the game at 73, before the earliest council
//  win at 80.)
//
// The page's own controls only: build a woodcutter, a quarry, a farm, a woodcutter (village drawer → Build), train what
// the stores pay for and form hosts at home (no march: nobody is attacked); on the goal card, press "Send … (N turns)"
// for the open requests while a road slot is free, "Make peace: …" for every war listed, vote for the nation with the
// fewest votes, and "+1 vote for you" when three nations lean to the player (else "1 vote against …" the nearest rival)
// — until the result screen says Victory with "Win path: Diplomacy" (as goal-playtest.mjs diplomacyPlay).
// Always: the goal card names the five paths, aid caravans are drawn on the map, no "AI" / "season" in the council part,
// no wallet prompt, no request leaves the host, no console / page / HTTP error, "Play again" starts a new world.
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, path: { type: 'string', default: 'diplomacy' }, nation: { type: 'string', default: '0' }, idle: { type: 'boolean', default: false },
  lang: { type: 'string', default: 'en' }, fast: { type: 'string', default: '4' }, shots: { type: 'string' }, reload: { type: 'boolean', default: false },
  origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' }, url: { type: 'string' },
  minutes: { type: 'string', default: '45' }, headed: { type: 'boolean', default: false }, mobile: { type: 'boolean', default: false }, view: { type: 'string', default: '390x844' }, 'stand-in': { type: 'string', default: '' }, 
} });
const STAND = Math.max(0, Number(opt['stand-in']) || 0);
const JA = opt.lang === 'ja', FAST = Math.max(1, Number(opt.fast) || 1);
const say = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const TAG = `${opt.path}-${opt.lang}${opt.mobile ? `-mobile${opt.view === '390x844' ? '' : `-${opt.view}`}` : ''}`;
const shot = async (page, name) => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${TAG}-${name}.png` }).catch(() => {}); };

// ------------------------------------------------------------------ the host: dist/ at the Pages origin, or a live URL
const pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const base = opt.url ?? `${new URL(opt.origin).origin}${pre}`;
const hostOrigin = new URL(base).origin;
const offsite = [];
async function route(r) {
  const u = new URL(r.request().url());
  if (u.origin !== hostOrigin) { if (!/^(?:data|blob):/.test(u.protocol)) offsite.push(u.href); return r.abort('blockedbyclient'); }
  if (opt.url) return r.continue();
  const root = resolve(opt.dir) + sep;
  let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
  if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
  const full = rel === null ? null : normalize(join(root, rel));
  if (full && full.startsWith(root) && (await stat(full).catch(() => null))?.isFile()) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
  const nf = normalize(join(root, '404.html'));
  return r.fulfill({ status: 404, contentType: TYPES['.html'], body: await readFile(nf).catch(() => 'not found') });
}

const browser = await chromium.launch(muted({ headless: !opt.headed }));
const [vw, vh] = opt.view.split('x').map(Number);
const view = opt.mobile ? { viewport: { width: vw, height: vh }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1440, height: 900 } };
const context = await browser.newContext({ ...view, locale: JA ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
await context.route('**/*', route);
const page = await context.newPage();
// (demo-design-batch, Q-LP32-3: what the page showed of the warnings — the goal card's flash and a warning notice over the
//  map — is noted as it happens, so that a short-lived toast is not missed between two looks)
const problems = [];
page.on('pageerror', e => problems.push(`page error: ${e.message}`));
// (the host's audio device, not the page: a Mac with no output device logs this from the music bed's AudioContext — as smoke-recs-lp45-46.mjs)
page.on('console', m => { if (m.type() === 'error' && !/^The AudioContext encountered an error from the audio device/.test(m.text())) problems.push(`console: ${m.text()}`); });
page.on('response', r => { if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${r.url()}`); });
page.on('dialog', d => { problems.push(`dialog: ${d.message()}`); d.dismiss().catch(() => {}); });

const WALLET_PROMPT = /connect a wallet|No wallet found|Install a Solana wallet|ウォレットをつな|ウォレットが見つかりません|ウォレットを入れて|choose your key first|Choose your key|自分の鍵を選/;   // (p2-w4-guest-join-jp-audit: with the reworded prompt — \"key\", Q-P1AO-5 — beside the earlier words)
async function noWalletPrompt(step) {
  const text = await page.locator('body').innerText().catch(() => '');
  const hit = WALLET_PROMPT.exec(text)?.[0] ?? null, buttons = await page.locator('[data-act="connect"]').count();
  check(!hit && buttons === 0, `${step}: no wallet prompt${hit || buttons ? ` (FOUND "${hit}", ${buttons})` : ''}`);
}
async function press(sel, { timeout = 8_000 } = {}) {
  const l = page.locator(sel).first(), t0 = Date.now();
  for (;;) {
    try { await l.waitFor({ state: 'attached', timeout: 1_000 }); await l.evaluate(el => el.scrollIntoView({ block: 'center' })); await l.click({ timeout: 1_500 }); return true; } catch { if (Date.now() - t0 > timeout) return false; await sleep(150); }
  }
}
// (fix-rwp, D-rec-winpaths-1: since bld-impl-1 (12-05) a Build button opens the map's tile lens and sends nothing; the lens
//  card's first row — "plot-here", the best tile, the quick buttons' own choice (Q-BLD-11) — places it, as smoke-plots.mjs
//  P2b does. Before, every Build here logged "NOT SENT" and the smoke played without buildings.)
async function pressBuild(sel, timeout = 2_000) {
  if (!(await press(sel, { timeout }))) return false;
  return press('#hand-pop [data-act="plot-here"]', { timeout: 4_000 });
}
// (fix-rwp, owner Q-RWP-1: the result screen takes Escape as "Keep looking" — an Escape meant for a drawer, sent as the game
//  was judged, closed rec-winpaths' Defeat screen before the smoke could see it. No Escape while it stands.)
async function escKey() {
  if (await page.locator('#demo-result').count().catch(() => 0)) return;
  await page.keyboard.press('Escape').catch(() => {});
}
const tab = async name => {
  const open = await page.evaluate(n => { const FS = globalThis.__wyllsDemo.modules['fstate.mjs']?.FS; return FS?.tab === n && document.getElementById('panel')?.dataset.drawer === 'open'; }, name);
  return open || press(`#tabs [data-tab="${name}"]`);
};
const unfold = key => page.evaluate(k => { const d = document.querySelector(`details[data-fold="${k}"]`); if (d && !d.open) d.open = true; return !!d; }, key);
const orders = () => page.evaluate(async () => (await globalThis.__wyllsDemo.world()).orders.map(o => ({ name: o.name, ok: o.ok, code: o.code ?? null })));
async function order(what, name, doIt) {
  const before = (await orders()).length;
  let pressed = false;
  for (let attempt = 0; attempt < 3 && !pressed; attempt++) {
    if (attempt) { await escKey(); await press('[data-act="drawer-close"]', { timeout: 1_500 }); await sleep(600); }
    pressed = await doIt();
  }
  if (!pressed) { say(`    ${what}: NOT PRESSED`); return false; }
  for (let i = 0; i < 60; i++) { if ((await orders()).length > before) break; await sleep(100); }
  const o = (await orders()).slice(before).find(x => x.name === name);
  say(`    ${what}: ${o ? (o.ok ? 'accepted' : `REFUSED ${o.code}`) : 'NOT SENT'}`);
  return !!o?.ok;
}

const W = () => page.evaluate(async () => { const live = await globalThis.__wyllsDemo.world(); return { s: live.summary(), g: live.goal() }; });
async function wait(turns = 1) {
  // (never while a march of the player's is out: the page reveals it itself in its arrival turn, which a step could skip)
  for (let i = 0; i < turns; i++) {
    const out = await page.evaluate(async () => ((await globalThis.__wyllsDemo.world()).summary().me?.marches.length ?? 0) > 0);
    if (FAST <= 1 || out) { await sleep(12_000); continue; }
    await sleep(12_000 / FAST); await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000));
  }
}
async function fillAndSubmit(formId, fold, unit, field, n, timeout = 12_000) {
  const t0 = Date.now();
  for (;;) {
    await tab('holding'); await unfold(fold);
    const ok = await page.evaluate(([id, unit, field, n]) => {
      const f = document.getElementById(id); if (!f) return false;
      const r = f.querySelector(`input[name="unit"][value="${unit}"]`); if (!r) return false;
      r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true }));
      f.elements[field].value = String(n); f.elements[field].dispatchEvent(new Event('input', { bubbles: true }));
      const b = f.querySelector('button[type="submit"]'); if (!b || b.disabled) return false;
      b.scrollIntoView({ block: 'center' }); b.click(); return true;
    }, [formId, unit, field, n]);
    if (ok) return true;
    if (Date.now() - t0 > timeout) return false;
    await sleep(300);
  }
}
const train = n => order(`train ${n} Spearmen`, 'Train', () => fillAndSubmit('hp-train', 'v-train', 0, 'n', n));
const muster = n => order(`form a host of ${n} Spearmen`, 'Muster', () => fillAndSubmit('hp-muster', 'v-muster', 0, 'troops', n));
const showGoal = async () => { if (await page.evaluate(() => document.getElementById('demo-goal')?.classList.contains('folded'))) { await press('#demo-goal [data-dg="fold"]', { timeout: 4_000 }); await sleep(400); } };
/** A press on the goal card's council part: the world input it sends (POST /gw/f/sample/aid|mediate|council, in the page). */
async function cardPress(what, name, sel) {
  return order(what, name, async () => { await showGoal(); return press(`#demo-goal ${sel}:not([disabled])`, { timeout: 5_000 }); });
}

say(`demo diplomacy smoke (${opt.lang}, nation ${opt.nation}, fast x${FAST}): ${base}`);
const t0 = Date.now();
await page.goto(base + `?lang=${opt.lang}`);
await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
await noWalletPrompt('the nation picker');
const preCard = (await page.locator('#demo-goal').innerText().catch(() => '')).replace(/\s+/g, ' ');
check(JA ? /どれか一つの道/.test(preCard) && (opt.mobile || /世界会議/.test(preCard)) : /any one path/.test(preCard) && (opt.mobile || /world council/.test(preCard)), `the picker's goal card names the paths (a phone: its folded title): "${preCard.slice(0, 240)}"`);
await shot(page, '01-picker');
await page.locator('[data-act="pick-faction"]').nth(Number(opt.nation)).click();
await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
let start = null;
for (let i = 0; i < 120 && !(start?.g.posted); i++) { await sleep(250); start = await W(); }
check(start?.g.posted !== null && start?.g.diplomacy?.start === start?.g.posted, `joined: the council starts with the round (turn ${start?.g.posted}, next council ${start?.g.diplomacy?.nextSession})`);
await sleep(2500);
await noWalletPrompt('the village');
await showGoal();
const card = (await page.locator('#demo-goal').textContent()).replace(/\s+/g, ' ');
check((await page.locator('#demo-goal .dg-dip').count()) === 1 && (await page.locator('#demo-goal .dg-exp').count()) === 1 && (await page.locator('#demo-goal .dg-eco li[data-dg-mat]').count()) === 3, 'the card shows the council beside the marker and the great work');
await councilRuleLine(start.g.diplomacy.rules);
check(JA ? card.includes('外交：世界会議に選ばれる') && card.includes('会議 0/2') : card.includes('Diplomacy: be chosen by the world council') && card.includes('Council 0/2'), `the diplomacy part states its goal: "${card.slice(card.indexOf(JA ? '外交：' : 'Diplomacy:'), card.indexOf(JA ? '外交：' : 'Diplomacy:') + 260)}"`);
const dipPart = card.slice(card.indexOf(JA ? '外交：' : 'Diplomacy:'));
check(!/season|シーズン|\bAI\b/i.test(dipPart), 'the council part never says "season" nor "AI"');
check((await page.locator(`#demo-goal [data-dg="vote"][data-n="${opt.nation}"]`).count()) === 0, 'no button to vote for one\'s own nation');
// (fix-dip Q-VDIP-1 b: the card names the castle rival that never votes for the player)
const voteRule = (await page.locator('#demo-goal [data-dg-dip-voterule]').textContent().catch(() => '')) ?? '';
check(voteRule === '', `no vote-rule sentence on the card (ui-trim-1217: the council is one line with its win condition): "${voteRule}"`);
/** fix-council-text (D-docs-diplo-2): the card's council rule line says when the council really meets — the first
 *  `firstSession` turns after the village, then every `sessionEvery` (the world's own numbers) — and fits the card. */
async function councilRuleLine(rules) {
  const want = JA ? `世界会議は、あなたが村を開いてから${rules.firstSession}ターン後に初めて開かれ、そのあとは${rules.sessionEvery}ターンごとに開かれます。` : `The world council first meets ${rules.firstSession} turns after you found your village, then every ${rules.sessionEvery} turns.`;
  // (on a phone the card's body is away while a drawer is open — dg-auto-fold: the village drawer right after the village)
  for (let i = 0; i < 6 && await page.evaluate(() => document.getElementById('demo-goal')?.classList.contains('dg-auto-fold')); i++) { await escKey(); await page.evaluate(() => document.querySelector('#panel [data-act="drawer-close"], #panel .drawer-close')?.click()); await sleep(500); }
  await showGoal();
  const r = await page.evaluate(() => {
    const p = document.querySelector('#demo-goal section.dg-dip > p.dg-rule'), card = document.getElementById('demo-goal');
    if (!p || !card) return null;
    p.scrollIntoView({ block: 'center' });
    const a = p.getBoundingClientRect(), c = card.getBoundingClientRect();
    return { text: p.textContent, fits: p.scrollWidth <= p.clientWidth + 1 && a.left >= c.left - 0.5 && a.right <= c.right + 0.5 && a.right <= innerWidth + 0.5 && a.left >= -0.5 && card.scrollWidth <= card.clientWidth + 1 && a.width > 0 && a.height > 0,
      box: [a.left, a.right, a.width, a.height].map(Math.round), card: [c.left, c.right].map(Math.round), vw: innerWidth, sw: [p.scrollWidth, p.clientWidth, card.scrollWidth, card.clientWidth], cls: card.className, hid: (() => { for (let e = p; e && e !== document.body; e = e.parentElement) { const st = getComputedStyle(e); if (st.display === 'none' || (e.tagName === 'DETAILS' && !e.open)) return `${e.tagName}.${e.className}`; } return null; })() };
  });
  check(!!r && r.text.startsWith(want) && rules.firstSession !== rules.sessionEvery, `the card's council rule tells the first council and the interval (${rules.firstSession}, then every ${rules.sessionEvery}): "${r?.text.slice(0, 110)}"`);
  check(!!r && r.fits, `the council rule line fits the card and the screen (line ${JSON.stringify(r?.box)}, card ${JSON.stringify(r?.card)}, screen ${r?.vw}, scroll ${JSON.stringify(r?.sw)}${r?.hid ? `; hidden by ${r.hid}; card ${r.cls}` : ''})`);
  await shot(page, '02b-council-rule');
}
/** fix-council-text (D-docs-diplo-1): a council win's end line in the chronicle names the council, not the castles. */
async function councilEndLine(res) {
  const need = (await W()).g.diplomacy.rules.needStreak;
  const tail = JA ? `の勝利：世界会議に${need}回続けて選ばれました。ゲームは終わりました。` : ` won: the world council chose it at ${need} councils in a row. The game is over.`;
  const ends = await page.evaluate(() => (globalThis.__wyllsDemo.modules['fstate.mjs'].FS.demoCastles ?? []).filter(e => String(e.seq).startsWith('dg-end:')).map(e => ({ seq: e.seq, words: e.words })));
  const said = ends[0]?.words?.[JA ? 'ja' : 'en'] ?? '';
  check(ends.length === 1 && ends[0].seq === `dg-end:${res.bell}` && said.endsWith(tail) && said.length > tail.length && !/flag castles|旗の城|season|シーズン|\bAI\b/i.test(said), `the chronicle got one end line, the council's: "${said}"`);
  check(await tab('more'), 'the More tab opens');
  await sleep(800);
  const c = await page.evaluate(sentence => {
    const card = document.querySelector('.chronicle-card') ?? document.querySelector('[aria-labelledby="chronicle-title"]');
    if (!card) return null;
    card.querySelectorAll('details').forEach(d => { d.open = true; });
    const el = [...card.querySelectorAll('li, p, span, button')].filter(e => e.textContent.includes(sentence)).at(-1) ?? null;
    if (!el) return { text: card.innerText.slice(0, 600), found: false };
    el.scrollIntoView({ block: 'center' });
    const a = el.getBoundingClientRect(), k = card.getBoundingClientRect();
    return { found: true, line: el.innerText.replace(/\s+/g, ' '), castles: /flag castles for|旗の城を/.test(card.innerText.split('\n').filter(l => /won:|の勝利：/.test(l)).join(' ')),
      fits: a.width > 0 && a.height > 0 && a.left >= -0.5 && a.right <= innerWidth + 0.5 && a.left >= k.left - 0.5 && a.right <= k.right + 0.5 && el.scrollWidth <= el.clientWidth + 1, box: [a.left, a.right, a.width, a.height].map(Math.round), vw: innerWidth };
  }, said);
  check(!!c && c.found, `the chronicle shows the council's end line: "${c?.line ?? c?.text}"`);
  check(!!c && c.found && !c.castles, 'the chronicle has no castles\' end sentence for this council win');
  check(!!c && c.found && c.fits, `the end line fits the chronicle and the screen (${JSON.stringify(c?.box)}, screen ${c?.vw})`);
  await shot(page, '09-chronicle-end');
}
/** Q-V392B-2 (a): Keep looking after the result — the council part as judged, a few turns on, and after a reload. */
const DIP_BTN = '#demo-goal [data-dg="aid"], #demo-goal [data-dg="med"], #demo-goal [data-dg="vote"], #demo-goal [data-dg="buy"], #demo-goal [data-dg="counter"], #demo-goal [data-dg="nospend"]';
const dipNow = () => page.evaluate(() => { const x = document.querySelector('#demo-goal section.dg-dip'); return x ? { frozen: x.getAttribute('data-dg-dip-frozen'), text: x.textContent.replace(/\s+/g, ' ') } : null; });
async function frozenCouncil(res) {
  await page.locator('#demo-result [data-dr="look"]').click().catch(() => {});
  await showGoal();
  const a = await dipNow();
  check(a && a.frozen === String(res.bell), `Keep looking: the council part is frozen at the result's turn ${res.bell} (data-dg-dip-frozen=${a?.frozen})`);
  check(a && (JA ? a.text.includes(`終わったとき（ターン ${res.bell}）のあなたの国`) : a.text.includes(`Your nation at the end (turn ${res.bell})`)) && !(JA ? /もし今会議が開かれたら|次の会議まで/ : /If the council met now|Next council in/).test(a.text), `the council part says "at the end": "${a?.text.slice(0, 260)}"`);
  check((await page.locator(DIP_BTN).count()) === 0, 'no aid / peace / vote / favour button after the result');
  await shot(page, '08-frozen');
  await wait(6); await showGoal();
  const b = await dipNow();
  check(b && b.text === a.text, `6 turns later the council part is unchanged ("${b?.text.slice(0, 120)}")`);
  if (!opt.reload) return;
  await page.reload(); await page.waitForLoadState('load');
  await page.locator('#demo-result').waitFor({ state: 'visible', timeout: 20_000 }).catch(() => {});
  await page.locator('#demo-result [data-dr="look"]').click().catch(() => {});
  await showGoal();
  const c = await dipNow();
  check(c && c.frozen === String(res.bell) && c.text === a.text, `after a reload the council part is still as at the result ("${c?.text.slice(0, 120)}")`);
  check((await page.locator(DIP_BTN).count()) === 0, 'after a reload: no council button');
}
const fullAi = new Set();
const scanAi = async () => { const t = await page.locator('body').innerText().catch(() => ''); for (const l of t.split('\n')) if (/\bAI\b|\bNPC\b|\bbot\b/i.test(l)) fullAi.add(l.trim().slice(0, 120)); };
await shot(page, '02-village');

const deadline = Date.now() + Number(opt.minutes) * 60_000;
const BUILDS = [1, 2, 0, 1];
let result = null, built = 0, tries = 0, aid = 0, peace = 0, votes = 0, spends = 0, aidSeen = 0, reloadedAt = 0, chosenSeen = 0, leanMax = 0, shotAid = false;
const me = Number(opt.nation);
while (opt.idle && !result && Date.now() < deadline) {
  // (--idle: nothing but looking at the card; the council's leanings and sessions are read as they come)
  await showGoal(); await scanAi();
  const { g } = await W();
  if ((g.diplomacy.sessions ?? []).some(x => x.chosen !== null && x.chosen !== me) && !chosenSeen) { chosenSeen++; await shot(page, '05-rival-chosen'); }
  await wait(3);
  const r = await W();
  if (r.g.result) result = r.g.result;
  if (!result && (Date.now() / 1000 | 0) % 20 === 0) say(`  turn ${r.g.turn - r.g.posted}: sessions ${JSON.stringify((r.g.diplomacy.sessions ?? []).map(x => x.chosen))}`);
}
if (STAND && !opt.idle) {
  // (fix-council-text, --stand-in N: a TEXT check, not a played win. After N turns of the real page the record the goal
  //  card reads — the world's own goal(), nothing else — says the council chose the player `needStreak` times in a row
  //  and the game is won by diplomacy at that turn; the card, the result screen, the save and the chronicle then run as
  //  the page runs them. For the screen sizes where a played win is not at hand; the played game is this script without it.)
  await wait(STAND);
  await page.evaluate(async me => {
    const live = await globalThis.__wyllsDemo.world(), goal = live.goal.bind(live);
    let at = null;
    live.goal = (...a) => { const g = goal(...a); if (!g || g.posted === null || !g.diplomacy) return g; at ??= g.turn; return { ...g, result: g.result ?? { state: 'won', bell: at, nations: [me], paths: [{ path: 'diplomacy', nations: [me] }], judgedBell: at }, diplomacy: { ...g.diplomacy, streak: { nation: me, count: g.diplomacy.rules.needStreak } } }; };
  }, me);
  result = (await W()).g.result;
  say(`--stand-in: the record now says a council win at turn ${result?.bell} (not played)`);
  await sleep(2500);
}
while (!opt.idle && !result && Date.now() < deadline) {
  const { s, g } = await W();
  await scanAi();
  const d = g.diplomacy, m = s.me;
  if (built < BUILDS.length && tries++ < 40) {
    // (smoke-diplo: only when the page offers the button — a disabled one (the stores do not pay yet) cost three press
    //  attempts, ≈ 13 s of the world's real-time clock a look, so the looks fell 3–5 turns apart early on)
    const item = BUILDS[built], sel = `#hp-build [data-act="build"][data-item="${item}"]:not([disabled])`;
    await tab('holding'); await unfold('v-build');
    if (await page.locator(sel).count() && await order(`build item ${item}`, 'Build', async () => { await tab('holding'); await unfold('v-build'); return pressBuild(sel); })) built++;
    await escKey();
  }
  // train what the stores pay for (keeping food for aid), form every 200 at home
  const st = m.stores, can = Math.floor(Math.min((st[0] - 60) / 0.6, st[3] / 0.2, st[5] / 0.1) / 100) * 100;
  if (can >= 200) { await train(Math.min(can, 600)); await escKey(); }
  else if ((m.reserve?.[0] ?? 0) >= 200) { await muster(m.reserve[0]); await escKey(); }
  await showGoal();
  // aid: every request the card offers a button for, while a road slot is free (the nations that like the player least first)
  // (smoke-diplo: the castle rival's requests last — it never votes for the player (the card's vote rule) —, then the
  //  nations not yet leaning to the player before those that already do, then the least opinion; as on the card)
  const rival = g.leader, leanNow = d.leaning ?? {};
  const reqs = [...d.requests].filter(r => r.nation !== me && r.lack > 0).sort((a, b) => (a.nation === rival) - (b.nation === rival) || (leanNow[a.nation] === me) - (leanNow[b.nation] === me) || (d.opinions[a.nation] ?? 0) - (d.opinions[b.nation] ?? 0) || a.id - b.id);
  let onRoad = d.caravans.filter(c => c.from === me).length;
  for (const r of reqs) {
    if (onRoad >= d.rules.maxOnRoad) break;
    if ((st[r.mat] ?? 0) < Math.min(r.lack, 30)) continue;
    if (!(await page.locator(`#demo-goal [data-dg="aid"][data-request="${r.id}"]`).count())) continue;
    if (await cardPress(`aid to nation ${r.nation} (request ${r.id})`, 'AidSend', `[data-dg="aid"][data-request="${r.id}"]`)) { aid++; onRoad++; }
  }
  for (const w of d.wars) if (w.a !== me && w.b !== me && (await cardPress(`make peace ${w.a}–${w.b}`, 'Mediate', `[data-dg="med"][data-a="${w.a}"][data-b="${w.b}"]`))) peace++;
  // the vote and the favour (from the card's leanings)
  const lean = Object.entries(d.leaning).filter(([v]) => Number(v) !== me).map(([, c]) => c), count = n => lean.filter(c => c === n).length;
  leanMax = Math.max(leanMax, count(me));
  const others = [0, 1, 2, 3, 4, 5].filter(n => n !== me), vote = [...others].sort((a, b) => count(a) - count(b) || a - b)[0];
  if (d.pledge?.vote !== vote && (await cardPress(`vote for nation ${vote}`, 'CouncilPledge', `[data-dg="vote"][data-n="${vote}"]`))) votes++;
  const spent = (d.pledge?.buy ?? 0) + Object.values(d.pledge?.counter ?? {}).reduce((a, k) => a + k, 0);
  if (spent < d.rules.maxSpend && d.favour[me] >= (spent + 1) * d.rules.favourPerVote) {
    if (count(me) >= d.rules.needVotes - 1) { if (await cardPress('+1 vote for the player', 'CouncilPledge', '[data-dg="buy"]')) spends++; }
    else if (await page.locator('#demo-goal [data-dg="counter"]').count()) { if (await cardPress('a vote against the nearest rival', 'CouncilPledge', '[data-dg="counter"]')) spends++; }
  }
  aidSeen = Math.max(aidSeen, await page.locator('#demo-castles .demo-aid').count());
  if (aidSeen && !shotAid) { shotAid = true; await shot(page, '03-aid-on-map'); }
  if ((d.sessions ?? []).some(x => x.chosen === me)) { chosenSeen++; if (chosenSeen === 1) await shot(page, '05-chosen'); }
  if (opt.reload && !reloadedAt && (d.sessions ?? []).length >= 1) {
    // (the save, #308: a reload mid-game replays the aid, the peace and the pledges — the same council record)
    const pick = y => JSON.stringify({ f: y.favour, s: y.sessions.map(x => [x.bell, x.chosen]), p: y.pledge, r: y.requests.map(r => r.id) });
    const before = await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal().diplomacy);
    await page.evaluate(() => { globalThis.__wyllsDemo.save(); });
    await page.reload(); reloadedAt = Date.now();
    await page.locator('#demo-goal .dg-dip').waitFor({ state: 'attached', timeout: 30_000 }).catch(() => {});
    const after = await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal().diplomacy);
    check(pick(after) === pick(before), `reload mid-game: the favour, councils, pledge and requests came back (restore ${await page.evaluate(() => globalThis.__wyllsDemo.save().restore)})`);
  }
  if (g.turn - g.posted === 30) await shot(page, '04-card');
  await wait(2);
  const r = await W();
  if (r.g.result) result = r.g.result;
  if (!result && (Date.now() / 1000 | 0) % 15 === 0) say(`  turn ${r.g.turn}: favour ${r.g.diplomacy.favour[me]} lean ${count(me)} aid ${aid} peace ${peace}`);
}
if (opt.idle) {
  check(result?.state === 'lost', `idle: a defeat (${JSON.stringify(result)}; ${result ? result.bell - start.g.posted : '?'} turns; councils chose ${JSON.stringify(((await W()).g.diplomacy.sessions ?? []).map(x => x.chosen))})`);
  const lostBy = (result?.paths ?? []).map(p => p.path), IPN = JA ? { territory: '旗の城', science: '科学', economy: '経済', exploration: '探検', diplomacy: '外交' } : { territory: 'Flag castles', science: 'Science', economy: 'Economy', exploration: 'Exploration', diplomacy: 'Diplomacy' };
  const box = page.locator('#demo-result');
  check(await box.waitFor({ state: 'visible', timeout: 15_000 }).then(() => true, () => false), 'the result screen is shown');
  const txt = (await box.innerText().catch(() => '')).replace(/\s+/g, ' ');
  check((JA ? /敗北/.test(txt) && txt.includes('勝った道：' + lostBy.map(p => IPN[p]).join(' + ')) : /Defeat/.test(txt) && txt.includes('Win path: ' + lostBy.map(p => IPN[p]).join(' + '))) && !/season|シーズン|\bAI\b/i.test(txt), `the defeat screen names the path (${lostBy}): "${txt}"`);
  await shot(page, '07-result-idle');
  await frozenCouncil(result);
  say(`full-page "AI"/NPC/bot lines seen: ${JSON.stringify([...fullAi])}`);
  check(problems.length === 0, `no console/page/HTTP error, no dialog (${problems.slice(0, 3).join(' | ')})`);
  await browser.close();
  say(fails.length ? `FAILED: ${fails.length}\n  - ${fails.join('\n  - ')}` : 'all checks passed');
  process.exit(fails.length ? 1 : 0);
}
say(`full-page "AI"/NPC/bot lines seen: ${JSON.stringify([...fullAi])}`);
if (!STAND) check(built === 4 && aid >= 5, `the page built ${built} buildings and sent ${aid} aid caravans (${peace} peace, ${votes} votes, ${spends} favour spends)`);
if (!STAND) check(aidSeen >= 1, `the map drew the aid caravans (${aidSeen})`);
if (!STAND) check(leanMax >= 3, `three or more nations leaned to the player (best ${leanMax})`);
check(!!result, `the game ended: ${JSON.stringify(result)}`);
check(result?.state === 'won' && result?.paths?.some(p => p.path === 'diplomacy' && p.nations.includes(me)), `a win by diplomacy (${JSON.stringify(result?.paths)})`);
const PN = JA ? { territory: '旗の城', science: '科学', economy: '経済', exploration: '探検', diplomacy: '外交' } : { territory: 'Flag castles', science: 'Science', economy: 'Economy', exploration: 'Exploration', diplomacy: 'Diplomacy' };
const wantPaths = (result?.paths ?? []).filter(p => p.nations.includes(me)).map(p => p.path);
const box = page.locator('#demo-result');
check(await box.waitFor({ state: 'visible', timeout: 15_000 }).then(() => true, () => false), 'the result screen is shown');
const txt = (await box.innerText().catch(() => '')).replace(/\s+/g, ' ');
check((JA ? /勝利/ : /Victory/).test(txt) && txt.includes((JA ? '勝った道：' : 'Win path: ') + wantPaths.map(p => PN[p]).join(' + ')) && txt.includes(JA ? '盟主' : 'world council chose your nation'), `the result screen names the path (${wantPaths}): "${txt}"`);
check(await box.getAttribute('data-path') === wantPaths.join('+'), `data-path="${await box.getAttribute('data-path')}"`);
check(!/season|シーズン|\bAI\b/i.test(txt), 'the result screen never says "season" nor "AI"');
await shot(page, '07-result');
await frozenCouncil(result);
await councilEndLine(result);
await page.locator('#demo-goal [data-demo-reset="now"]').first().click();
await page.waitForEvent('load', { timeout: 30_000 }).catch(() => {});
await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 }).then(() => check(true, 'Play again: the nation picker again'), () => check(false, 'Play again: the nation picker again'));
const again = await W();
check(again.g.posted === null && again.g.result === null && again.g.diplomacy?.start === null && again.g.diplomacy.sessions.length === 0, 'Play again cleared the game and its council');
const blocked = await page.evaluate(() => globalThis.__wyllsDemo.log.blocked);
const errors = await page.evaluate(() => globalThis.__wyllsDemo.log.errors);
check(offsite.length === 0, `no request left the host (${offsite.length})`);
check(blocked.length === 0 && errors.length === 0, `the in-page world answered every read (${errors.join(' | ')})`);
check(problems.length === 0, `no console / page / HTTP errors / dialogs${problems.length ? `: ${[...new Set(problems)].slice(0, 5).join(' | ')}` : ''}`);
const out = { path: 'diplomacy', lang: opt.lang, nation: me, result, turns: result ? result.bell - start.g.posted : null, built, aid, peace, votes, spends, leanMax, aidSeen, wallMs: Date.now() - t0, fails };
if (opt.shots) writeFileSync(`${opt.shots}/${TAG}-result.json`, JSON.stringify(out, null, 1));
say(JSON.stringify(out));
await browser.close();
say(fails.length ? `\n${fails.length} check(s) failed` : '\nall checks passed');
process.exit(fails.length ? 1 : 0);
