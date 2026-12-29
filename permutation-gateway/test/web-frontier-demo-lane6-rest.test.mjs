// WHAT STILL WENT WRONG FOR A PLAYER (lane 6 of the launch work, 2026-12-29, after the check of 2026-12-28). One part each:
//   1  the machine's clock put back by some seconds: the next order was saved as given before the one before it, and the next load threw
//      the whole War away as damaged;
//   2  one War open in two tabs: the tab left behind, a turn later or as it was closed, wrote its older War over the newer one;
//   3  a War that could no longer be saved was dropped without a word;
//   4  read again while an order was on its way: Safari's engine signs the orders made again differently, and the page asked after the signature it
//      had been given for 59 s, with every other press waiting.
//   5  a page that missed 20 turns or more (a phone put away) told of a council overtaken by the next: "at the next council (turn 65) …", on turn 68.
//   6  in a conquest world the guide said "choose a nation, and your first village is placed" to a player who had chosen one, with a button
//      "Choose a nation" that brought nothing: the guide stayed in front of the card it names, before joining too.
//   7  the golden button kept the words of the step just done for up to a second and more: a press on them opened the next step's card.
// Keyless: stand-in storages, clocks and pages; no browser, no server, nothing signed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createClock, createRecorder, followPlayer, readSave, replay } from '../demo/src/save.mjs';
import { lang, setLang } from '../../permutation-server/web/lang.mjs';
import * as GOAL from '../demo/src/goalhud.mjs';
import { startNextButton } from '../demo/src/nextbtn.mjs';
import { lateWords } from '../demo/src/goalwords-late.mjs';
import { DEMO_DIPLOMACY } from '../screens/demodiplo.mjs';
import { setMatch } from '../../permutation-server/web/frontier/matchturn.mjs';
import { conquestObjective } from '../../permutation-server/web/frontier/screens/conquestguide.mjs';
import { objectiveModel, arrivalObjective } from '../../permutation-server/web/frontier/screens/onboarding.mjs';
import { drawerOf, holdsLand } from '../../permutation-server/web/frontier/hud/drawer.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const inLang = (l, f) => { const was = lang(); setLang(l); try { return f(); } finally { setLang(was); } };

/** A localStorage stand-in, one for every page of the "browser". */
function memStorage() {
  const m = new Map();
  return { m, getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); } };
}
/** A clock over a machine's clock moved by hand, back as well. */
const handClock = (real = 1_000_000) => { const c = createClock(() => real); return { c, move: ms => { real += ms; } }; };
/** A stand-in world: it counts its orders, and answers each with its number and the time it was taken at. */
const world = wall => { const w = { orders: [], seen() {}, relay: async (m, p, b) => { w.orders.push(b.n); return { status: 200, body: { ok: true, n: b.n, at: wall() } }; } }; return w; };
const order = (rec, live, n) => rec.post('POST', '/gw/f/relay', JSON.stringify({ n }), () => live.relay('POST', '/gw/f/relay', { n }));

// ------------------------------------------------------------------ 1: the clock
test('the machine\'s clock put back: the world\'s clock never goes back, and runs on at once from where it was', () => {
  const { c, move } = handClock(), after = ms => { move(ms); return c.wall(); };
  assert.equal(after(500), 500);
  assert.equal(after(-3_000), 500, 'three seconds back: not a moment back here');
  assert.equal(after(40), 540, '… and on at once, not only when the machine has caught up');
  assert.deepEqual([after(-3_600_000), after(200), after(-1), after(10)], [540, 740, 740, 750], 'an hour back, and a little once more');
  // while an order is taken, while a room holds the clock, and in a replay
  c.freeze(); move(-5_000); c.thaw(); assert.equal(c.wall(), 750); assert.equal(after(5), 755);
  c.pin(900); move(-5_000); c.unpin(); assert.equal(c.wall(), 900); assert.equal(after(5), 905);
  c.set(2_000); move(-5_000); c.release(); assert.equal(c.wall(), 2_000); assert.equal(after(5), 2_005);
});

test('two orders with the clock put back between them: the save is in order, and the next load goes on with both', async () => {
  const ls = memStorage(), { c, move } = handClock(), live = world(c.wall), rec = createRecorder({ storage: ls, worldId: 'w', clock: c });
  move(300); rec.seen(live);
  move(9_000); await order(rec, live, 1);
  move(-3_000); await order(rec, live, 2);
  move(500); rec.write();
  const f = readSave(ls, 'w');
  assert.equal(f.status, 'resume');
  assert.deepEqual(f.save.events.map(e => e.w), [300, 9_300, 9_300]); assert.equal(f.save.w, 9_800);
  const B = handClock(), again = world(B.c.wall);
  await replay(again, f.save, B.c); assert.deepEqual(again.orders, [1, 2]);
});

// ------------------------------------------------------------------ 2: two tabs
/**
 * A page of one browser: its clock, its world, its recorder over the shared storage `ls`, as boot.mjs makes them — the save read, the game made
 * again, and written at once by a page at the front. `sleep()`: the page sleeps, and wakes with the storage as it was when it fell asleep, until
 * its next task (`task()`; measured 2026-12-29 in both engines: demo/save-tabs-check.mjs).
 */
async function page(ls, { front = true, worldId = 'w', game = Math.random().toString(36).slice(2) } = {}) {
  const { c, move } = handClock(), live = world(c.wall), later = []; let real = 0, copy = null;
  const mine = { getItem: k => (copy ? copy.getItem(k) : ls.getItem(k)), setItem: (k, v) => { ls.setItem(k, v); copy?.m.set(k, v); }, removeItem: k => { ls.removeItem(k); copy?.m.delete(k); } };
  const f = readSave(ls, worldId), from = f.status === 'resume' ? f.save : null;
  if (f.status === 'old') ls.removeItem('wylls-demo-save');
  const wait = (g, ms) => later.push([real + ms, g]);
  const rec = createRecorder({ storage: mine, worldId, clock: c, from, game: from?.game || game, front, now: () => real, later: wait });
  if (from) { if (front) rec.write(); await replay(live, from, c); } else { move(300); rec.seen(live); }
  const pass = ms => { move(ms); real += ms; };
  return { rec, live, wait, opened: f.status, turn: (n, ms = 1_000) => { pass(ms); rec.tick(n); }, order: n => { pass(200); return order(rec, live, n); }, close: () => { pass(100); rec.write(); },
    sleep: ms => { copy = memStorage(); for (const [k, v] of ls.m) copy.m.set(k, v); return () => pass(ms); }, task: () => { copy = null; pass(300); for (const [at, g] of later.splice(0)) if (at <= real) g(); else later.push([at, g]); } };
}
const kept = ls => readSave(ls, 'w').save?.events.filter(e => e.k === 'post').map(e => JSON.parse(e.b).n) ?? null;

test('the War played on in a second tab: the tab left behind writes nothing over it — not at its turns, not by what it does by itself, not as it is closed; back at it, the newer War is loaded', async () => {
  const ls = memStorage(), A = await page(ls); await A.order(1); await A.order(2); assert.deepEqual(kept(ls), [1, 2]);
  const B = await page(ls); assert.equal(B.opened, 'resume'); await B.order(3); await B.order(4); assert.deepEqual(kept(ls), [1, 2, 3, 4]);
  A.turn(7); assert.deepEqual(kept(ls), [1, 2, 3, 4], 'a turn of the tab left behind');
  await A.order(90); assert.deepEqual(kept(ls), [1, 2, 3, 4], 'what a page sends by itself (it opens the seals of its marches)');
  B.close(); A.turn(8); A.close(); assert.deepEqual(kept(ls), [1, 2, 3, 4], 'the played tab closed, then the other');
  assert.equal(A.rec.take(), 'more', 'the player is back at the older tab: it is to load the War again');
  const C = await page(ls); assert.deepEqual(C.live.orders, [1, 2, 3, 4]); await C.order(5); C.turn(9); assert.deepEqual(kept(ls), [1, 2, 3, 4, 5]);
});

test('a second tab in which nothing was done: the first goes on as it stands, and nothing of it is lost', async () => {
  const ls = memStorage(), A = await page(ls); await A.order(1);
  const B = await page(ls); B.turn(5); B.close();
  await A.order(2); assert.deepEqual(kept(ls), [1], 'not yet: the second tab wrote last');
  assert.equal(A.rec.take(), 'mine'); assert.deepEqual(kept(ls), [1, 2]);
  await A.order(3); A.turn(6); assert.deepEqual(kept(ls), [1, 2, 3]); assert.equal(A.rec.take(), 'mine');
  // opened behind the first (a link opened in a new tab) it writes nothing at all until it is looked at
  const D = await page(ls, { front: false }); D.turn(7); await D.order(91); A.turn(7); await A.order(4); assert.deepEqual(kept(ls), [1, 2, 3, 4]);
  assert.equal(A.rec.take(), 'mine'); assert.equal(D.rec.take(), 'more');
  // the very first page of a browser, opened behind another: saved as soon as it is looked at
  const fresh = memStorage(), E = await page(fresh, { front: false }); assert.equal(fresh.m.size, 0); assert.equal(E.rec.take(), 'mine'); assert.deepEqual(kept(fresh), []);
});

test('a tab that slept wakes with an old copy of the storage: it looks once more before it writes', async () => {
  const ls = memStorage(), A = await page(ls); await A.order(1); A.turn(3);
  const wake = A.sleep(60_000), B = await page(ls); await B.order(2); wake();
  A.turn(8, 0); await A.order(92); assert.equal(A.rec.take(), 'later'); assert.deepEqual(kept(ls), [1, 2], 'nothing in the moment it wakes');
  A.task(); assert.deepEqual(kept(ls), [1, 2]); assert.equal(A.rec.take(), 'more');
  // nobody else was here: what came in that moment is written a moment later
  const alone = memStorage(), F = await page(alone); await F.order(1); F.sleep(60_000)(); await F.order(2); assert.deepEqual(kept(alone), [1]); F.task(); assert.deepEqual(kept(alone), [1, 2]);
});

test('another War that is played in its place: the tab\'s own is not written there again, and its state says why. An empty place, or a game nobody has given an order in, does not keep a played one out', async () => {
  const ls = memStorage(), A = await page(ls); await A.order(1);
  const B = await page(ls, { worldId: 'x' }); assert.equal(B.opened, 'old'); await B.order(7); const text = ls.getItem('wylls-demo-save');
  A.turn(4); await A.order(2); A.close(); assert.equal(ls.getItem('wylls-demo-save'), text);
  assert.equal(A.rec.take(), 'other'); assert.deepEqual(A.rec.state(), { on: false, why: 'other', inputs: 2 }); assert.equal(ls.getItem('wylls-demo-save'), text);
  // "Start over" in the other tab: the same world, begun at the very same moment of its clock
  const two = memStorage(), C = await page(two); await C.order(1); const D = await page(two); D.rec.clear();
  C.turn(5); assert.equal(two.m.size, 0, 'not brought back by a turn'); const E = await page(two); assert.equal(E.opened, 'none'); assert.equal(C.rec.take(), 'mine', 'the player is back at it'); assert.deepEqual(kept(two), [1]);
  assert.equal(E.rec.take(), 'more', 'and the page that was begun again, not played, loads it');
  const more = await page(two); await more.order(2); assert.equal(C.rec.take(), 'more', 'begun again and played: the newer one');
  const three = memStorage(), F = await page(three); await F.order(1); three.m.clear(); F.turn(5); assert.equal(three.m.size, 0); assert.equal(F.rec.take(), 'mine'); await F.order(2); assert.deepEqual(kept(three), [1, 2]);
});

/** What a page of before the marks writes: the War as `ls` holds it, without a mark, its last `drop` orders not in it (it never knew them); `of`: another world's number. */
function unmarkedText(ls, { drop = 0, of = 'w' } = {}) {
  const { game, ...s } = JSON.parse(ls.getItem('wylls-demo-save')); assert.ok(game, 'every save of this page has a mark');
  return JSON.stringify({ ...s, world: of, events: s.events.slice(0, s.events.length - drop) });
}
test('the day the marks come: a page of before them, left open, writes at every turn without looking. This page writes on over it, and is neither stopped nor sent back into the older War', async () => {
  for (const of of ['w', 'x']) {   // (the older page has the same rules, or others)
    const ls = memStorage(), A = await page(ls); await A.order(1); await A.order(2); await A.order(3);
    const old = unmarkedText(ls, { drop: 2, of }), left = () => ls.setItem('wylls-demo-save', old), all = n => assert.deepEqual(kept(ls), Array.from({ length: n }, (_, i) => i + 1), of);
    left(); A.turn(5); all(3); left(); await A.order(4); all(4);
    left(); assert.equal(A.rec.take(), 'mine', 'the player presses, or comes back: nothing older is loaded'); await A.order(5); all(5);
    left(); A.close(); all(5); assert.deepEqual(A.rec.state(), { on: true, why: null, inputs: 5 }); assert.equal((await page(ls)).opened, 'resume', 'the older page closed, then this one');
    // … a text with another mark is another page's, as before: not written over
    const theirs = JSON.stringify({ ...JSON.parse(ls.getItem('wylls-demo-save')), game: 'another' }); ls.setItem('wylls-demo-save', theirs); A.turn(6); await A.order(6); A.close(); assert.equal(ls.getItem('wylls-demo-save'), theirs); assert.equal(A.rec.take(), 'more');
  }
  // the War of such a page goes on here, with a mark from the first write on: of two tabs that open the same text in the same moment (a browser that brings them back) one keeps it
  const ls = memStorage(), A = await page(ls); await A.order(1); const old = unmarkedText(ls); ls.setItem('wylls-demo-save', old);
  const B = await page(ls); ls.setItem('wylls-demo-save', old); const C = await page(ls); assert.deepEqual([B.opened, C.opened], ['resume', 'resume']);
  await B.order(2); await C.order(3); assert.ok(JSON.parse(ls.getItem('wylls-demo-save')).game); assert.deepEqual(kept(ls), [1, 3]); assert.equal(B.rec.take(), 'more');
  // (the page's own script makes them so)
  assert.match(src('../demo/src/boot.mjs'), /createRecorder\(\{[^\n]*\n\s*game: \(FOUND\.status === 'resume' && FOUND\.save\.game\) \|\| Math\.random\(\)/);
});

test('sent to the newer War, the page takes no order any more: none is answered "ok" and gone with it', async () => {
  const ls = memStorage(), A = await page(ls); await A.order(1); const B = await page(ls); await B.order(2);
  assert.equal(A.rec.take(), 'more'); let answered = false; A.order(3).then(() => { answered = true; }, () => { answered = true; }); await new Promise(r => setTimeout(r, 20));
  assert.deepEqual([answered, A.live.orders, kept(ls)], [false, [1], [1, 2]]); assert.equal(A.rec.take(), 'more', 'pressed again: the load is asked for again');
});

/** A stand-in window: `fire(event)`, and which events are heard before the page's own listeners. */
function windowOf() {
  const on = {}, first = new Set(), add = doc => (k, f, early) => { (on[doc + k] ??= []).push(f); if (early) first.add(k); };
  const win = { document: { visibilityState: 'visible', addEventListener: add('document ') }, addEventListener: add('') };
  return { win, first, hear: Object.keys, fire: k => { assert.ok(on[k]?.length, `nobody listens for ${k}`); for (const f of on[k]) f(); }, hide: yes => { win.document.visibilityState = yes ? 'hidden' : 'visible'; for (const f of on['document visibilitychange']) f(); } };
}
test('two windows side by side: only a press tells which one the player is at — it loads the newer War; so does coming to the front, in every way a browser says it', async () => {
  for (const how of ['pointerdown', 'keydown', 'pageshow', 'focus', 'document visibilitychange']) {
    const ls = memStorage(), A = await page(ls); await A.order(1); const w = windowOf(); let loads = 0; followPlayer(A.rec, () => { loads++; }, { win: w.win, later: A.wait });
    w.fire(how); assert.equal(loads, 0, `${how}: no other page`);
    const B = await page(ls); await B.order(2); A.turn(4); assert.equal(loads, 0); w.fire(how); assert.equal(loads, 1, how); assert.deepEqual(kept(ls), [1, 2]);
  }
  const w = windowOf(), ls = memStorage(), A = await page(ls); let loads = 0; followPlayer(A.rec, () => { loads++; }, { win: w.win, later: A.wait });
  assert.deepEqual([...w.first].sort(), ['keydown', 'pointerdown'], 'a press that a button keeps to itself counts too');
  // put away, or closed: what the page has is written
  await A.order(1); for (const put of [() => w.hide(true), () => w.fire('pagehide')]) { ls.m.clear(); ls.setItem('wylls-demo-save', '{"v":1}'); put(); assert.deepEqual(kept(ls), [1]); }
  // pressed in the moment it wakes, with an old copy of the storage: asked again a moment later
  w.hide(false); const wake = A.sleep(60_000), B = await page(ls); await B.order(2); wake(); w.fire('pointerdown'); assert.equal(loads, 0); A.task(); A.task(); assert.equal(loads, 1);
  // (the page's own script: this, over its recorder; the load is a load of the page, and leaves a word for it)
  assert.match(src('../demo/src/boot.mjs'), /^followPlayer\(SAVER, \(\) => \{ try \{ LS\?\.setItem\(NOTE_KEY, 'tab'\); \} catch \{[^}]*\} globalThis\.location\.reload\(\); \}\);$/m);
});

// ------------------------------------------------------------------ 3: a War that is not kept
test('a War that can no longer be saved is told, in words, once there is something to lose; a room and a browser that cannot sign have words of their own', async () => {
  const { lostSaveWords, otherTabWords } = await import('../demo/src/savewords.mjs');
  const said = (s, l) => inLang(l, () => String(lostSaveWords(s)?.() ?? ''));
  for (const why of ['full', 'unavailable']) {
    assert.equal(said({ on: false, why, inputs: 3 }, 'ja'), 'このブラウザに保存できません。ページを閉じるか読み直すと、最初からになります。');
    assert.equal(said({ on: false, why, inputs: 3 }, 'en'), 'This game can\'t be saved in this browser. If you close or reload the page, it starts over.');
    assert.equal(lostSaveWords({ on: false, why, inputs: 0 }), null, 'nothing was ordered yet: nothing to lose');
  }
  assert.equal(said({ on: false, why: 'other', inputs: 3 }, 'ja'), 'このタブのゲームは、もう保存されません。別のタブで新しいゲームが始まりました。');
  assert.equal(said({ on: false, why: 'other', inputs: 3 }, 'en'), 'This tab\'s game is no longer saved. A new game was started in another tab.');
  for (const s of [null, undefined, { on: true, why: null, inputs: 9 }, { on: false, why: 'online', inputs: 9 }, { on: false, why: 'NoEd25519', inputs: 9 }, { on: false, why: 'InsecureContext', inputs: 9 }]) assert.equal(lostSaveWords(s), null, JSON.stringify(s));
  // the storage that takes nothing more: the recorder's own state is one of these
  const ls = memStorage(), { c } = handClock(), live = world(c.wall), rec = createRecorder({ storage: { ...ls, setItem() { const e = new Error('The quota has been exceeded.'); e.name = 'QuotaExceededError'; throw e; } }, worldId: 'w', clock: c });
  await order(rec, live, 1); assert.deepEqual(rec.state(), { on: false, why: 'full', inputs: 1 }); assert.ok(lostSaveWords(rec.state()));
  // wired: the world says so at the page's next read, and the page tells it as a notice that stays
  assert.match(src('../demo/src/boot.mjs'), /SAVER\.tick\(live\.turn\(\)\);\n[^\n]*if \(!SAVER\.state\(\)\.on \|\| FROM_TAB\) globalThis\.dispatchEvent\?\.\(new Event\('wylls:unsaved'\)\);/);
  assert.match(src('../demo/src/page-app.mjs'), /addEventListener\('wylls:unsaved', /);
  // … and so does a page that loaded itself again to fetch the War of another tab: once, when its cover is gone and it can be read
  assert.deepEqual(['ja', 'en'].map(l => inLang(l, () => otherTabWords())), ['別のタブのゲームを開きました。', 'Opened the game from your other tab.']);
  assert.match(src('../demo/src/page-app.mjs'), /if \(save\?\.tab && !fetched && !document\.getElementById\('demo-cover'\)\) \{ fetched = true; say\('demo-other-tab', otherTabWords\); \}/);
  assert.match(src('../demo/src/page-app.mjs'), /^import \{ lostSaveWords, otherTabWords \} from '\.\/savewords\.mjs';$/m);
});

// ------------------------------------------------------------------ 4: the signature of an order that was on its way
/** A stand-in world whose engine never signs the same words the same way (Safari's): an order lands 1.5 s after it was sent, and is known by its signature. */
const signing = wall => { let n = 0; const sent = new Map(), tag = Math.random().toString(36).slice(2); return { orders: [], seen() {}, turn: () => Math.floor(wall() / 12_000),
  async relay(m, path, b) { if (m === 'GET') { const s = sent.get(path.split('/').pop()); return { status: 200, body: s && s.at <= wall() ? { ok: true, state: 'landed', slot: s.n } : { ok: true, state: 'unknown' } }; } this.orders.push(b.n); const signature = `${tag}-${++n}`; sent.set(signature, { n, at: wall() + 1_500 }); return { status: 200, body: { ok: true, signature } }; } }; };

test('read again while an order is on its way: the signature the page was given before is answered as the same order\'s, made again; one that no saved order had stays unknown', async () => {
  const ls = memStorage(), A = handClock(), one = signing(A.c.wall), rec = createRecorder({ storage: ls, worldId: 'w', clock: A.c }), given = [];
  for (const n of [1, 2]) { A.move(5_000); given.push((await rec.post('POST', '/gw/f/relay', JSON.stringify({ n }), () => one.relay('POST', '/gw/f/relay', { n }))).body.signature); }
  A.move(300); rec.write(); assert.equal((await one.relay('GET', `/gw/f/tx/${given[1]}`)).body.state, 'unknown', 'on its way');
  const f = readSave(ls, 'w'), B = handClock(), two = signing(B.c.wall), again = await replay(two, f.save, B.c);
  assert.equal((await two.relay('GET', `/gw/f/tx/${given[0]}`)).body.state, 'unknown', 'the world made again does not know it: 40 questions, 59 s');
  assert.deepEqual([...again.keys()], given); const state = async s => (await two.relay('GET', `/gw/f/tx/${again.get(s) ?? s}`)).body;
  assert.deepEqual([await state(given[0]), (await state(given[1])).state], [{ ok: true, state: 'landed', slot: 1 }, 'unknown'], 'the first landed long ago; the second is still on its way');
  B.move(1_300); assert.deepEqual(await state(given[1]), { ok: true, state: 'landed', slot: 2 }, 'and lands when it would have'); assert.equal((await state('somebody')).state, 'unknown');
  // read again once more: still by the signature the page was given first
  const rec2 = createRecorder({ storage: ls, worldId: 'w', clock: B.c, from: f.save }); rec2.write(); const C = handClock(), three = signing(C.c.wall), third = await replay(three, readSave(ls, 'w').save, C.c); assert.deepEqual([...third.keys()], given);
  // a save from before this, and an order that was refused, have none: as before
  assert.equal((await replay(signing(handClock().c.wall), { ...f.save, events: f.save.events.map(({ s, ...e }) => e) }, handClock().c)).size, 0);
  // wired: what the page asks after goes by that list
  assert.match(src('../demo/src/boot.mjs'), /AGAIN = await replay\(x\.live, FOUND\.save, CLOCK\);/); assert.match(src('../demo/src/boot.mjs'), /await live\.relay\(method, asked\(path\), body\)/);
});

// ------------------------------------------------------------------ 5: a council that was overtaken
GOAL.takeLateWords(lateWords);
const council = (T, sessions) => ({ posted: 100, player: 0, turn: 100 + T, need: 3, castles: [], progress: [], war: { left: 75 - T, rules: { matchBells: 75 } },
  diplomacy: { rules: { ...DEMO_DIPLOMACY, needStreak: 2, needVotes: 3, sessionEvery: 20, firstSession: 25 }, start: 100, sessions, nextSession: 165, streak: null, favour: [0, 0, 0, 0, 0, 0] } });
const met = (T, chosen, streak) => ({ bell: 100 + T, chosen, streak, total: [0, 0, 0, 0, 0, 0] });

test('a page that missed several councils tells of the newest one: what an older one says of "the next council" is over', () => {
  setMatch({ posted: 100, of: 75 });
  try {
    const told = (was, is) => ({ notices: GOAL.goalAlerts(was, is).map(a => `${a.kind} ${a.bell - 100}`), banners: [...GOAL.councilBanners(was, is), ...GOAL.councilNobody(was, is)].map(b => b.bell - 100).sort((a, b) => a - b) });
    // put away on turn 24, back on turn 68: Ember was chosen on turn 45, Aster — the player — on turn 65
    const away = council(24, []), g = council(68, [met(25, null, 0), met(45, 4, 1), met(65, 0, 1)]);
    assert.deepEqual(told(away, g), { notices: ['dipNobody 25', 'dipChosen 65'], banners: [25, 65] }, 'that nobody was chosen on turn 25 is as true as it was');
    for (const l of ['en', 'ja']) for (const a of GOAL.goalAlerts(away, g)) assert.doesNotMatch(GOAL.alertNotice(a).words[l], /turn 65|ターン 65/);
    // … a rival twice: told once, as it stands
    assert.deepEqual(told(away, council(68, [met(45, 4, 1), met(65, 4, 2)])), { notices: ['dipRival 65'], banners: [65] });
    // the player's streak broken on the way is still said, and who was chosen since
    assert.deepEqual(told(council(26, [met(25, 0, 1)]), council(68, [met(25, 0, 1), met(45, null, 0), met(65, 4, 1)])), { notices: ['dipEnded 45', 'dipNobody 45', 'dipRival 65'], banners: [45, 65] });
    // one council at a time, as in a War that is watched: as before
    assert.deepEqual(told(council(44, []), council(46, [met(45, 4, 1)])), { notices: ['dipRival 45'], banners: [45] });
    assert.deepEqual(told(council(44, []), council(46, [met(45, null, 0)])), { notices: ['dipNobody 45'], banners: [45] });
    assert.match(GOAL.alertNotice(GOAL.goalAlerts(council(44, []), council(46, [met(45, 4, 1)]))[0]).words.en, /next council \(turn 65\)/);
  } finally { setMatch(null); }
});

// ------------------------------------------------------------------ 6: the guide on the way to the first village
const world3 = x => ({ mode: 'play', season: { programVersion: 3, layoutVersion: 2, params: {} }, land: { stage: 'none' }, holdings: [], ui: {}, playReady: true, ...x });
const NATION = { citizen: { faction: 4, flags: 0 } };

test('a conquest world\'s guide says "choose a nation" only to somebody who has not: after that, where the first village stands and what can be done', () => {
  const says = (FS, l) => { const o = inLang(l, () => conquestObjective(FS)); return [o.id, o.text, o.go.act, o.go.label]; };
  assert.deepEqual(says(world3(), 'en'), ['village', 'Choose a nation and your first village is placed for you.', 'join-open', 'Choose a nation']);
  for (const [name, FS, en] of [
    ['joined, and nothing leaves by itself (World 4)', { ...NATION, land: { stage: 'joined' } }, /^You have no village yet\. /],
    ['joined, with a key of the page\'s own', { ...NATION, land: { stage: 'joined' }, session: {} }, /^Automatically sending your village request /],
    ['asked, the draw is ahead', { ...NATION, land: { stage: 'ticket' } }, /^Your village request is in\. /],
    ['lost the village', { ...NATION, land: { stage: 'refugee' } }, /^You have no village yet\. /],
  ]) {
    const o = says(world3(FS), 'en'), ja = says(world3(FS), 'ja'); assert.match(o[1], en, name); assert.equal(o[3], 'See how it\'s going', name); assert.doesNotMatch(o[1], /hoose a nation/, name);
    assert.doesNotMatch(ja[1], /国を選/, name); assert.deepEqual([ja[2], ja[3]], ['join-open', '様子を見る'], name);
    // the guide of the other worlds says the same, from the same place
    assert.equal(inLang('en', () => arrivalObjective(world3(FS), { n: 1, current: 'join', steps: [{ id: 'join', status: 'now' }] }).text), o[1], name);
  }
});

test('the guide\'s button "Choose a nation" / "See how it\'s going" brings the card it names: the guide does not stay in front of it', () => {
  const line = src('../../permutation-server/web/frontier/app.mjs').match(/^  'join-open': \(\) => (\{.*\}),$/m); assert.ok(line, 'app.mjs: the action of that button');
  const press = FS => { new Function('FS', 'holdsLand', 'invalidate', line[1])(FS, holdsLand, () => {}); return drawerOf(FS)?.kind ?? null; };
  assert.equal(press(world3({ guideOpen: true })), 'nation'); assert.equal(press(world3({ guideOpen: true, joinShut: true })), 'nation');
  assert.equal(press(world3({ ...NATION, land: { stage: 'joined' }, guideOpen: true, wallet: { address: 'A' }, session: {} })), 'wait');
  assert.equal(press(world3({ ...NATION, land: { stage: 'final' }, guideOpen: false })), 'guide', 'somebody with a village: the guide, as before');
});

// ------------------------------------------------------------------ 7: the golden button's words
/** startNextButton on a stand-in page whose own line says `at.says`; `at.over`: a card stands over the button; `read(words)`: the page has read the world again. `look()`: one measuring (four a second), and what a person sees at once and once the page has drawn. */
async function goldenButton(says) {
  const every = [], keep = globalThis.setInterval, was = globalThis.__wyllsDemo, at = { says, over: false, orders: [] }, FS = { citizen: { faction: 0 }, holdings: [{ p: 0, q: 0, tile: 1 }], marches: [], activeHolding: 0 };
  const make = () => { const e = { hidden: false, style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, setAttribute() {}, addEventListener() {}, focus() {}, contains: () => false, closest: () => null, querySelector: () => null,
    getClientRects: () => (e.hidden ? [] : [1]), getBoundingClientRect: () => ({ left: 150, right: 370, top: 500, bottom: 544 }), appendChild() {}, remove() {} }; return e; };
  let btn = null, told = null; const pill = () => ({ ...make(), dataset: { key: at.says, next: 'guide', act: 'ob-go' }, querySelector: () => ({ textContent: at.says }) });
  const doc = { defaultView: { innerWidth: 390, innerHeight: 844, addEventListener() {}, MutationObserver: class { constructor(f) { told = f; } observe(e, o) { assert.deepEqual([e.dataset.key, o.attributeFilter], [says, ['data-key']]); } } }, head: make(), body: make(), createElement: k => { const e = make(); if (k === 'button') btn ??= e; return e; }, getElementById: () => null, querySelectorAll: () => [], addEventListener() {},
    querySelector: s => (s === '#attn-pill' ? pill() : null), elementFromPoint: () => (at.over ? { closest: s => (s === '#hand-pop' ? {} : null) } : null) };
  globalThis.setInterval = (f, ms) => { every.push([f, ms]); return 0; }; globalThis.__wyllsDemo = { world: async () => ({ goal: () => council(3, []), orders: at.orders }) };
  const drawn = () => new Promise(r => setImmediate(r)), sees = () => (btn.hidden ? null : btn.innerHTML.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim());
  try { startNextButton(doc, { lang: () => 'en', FS, items: () => [] }); await drawn(); } finally { globalThis.setInterval = keep; }
  return { at, sees, done: () => { globalThis.__wyllsDemo = was; }, order: () => at.orders.push({ ok: true, name: 'Build' }), read: words => { at.says = words; FS.holdings = [...FS.holdings]; }, line: async () => { told(); await drawn(); return sees(); },
    look: async () => { every.find(x => x[1] === 250)[0](); const now = sees(); await drawn(); return [now, sees()]; } };
}

test('the golden button comes back from behind a card with what is next now, never with the step just done; on a wide screen its words follow the page\'s own line', async () => {
  const b = await goldenButton('Open the build list');
  try {
    assert.match(b.sees(), /Open the build list/);
    b.at.over = true; assert.deepEqual(await b.look(), [null, null], 'a card stands over it');
    b.at.over = false; { const [, then] = await b.look(); assert.match(then, /Open the build list/, 'put away without an order: as before'); }
    // an order from the card, the page has read what came of it, the card is put away: the last poll was before all that
    b.at.over = true; await b.look(); b.order(); b.read('Choose troops to train'); b.at.over = false;
    { const [first, then] = await b.look(); assert.ok(first === null || /Choose troops/.test(first), `shown at once: ${first}`); assert.match(then, /Choose troops to train/); }
    // never covered (a wide screen): the words change with the page's line, not up to a second later
    b.order(); b.read('Form a host'); assert.match((await b.look())[1], /Form a host/);
    b.read('Check your host\'s readiness'); assert.match(await b.line(), /Check your host/, 'in the frame in which the page writes its line');
  } finally { b.done(); }
});

test('… and while the page has not read what came of the order it stays behind: two seconds at most', async () => {
  const b = await goldenButton('Open the build list');
  try {
    b.at.over = true; await b.look(); b.order(); b.at.over = false;
    assert.deepEqual(await b.look(), [null, null], 'the order is taken, the page does not know yet'); assert.deepEqual(await b.look(), [null, null]);
    b.read('Choose troops to train'); assert.match((await b.look())[1], /Choose troops to train/);
    // a page that reads nothing (a slow machine): the button is there again all the same
    b.at.over = true; await b.look(); b.order(); b.at.over = false; let n = 0; while (!(await b.look())[1] && n < 40) n++;
    assert.ok(n >= 4 && n <= 8, `${n} measurings`);
  } finally { b.done(); }
});
