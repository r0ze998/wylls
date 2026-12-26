// (seat-carve, carved from #745 by the Cursor agent) The open demo tab's side of "bring a ruler" (docs/wylls-mcp/TAB.md). A button, shown once a nation is chosen.
// Pressing it talks to a bridge on this computer (127.0.0.1). The bridge is how an outside ruler plays ONE other
// nation. The button never says which nation, and this file never writes that number into the page.
//
// The button opens the bridge's own small page (http://127.0.0.1:<port>/pair) and that page carries the messages, on
// this computer's demo and on the public https site alike (seat-carve: #745's direct path could not pass the demo's
// no-network fetch shim). Nothing is sent until the button is pressed, so a match with no
// bridge is unchanged and makes no request.
//
// Orders go through the page's own POST /gw/f/sample/pact, the same door the player's diplomacy uses, so a reload
// replays them with the rest of the save.
import { seatView, seatResult } from './seatview.mjs';

const PORT = 17331;
const TEXT = {
  en: { open: 'Open a seat', waiting: 'Looking for the bridge…', on: 'A seat is open', off: 'No bridge on this computer', hint: 'Who takes it stays hidden until the end.' },
  ja: { open: '席を開く', waiting: '中継を探しています…', on: '席が開いています', off: 'このパソコンで中継が動いていません', hint: '誰が座るかは、最後まで分かりません。' },
};
const T = l => TEXT[l === 'en' ? 'en' : 'ja'];

/**
 * The bridge port: `?bridge=<port>`, or 0 to show no button. Default 17331. Filming mode (?film=1, pothud.mjs filmOn: the
 * same address check, not imported so the pot's module stays out of this chunk) shows no button either.
 */
export function bridgePort(search = '') {
  const q = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  if (q.get('film') === '1') return 0;
  if (!q.has('bridge')) return PORT;
  const n = Number(q.get('bridge'));
  return Number.isInteger(n) && n >= 0 && n <= 65535 ? n : PORT;
}


/** The seat's facts for a claimed seat (seatfacts.mjs, a chunk of its own, with the page's own rules kernel). */
async function loadFacts({ live, seat, marches }) {
  const [F, W] = await Promise.all([import('./seatfacts.mjs'), import('../../../permutation-server/web/frontier/wasm.mjs')]);
  return F.createSeatFacts({ live, K: await W.kernel(), seat, marches });
}

/**
 * Start the button. `world`: () => the live world (the demo's __wyllsDemo.world). `lang`: () => 'en' | 'ja'.
 * `fetch` and `open` are the page's (tests pass their own). `load`: the facts' loader (tests pass the world's kernel).
 */
export function startSeatBridge(doc = globalThis.document, { world = () => globalThis.__wyllsDemo?.world?.(), lang = () => 'en', search = globalThis.location?.search ?? '', load = loadFacts } = {}) {
  const port = bridgePort(search);
  if (!doc || !port) return null;
  const origin = `http://127.0.0.1:${port}`;
  let seat = null, player = null, stop = false, pop = null;
  const box = doc.createElement('div');
  box.id = 'wylls-seat';
  // (seat-carve) #745 put the button at the lower left, where the village's order bar (#hand) covers it (measured at
  // 1280×800: no click reaches it). It is a pill in the row of the "Relations" pill instead (relhud.mjs #demo-rel-btn,
  // same look), placed just right of it and hidden whenever that pill is hidden; the hint is its tooltip. Not on a
  // narrow screen (< 700 px): an outside ruler needs a program running on a computer, not a phone.
  box.innerHTML = `<style>
#wylls-seat{position:fixed;left:-999px;top:150px;z-index:4;visibility:hidden}
#wylls-seat.placed{visibility:visible}
#wylls-seat button{white-space:nowrap;touch-action:manipulation;background:rgba(15,32,29,.94);color:#f4efe0;border:1px solid #c9a24a;border-radius:18px;padding:6px 12px;min-height:32px;font:600 var(--t2,13px)/1.2 var(--ui,system-ui,sans-serif);cursor:pointer;box-shadow:0 3px 10px rgba(0,0,0,.35)}
#wylls-seat button[disabled]{cursor:default;opacity:.85}
#wylls-seat button:focus-visible{outline:3px solid #f0d48a;outline-offset:2px;box-shadow:0 0 0 7px rgba(8,18,16,.8)}
</style><button type="button" data-seat="open"></button>`;
  const btn = box.querySelector('button');
  const paint = (which) => { const t = T(lang()); btn.textContent = t[which]; btn.title = t.hint; btn.setAttribute('aria-label', `${t[which]}. ${t.hint}`); btn.disabled = which === 'on' || which === 'waiting'; };
  paint('open');
  box.hidden = true;
  doc.body.appendChild(box);
  // (seat-fixes, verify-pr764 follow-up 2) Right of Relations is not always free: at 1280 px "Relations · 1 fighting you"
  // pushed the pill under the turn dial (only its left 26 px took a click). The pill now tries four places around the
  // Relations pill — right, below, above, left — and takes the first one inside the window where only the map lies under
  // it (the test relhud.mjs places its own pill by, travelhud.mjs mapUnder: written out here so this lazy chunk pulls in no
  // eager module). Where it stands now is tried first, so it does not jump while it is still free. None free (the
  // Relations card open over all four): not shown until one is.
  const isMap = e => !!e && (e.id === 'frontier-map' || e.id === 'frontier' || !!e.closest?.('#map-clip,#demo-castles,#demo-camps,#demo-travelers'));
  const free = (l, t, w, h, vw, vh) => {
    if (l < 4 || t < 4 || l + w > vw - 4 || t + h > vh - 4) return false;
    // (verify-pr768: the pill's own edges and corners, not 4 % inside them — at 1440 px with "Relations · 5 fighting you"
    //  the pill's last 2 px lay under the turn dial and the inner points did not see it)
    for (const fx of [0, 0.5, 1]) for (const fy of [0, 0.5, 1]) {
      const under = (doc.elementsFromPoint?.(l + w * fx, t + h * fy) ?? []).find(e => !box.contains(e) && !e.closest?.('#demo-cover'));
      if (!isMap(under)) return false;
    }
    return true;
  };
  const place = () => {
    const rel = doc.getElementById('demo-rel-btn'), view = doc.defaultView;
    const r = rel && !rel.hidden && view?.getComputedStyle(rel).visibility === 'visible' ? rel.getBoundingClientRect() : null;
    const vw = view?.innerWidth ?? 0, vh = view?.innerHeight ?? 0;
    let at = null;
    if (r && r.width > 0 && vw >= 700) {
      const w = Math.ceil(btn.offsetWidth), h = Math.ceil(btn.offsetHeight);
      const now = box.classList.contains('placed') ? { l: parseFloat(box.style.left), t: parseFloat(box.style.top) } : null;
      const slots = [{ l: r.right + 8, t: r.top }, { l: r.left, t: r.bottom + 8 }, { l: r.left, t: r.top - h - 8 }, { l: r.left - w - 8, t: r.top }]
        .map(s => ({ l: Math.round(s.l), t: Math.round(s.t) }));
      // (where it stands now only while that is still one of the four: the Relations pill may have moved)
      const keep = now && slots.some(s => s.l === now.l && s.t === now.t) ? [now] : [];
      at = [...keep, ...slots].find(s => free(s.l, s.t, w, h, vw, vh)) ?? null;
    }
    box.classList.toggle('placed', !!at);
    if (at) { const left = `${at.l}px`, top = `${at.t}px`; if (box.style.left !== left) box.style.left = left; if (box.style.top !== top) box.style.top = top; }
  };
  const arm = async () => {
    const w = await live();
    let g = null;
    try { g = w?.goal?.(); } catch { g = null; }
    if (stop) return;
    if (g?.player === null || g?.player === undefined) { setTimeout(arm, 400); return; }
    box.hidden = false;
    place();
    const tick = () => { if (stop) return; place(); setTimeout(tick, 500); };
    setTimeout(tick, 500);
  };

  const live = async () => { try { return await world(); } catch { return null; } };
  const postPact = async body => {
    const r = await fetch('/gw/f/sample/pact', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return r.json();
  };
  // what the seat can know before it orders; without it (it could not be loaded) the seat plays on with the short state
  // (`marches`: where the seat's armies were sent. The world seals it, so the tab keeps it with the seat for a reload)
  let facts = null, marches = [];
  const factsOf = async w => {
    if (facts?.of === w && facts.seat === seat) return facts.made;
    let made = null;
    try { made = await load({ live: w, seat, marches }); } catch { made = null; }
    if (made) facts = { of: w, seat, made };
    return made;
  };
  const snapshot = async () => {
    const w = await live();
    if (!w || seat === null) return null;
    const F = await factsOf(w);
    let goal = null, summary = null, log = [];
    try { goal = w.goal(); } catch { /* not yet */ }
    try { summary = w.summary(); } catch { /* the viewer's summary */ }
    let pace = null;
    try { log = w.pactLog?.() ?? []; } catch { log = []; }
    try { pace = w.seatPace?.(seat) ?? null; } catch { pace = null; }
    let more = null;
    try { more = F?.facts({ pace }) ?? null; } catch { more = null; }
    return seatView({ goal, summary, seat, log, pace, facts: more });
  };
  const identities = async () => {
    const w = await live();
    let goal = null;
    try { goal = w?.goal(); } catch { goal = null; }
    return seatResult(goal, seat);
  };

  // (seat-fixes, verify-pr764 follow-up 1) This tab holds at most one seat. A reload loses `seat` here, but the world
  // still holds it (the hold is a saved order, replayed). The tab keeps the seat's number in its own sessionStorage (the
  // save in localStorage already carries the same hold order) with the match it belongs to, so after a reload a claim — from
  // the same bridge, or from a new one asking for another nation — gets that seat back, with no second hold order and no
  // second seat. A new match (another start turn or nation) does not match the kept one.
  // (verify-pr768) The start turn and the nation are the same in every new match of the same nation (Start over / Play
  // again reload the page and keep sessionStorage), so they alone took the last match's seat for this one: no hold order
  // was sent, the button said "A seat is open" and the world refused every order (BadData) while the built-in ruler played
  // on. The kept seat counts only when THIS match's world took a hold order (the reload replays it into `orders`).
  const KEEP = 'wylls-seat:v1';
  const kept = (goal, w) => {
    try {
      if (!(w?.orders ?? []).some(o => o?.name === 'Seat:hold' && o.ok)) return null;
      const k = JSON.parse(globalThis.sessionStorage?.getItem(KEEP) ?? 'null');
      return k && Number.isInteger(k.n) && k.posted === goal?.posted && k.player === goal?.player && k.n !== goal?.player ? k : null;
    } catch { return null; }
  };
  const isMarch = a => [a?.turn, a?.dest?.p, a?.dest?.q, a?.dest?.tile].every(Number.isInteger);
  const keep = (n, goal) => { try { globalThis.sessionStorage?.setItem(KEEP, JSON.stringify({ n, posted: goal.posted, player: goal.player, ...(marches.length ? { marches } : {}) })); } catch { /* no storage: a reload claims again */ } };
  async function claim(nation) {
    const w = await live();
    let goal = null;
    try { goal = w?.goal(); } catch { goal = null; }
    player = goal?.player ?? null;
    if (player === null) return { ok: false, code: 'NotStarted' };
    const was = seat === null ? kept(goal, w) : null, again = seat ?? was?.n ?? null;
    if (was) marches = Array.isArray(was.marches) ? was.marches.filter(isMarch) : [];
    if (again !== null) { seat = again; paint('on'); return { ok: true, nation: again, player }; }
    const want = Number.isInteger(nation) && nation >= 0 && nation < 6 && nation !== player ? nation : [0, 1, 2, 3, 4, 5].find(n => n !== player);
    const r = await postPact({ op: 'hold', nation: want });
    if (!r?.ok) return { ok: false, code: r?.code ?? 'BadData' };
    seat = want;
    marches = [];
    keep(want, goal);
    paint('on');
    return { ok: true, nation: want, player };
  }
  async function act(body) {
    if (seat === null) return { ok: false, code: 'NoSeat' };
    // (verify-pr753: the door and the seat come last, so nothing in an order's body can name another door or nation)
    const w = await live(), F = w ? await factsOf(w) : null, order = { ...body };
    // (a march that comes to nothing is not sent: the world would take it, tell nobody, and the seat would wait its turns
    // out. A yes to a joint attack sends an army of the seat's too)
    const sends = order.do === 'march' || order.do === 'accept';
    if (sends && F) {
      let why = null;
      try { why = F.refuse(order); } catch { why = null; }
      if (why) return { ok: false, code: why, queued: false, turn: null };
    }
    // (the world counts a joint attack's arrival in its own turns, the seat in the match's)
    if (order.do === 'joint' && Number.isInteger(order.arriveTurn)) { let posted = null; try { posted = w.goal().posted; } catch { posted = null; } if (Number.isInteger(posted)) order.arrive = posted + order.arriveTurn; }
    delete order.arriveTurn;
    const r = await postPact({ ...order, op: 'seat', nation: seat });
    if (r?.ok && sends) {
      try { const a = F?.took(order); if (a) { marches.push(a); keep(seat, w.goal()); } } catch { /* the order is sent all the same */ }
    }
    // (seat-pace) a march answers the next turn a march is taken (TooEarly / Cooldown refusals carry it too)
    return { ok: !!r?.ok, code: r?.code ?? null, queued: !!r?.queued, turn: r?.turn ?? null, ...(Number.isInteger(r?.nextMarchTurn) ? { nextMarchTurn: r.nextMarchTurn } : {}) };
  }
  async function commit() {
    // The open demo's clock runs on its own. A lockstep page (?seatclock=lock) moves one turn when the ruler ends it,
    // so a script can play a whole match without waiting out each 12s turn. The public page never sets this.
    const lock = new URLSearchParams(search).get('seatclock') === 'lock';
    if (lock) { try { globalThis.__wyllsDemo?.skip?.(12_000); } catch { /* no clock */ } }
    return { ok: true, advanced: lock };
  }

  async function handle(cmd, send) {
    if (!cmd || typeof cmd.id !== 'number') return;
    // (seat-fixes) no seat on this side (a reloaded tab, not claimed yet): NoSeat, and the bridge claims again
    if (cmd.t === 'refresh') { if (seat === null) { await send('/reply', { id: cmd.id, ok: false, code: 'NoSeat' }); return; } await send('/state', await snapshot()); await send('/reply', { id: cmd.id, ok: true }); }
    else if (cmd.t === 'claim') { const r = await claim(cmd.nation); await send('/reply', { id: cmd.id, ...r }); }
    else if (cmd.t === 'act') { const r = await act(cmd.body ?? {}); await send('/reply', { id: cmd.id, ...r }); }
    else if (cmd.t === 'commit') { const r = await commit(); await send('/reply', { id: cmd.id, ...r }); }
    else if (cmd.t === 'result') { const r = await identities(); await send('/reply', { id: cmd.id, ...r }); }
  }

  // (seat-carve) ONE path, local page or public page: the bridge's own /pair window (same origin as the bridge) carries
  // the messages after the person presses Allow there. #745 also had a "direct" path for a page on 127.0.0.1, but the
  // page's fetch is the demo's no-network shim (boot.mjs demoFetch: any other origin throws), so that path never reached
  // the bridge in a built page; going around the shim would break "nothing leaves the page". postMessage is not fetch.
  let listening = false;
  function viaPopup() {
    pop = window.open(`${origin}/pair`, 'wylls-seat-pair', 'width=440,height=560');
    if (!pop) { paint('off'); return; }
    if (!listening) {
      listening = true;
      window.addEventListener('message', async ev => {
        if (ev.source !== pop || ev.origin !== origin || ev.data?.wylls !== 1 || !ev.data.cmd) return;
        await handle(ev.data.cmd, async (path, body) => { pop.postMessage({ wylls: 1, path, body }, origin); });
      });
    }
    // the window closed before a seat was taken (no bridge running, or closed by hand): the button can be pressed again
    const watch = () => { if (stop || seat !== null) return; if (pop.closed) { paint('open'); return; } setTimeout(watch, 1000); };
    setTimeout(watch, 1000);
  }

  btn.addEventListener('click', () => {
    paint('waiting');
    viaPopup();
  });
  arm();
  return { box, claim, act, snapshot, stop: () => { stop = true; } };
}
