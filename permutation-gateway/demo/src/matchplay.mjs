// (online-match, rebuilt from #761 by the Cursor agent) An online match on the static demo — the online chunk, loaded only
// when a person presses Play online (onlinebtn.mjs). Every browser runs the same world (the same seed). The room creator's
// browser keeps the clock and the ONE numbered list of orders; every browser applies order k at the creator's clock
// reading for k and never lets its own clock pass a reading it has not been told (deterministic lockstep with the
// creator's clock: "1500 Archers on a 28.8", Bettner & Terrano 2001 — commands, not state, are shared).
//
// Each person plays their own nation: their village, top bar, guide and orders. Empty seats are the built-in rulers. A
// person who leaves is taken over by that seat's built-in ruler and the page says nothing. The tab bridge (seatbridge.mjs)
// still works: its hold / seat orders go into the same list. Who was who is named only on the Mask-Off.
//
// Every message is checked twice: matchnet.mjs (size, shape, rate, sender) and here (its type's fields, that the room
// creator sent it, and — for an order — that the asking peer may give it: matchsync.mjs orderAllowed). Every string put on
// the page is a fixed text or a nation's own name (textContent, or escaped).
import { NATION_NAMES } from './seatview.mjs';
import { roomCode, peerCode, validCode, validPeer, assignSeats, lobbyView, onlineCopy, SEATS } from './matchroom.mjs';
import { beginMatch, applyOrder, presentGoal, asOrder, orderAllowed, cleanOrder, snapshot, worldDigest, refusalOf, inflightOrders, precheckOrder, askOrder, clockApply, roomAsks, stepCheck } from './matchsync.mjs';
import { openTransport } from './matchnet.mjs';
import { GO_KEY } from './onlinebtn.mjs';
// (B-1, verify-online-match: the page's own Build / Train / Harvest / Form a host sign with the page's in-game key — FS.session.
//  A room skips the page's Join, so the key is derived here exactly as the Join derives it: the page's wallet signs the
//  session text, fsession keeps the key (in the room's memory storage), and the world registers its public key as this
//  viewer's session. These are the page bundle's own module instances — the chunk adds no copy of them.)
import * as fsession from '../../../permutation-server/web/frontier/fsession.mjs';
import * as walletMod from '../../../permutation-server/web/wallet.mjs';
import * as chainio from '../../../permutation-server/web/frontier/fchainio.mjs';
import { FS } from '../../../permutation-server/web/frontier/fstate.mjs';

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const int = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;
const fin = x => typeof x === 'number' && Number.isFinite(x) && x >= 0 && x < 1e13;
/** The world time every browser starts the match at (the solo page joins about here too). */
export const START_W = 4_000;
/** A seated peer unseen this long has left: the clock releases its seat (long enough for a reload on a slow phone). */
export const GONE_MS = 30_000;
/** The clock unseen this long (no clock reading, no order): the next person keeps it. */
export const CLOCK_GONE_MS = 20_000;
const MAX_COMMITS = 6_000;
/** A catch-up message carries at most this many orders (a WebRTC message stays well under its 256 KiB limit). */
const PART = 300;

function session() { try { return globalThis.sessionStorage ?? null; } catch { return null; } }
function peerId() {
  const s = session();
  try { let id = s?.getItem('wylls-peer'); if (!validPeer(id)) { id = peerCode(); s?.setItem('wylls-peer', id); } return id; } catch { return peerCode(); }
}
function withParams(extra) {
  const u = new URL(globalThis.location.href);
  for (const [k, v] of Object.entries(extra)) { if (v === null || v === undefined) u.searchParams.delete(k); else u.searchParams.set(k, String(v)); }
  return u.pathname + u.search + u.hash;
}
const netMode = () => (new URLSearchParams(globalThis.location.search).get('net') === 'local' ? 'local' : 'auto');
/** `?ice=none`: ask no STUN server (a test on one computer); nothing else about the network can be set from the address. */
const stunOn = () => new URLSearchParams(globalThis.location.search).get('ice') !== 'none';
const goRoom = (room, seed, how) => {
  try { session()?.setItem(GO_KEY(room), how); } catch { /* the gate asks again */ }
  globalThis.location.assign(withParams({ room, seed }));
};

// ------------------------------------------------------------------ the menu (solo page)
/** The menu under the Play online button: New match / Quick join / a code. Nothing is sent until one is pressed. */
export function openMenu(doc = globalThis.document, { lang = () => 'en', anchor = null } = {}) {
  const old = doc.getElementById('wylls-online-menu');
  if (old) { old.remove(); return null; }
  const t = onlineCopy(lang()), seed = globalThis.__wyllsDemo?.mode?.seed ?? 1;
  const pop = doc.createElement('div');
  pop.id = 'wylls-online-menu';
  pop.setAttribute('role', 'dialog');
  pop.innerHTML = `<style>
#wylls-online-menu{position:fixed;z-index:61;background:#122622;color:#f3ead2;border:1px solid #c9a24a;border-radius:10px;padding:8px;display:flex;flex-direction:column;gap:6px;width:230px;font:600 13px/1.2 var(--ui,system-ui,sans-serif);box-shadow:0 6px 18px rgba(0,0,0,.45)}
#wylls-online-menu button{background:#1d3a34;color:#f3ead2;border:1px solid #c9a24a;border-radius:6px;padding:7px 9px;cursor:pointer;text-align:left;font:inherit}
#wylls-online-menu input{background:#0e1c19;color:#f3ead2;border:1px solid #c9a24a;border-radius:6px;padding:6px 8px;font:inherit;text-transform:uppercase}
#wylls-online-menu small{opacity:.85;font-weight:400;line-height:1.35}
</style><button type="button" data-online="fresh"></button><button type="button" data-online="quick"></button><input data-online="code" maxlength="12" autocomplete="off" spellcheck="false"><button type="button" data-online="join"></button><small data-online="msg"></small><small data-online="privacy"></small>`;
  pop.querySelector('[data-online="fresh"]').textContent = t.fresh;
  pop.querySelector('[data-online="quick"]').textContent = t.quick;
  pop.querySelector('[data-online="join"]').textContent = t.join;
  // (owner r0ze 2026-12-16 00:53, Q-OM-5 (a): one line, before anything is sent)
  pop.querySelector('[data-online="privacy"]').textContent = t.privacy;
  const input = pop.querySelector('[data-online="code"]');
  input.placeholder = t.code;
  input.setAttribute('aria-label', t.code);
  const r = anchor?.getBoundingClientRect?.();
  pop.style.left = `${Math.max(8, Math.round(r ? r.left : 12))}px`;
  pop.style.top = `${Math.round(r ? r.bottom + 6 : 190)}px`;
  doc.body.appendChild(pop);
  const msg = pop.querySelector('[data-online="msg"]');
  pop.querySelector('[data-online="fresh"]').addEventListener('click', () => goRoom(roomCode(), seed, 'host'));
  pop.querySelector('[data-online="join"]').addEventListener('click', () => {
    const room = input.value.trim().toUpperCase();
    if (validCode(room)) goRoom(room, seed, 'go'); else msg.textContent = t.badCode;
  });
  pop.querySelector('[data-online="quick"]').addEventListener('click', () => { msg.textContent = t.looking; quickJoin(seed); });
  input.focus?.();
  return pop;
}

/** Quick join: listen to the room ads for a few seconds; the fullest open room, else a new one. */
function quickJoin(seed, { ms = 3_000 } = {}) {
  const ads = new Map();
  const net = openTransport({ room: 'LOBBYWYLLS', mode: netMode(), stun: stunOn(), onMessage: m => {
    if (m.t === 'ad' && validCode(m.code) && int(m.seated, 1, SEATS - 1) && int(m.seed, 0, 2 ** 31)) ads.set(m.code, { code: m.code, seed: m.seed, seated: m.seated });
  } });
  setTimeout(() => {
    net.close();
    const best = [...ads.values()].sort((a, b) => b.seated - a.seated || (a.code < b.code ? -1 : 1))[0];
    if (best) goRoom(best.code, best.seed, 'go'); else goRoom(roomCode(), seed, 'host');
  }, ms);
}

/**
 * (room-notice-a11y, verify-pr784 N-1) The two room notices — out of step (outOfStep) and closed — are alert dialogs
 * (role="alertdialog" aria-modal="true", named by their heading: aria-labelledby, described by their words:
 * aria-describedby). They end the room on this page: nothing closes them but their one button, Play alone (it opens
 * another page). So, as the WAI-ARIA APG alert dialog pattern asks (https://www.w3.org/WAI/ARIA/apg/patterns/alertdialog/),
 * and as a11y-dialog / Radix AlertDialog / focus-trap do: the focus goes into the dialog — to its button — when it shows;
 * Tab and Shift+Tab go round the dialog's own buttons; a focus() of anything behind it comes back. There is no "return the
 * focus on close" step: the notice never closes on this page. Not while the load cover stands (loadcover.mjs coverFence
 * holds the keyboard itself; two fences pulling against each other recurse — fix-458): the button takes the focus when the
 * cover goes. The result screen and the upright notice stand down while a room notice stands (goalhud.mjs resultKeys,
 * phonelayout.mjs uprightFence: ROOM_NOTICE) for the same reason. `notice()`: the standing notice's element, or null.
 * → `{pull}`, or null without a document.
 */
export function roomNoticeFence(doc, notice, { coverId = 'demo-cover' } = {}) {
  if (!doc?.addEventListener || typeof notice !== 'function') return null;
  const coverUp = () => { const c = doc.getElementById?.(coverId); return !!c && c.isConnected !== false && !c.hidden; };
  const buttons = n => [...n.querySelectorAll('button')].filter(b => !b.disabled);
  let pulling = false;
  const pull = () => {
    const n = notice();
    if (!n || pulling || coverUp() || n.contains(doc.activeElement)) return;
    pulling = true;
    try { buttons(n)[0]?.focus({ preventScroll: true }); } finally { pulling = false; }
  };
  doc.addEventListener('focusin', e => { const n = notice(); if (n && !n.contains(e.target)) pull(); }, true);
  doc.addEventListener('keydown', e => {
    const n = notice();
    if (e.key !== 'Tab' || !n || coverUp()) return;
    const all = buttons(n);
    if (!all.length) return;
    e.preventDefault();
    const i = all.indexOf(doc.activeElement);
    all[i < 0 ? 0 : (i + (e.shiftKey ? all.length - 1 : 1)) % all.length].focus({ preventScroll: true });
  }, true);
  // (the cover going is a change of <body>'s children)
  const win = doc.defaultView;
  if (win?.MutationObserver && doc.body) new win.MutationObserver(pull).observe(doc.body, { childList: true });
  pull();
  return { pull };
}

// ------------------------------------------------------------------ the room
/** The room of this page (?room=). `host`: this tab pressed New match for it. */
export function startRoom(doc = globalThis.document, { lang = () => 'en', name = null, failText = null, toast = null, room, host = false, waitS = null } = {}) {
  const demo = globalThis.__wyllsDemo, O = demo?.online;
  if (!O || !doc?.body || !validCode(room)) return null;
  const L = () => onlineCopy(lang());
  // a nation's name as the page says it (fi18n.mjs factionName: アステル on a Japanese page); a fixed list, never a peer's text
  const nm = n => { try { const s = typeof name === 'function' ? name(n) : null; return typeof s === 'string' && s ? s : NATION_NAMES[n] ?? ''; } catch { return NATION_NAMES[n] ?? ''; } };
  const params = new URLSearchParams(globalThis.location.search);
  const waitMs = Math.min(120, Math.max(3, Number(waitS ?? params.get('wait')) || 45)) * 1000;
  const peer = peerId(), seedNow = () => demo.mode?.seed ?? Number(params.get('seed'));
  const box = doc.createElement('div');
  box.id = 'wylls-online';
  doc.body.appendChild(box);

  let hostId = host ? peer : null;            // the room's clock: the creator, until it is gone
  let phase = 'lobby', started = false, closed = false, over = false;
  /** (room-outofstep, owner Q-RGD-1 a) this browser's world still stepped differently after its one reload: it left the room. */
  let adrift = false;
  let pref = null, seats = [], humans = [], myNation = null, startW = START_W;
  const arrived = Date.now();
  const peers = new Map([[peer, { at: arrived, pref: null, seen: arrived }]]);
  let startsAt = arrived + waitMs;
  let seq = 0, applied = 0, lastHost = Date.now(), pendingWall = null, readGoal = null, desync = 0, catching = false;
  const commits = [], waiting = [], heldBy = new Map(), gone = new Set(), problems = [];
  const nationOf = id => seats.find(s => s.id === id)?.nation ?? null;
  const net = openTransport({ room, mode: netMode(), stun: stunOn(), onMessage: (m, from) => { onMsg(m, from).catch(e => { problems.push(`${m.t}: ${e?.message ?? e} @ ${String(e?.stack ?? "").split("\n").slice(1, 4).join(" | ")}`); }); } });
  const ads = host ? openTransport({ room: 'LOBBYWYLLS', mode: netMode(), stun: stunOn(), onMessage: () => {} }) : null;

  // ---------------------------------------------------------------- the page
  function paint() {
    const t = L();
    if (adrift) {
      box.className = 'lobby';
      if (!box.querySelector('[data-online-phase="outofstep"]')) box.innerHTML = `${style()}<section data-online-phase="outofstep" role="alertdialog" aria-modal="true" aria-labelledby="wylls-online-h" aria-describedby="wylls-online-p"><h2 id="wylls-online-h"></h2><p id="wylls-online-p"></p><button type="button" data-online="alone"></button></section>`;
      box.querySelector('h2').textContent = t.title;
      box.querySelector('p').textContent = t.outOfStep;
      box.querySelector('[data-online="alone"]').textContent = t.alone;
      noticeFence();
      return;
    }
    if (closed) {
      box.className = 'lobby';
      if (!box.querySelector('[data-online-phase="closed"]')) box.innerHTML = `${style()}<section data-online-phase="closed" role="alertdialog" aria-modal="true" aria-labelledby="wylls-online-h" aria-describedby="wylls-online-p"><h2 id="wylls-online-h"></h2><p id="wylls-online-p"></p><button type="button" data-online="alone"></button></section>`;
      box.querySelector('h2').textContent = t.title;
      box.querySelector('p').textContent = t.closed;
      box.querySelector('[data-online="alone"]').textContent = t.alone;
      noticeFence();
      return;
    }
    if (phase !== 'play') {
      const view = lobbyView({ phase, seated: alive().length, leftMs: startsAt - Date.now() });
      if (box.className !== 'lobby') {
        box.className = 'lobby';
        box.innerHTML = `${style()}<section data-online-phase="lobby" role="dialog" aria-modal="true"><h2></h2><p data-online="count"></p><p data-online="soon"></p><p class="on-code"><span></span> <b data-online="room"></b></p><div class="on-nations">${[0, 1, 2, 3, 4, 5].map(i => `<button type="button" data-online-pref="${i}">${esc(nm(i))}</button>`).join('')}</div><p class="on-hint"></p><p class="on-row"><button type="button" data-online="copy"></button>${hostId === peer ? '<button type="button" data-online="start"></button>' : ''}<button type="button" data-online="alone"></button></p></section>`;
        box.querySelector('h2').textContent = t.title;
        box.querySelector('.on-code span').textContent = t.code;
        box.querySelector('[data-online="room"]').textContent = room;
        box.querySelector('.on-hint').textContent = t.hint;
        box.querySelector('[data-online="copy"]').textContent = t.copy;
        const st = box.querySelector('[data-online="start"]');
        if (st) st.textContent = t.start;
        box.querySelector('[data-online="alone"]').textContent = t.alone;
      }
      box.querySelector('[data-online="count"]').textContent = t.seats(view.seated, view.capacity);
      box.querySelector('[data-online="soon"]').textContent = hostId !== null ? t.soon(view.leftMs ?? 0) : '';
      for (const b of box.querySelectorAll('[data-online-pref]')) b.setAttribute('aria-pressed', Number(b.dataset.onlinePref) === pref ? 'true' : 'false');
      return;
    }
    if (box.className !== 'play') {
      box.className = 'play';
      // (a phone starts with the panel folded to its one line — it would stand over the map's middle; a tap opens it)
      const narrow = !!globalThis.matchMedia?.('(max-width: 759px)')?.matches;
      box.innerHTML = `${style()}<details${narrow ? '' : ' open'} data-online-phase="play" data-online-seat="${myNation}"><summary class="on-you"></summary><div class="on-orders" data-online="orders"></div></details>`;
      doc.body.dataset.onlinePlay = '1';
    }
    box.querySelector('.on-you').textContent = t.you(nm(myNation));
    paintOrders();
  }
  /** (room-notice-a11y) the focus hold of the two room notices (roomNoticeFence), from the first notice on */
  let fence = null;
  function noticeFence() {
    fence ??= roomNoticeFence(doc, () => (box.isConnected && (adrift || closed) ? box.querySelector('section[role="alertdialog"]') : null));
    fence?.pull();
  }
  let picked = null;
  /**
   * (room-order-checks, D-online-followups-2) The last refusal of this panel's own order, `{en, ja}` words or a code; null once answered ok.
   * (room-queue-sum, D-verify-pr774-1) and the war's turn it was said in (`turn`): a new turn takes it away, as the toast goes
   */
  let refused = null;
  /** The war's turn as this page sees it (the goal record's war.T), or null. */
  const turnNow = g => (int(g?.war?.T, 0, 1e6) ? g.war.T : null);
  const goalNow = () => { try { return readGoal ? presentGoal(readGoal(), myNation) : null; } catch { return null; } };
  /**
   * A refusal's words for the panel: its own `{en, ja}`, else the page's own words for the code — the toast's (fi18n
   * failureText, handed in by the page) — and the bare code only when the page gave none (room-queue-sum, D-verify-pr774-3).
   * (verify-pr776) The room's own answers (NoReply, NotYours, Full, NotStarted) are not in the page's words: the room's copy says them.
   */
  function saidText(x) {
    // (room-polish, D-verify-pr780-2) the late answer of an order that had no answer (NoReply): arrived, or refused (its words)
    if (x.late === 'ok') return L().lateOk;
    if (x.late === 'no') return L().lateNo(saidText({ ...x, late: undefined }));
    if (!x.code) return lang() === 'ja' ? x.ja : x.en;
    if (Object.hasOwn(L().said, x.code)) return L().said[x.code];
    try { const s = typeof failText === 'function' ? failText({ code: x.code }) : null; if (typeof s === 'string' && s) return s; } catch { /* the code */ }
    return x.code;
  }
  /**
   * (room-inflight, D-verify-pr776-2) This person's queued orders the turn step refused — the step runs the same on every
   * browser, so this page knows them itself —: each is said once, under "Your orders" and in a toast, in the solo words.
   * `told`: the queue place of the last one said. Not while this page replays the match (a reload's catch-up); at the
   * first look after it, only a refusal of the turn just stepped (or the one before) is news — the older ones were said
   * before the reload. From then on every new one is said, however many turns this page's clock passed at once (a tab
   * that lagged, a phone that slept).
   */
  let told = -1, lookedOnce = false;
  function tellStepRefusals(live) {
    if (myNation === null || catching || waiting.length) return;
    let list;
    try { list = live.orderRefusals?.(myNation) ?? []; } catch (e) { problems.push(`refusals: ${e?.message ?? e}`); return; }
    const T = turnNow(goalNow()), first = !lookedOnce;
    lookedOnce = true;
    for (const x of list) {
      if (x.i <= told) continue;
      told = x.i;
      if (first && T !== null && T - x.turn > 1) continue;
      const said = { ...(x.why ? { en: x.why.en, ja: x.why.ja } : { code: x.code }), turn: T };
      refused = said;
      // (the page's notice, in every language: `toast(id, words)` calls `words` once per language)
      try { if (typeof toast === 'function') toast(`room-step:${room}:${x.i}`, () => L().stepNo(saidText(said))); } catch (e) { problems.push(`toast: ${e?.message ?? e}`); }
    }
    paintOrders();
  }
  /** The panel's order: asked, and a refusal said under the buttons in the solo words (an accepted order says nothing new). */
  async function panelAsk(cmd) {
    const r = await ask(cmd);
    refused = r && !r.ok ? { ...(r.why && typeof r.why === 'object' ? { en: String(r.why.en ?? ''), ja: String(r.why.ja ?? r.why.en ?? '') } : { code: String(r.code ?? '') }), turn: turnNow(goalNow()) } : null;
    paintOrders();
    return r;
  }
  function paintOrders() {
    const hold = box.querySelector('[data-online="orders"]');
    if (!hold || myNation === null) return;
    const t = L();
    const g = goalNow();
    if (refused && refused.turn !== turnNow(g)) refused = null;
    const offers = (g?.pact?.offers ?? []).filter(o => o.to === myNation && int(o.id, 0, 1e9) && int(o.from, 0, 5));
    const key = JSON.stringify([picked, offers.map(o => o.id), lang(), refused]);
    if (hold.dataset.key === key) return;
    hold.dataset.key = key;
    // (the opposite nation's castle is out of a march's reach on this map — a march there is refused — so it is not offered)
    const castle = picked === null || picked === (myNation + 3) % 6 ? null : (g?.castles ?? []).find(c => c.nation === picked);
    hold.innerHTML = `<p class="on-h"></p><div class="on-nations">${[0, 1, 2, 3, 4, 5].filter(n => n !== myNation).map(n => `<button type="button" data-online-to="${n}" aria-pressed="${picked === n}">${esc(nm(n))}</button>`).join('')}</div>`
      + (picked === null ? '' : `<div class="on-act"><button type="button" data-online-do="ally" data-share="20">${esc(t.ally)} · ${esc(t.loose)}</button><button type="button" data-online-do="ally" data-share="35">${esc(t.ally)} · ${esc(t.steady)}</button><button type="button" data-online-do="ally" data-share="50">${esc(t.ally)} · ${esc(t.close)}</button><button type="button" data-online-do="truce">${esc(t.truce)}</button><button type="button" data-online-do="betray">${esc(t.betray)}</button>${castle ? `<button type="button" data-online-march="${int(castle.p, -999, 999) ? castle.p : 0},${int(castle.q, -999, 999) ? castle.q : 0},${int(castle.tile, 0, 255) ? castle.tile : 0}">${esc(t.march)}</button>` : ''}</div>`)
      + offers.map(o => `<p class="on-offer">${esc(t.offer(nm(o.from)))} <button type="button" data-online-answer="accept" data-offer="${o.id}">${esc(t.accept)}</button> <button type="button" data-online-answer="decline" data-offer="${o.id}">${esc(t.decline)}</button></p>`).join('')
      + (refused ? '<p class="on-said" role="status" data-online="said"></p>' : '');
    hold.querySelector('.on-h').textContent = t.orders;
    if (refused) hold.querySelector('[data-online="said"]').textContent = saidText(refused);
  }

  box.addEventListener('click', async ev => {
    const el = ev.target.closest?.('button');
    if (!el || !box.contains(el)) return;
    if (el.dataset.onlinePref !== undefined && phase !== 'play') { pref = Number(el.dataset.onlinePref); peers.get(peer).pref = pref; paint(); hello(); return; }
    if (el.dataset.online === 'alone') { alone(); return; }
    if (el.dataset.online === 'start' && hostId === peer && !started) { startsAt = Date.now(); tick().catch(() => {}); return; }
    if (el.dataset.online === 'copy') {
      const link = new URL(withParams({ net: null, wait: null }), globalThis.location.origin).href;
      try { await navigator.clipboard.writeText(link); el.textContent = L().copied; } catch { el.textContent = link; }
      return;
    }
    if (el.dataset.onlineTo !== undefined) { const n = Number(el.dataset.onlineTo); picked = picked === n ? null : n; refused = null; paintOrders(); return; }
    if (el.dataset.onlineDo !== undefined && picked !== null) {
      const d = el.dataset.onlineDo, to = picked;
      const cmd = d === 'ally' ? { do: 'offer', to, kind: 'ally', share_pct: Number(el.dataset.share) } : d === 'truce' ? { do: 'offer', to, kind: 'truce' } : { do: 'betray', to };
      picked = null; refused = null; paintOrders();
      await panelAsk({ op: 'for', nation: myNation, ...cmd });
      return;
    }
    if (el.dataset.onlineMarch !== undefined) {
      const [p, q, tile] = el.dataset.onlineMarch.split(',').map(Number);
      picked = null; refused = null; paintOrders();
      await panelAsk({ op: 'for', nation: myNation, do: 'march', p, q, tile });
      return;
    }
    if (el.dataset.onlineAnswer !== undefined) await panelAsk({ op: 'for', nation: myNation, do: el.dataset.onlineAnswer === 'accept' ? 'accept' : 'decline', offer: Number(el.dataset.offer) });
  });
  function alone() { try { session()?.removeItem(GO_KEY(room)); } catch { /* fine */ } globalThis.location.assign(withParams({ room: null, wait: null, net: null })); }

  // ---------------------------------------------------------------- orders
  let rid = 0;
  /**
   * (room-order-checks, owner Q-OF-2 a) A person's own order (`live` / `for`) checked on THIS browser's copy of the world
   * before anything is sent, read-only, as the solo door judges the same click: the solo refusal (its `why` / code), or
   * null. An order that passes goes through the clock as before; the clock's own check (and its nack) stays the authority.
   */
  // (room-inflight, D-verify-pr776-2) with this person's own orders still on their way to the clock (matchsync inflightOrders):
  // the ones the world has not seen yet are judged first, so orders pressed at once are judged as one click after another
  async function precheck(cmd) {
    try { return precheckOrder(await demo.world(), cmd, inflight); } catch (e) { problems.push(`precheck: ${e?.message ?? e}`); return null; }
  }
  const inflight = inflightOrders();
  /** A refusal with its words where this world has them (OrderCap's, Q-OF-1 a); anything else as it is. */
  async function explain(r) {
    if (!r || r.ok) return r;
    try { return (await demo.world()).explainRefusal?.(r) ?? r; } catch { return r; }
  }
  /** This person's order: the creator puts it in the list; a guest asks the creator and waits for it to come back. */
  async function ask(cmd) {
    if (!started || closed || over) return { ok: false, code: 'NotStarted' };
    return explain(await askOrder(cmd, { world: () => demo.world(), inflight, send, onError: e => problems.push(`precheck: ${e?.message ?? e}`) }));
  }
  /**
   * (room-polish, D-verify-pr780-2) A late answer — the clock's commit applied here, or its nack — to an ask that had no
   * answer within the 6-second wait (NoReply; matchsync roomAsks keeps those): said then, under "Your orders" and as a
   * notice, so an order is never doubled or lost without a word.
   */
  function tellLate(id, r) {
    const said = { late: r?.ok ? 'ok' : 'no', ...(r?.ok ? {} : r?.why && typeof r.why === 'object' ? { en: String(r.why.en ?? ''), ja: String(r.why.ja ?? r.why.en ?? '') } : { code: String(r?.code ?? '') }), turn: turnNow(goalNow()) };
    refused = said;
    try { if (typeof toast === 'function') toast(`room-late:${room}:${id}`, () => saidText(said)); } catch (e) { problems.push(`toast: ${e?.message ?? e}`); }
    paintOrders();
  }
  const asks = roomAsks({ wait: 6_000, onLate: (id, r) => { Promise.resolve(r?.ok ? r : explain(r)).then(x => tellLate(id, x), () => tellLate(id, r)); } });
  /** `answered`: called the moment the answer is on this world (see inflight). */
  function send(cmd, answered = () => {}) {
    if (hostId === peer) {
      const c = orderAllowed(cmd, { peer, nationOf, humans, heldBy });
      return c ? commit(c, peer, null, answered) : Promise.resolve({ ok: false, code: 'NotYours' });
    }
    const id = `${peer}:${++rid}`;
    const answer = asks.open(id, answered);
    // (room-polish, D-verify-pr780-4) an intent goes to the room's clock only — the other guests never read it. `hostId`
    // is read at each send, so after a hand-over the next order goes to the new clock.
    net.send({ t: 'intent', peer, rid: id, cmd }, { to: [hostId] });
    return answer;
  }
  let gate = Promise.resolve();
  /** (the creator) Put order `c` in the list: applied here at this clock reading, then sent with it. One at a time. */
  // (room-inflight, D-verify-pr776-2; owner Q-OM-6 a: the clock decides) a person's own order is judged by the same read-only
  // check before it is listed (matchsync clockCheck): one the turn step would refuse for its budget is not listed, and the
  // asker hears the solo refusal at once (the nack's code), not silence at the step. `answered`: see matchsync inflightOrders.
  function commit(c, by, askId = null, answered = () => {}) {
    const run = gate.then(async () => {
      if (commits.length >= MAX_COMMITS) return { ok: false, code: 'Full' };
      const live = await demo.world(), w = O.hold();
      let r;
      // (room-polish, verify-pr780 N-1) `answered` the moment the world queued it (matchsync clockApply)
      try {
        r = await clockApply(live, c, answered);
      } finally { O.thaw(); answered(); }
      // a refused order changed nothing (personaworld queue / hold / release refuse before they write): it is not listed,
      // so a peer that sends refused orders cannot fill the list
      if (!r?.ok) return r ?? { ok: false, code: 'BadData' };
      if (c.op === 'hold') heldBy.set(c.nation, by);
      seq += 1; applied = seq;
      const msg = { t: 'commit', peer, seq, w, cmd: c, by, ...(askId ? { rid: askId } : {}) };
      commits.push(msg);
      net.send(msg, { to: seatedIds() });
      return r;
    });
    gate = run.then(() => {}, () => {});
    return run;
  }
  /** (a guest) Apply the waiting orders in order, then let the clock go as far as the creator said. */
  let draining = false;
  async function drain() {
    if (!started || draining || adrift) return;
    draining = true;
    try {
      const live = await demo.world();
      waiting.sort((a, b) => a.seq - b.seq);
      while (waiting.length && waiting[0].seq <= applied) waiting.shift();
      while (waiting.length && waiting[0].seq === applied + 1) {
        const m = waiting.shift();
        O.pin(m.w);
        let r;
        // (room-polish, verify-pr780 N-1) this page's own order leaves its in-flight list the moment it is queued here
        const rid = typeof m.rid === 'string' ? m.rid : null;
        try { r = await applyOrder(live, m.cmd, { onQueued: rid ? () => asks.queued(rid) : null }); } catch (e) { r = { ok: false, code: 'Threw' }; problems.push(`apply ${m.seq}: ${e?.message ?? e}`); }
        if (m.cmd.op === 'hold' && r?.ok) heldBy.set(m.cmd.nation, m.by);
        if (m.cmd.op === 'release' && m.cmd.nation === myNation) { closed = true; paint(); }
        applied = m.seq; seq = Math.max(seq, m.seq);
        // (the asker's answer; after its NoReply, the late answer said then — matchsync roomAsks)
        if (rid) asks.answer(rid, r);
      }
      if (pendingWall && pendingWall.seq <= applied) {
        const wl = pendingWall;
        pendingWall = null;
        O.pin(wl.w);
        live.clock();
        if (typeof wl.h === 'string') {
          const mine = worldDigest(readGoal?.() ?? live.goal(), live.testPlay.seats?.() ?? null);
          const step = stepCheck(desync, mine === wl.h && !offStepTest(), { rejoined: rejoined() });
          desync = step.desync;
          if (step.act === 'rejoin') rejoin();
          else if (step.act === 'outofstep') { outOfStep(); return; }
        }
      }
    } catch (e) { problems.push(`drain: ${e?.message ?? e}`); } finally { draining = false; }
    if (waiting.length && waiting[0].seq === applied + 1) drain();
  }
  /**
   * A browser that stepped differently three times running asks the room for the whole match again (once a page).
   * (verify-pr787, D-room-notice-a11y-3) A tab that cannot write the mark (sessionStorage.setItem throws: full, or a
   * private mode) cannot remember its one reload, so it does not reload: it stops at once, as a tab that cannot read
   * session data does (rejoined() → the notice) — before, it stayed in the room out of step and said nothing.
   */
  const REJOIN_KEY = `wylls-online-rejoin-${room}`;
  function rejoin() {
    const s = session();
    try { if (s?.getItem(REJOIN_KEY)) return; s?.setItem(REJOIN_KEY, '1'); } catch { outOfStep(); return; }
    globalThis.location.reload();
  }
  /** This tab already made its one reload for this room (or cannot remember one: then it never reloads in a loop). */
  function rejoined() {
    try { const s = session(); return !s || !!s.getItem(REJOIN_KEY); } catch { return true; }
  }
  /**
   * (room-outofstep, owner Q-RGD-1 a; D-room-guest-drop-3) Out of step again after the one reload: this page stops applying
   * the room's orders and leaves the room — no more hellos, its links closed — so the clock gives its seat to the built-in
   * ruler, exactly as when a person leaves (GONE_MS). The person is told so, with Play alone. The clock and the list are
   * the room's as before; nothing is sent.
   */
  function outOfStep() {
    if (adrift) return;
    adrift = true; closed = true;
    waiting.length = 0; pendingWall = null;
    try { clearInterval(timer); } catch { /* not started */ }
    net.close(); ads?.close();
    paint();
  }
  /** (test hook, room-outofstep) a test forces this page out of step: `globalThis.__wyllsMatchTest = { offStep: true }`. */
  function offStepTest() { try { return globalThis.__wyllsMatchTest?.offStep === true; } catch { return false; } }

  // ---------------------------------------------------------------- the match starts
  async function go(m) {
    if (started || closed) return;
    if (Number(m.seed) !== Number(seedNow())) { globalThis.location.replace(withParams({ seed: m.seed })); return; }
    const mine = m.seats.find(s => s.id === peer);
    if (!mine) { closed = true; paint(); return; }
    started = true; phase = 'play';
    seats = m.seats; humans = m.humans; myNation = mine.nation; startW = m.w;
    globalThis.__wyllsOnlineSeat = myNation;
    // (a reload of this tab from now on rejoins as a guest — never opens a new lobby under the same code)
    try { session()?.setItem(GO_KEY(room), 'played'); } catch { /* a reload asks at the gate */ }
    O.pin(startW);
    const live = await demo.world();
    const key = await pageKey();
    const r = await beginMatch(live, { view: myNation, humans, session: key?.publicKeyBytes ?? null });
    if (!r?.ok) { closed = true; paint(); return; }
    readGoal = live.goal.bind(live);
    live.goal = () => presentGoal(readGoal(), myNation);
    O.gate(postGate);
    paint();
    lookAtOwnVillage(live);
    setTimeout(() => lookAtOwnVillage(live), 900);
    if (hostId === peer) { O.unpin(); lastHost = Date.now(); }
    await drain();
  }
  /** The page's in-game key for this room (see the imports): derived, kept, and set as FS.session; null if no wallet yet. */
  async function pageKey() {
    try {
      let w = walletMod.connected();
      for (let k = 0; k < 40 && !w; k++) { await new Promise(res => setTimeout(res, 250)); w = walletMod.connected(); }
      const pin = chainio.pinned();
      if (!w || !pin) { problems.push('key: no wallet or world yet'); return null; }
      const s = await fsession.derive({ wallet: w, cluster: pin.cluster, programId: pin.programId, seasonId: pin.seasonId });
      fsession.remember(s);
      FS.session = s;
      return s;
    } catch (e) { problems.push(`key: ${e?.code ?? e?.message ?? e}`); return null; }
  }
  function lookAtOwnVillage(live) {
    const me = live.summary?.().me, v = me?.village;
    if (!Array.isArray(v)) return;
    try { globalThis.dispatchEvent(new CustomEvent('wylls:fly-to', { detail: { p: v[0], q: v[1], ...(Number.isInteger(me.tile) ? { tile: me.tile } : {}) } })); } catch { /* the map is not up */ }
  }

  /** The page's own POSTs during the match (boot.mjs gate): translated into this person's orders, or refused. */
  async function postGate(path, text) {
    const J = O.json;
    let body = {};
    try { body = JSON.parse(text ?? '{}') ?? {}; } catch { body = {}; }
    if (!started || closed || over) return J(409, { ok: false, code: 'NotStarted' });
    const live = await demo.world();
    if (/\/gw\/f\/sample\/pact$/.test(path)) {
      const cmd = asOrder(body, myNation);
      if (!cmd) return J(200, { ok: false, code: 'OnlineOnly', why: { en: onlineCopy('en').onlineOnly, ja: onlineCopy('ja').onlineOnly } });
      const r = await ask(cmd);
      return J(200, { ...(r ?? { ok: false, code: 'NoReply' }), turn: readGoal?.()?.turn ?? null });
    }
    if (/\/gw\/f\/sample\/plot$/.test(path)) {
      const preview = live.testPlay.previewPlot?.(myNation, body) ?? { ok: false, code: 'BadData' };
      const cmd = cleanOrder({ op: 'live', nation: myNation, do: 'plot', item: body.item, ...(body.best === true || body.p === undefined ? { best: true } : { p: body.p, q: body.q, tile: body.tile }) });
      if (!preview.ok || !cmd) return J(200, preview.ok ? { ok: false, code: 'BadData' } : preview);
      const r = await ask(cmd);
      return J(200, r?.ok ? preview : (r ?? { ok: false, code: 'NoReply' }));
    }
    if (/\/gw\/f\/relay$/.test(path)) {
      const peek = live.testPlay.peekOrder?.(body);
      const cmd = peek ? cleanOrder({ op: 'live', nation: myNation, ...peek }) : null;
      if (!cmd) return J(200, { ok: false, code: 'OnlineOnly', error: onlineCopy('en').onlineOnly });
      // (room-order-checks) the solo checks first, on this browser's world: a refused order is answered now, nothing signed or sent
      const no = await precheck(cmd);
      if (no) return J(200, no);
      // (B-1) the page checks that the relay's signature is the fee payer's over ITS message: the world gives it (relayAck),
      // after the order is in the shared list; the order itself runs at the next turn step on every browser
      const ack = await live.testPlay.relayAck?.(body);
      if (!ack?.ok) return J(200, { ok: false, code: ack?.code ?? 'RelayRejected' });
      const r = await ask(cmd);
      return r?.ok ? J(200, { ok: true, signature: ack.signature, queued: true }) : J(200, { ok: false, code: r?.code ?? 'NoReply', ...(Number.isSafeInteger(r?.cap) ? { cap: r.cap } : {}) });
    }
    return J(200, { ok: false, code: 'OnlineOnly', error: onlineCopy('en').onlineOnly });
  }

  // ---------------------------------------------------------------- messages
  const fromHost = from => hostId !== null && (from === `bc:${hostId}` || from === hostId);
  const validSeats = list => Array.isArray(list) && list.length >= 1 && list.length <= SEATS && list.every(s => s && validPeer(s.id) && int(s.nation, 0, 5))
    && new Set(list.map(s => s.id)).size === list.length && new Set(list.map(s => s.nation)).size === list.length;
  const validCommit = c => c && c.t === 'commit' && int(c.seq, 1, MAX_COMMITS) && fin(c.w) && validPeer(c.by) && cleanOrder(c.cmd) !== null;
  async function onMsg(m, from) {
    if (adrift) return;
    const sender = typeof m.peer === 'string' && validPeer(m.peer) ? m.peer : null;
    if (m.t === 'hello' && sender) {
      if (from !== sender && from !== `bc:${sender}`) return;
      const p = peers.get(sender) ?? { at: fin(m.at) ? m.at : Date.now() };
      peers.set(sender, { ...p, pref: int(m.pref, 0, 5) ? m.pref : null, seen: Date.now() });
      if ((m.creator === true || m.clock === true) && hostId === null && !started) hostId = sender;
      // (a hello does not keep the clock alive: a creator that reloaded says hello under the same id but keeps no clock)
      // a seated person back after a reload, or a late peer: the creator sends the whole match so far
      if (m.left !== undefined && sender === hostId && fin(m.left)) startsAt = Date.now() + m.left;
      // (a released person who comes back gets it too: their page replays the match, sees its seat released, and says so)
      if (started && hostId === peer && sender !== peer && m.on !== true) sendState(sender);
      if (!started) paint();
      return;
    }
    // (start / state only from the peer this page already knows as the room's creator — its hello said so first)
    if (m.t === 'start' && !started && sender && sender === hostId && fromHostOrBinding(from, sender)) {
      if (!validSeats(m.seats) || !Array.isArray(m.humans) || !int(m.seed, 0, 2 ** 31) || !fin(m.w)) return;
      hostId = sender; lastHost = Date.now();
      await go({ seats: m.seats, humans: m.seats.map(s => s.nation), seed: m.seed, w: m.w });
      return;
    }
    if (m.t === 'state' && sender && sender === hostId && hostId !== peer && fromHostOrBinding(from, sender) && (!started || catching)) {
      if (!validSeats(m.seats) || !int(m.seed, 0, 2 ** 31) || !fin(m.w0) || !fin(m.w) || !Array.isArray(m.commits) || m.commits.length > PART || !int(m.part, 0, 99) || !int(m.parts, 1, 100)) return;
      if (!m.seats.some(s => s.id === peer)) { if (!started) { closed = true; paint(); } return; }
      lastHost = Date.now();
      for (const c of m.commits) if (validCommit(c) && c.seq > applied && !waiting.some(x => x.seq === c.seq)) { waiting.push({ seq: c.seq, w: c.w, cmd: cleanOrder(c.cmd), by: c.by }); commits.push(c); }
      if (int(m.seq, 0, MAX_COMMITS) && (!pendingWall || m.w >= pendingWall.w)) pendingWall = { w: m.w, seq: m.seq };
      catching = m.part + 1 < m.parts;
      if (!started) await go({ seats: m.seats, humans: m.seats.map(s => s.nation), seed: m.seed, w: m.w0 }); else await drain();
      return;
    }
    if (m.t === 'intent' && started && hostId === peer && sender && (from === sender || from === `bc:${sender}`)) {
      const c = orderAllowed(m.cmd, { peer: sender, nationOf, humans, heldBy });
      const id = typeof m.rid === 'string' && m.rid.length <= 40 ? m.rid : null;
      if (!c || gone.has(sender)) { if (id) net.send({ t: 'nack', peer, rid: id, to: sender }, { to: [sender] }); return; }
      // (online-followups, D-verify-online-match-15) an order the world refused is not listed — the guest that asked hears
      // the refusal itself (code, and a held seat's next march turn) at once, not NoReply after the 6-second wait
      let r;
      try { r = await commit(c, sender, id); } catch { r = { ok: false, code: 'BadData' }; }
      if (!r?.ok && id) net.send({ t: 'nack', peer, rid: id, to: sender, ...refusalOf(r) }, { to: [sender] });
      return;
    }
    if (m.t === 'closed' && m.to === peer && sender && sender === hostId && fromHostOrBinding(from, sender) && !started) { closed = true; paint(); return; }
    // (room-polish, D-verify-pr780-2) a nack after the 6-second wait is told then, not dropped (matchsync roomAsks onLate)
    if (m.t === 'nack' && typeof m.rid === 'string' && m.to === peer && asks.mine(m.rid) && sender === hostId) { asks.answer(m.rid, m.code === undefined ? { ok: false, code: 'NotYours' } : refusalOf(m)); return; }
    if (m.t === 'commit' && sender === hostId && hostId !== peer && fromHostOrBinding(from, sender) && validCommit(m)) {
      if (m.seq <= applied || waiting.some(x => x.seq === m.seq) || waiting.length > MAX_COMMITS) return;
      const c = { seq: m.seq, w: m.w, cmd: cleanOrder(m.cmd), by: m.by, ...(typeof m.rid === 'string' ? { rid: m.rid } : {}) };
      waiting.push(c); commits.push(m); lastHost = Date.now();
      await drain();
      return;
    }
    if (m.t === 'wall' && started && sender === hostId && hostId !== peer && fromHostOrBinding(from, sender) && fin(m.w) && int(m.seq, 0, MAX_COMMITS)) {
      lastHost = Date.now();
      if (!pendingWall || m.w >= pendingWall.w) pendingWall = { w: m.w, seq: m.seq, ...(typeof m.h === 'string' && m.h.length <= 16 ? { h: m.h } : {}) };
      await drain();
    }
  }
  /** A room-creator message must come from that peer: its own channel (WebRTC) or this computer's channel. */
  function fromHostOrBinding(from, sender) { return from === sender || from === `bc:${sender}`; }

  /** (the creator) The whole match so far for a page that reloads or comes late: the seats and every order, in parts. */
  //  (B-2: only to a SEATED person, and only to that person's link; anyone else hears "closed" — not the seats or orders)
  function sendState(to) {
    if (!seats.some(s => s.id === to)) { net.send({ t: 'closed', peer, to }, { to: [to] }); return; }
    const w = O.wall(), parts = Math.max(1, Math.ceil(commits.length / PART));
    for (let i = 0; i < parts; i++) net.send({ t: 'state', peer, seats, seed: seedNow(), w0: startW, w, seq, part: i, parts, commits: commits.slice(i * PART, (i + 1) * PART) }, { to: [to] });
  }
  /** After the start the clock's list and readings go to the seated people's links only (and this computer's tabs). */
  function seatedIds() { return seats.map(s => s.id); }
  function alive() { const t = Date.now(); return [...peers.entries()].filter(([id, p]) => id === peer || t - p.seen < 6_000).map(([id, p]) => ({ id, pref: p.pref, at: p.at })); }
  function hello() { net.send({ t: 'hello', peer, at: arrived, pref, ...(host && !started ? { creator: true } : {}), ...(started && hostId === peer ? { clock: true } : {}), ...(started ? { on: true } : {}), ...(!started && hostId === peer ? { left: Math.max(0, startsAt - Date.now()) } : {}) }); }

  let ticks = 0;
  async function tick() {
    if (adrift) return;
    ticks++;
    const me = peers.get(peer); me.seen = Date.now(); me.pref = pref;
    if (!over && (!started || ticks % 2 === 0)) hello();
    if (closed) return;
    if (!started) {
      if (hostId === peer) {
        const list = alive();
        if (ads && ticks % 4 === 0) ads.send({ t: 'ad', peer, code: room, seed: seedNow(), seated: list.length });
        if (Date.now() >= startsAt || list.length >= SEATS) {
          const seatList = assignSeats(list);
          net.send({ t: 'start', peer, seats: seatList, humans: seatList.map(s => s.nation), seed: seedNow(), w: START_W });
          ads?.close();
          await go({ seats: seatList, humans: seatList.map(s => s.nation), seed: seedNow(), w: START_W });
          return;
        }
      } else if (hostId === null && Date.now() - arrived > waitMs + 15_000) { closed = true; paint(); return; }
      paint();
      return;
    }
    const live = await demo.world();
    if (adrift) return;
    // (after the result: the clock still sends its last readings so every page reaches the end; nobody is released and the
    //  clock is not handed on; the links close after a minute)
    if (!over && readGoal?.()?.result) { over = true; setTimeout(() => { clearInterval(timer); net.close(); }, 60_000); }
    if (hostId === peer) {
      const w = O.wall();
      net.send({ t: 'wall', peer, w, seq, h: worldDigest(readGoal?.() ?? live.goal(), live.testPlay.seats?.() ?? null) }, { to: seatedIds() });
      // a seated peer unseen GONE_MS: its nation (and a seat it brought a ruler into) goes back to the built-in rulers
      for (const s of over ? [] : seats) {
        if (s.id === peer || gone.has(s.id)) continue;
        const p = peers.get(s.id);
        if (p && Date.now() - p.seen < GONE_MS) continue;
        if (!p && Date.now() - lastStart() < GONE_MS) continue;
        gone.add(s.id);
        await commit({ op: 'release', nation: s.nation }, peer);
        for (const [n, by] of heldBy) if (by === s.id) { heldBy.delete(n); await commit({ op: 'release', nation: n }, peer); }
      }
    } else if (!over && Date.now() - lastHost > CLOCK_GONE_MS) {
      // the room's clock is gone: the next seated person (the lowest id still here) keeps it from where it stands
      const next = seats.map(s => s.id).filter(id => id !== hostId && (id === peer || Date.now() - (peers.get(id)?.seen ?? 0) < 6_000)).sort()[0];
      if (next === peer) {
        const old = hostId;
        hostId = peer; gone.add(old);
        await drain();
        O.unpin();
        // (the old clock's own seat is released only if that person is gone too — a creator who reloaded is back as a guest)
        const n = nationOf(old), was = peers.get(old);
        if (n !== null && !(was && Date.now() - was.seen < GONE_MS)) await commit({ op: 'release', nation: n }, peer);
        else gone.delete(old);
      } else if (next) { hostId = next; lastHost = Date.now(); }
    }
    if (phase === 'play') { tellStepRefusals(live); paintOrders(); }
  }
  let startedAt = null;
  const lastStart = () => startedAt ?? Date.now();
  paint();
  const timer = setInterval(() => { if (started && startedAt === null) startedAt = Date.now(); tick().catch(() => {}); }, 500);
  tick().catch(() => {});

  // (tests and the curious: this page's seat, phase and the shared facts — nothing that names a person)
  globalThis.__wyllsMatch = Object.freeze({
    seat: () => myNation, phase: () => (adrift ? 'outofstep' : closed ? 'closed' : phase), clock: () => started && hostId === peer, code: () => room, desync: () => desync, net: () => net.stats(), problems: () => problems.slice(-20),
    debug: () => ({ applied, seq, waiting: waiting.length, next: waiting[0]?.seq ?? null, pendingWall: pendingWall ? { w: pendingWall.w, seq: pendingWall.seq } : null, draining, catching, hostId, me: peer, lastHostAgo: Date.now() - lastHost, gone: [...gone], net: net.stats() }),
    act: cmd => ask(cleanOrder({ ...cmd, nation: myNation, op: cmd.op ?? (['build', 'train', 'harvest', 'muster', 'plot'].includes(cmd.do) ? 'live' : 'for') }) ?? {}),
    snapshot: async () => {
      const live = await demo.world(), g = readGoal ? readGoal() : live.goal();
      return { ...snapshot(g), rulers: g?.result ? (g.pact?.rulers ?? null) : null, me: myNation, seats: live.testPlay.seats?.() ?? null, applied, wall: O.wall() };
    },
  });
  return { box, stop: () => { clearInterval(timer); net.close(); ads?.close(); } };
}

function style() {
  return `<style>
#wylls-online.lobby{position:fixed;inset:0;z-index:2147483001;background:#122622;color:#f3ead2;display:flex;align-items:center;justify-content:center;font:16px/1.4 var(--ui,system-ui,sans-serif)}
#wylls-online.lobby section{width:min(520px,92vw);display:flex;flex-direction:column;gap:8px}
#wylls-online.lobby h2{font-size:22px;margin:0;color:#f3ead2}
#wylls-online.lobby p{margin:0}
#wylls-online.lobby button{background:#1d3a34;color:#f3ead2;border:1px solid #c9a24a;border-radius:8px;padding:7px 11px;font:600 14px/1.2 var(--ui,system-ui,sans-serif);cursor:pointer}
#wylls-online.lobby button[aria-pressed="true"]{outline:2px solid #f3ead2;background:#2b5248}
#wylls-online .on-nations{display:flex;flex-wrap:wrap;gap:6px}
#wylls-online .on-hint{opacity:.85;font-size:14px}
#wylls-online .on-said{color:#f6c66a}
#wylls-online .on-row{display:flex;gap:8px;flex-wrap:wrap}
#wylls-online .on-code b{letter-spacing:.12em;font-size:20px}
#wylls-online.play{position:fixed;right:12px;top:170px;z-index:26;width:min(300px,92vw);background:rgba(18,38,34,.95);color:#f3ead2;border:1px solid #c9a24a;border-radius:10px;padding:6px 8px;font:13px/1.35 var(--ui,system-ui,sans-serif)}
#wylls-online.play summary{cursor:pointer;font-weight:700}
#wylls-online.play p{margin:4px 0}
#wylls-online.play button{background:#1d3a34;color:#f3ead2;border:1px solid #c9a24a;border-radius:6px;padding:4px 7px;font:600 12px/1.2 var(--ui,system-ui,sans-serif);cursor:pointer}
#wylls-online.play button[aria-pressed="true"]{outline:2px solid #f3ead2}
#wylls-online.play .on-act{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}
@media (max-width:759px){#wylls-online.play{top:252px;right:6px;width:min(250px,60vw)}}
body[data-online-play] .nations{display:none!important}
</style>`;
}
