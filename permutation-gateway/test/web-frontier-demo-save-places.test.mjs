// One browser, several tabs of the demo, and which War is kept (lane 6 of the launch work; verify 2026-12-30). Two ways to lose the War one was playing:
// the tab of the page before the release, loaded again, and a challenge link opened in another tab and never pressed. Played here with the page's own
// load (demo/src/boot.mjs, cut out), its own recorder and a stand-in browser: one storage, its events, tabs that come to the front, sleep in the back,
// are loaded again and closed. The world is a stand-in too: it takes a signed order only with the in-game key its player joined with, as the real one does.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as save from '../demo/src/save.mjs';
import { createGuest } from '../demo/src/guest.mjs';
import { isolate } from '../demo/src/onlinestore.mjs';
import { pageMode, parseSeed, newSeed, rematchUrl } from '../demo/src/warmode.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8'), BOOT = src('../demo/src/boot.mjs');
const cut = (from, to) => { const a = BOOT.indexOf(from), b = BOOT.indexOf(to, a); assert.ok(a >= 0 && b > a, `boot.mjs: the part from "${from}" is where it was`); return BOOT.slice(a, b); };
const LOAD = cut('// ------------------------------------------------------------------ storage: the saved guest', "// ------------------------------------------------------------------ the browser's Ed25519"), READY = cut('let readyP = null;', 'ready().catch(');
const PLACE = save.WAR_SAVE_KEY, FORMER = save.WAR_KEY_BEFORE, ME = 'ps-fsession:localnet:p:1:guest', TURN = 12_000;

/** One browser. `open(address)` → a tab with the page in it, as it stands after its load. */
function browser() {
  const items = new Map(), tabs = new Set(), now = { t: 1_000_000 }, timers = [], state = { full: false, tight: false };
  const tell = (from, key) => { for (const x of tabs) if (x !== from) queueMicrotask(() => x.alive && !x.deaf && x.fire('storage', { key })); };
  /** The storage as one tab has it: its items are its own keys, and the other tabs hear of every change. */
  const view = tab => new Proxy({ getItem: k => items.get(String(k)) ?? null, setItem: (k, v) => { if (k === PLACE) { if (state.full) throw Object.assign(new Error('The quota has been exceeded.'), { name: 'QuotaExceededError' }); tab.saves++; } else if (state.tight && k.startsWith('ps-f')) throw new Error('no room for the page keys'); items.set(String(k), String(v)); tell(tab, k); }, removeItem: k => { if (items.delete(String(k))) tell(tab, k); } },
    { ownKeys: () => [...items.keys()], getOwnPropertyDescriptor: (_, k) => (items.has(k) ? { configurable: true, enumerable: true, value: items.get(k) } : undefined) });
  const wait = async (ms = 0) => { now.t += ms; for (const [at, f, tab] of timers.splice(0)) if (!tab.alive) continue; else if (at <= now.t) f(); else timers.push([at, f, tab]); await new Promise(r => setImmediate(r)); };
  async function open(query = '', { front = true, build = 'new', room = null } = {}) {
    const tab = { alive: true, reloads: 0, saves: 0 }, on = {}, hear = pre => (k, f) => { (on[pre + k] ??= []).push(f); };
    tabs.add(tab); await new Promise(r => setTimeout(r, 2));   // (a save carries the time of day: no two pages write the same text)
    const document = { visibilityState: front ? 'visible' : 'hidden', addEventListener: hear('document ') };
    const href = `https://demo.test/wylls/${query ? `?${query}` : ''}`;
    const win = { localStorage: view(tab), document, addEventListener: hear(''), navigator: { language: 'ja' }, location: { href, reload() { tab.reloads++; } }, history: { state: null, replaceState(_, __, u) { win.location.href = String(u); } }, confirm: () => true };
    if (room) isolate(win, win.localStorage);   // (a room's page: its storage is in memory from its first line on)
    tab.fire = (k, e = {}) => { for (const f of on[k] ?? []) f(e); };
    /** The world: a joined player's in-game key is the only one it takes an order from. */
    const live = { key: null, orders: [], turn: () => Math.floor(env.CLOCK.wall() / TURN) + 1, seen() {}, relay: async b => { if (b.join) { live.key = b.key; return { status: 200, body: { ok: true } }; } if (b.key !== live.key) return { status: 200, body: { ok: false, code: 'NoKey' } }; live.orders.push(b.n); return { status: 200, body: { ok: true, n: b.n } }; } };
    const env = {
      ...save, pageMode, parseSeed, newSeed, rematchUrl, globalThis: win, page: new URL(href), DEMO: { defaultMode: 'war', worldId: build }, MAP_CHANGES: true, WATER_ON: true, WAR: false, WAR_RULES: null, NO_KEYS: false, AGAIN: null, ONLINE_ROOM: room, log: { errors: [] },
      W: { storageFor: (_, { lang }) => ({ 'ps-lang': lang, 'ps-wallet': 'guest' }) }, CLOCK: save.createClock(() => now.t), CRYPTO: Promise.resolve('ok'), world: async () => ({ live }),
      createRecorder: o => save.createRecorder({ ...o, now: () => now.t, later: (f, ms) => timers.push([now.t + ms, f, tab]) }), followPlayer: (s, newer) => save.followPlayer(s, newer, { win, doc: document, later: (f, ms) => timers.push([now.t + ms, f, tab]) }),
      createGuest: (a, b, c) => createGuest(a, b, c, win), replay: (l, s, c) => save.replay({ seen: () => l.seen(), relay: (m, p, b) => l.relay(b) }, s, c),
    };
    const page = new Function(...Object.keys(env), `${LOAD}\n${READY}\nreturn { SAVER, told, ready, startOver: () => { resetBy = {}; startOver(); resetBy = null; }, world: SAVE_WORLD };`)(...Object.values(env));
    await page.ready(); assert.deepEqual(env.log.errors, []);
    page.SAVER.seen(live);
    const ls = () => win.localStorage, post = body => page.SAVER.post('POST', '/gw/f/relay', JSON.stringify(body), () => live.relay(body)).then(r => r.body.ok);
    const mustReload = async () => { if (!tab.reloads) return tab; tab.alive = false; tabs.delete(tab); return open(win.location.href.split('?')[1] ?? '', { build }); };
    Object.assign(tab, page, { live, ls, told: page.told, query,
      /** The player joins: an in-game key of this War in the page's storage, and a village. */
      join: async ({ pressed = true } = {}) => { if (pressed) await tab.press('pointerdown'); const key = `key of ${page.world} ${Math.random()}`; ls().setItem(ME, key); return post({ join: 2, key }); },
      order: async n => { await tab.press('pointerdown'); return post({ n, key: ls().getItem(ME) }); },
      /** An order the page sends by itself, in the back or in front. */
      byItself: n => post({ n, key: ls().getItem(ME) }),
      turns: async (n = 1) => { for (let ms = 0; ms < n * TURN; ms += 2_000) { await wait(2_000); page.SAVER.tick(live.turn()); } },   // (a page asks its world several times a turn)
      press: async (k = 'pointerdown') => { tab.fire(k); await wait(310); return tab; },
      /** The player comes to this tab (the one at the front goes to the back). → the tab, or the page it loaded in its place. */
      look: async () => { for (const x of tabs) if (x !== tab && x.document?.visibilityState === 'visible') x.leave(); document.visibilityState = 'visible'; tab.fire('document visibilitychange'); tab.fire('focus'); await wait(310); return mustReload(); },
      leave: () => { document.visibilityState = 'hidden'; tab.fire('document visibilitychange'); },
      close: async () => { tab.fire('pagehide'); tab.alive = false; tabs.delete(tab); await wait(50); },
      reload: async (o = {}) => { await tab.close(); return open(win.location.href.split('?')[1] ?? '', { build, front: document.visibilityState === 'visible', ...o }); },
      document });
    if (front) for (const x of tabs) if (x !== tab && x.document?.visibilityState === 'visible') x.leave();
    await wait(20);
    return tab;
  }
  /** A tab with the page published before this one: it writes its War at the former place, without looking, and once more as it is loaded again. */
  function oldTab(query = '') {
    const text = JSON.stringify({ v: 1, world: 'before:war:s1', w: 90_000, savedAt: 1, events: [{ w: 1, k: 'seen' }, { w: 5, k: 'post', m: 'POST', p: '/gw/f/relay', b: '{"n":9}', r: 'x' }] }), write = () => items.set(FORMER, text);
    write(); items.set(save.SLOT_KEY, 'war'); items.set(ME, 'key of the old War'); items.set('wylls-home:old', '1');
    return { turn: write, close: write, reload: async o => { write(); return open(query, o); } };
  }
  const kept = (world = 'new:war:s1') => save.readSave({ getItem: k => items.get(k) ?? null }, world, PLACE).save?.events.filter(e => e.k === 'post').map(e => JSON.parse(e.b)).map(b => b.n ?? 'join') ?? null;
  return { open, oldTab, kept, items, wait, state, guest: () => Object.fromEntries([...items].filter(([k]) => k.startsWith('ps-f') || k.startsWith('wylls-home:'))) };
}
/** The War is there after a load of the bare address, with its orders, and takes a signed order. */
async function goesOn(b, orders) {
  const x = await b.open(); assert.equal(x.told().restore, 'resume'); assert.deepEqual(x.live.orders, orders); assert.equal(await x.order(77), true, 'a signed order after the load'); assert.deepEqual(b.kept(), ['join', ...orders, 77]);
}

test('the day of the release: the tab of the page before it, loaded again, takes nothing from the War that is played in the new tab', async () => {
  for (const how of ['left in the back', 'looked at', 'looked at, then closed', 'the new tab closed first', 'the new tab closed first, the old one never loaded again', 'left open']) {
    const b = browser(), old = b.oldTab(), B = await b.open();
    assert.equal(B.told().restore, 'old', 'the War of the page before cannot be played on: said'); assert.equal(b.items.has(FORMER), false, 'read once, and removed'); assert.equal(b.items.has('wylls-home:old'), false); assert.equal(await B.join(), true); for (const n of [1, 2, 3]) assert.equal(await B.order(n), true);
    old.turn(); await B.turns(); assert.deepEqual(b.kept(), ['join', 1, 2, 3], how);
    if (how === 'left open') { old.turn(); await B.order(4); old.turn(); await B.close(); old.turn(); await goesOn(b, [1, 2, 3, 4]); continue; }
    if (how.startsWith('the new tab')) { await B.close(); if (how.endsWith('again')) { old.close(); await goesOn(b, [1, 2, 3]); continue; } }
    let A = await old.reload({ front: how !== 'left in the back' });
    assert.equal(A.told().restore, 'resume', `${how}: the old tab shows the War that is played now`); assert.deepEqual(A.live.orders, [1, 2, 3]);
    if (how.startsWith('looked')) A = await A.look();
    if (how.endsWith('then closed')) await A.close();
    if (!how.startsWith('the new tab')) { const C = await B.look(); assert.equal(C, B, `${how}: the new tab goes on as it stands`); assert.equal(await B.order(4), true); await B.turns(2); assert.equal(B.SAVER.state().on, true); await B.close(); }
    else await A.close();
    await goesOn(b, how.startsWith('the new tab') ? [1, 2, 3] : [1, 2, 3, 4]);
  }
});

test('the page before the release: its War is told once where the player looks for it, and never while the War of today is played', async () => {
  const b = browser(), old = b.oldTab(); let B = await b.open(); assert.equal(B.told().restore, 'old');
  B = await B.reload(); assert.equal(B.told().restore, 'resume', 'loaded again: nothing said'); old.turn(); B = await B.reload(); assert.equal(B.told().restore, 'old', 'the old tab wrote again, and nothing is played here yet');
  await B.join(); old.turn(); B = await B.reload(); assert.equal(B.told().restore, 'resume'); assert.equal(b.items.has(FORMER), false);
  // a challenge link on that day, and the older demo: the same, and nothing
  const c = browser(); c.oldTab(); assert.equal((await c.open('seed=4242')).told().restore, 'old');
  const e = browser(); e.oldTab(); assert.equal((await e.open('trailer=1')).told().restore, 'none', 'a trailer says nothing');
  const d = browser(); d.oldTab(); assert.equal((await d.open('classic=1')).told().restore, 'none'); assert.equal(d.items.has(FORMER), true, 'the older demo leaves it to the War');
});

test('a challenge link opened in another tab and not pressed: the War that is played keeps its place and its in-game key, whatever is done with the two tabs', async () => {
  for (const how of ['in the back', 'looked at', 'looked at for some turns', 'loaded again', 'in the same tab, and back', 'the played tab closed first']) {
    const b = browser(), A = await b.open(); await A.join(); await A.order(1); await A.order(2); await A.leave();
    if (how === 'the played tab closed first' || how.startsWith('in the same')) await A.close();
    const text = b.items.get(PLACE), guest = b.guest();   // (as the first tab left it: closing it writes the save once more, with another time of day)
    let C = await b.open('seed=4242', { front: how !== 'in the back' }); if (how !== 'in the back') { C = await C.look(); await C.press(); }
    if (how.includes('turns')) await C.turns(4);
    if (how === 'loaded again') { C = await C.reload(); C = await C.look(); }
    assert.deepEqual(C.told(), { restore: 'beside', was: 1, seed: 4242 }, `${how}: the picker says so`); assert.equal(C.live.key, null); assert.notEqual(C.ls().getItem(ME), A.live.key, 'a guest of its own');
    if (how !== 'in the back') assert.deepEqual([C.SAVER.take(), C.SAVER.take()], ['away', 'away']);
    assert.equal(b.items.get(PLACE), text, `${how}: the War that is played, to the letter`); assert.deepEqual(b.guest(), guest, `${how}: its in-game key and its books`);
    if (!A.alive) { await C.close(); await goesOn(b, [1, 2]); continue; }
    assert.equal(await A.look(), A); assert.equal(await A.order(3), true, how); await A.turns(); assert.deepEqual(A.SAVER.state(), { on: true, why: null, inputs: 4 }); assert.deepEqual(b.kept(), ['join', 1, 2, 3], how);
    await C.close(); await A.close(); await goesOn(b, [1, 2, 3]);
  }
});

test('the link\'s War is played: its first order takes the place, the War played last is the one that is kept, and the first tab is told that its own is not', async () => {
  const b = browser(), A = await b.open(); await A.join(); A.ls().setItem('ps-fmarch:x', 'a march of the first War'); await A.order(1); let C = await b.open('seed=4242'); C = await C.look(); assert.deepEqual(b.kept(), ['join', 1]);
  // (the language and the sound are the browser's: a page that keeps its own keys to itself reads and writes them there)
  C.ls().setItem('wylls-bgm:v1', 'off'); assert.equal(b.items.get('wylls-bgm:v1'), 'off'); assert.equal(C.ls().getItem('ps-lang'), 'ja'); C.ls().removeItem('wylls-bgm:v1'); assert.equal(b.items.has('wylls-bgm:v1'), false);
  assert.equal(await C.join(), true); assert.equal(await C.order(5), true); assert.deepEqual(b.kept('new:war:s4242'), ['join', 5]); assert.deepEqual(C.told(), { restore: 'none' }, 'nothing stands beside it any more');
  const guest = b.guest(); assert.deepEqual(guest, { [ME]: C.live.key }, 'its own keys, and nothing of the first War');
  // the first tab, in the back: its page goes on with its own key, and leaves the other's alone
  assert.equal(await A.byItself(2), true); await A.turns(); assert.equal(A.ls().getItem('ps-fmarch:x'), 'a march of the first War'); A.ls().setItem('ps-fmarch:x', 'it has arrived'); assert.deepEqual(b.guest(), guest); assert.deepEqual(b.kept('new:war:s4242'), ['join', 5]);
  assert.equal(await A.look(), A); assert.deepEqual(A.SAVER.state(), { on: false, why: 'other', inputs: 3 }); assert.equal(await A.order(3), true, 'it can still be played, unsaved'); assert.equal(A.ls().getItem('ps-fmarch:x'), 'it has arrived'); assert.deepEqual(A.told(), { restore: 'none' }); await A.close();
  assert.deepEqual(b.guest(), guest); assert.deepEqual(b.kept('new:war:s4242'), ['join', 5]);
  // the same War in one more tab, played there: the one that took the place writes nothing over it from the back
  C = await C.look(); const G = await b.open('seed=4242'); assert.equal(await G.order(6), true); await C.turns(); assert.deepEqual(b.kept('new:war:s4242'), ['join', 5, 6]);
  C = await C.look(); assert.equal(C.told().restore, 'resume'); assert.equal(await C.order(7), true, 'with its own key after a load'); assert.deepEqual(b.kept('new:war:s4242'), ['join', 5, 6, 7]);
});

test('a tab that hears nothing of the others (the browser keeps it for "back"), or was never looked at since it was loaded: its page keeps its own keys all the same', async () => {
  for (const how of ['deaf', 'loaded in the back']) {
    const b = browser(); let A = await b.open(); await A.join(); await A.order(1); if (how === 'deaf') A.deaf = true; else A = await A.reload({ front: false });
    const C = await b.open('seed=4242'); await C.join(); await C.order(5); const guest = b.guest(); assert.equal(await A.look(), A); A.deaf = false; assert.equal(A.SAVER.state().why, 'other'); assert.equal(await A.order(2), true, how); assert.deepEqual(b.guest(), guest);
  }
});

test('two Wars, neither of them played: each keeps to itself, and the first order in one of them takes the place, with a press the page heard or without', async () => {
  for (const pressed of [true, false]) {
    const b = browser(), A = await b.open(); A.deaf = pressed; const C = await b.open('seed=4242'); assert.deepEqual([A.told(), C.told()], [{ restore: 'none' }, { restore: 'none' }], 'nothing to lose, nothing said'); assert.deepEqual(b.kept('new:war:s4242'), []);
    if (pressed) { await A.look(); A.ls().setItem('ps-fsurvey', 'A'); assert.equal(b.items.has('ps-fsurvey'), false); } assert.equal(await A.join({ pressed }), true); await A.order(1); assert.deepEqual(b.kept(), ['join', 1]); assert.equal(b.items.get('ps-fsurvey'), pressed ? 'A' : undefined); assert.equal(b.items.get(ME), A.live.key);
    assert.equal(await C.look(), C); assert.deepEqual(C.told(), { restore: 'beside', was: 1, seed: 4242 }, 'now there is'); C.ls().setItem('ps-fsurvey', 'C'); assert.notEqual(b.items.get('ps-fsurvey'), 'C'); await A.look(); await A.close(); await C.close(); await goesOn(b, [1]);
  }
  // the same War in two tabs, played in one: the other says nothing of a different War, and loads it when it is looked at
  const b = browser(), A = await b.open(), B = await b.open(); await B.join(); assert.equal(A.told().restore, 'none'); const C = await A.look(); assert.notEqual(C, A); assert.equal(C.told().restore, 'resume');
});

test('the storage takes nothing more as the link\'s War is begun: it is told to be unsaved, and the War that was played stays', async () => {
  const b = browser(), A = await b.open(); await A.join(); await A.order(1); await A.close(); const C = await b.open('seed=4242'), text = b.items.get(PLACE); b.state.full = true; assert.equal(await C.join(), true); assert.deepEqual(C.SAVER.state(), { on: false, why: 'full', inputs: 1 }); assert.equal(b.items.get(PLACE), text); b.state.full = false; await C.close(); await goesOn(b, [1]);
});

test('the storage takes the save and then refuses the page keys: the page goes on with its own in memory, its orders are taken, and nothing of the game before is left in their place', async () => {
  const b = browser(), A = await b.open(); await A.join(); await A.order(1); await A.close(); const C = await b.open('seed=4242'); C.ls().setItem('ps-fmarch:x', 'a march of the link\'s War'); b.state.tight = true;
  assert.equal(await C.join(), true); assert.deepEqual(b.kept('new:war:s4242'), ['join'], 'the save went in'); assert.deepEqual(b.guest(), {}, 'the keys did not'); assert.equal(C.ls().getItem(ME), C.live.key); assert.equal(C.ls().getItem('ps-fmarch:x'), 'a march of the link\'s War');
  assert.equal(await C.order(5), true, 'signed with the key it has in memory'); await C.turns(); assert.equal(await C.order(6), true); assert.deepEqual(b.kept('new:war:s4242'), ['join', 5, 6]);
});

test('a room\'s page (an online match) keeps the page keys it has, however often a War is saved in another tab, and that War goes on', async () => {
  const b = browser(), R = await b.open('room=ABCD2345', { room: 'ABCD2345' }); assert.equal(await R.join(), true); R.ls().setItem('ps-fmarch:x', 'a march of the match'); const its = { ...R.ls() }; assert.equal(its[ME], R.live.key); assert.equal(b.items.has(ME), false, 'nothing of it in the browser\'s storage');
  const A = await b.open(); await A.join(); await A.order(1); await A.turns(2); assert.deepEqual({ ...R.ls() }, its); assert.equal(await R.order(2), true); assert.deepEqual(R.SAVER.state(), { on: false, why: 'online', inputs: 2 });
  assert.equal(await R.look(), R); await A.byItself(2); assert.deepEqual({ ...R.ls() }, its); await R.close(); await A.close(); await goesOn(b, [1, 2]);
});

test('the first order comes in the very moment the page wakes: it takes the place all the same', async () => {
  const b = browser(), A = await b.open(); await A.join(); await A.order(1); const C = await b.open('seed=4242', { front: false }); await A.turns(3);
  C.document.visibilityState = 'visible'; C.fire('document visibilitychange'); C.fire('pointerdown'); const first = C.SAVER.post('POST', '/gw/f/relay', '{"n":8}', async () => ({ status: 200, body: { ok: true } })); await first; await b.wait(310); await b.wait(310);
  assert.deepEqual(b.kept('new:war:s4242'), [8]); assert.deepEqual(C.SAVER.state(), { on: true, why: null, inputs: 1 });
});

test('"Start over" in another tab, and nothing played there: the War of the first tab is kept again as soon as the player is back at it, with its key', async () => {
  const b = browser(), A = await b.open(); await A.join(); await A.order(1); let B = await b.open(); B = await B.look(); B.startOver(); B = await B.look();
  assert.equal(B.told().restore, 'none'); assert.equal(b.kept(), null); assert.deepEqual(b.kept(B.world), [], 'another War, begun and not played'); assert.equal(b.items.has(ME), false);
  assert.equal(await A.look(), A); assert.deepEqual(b.kept(), ['join', 1]); assert.equal(await A.order(2), true); B = await B.look(); assert.deepEqual(B.told(), { restore: 'beside', was: 1, seed: B.told().seed }, 'and the other tab says that it is there'); await A.close(); await B.close(); await goesOn(b, [1, 2]);
  // … and of a page that was only opened beside it, "Start over" takes nothing away
  const c = browser(), D = await c.open(); await D.join(); await D.order(1); let E = await c.open('seed=4242'); E = await E.look(); const text = c.items.get(PLACE); E.startOver(); E = await E.look(); assert.equal(E.told().restore, 'beside'); assert.equal(c.items.get(PLACE), text); await D.close(); await E.close(); await goesOn(c, [1]);
});

test('the older demo, open in a tab beside them, keeps its game and its key; and the War keeps its own', async () => {
  const b = browser(), classic = () => save.readSave({ getItem: k => b.items.get(k) ?? null }, 'new', save.SAVE_KEY).save;
  let D = await b.open('classic=1'); assert.equal(await D.join(), true); await D.order(1); const theirs = D.live.key;
  const A = await b.open(); await A.join(); await A.order(1); const E = await b.open('seed=4242', { front: false }); assert.equal(E.told().restore, 'beside');
  // the older demo is loaded again: its page keys are the live ones now, and the War's wait in their stash
  D = await D.reload(); assert.equal(b.items.get(save.SLOT_KEY), 'classic'); assert.equal(D.ls().getItem(ME), theirs); await A.turns(2);
  // … when the link's War is played: it takes the War's place and brings its keys, and the older demo's go to their stash
  const F = await E.look(); assert.equal(await F.join(), true); assert.equal(await F.order(3), true); assert.equal(b.items.get(save.SLOT_KEY), 'war'); assert.equal(b.items.get(ME), F.live.key); assert.equal(classic().events.length, 3);
  assert.equal(await A.look(), A); assert.equal(A.SAVER.state().why, 'other'); assert.equal(await A.order(2), true, 'with its own key, though the older demo\'s was the live one at its last turns');
  D = await D.reload(); assert.equal(D.told().restore, 'resume'); assert.equal(await D.order(2), true, 'the older demo goes on with its own key'); assert.equal(classic().events.length, 4);
});

test('the page keys of a game: in a browser that lets nobody put another `localStorage` in its place they stay in the storage, as they always did', () => {
  const own = { 'ps-a': '1', other: 'x', [save.SLOT_KEY]: 'war' }, ls = Object.assign(Object.create({ getItem(k) { return Object.hasOwn(this, k) ? this[k] : null; }, setItem(k, v) { this[k] = String(v); }, removeItem(k) { delete this[k]; } }), own), win = Object.defineProperty({}, 'localStorage', { value: ls, configurable: false });
  const g = createGuest(ls, 'war', k => k.startsWith('ps-'), win); g.keep(); g.out(); assert.equal(g.store(), ls); ls.setItem('ps-b', '2'); g.in(); assert.deepEqual({ ...ls }, { ...own, 'ps-b': '2' });
  // … and in any other: what was in memory once does not come back with the next time
  const w = {}, h = createGuest(ls, 'war', k => k.startsWith('ps-'), w); h.keep(); h.out(); w.localStorage.setItem('ps-c', '3'); assert.deepEqual(Object.keys(w.localStorage).sort(), ['ps-a', 'ps-b', 'ps-c']); assert.equal(ls['ps-c'], undefined);
  h.in(); assert.equal(w.localStorage, ls); assert.equal(ls['ps-c'], '3'); ls.removeItem('ps-c'); h.keep(); h.out(); assert.equal(w.localStorage.getItem('ps-c'), null);
});

test('which event of the storage is another game\'s: its save, or everything gone — not a page key, not this game\'s own save from another tab', () => {
  let outs = 0; const items = new Map(), ls = { getItem: k => items.get(k) ?? null, setItem: (k, v) => { items.set(k, v); }, removeItem: k => { items.delete(k); } }, rec = save.createRecorder({ storage: ls, worldId: 'w', clock: save.createClock(() => 1), key: 'K', game: 'g', guest: { out() { outs++; }, in() {}, keep() {} } });
  const heard = (k, text) => { outs = 0; if (text === null) items.delete('K'); else items.set('K', JSON.stringify({ v: 1, w: 1, ...text, events: [] })); rec.moved(k); return outs; }; rec.write();
  assert.deepEqual([heard('ps-x', { world: 'x', game: 'h' }), heard('K', { world: 'x', game: 'h' }), heard('K', { world: 'w', game: 'h' }), heard('K', { world: 'w', game: 'g' }), heard(null, null)], [0, 1, 1, 0, 1]);
  // a save that cannot be read: it may be one that is played
  items.set('K', '{"world":"x"}'); assert.equal(save.playedAt(ls, 'K'), 'x'); items.set('K', '{'); assert.equal(save.playedAt(ls, 'K'), null);
});

test('a page opened in the back writes nothing, and a saved War is written again as soon as it is loaded: a tab it was left open in writes nothing over it', async () => {
  const b = browser(); let A = await b.open('', { front: false }); await A.turns(2); assert.equal(b.items.has(PLACE), false, 'nobody has looked at it yet'); A = await A.look(); assert.deepEqual(b.kept(), []);
  await A.join(); await A.order(1); const B = await b.open(), text = b.items.get(PLACE); assert.equal(B.told().restore, 'resume'); assert.ok(B.saves > 0, 'written by its load');
  A.SAVER.tick(999); assert.equal(A.SAVER.write(), false); assert.equal(b.items.get(PLACE), text);
});

test('the notice of a War that is kept no more comes once, however often the page is asked', () => {
  const page = src('../demo/src/page-app.mjs'), a = page.indexOf("if (globalThis.document) {\n  const say = "), z = page.indexOf('\n}\n', a); assert.ok(a > 0 && z > a, 'page-app.mjs: the part is where it was');
  const on = new Set(), said = [], win = { document: {}, addEventListener: (k, f) => { assert.equal(k, 'wylls:unsaved'); on.add(f); }, removeEventListener: (k, f) => on.delete(f), __wyllsDemo: { save: () => ({ on: false, why: 'other', inputs: 4 }) } };
  new Function('globalThis', 'document', 'fstate', 'pushFeed', 'saidWords', 'lostSaveWords', 'otherTabWords', page.slice(a, z + 2))(win, { getElementById: () => null }, { FS: {}, invalidate() {} }, (feed, x) => { said.push(...x.map(i => i.id)); return x; }, words => ({ text: words() }), s => (s.on ? null : () => s.why), () => 'tab');
  for (let i = 0; i < 5; i++) for (const f of [...on]) f(); assert.deepEqual(said, ['demo-unsaved']);
});

test('save.mjs imports nothing: the world\'s number is made of a part of it (worldrules.mjs), and would move with whatever it imports — every saved War over, and no rule changed', () => {
  assert.match(src('../demo/src/worldrules.mjs'), /from '\.\/save\.mjs'/); assert.doesNotMatch(src('../demo/src/save.mjs'), /^(import\b|export (\*|\{).* from )/m);
});
