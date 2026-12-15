// An online match on the static demo. One browser runs the clock. Every person plays their own
// nation: their village, their top bar, their guide, and their orders. The same orders are
// applied on every browser, so the wars stay the same war. Empty seats stay with the built-in
// rulers. A person who leaves is taken over by that ruler, and the page says nothing about it.
// Nothing here is sent until Play online, or until the address already names a room.
import { NATION_NAMES } from './seatview.mjs';
import { roomCode, validCode, assignSeats, lobbyView, onlineCopy, SEATS } from './matchroom.mjs';
import { beginMatch, applyOrder, presentGoal, asOrder, orderAllowed } from './matchsync.mjs';
import { openTransport } from './matchnet.mjs';

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function peerId() {
  try {
    const k = 'wylls-peer';
    let id = sessionStorage.getItem(k);
    if (!id) { id = roomCode(); sessionStorage.setItem(k, id); }
    return id;
  } catch { return roomCode(); }
}

function withParams(extra) {
  const u = new URL(globalThis.location.href);
  for (const [k, v] of Object.entries(extra)) { if (v === null || v === undefined) u.searchParams.delete(k); else u.searchParams.set(k, String(v)); }
  return u.pathname + u.search + u.hash;
}

/**
 * The corner button, or the room itself when the address has `?room=`.
 * `lang`: () => 'en' | 'ja'.
 */
export function startOnlineMatch(doc = globalThis.document, { lang = () => 'en' } = {}) {
  const demo = globalThis.__wyllsDemo;
  if (!demo?.world || !doc?.body) return null;
  const params = new URLSearchParams(globalThis.location.search);
  const mode = params.get('net') === 'local' ? 'local' : 'auto';
  const code = params.get('room');
  const waitMs = Math.min(60, Math.max(2, Number(params.get('wait')) || 20)) * 1000;
  const box = doc.createElement('div');
  box.id = 'wylls-online';
  doc.body.appendChild(box);
  const L = () => onlineCopy(lang());
  const goRoom = (room, seed) => { globalThis.location.assign(withParams({ room, seed, net: null })); };

  if (!validCode(code ?? '')) {
    box.className = 'menu';
    box.innerHTML = `<style>
#wylls-online.menu{position:fixed;right:12px;bottom:14px;z-index:25;display:flex;flex-direction:column;gap:6px;align-items:flex-end}
#wylls-online.menu button,#wylls-online.menu input{font:600 13px/1.2 system-ui,sans-serif}
#wylls-online .on-open{background:#122622;color:#f3ead2;border:1px solid #c9a24a;border-radius:8px;padding:6px 10px;cursor:pointer}
#wylls-online .on-pop{background:#122622;color:#f3ead2;border:1px solid #c9a24a;border-radius:10px;padding:8px;display:flex;flex-direction:column;gap:6px;width:220px}
#wylls-online .on-pop button{background:#1d3a34;color:#f3ead2;border:1px solid #c9a24a;border-radius:6px;padding:5px 8px;cursor:pointer;text-align:left}
#wylls-online .on-pop input{background:#0e1c19;color:#f3ead2;border:1px solid #c9a24a;border-radius:6px;padding:5px 8px}
</style><button type="button" class="on-open" data-online="open"></button>`;
    const open = box.querySelector('[data-online="open"]');
    open.textContent = L().open;
    open.addEventListener('click', () => {
      if (box.querySelector('.on-pop')) { box.querySelector('.on-pop').remove(); return; }
      const pop = doc.createElement('div');
      pop.className = 'on-pop';
      const t = L();
      pop.innerHTML = `<button type="button" data-online="quick">${esc(t.quick)}</button><button type="button" data-online="fresh">${esc(t.fresh)}</button><input data-online="code" maxlength="12" placeholder="${esc(t.code)}" autocomplete="off"><button type="button" data-online="join">${esc(t.join)}</button>`;
      box.appendChild(pop);
      const seed = demo.mode?.seed ?? 1;
      pop.querySelector('[data-online="fresh"]').addEventListener('click', () => {
        const room = roomCode();
        try { sessionStorage.setItem('wylls-host-' + room, '1'); } catch { /* the room still opens */ }
        goRoom(room, seed);
      });
      pop.querySelector('[data-online="join"]').addEventListener('click', () => {
        const room = pop.querySelector('[data-online="code"]').value.trim().toUpperCase();
        if (validCode(room)) goRoom(room, seed);
      });
      pop.querySelector('[data-online="quick"]').addEventListener('click', () => quickJoin(mode, seed));
    });
    return { box };
  }

  return connectRoom({ doc, box, demo, code, mode, waitMs, lang: L });
}

function quickJoin(mode, seed) {
  const ads = new Map();
  const net = openTransport({ room: 'lobby', mode, onMessage: msg => { if (msg?.t === 'ad' && msg.phase === 'lobby' && validCode(msg.code)) ads.set(msg.code, msg); } });
  setTimeout(() => {
    net.close();
    const open = [...ads.values()].find(a => a.seated < SEATS);
    if (open) { globalThis.location.assign(withParams({ room: open.code, seed: open.seed, net: null })); return; }
    const room = roomCode();
    try { sessionStorage.setItem('wylls-host-' + room, '1'); } catch { /* still opens */ }
    globalThis.location.assign(withParams({ room, seed, net: null }));
  }, 2500);
}

function connectRoom({ doc, box, demo, code, mode, waitMs, lang }) {
  const peer = peerId();
  let creator = false;
  try { creator = sessionStorage.getItem('wylls-host-' + code) === '1'; } catch { creator = false; }
  let host = creator;
  const arrived = Date.now();
  const peers = new Map([[peer, { at: arrived, pref: null, seen: arrived, creator }]]);
  let pref = null;
  let phase = 'lobby';
  let started = false;
  let closed = false;
  let startsAt = arrived + waitMs;
  let seats = [];
  let viewer = null;
  let humans = [];
  let myNation = null;
  let seq = 0;
  let applied = 0;
  const commits = [];
  const waiting = [];
  let readGoal = null;
  let lastWall = Date.now();
  let wrapped = false;

  const net = openTransport({ room: code, mode, onMessage: msg => { onMsg(msg).catch(() => {}); } });
  const lobbyNet = openTransport({ room: 'lobby', mode, onMessage: () => {} });

  const mine = () => seats.find(s => s.id === peer) ?? null;
  const nationOf = id => seats.find(s => s.id === id)?.nation ?? null;

  function paint() {
    const t = lang();
    const names = NATION_NAMES;
    if (closed) {
      box.className = 'lobby';
      box.innerHTML = style() + `<section data-online-phase="closed"><h2>${esc(t.title)}</h2><p>${esc(t.closed)}</p><button type="button" data-online="alone">${esc(t.alone)}</button></section>`;
      box.querySelector('[data-online="alone"]').addEventListener('click', () => alone());
      return;
    }
    if (phase !== 'play') {
      const view = lobbyView({ phase, seated: [...peers.values()].filter(p => Date.now() - p.seen < 8000).length, leftMs: startsAt - Date.now() });
      const count = box.querySelector('[data-online="count"]');
      if (count && box.className === 'lobby') {
        count.textContent = t.seats(view.seated, view.capacity);
        const soon = box.querySelector('[data-online="soon"]');
        if (soon) soon.textContent = t.soon(view.leftMs ?? 0);
        for (const b of box.querySelectorAll('[data-online-pref]')) b.setAttribute('aria-pressed', Number(b.dataset.onlinePref) === pref ? 'true' : 'false');
        return;
      }
      const buttons = names.map((n, i) => `<button type="button" data-online-pref="${i}" aria-pressed="${pref === i ? 'true' : 'false'}">${esc(n)}</button>`).join('');
      box.className = 'lobby';
      box.innerHTML = style() + `<section data-online-phase="lobby"><h2>${esc(t.title)}</h2><p data-online="count">${esc(t.seats(view.seated, view.capacity))}</p><p data-online="soon">${esc(t.soon(view.leftMs ?? 0))}</p><p class="on-code">${esc(t.code)} <b data-online="room">${esc(code)}</b></p><div class="on-nations">${buttons}</div><p class="on-hint">${esc(t.hint)}</p><p class="on-row"><button type="button" data-online="copy">${esc(t.copy)}</button><button type="button" data-online="alone">${esc(t.alone)}</button></p></section>`;
      return;
    }
    const tNation = names[myNation] ?? '';
    box.className = 'play';
    box.innerHTML = style() + `<section data-online-phase="play" data-online-seat="${myNation ?? ''}"><p class="on-you">${esc(t.you(tNation))}</p><div class="on-orders" data-online="orders"></div></section>`;
    doc.body.dataset.onlinePlay = '1';
    paintOrders().catch(() => {});
  }

  async function paintOrders() {
    const hold = box.querySelector('[data-online="orders"]');
    if (!hold || myNation === null) return;
    const t = lang();
    let g = null;
    try { g = readGoal ? readGoal() : (await demo.world()).goal(); } catch { g = null; }
    const offers = (g?.pact?.offers ?? []).filter(o => o.to === myNation);
    const castles = g?.castles ?? [];
    const names = NATION_NAMES;
    const picks = [0, 1, 2, 3, 4, 5].filter(n => n !== myNation).map(n => `<button type="button" data-online-to="${n}">${esc(names[n])}</button>`).join('');
    const offs = offers.map(o => `<p>${esc(t.offer(names[o.from] ?? ''))} <button type="button" data-online-answer="accept" data-offer="${o.id}">${esc(t.accept)}</button> <button type="button" data-online-answer="decline" data-offer="${o.id}">${esc(t.decline)}</button></p>`).join('');
    hold.innerHTML = `<p>${esc(t.orders)}</p><div class="on-nations">${picks}</div><div class="on-act" hidden></div>${offs}`;
    const act = hold.querySelector('.on-act');
    for (const b of hold.querySelectorAll('[data-online-to]')) b.addEventListener('click', () => {
      const to = Number(b.dataset.onlineTo);
      const castle = castles.find(c => c.nation === to);
      act.hidden = false;
      act.innerHTML = `<button type="button" data-online-do="offer" data-kind="ally" data-share="20">${esc(t.ally)} · ${esc(t.loose)}</button><button type="button" data-online-do="offer" data-kind="ally" data-share="35">${esc(t.ally)} · ${esc(t.steady)}</button><button type="button" data-online-do="offer" data-kind="ally" data-share="50">${esc(t.ally)} · ${esc(t.close)}</button><button type="button" data-online-do="offer" data-kind="truce">${esc(t.truce)}</button><button type="button" data-online-do="betray">${esc(t.betray)}</button>${castle ? `<button type="button" data-online-march="${castle.p},${castle.q},${castle.tile}">${esc(t.march)}</button>` : ''}`;
      for (const a of act.querySelectorAll('[data-online-do]')) a.addEventListener('click', () => {
        const cmd = { do: a.dataset.onlineDo, to, ...(a.dataset.kind ? { kind: a.dataset.kind } : {}), ...(a.dataset.share ? { share_pct: Number(a.dataset.share) } : {}) };
        ask(myCmd(cmd));
        act.hidden = true;
      });
      const m = act.querySelector('[data-online-march]');
      if (m) m.addEventListener('click', () => {
        const [p, q, tile] = m.dataset.onlineMarch.split(',').map(Number);
        ask(myCmd({ do: 'march', p, q, tile }));
        act.hidden = true;
      });
    });
    for (const b of hold.querySelectorAll('[data-online-answer]')) b.addEventListener('click', () => ask(myCmd({ do: b.dataset.onlineAnswer, offer: Number(b.dataset.offer) })));
  }

  function myCmd(partial) {
    return { op: 'for', nation: myNation, ...partial };
  }

  function alone() { globalThis.location.assign(withParams({ room: null, wait: null, net: null })); }

  function sameOrder(a, b) {
    if (!a || !b) return false;
    return a.op === b.op && a.nation === b.nation && a.do === b.do && a.item === b.item && a.unit === b.unit && a.n === b.n && a.troops === b.troops && a.p === b.p && a.q === b.q && a.tile === b.tile;
  }

  async function ask(cmd) {
    if (host) return commit(cmd, false);
    const before = applied;
    net.send({ t: 'intent', cmd, peer });
    const until = Date.now() + 4000;
    while (Date.now() < until) {
      const hit = commits.find(c => c.seq > before && sameOrder(c.cmd, cmd));
      if (hit && applied >= hit.seq) return { ok: true, queued: true };
      await new Promise(r => setTimeout(r, 40));
    }
    return { ok: false, code: 'NoReply' };
  }

  // Orders from every person are applied one at a time. Two intents must not pass each other.
  let gate = Promise.resolve();
  function commit(cmd, trust) {
    const run = gate.then(() => commitNow(cmd, trust));
    gate = run.then(() => {}, () => {});
    return run;
  }
  async function commitNow(cmd, trust) {
    if (!trust && !orderAllowed(cmd, { nation: myNation, humans })) return { ok: false, code: 'No' };
    const w = demo.wall();
    demo.pin(w);
    const live = await demo.world();
    let r;
    try { r = await applyOrder(live, cmd); } finally { if (host) demo.run(); }
    if (!r?.ok) return r ?? { ok: false };
    seq += 1;
    applied = seq;
    const msg = { t: 'commit', seq, w, cmd };
    commits.push(msg);
    net.send(msg);
    return r;
  }

  let pendingWall = null;
  async function drain() {
    if (!started) return;
    const live = await demo.world();
    waiting.sort((a, b) => a.seq - b.seq);
    while (waiting.length && waiting[0].seq === applied + 1) {
      const m = waiting.shift();
      demo.pin(m.w);
      await applyOrder(live, m.cmd);
      applied = m.seq;
      seq = Math.max(seq, m.seq);
    }
    if (pendingWall && pendingWall.seq <= applied) {
      const w = pendingWall.w;
      pendingWall = null;
      demo.pin(w);
      live.clock();
    }
  }
  async function onCommit(msg) {
    if (!msg || !Number.isInteger(msg.seq) || msg.seq <= applied || waiting.some(m => m.seq === msg.seq)) return;
    waiting.push(msg);
    if (!started) return;
    await drain();
  }

  function wrap(live) {
    if (wrapped || !live?.goal) return;
    const raw = live.goal.bind(live);
    readGoal = raw;
    live.goal = () => presentGoal(raw(), myNation);
    wrapped = true;
  }

  async function go(msg) {
    if (started || closed) return;
    if (Number(msg.seed) !== Number(demo.mode?.seed)) {
      globalThis.location.replace(withParams({ seed: msg.seed }));
      return;
    }
    const seat = (msg.seats ?? []).find(s => s.id === peer);
    if (!seat) { closed = true; paint(); return; }
    started = true;
    phase = 'play';
    seats = msg.seats;
    viewer = msg.viewer;
    humans = msg.humans;
    myNation = seat.nation;
    globalThis.__wyllsOnlineSeat = myNation;
    const live = await demo.world();
    await beginMatch(live, { view: myNation, humans });
    wrap(live);
    paint();
    hookFetch();
    lookAtOwnVillage(live);
    await drain();
    if (host) demo.run();
    setTimeout(() => lookAtOwnVillage(live), 800);
  }

  function lookAtOwnVillage(live) {
    const me = live.summary?.().me;
    const v = me?.village;
    if (!v) return;
    try { globalThis.dispatchEvent(new CustomEvent('wylls:fly-to', { detail: { p: v[0], q: v[1], ...(Number.isInteger(me.tile) ? { tile: me.tile } : {}) } })); } catch { /* the map is not up yet */ }
  }

  function hookFetch() {
    if (hookFetch.done) return;
    hookFetch.done = true;
    const prev = globalThis.fetch.bind(globalThis);
    globalThis.fetch = async (input, init = {}) => {
      const req = typeof Request === 'function' && input instanceof Request ? input : null;
      let url;
      try { url = new URL(req ? req.url : String(input?.href ?? input), globalThis.location.href); } catch { return prev(input, init); }
      const method = String(init.method ?? req?.method ?? 'GET').toUpperCase();
      if (started && method === 'POST' && /\/gw\/f\/sample\/pact$/.test(url.pathname)) {
        let body = {};
        try { body = JSON.parse(typeof init.body === 'string' ? init.body : '{}'); } catch { body = {}; }
        const cmd = asOrder(body, myNation);
        if (cmd) {
          const r = await ask(cmd);
          return new Response(JSON.stringify(r?.ok ? r : { ok: true, queued: true }), { status: 200, headers: { 'content-type': 'application/json' } });
        }
      }
      if (started && method === 'POST' && /\/gw\/f\/sample\/plot$/.test(url.pathname)) {
        let body = {};
        try { body = JSON.parse(typeof init.body === 'string' ? init.body : '{}'); } catch { body = {}; }
        const live = await demo.world();
        const preview = live.testPlay.previewPlot?.(myNation, body) ?? { ok: true };
        await ask({ op: 'live', nation: myNation, do: 'plot', ...body, ...(body.best === true ? { best: true } : {}) });
        return new Response(JSON.stringify(preview.ok ? preview : { ok: true, queued: true }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (started && method === 'POST' && /\/gw\/f\/relay$/.test(url.pathname)) {
        let body = {};
        try { body = JSON.parse(typeof init.body === 'string' ? init.body : '{}'); } catch { body = {}; }
        const live = await demo.world();
        const peek = live.testPlay.peekOrder?.(body);
        if (peek) {
          await ask({ op: 'live', nation: myNation, ...peek });
          return new Response(JSON.stringify({ ok: true, signature: '1'.repeat(88), queued: true }), { status: 200, headers: { 'content-type': 'application/json' } });
        }
      }
      return prev(input, init);
    };
  }

  async function onMsg(msg) {
    if (!msg || msg.t === undefined) return;
    if (msg.t === 'hello' && typeof msg.peer === 'string') {
      peers.set(msg.peer, { at: Number(msg.at) || Date.now(), pref: Number.isInteger(msg.pref) ? msg.pref : null, seen: Date.now(), creator: !!msg.creator });
      if (msg.creator) host = msg.peer === peer;
      if (started && host) net.send({ t: 'state', seats, viewer, humans, seed: demo.mode?.seed, commits, w: demo.wall(), seq, peer });
      if (started) net.send({ t: 'playing', peer });
      if (!started) paint();
      return;
    }
    if (msg.t === 'playing' && !started && creator && msg.peer !== peer) { closed = true; host = false; paint(); return; }
    if (msg.t === 'state' && !started) {
      seats = msg.seats ?? [];
      if (!seats.some(s => s.id === peer)) { closed = true; paint(); return; }
      host = false;
      for (const c of msg.commits ?? []) await onCommit(c);
      await go(msg);
      if (Number.isFinite(msg.w)) { pendingWall = { w: msg.w, seq: msg.seq ?? applied }; await drain(); }
      return;
    }
    if (msg.t === 'start' && !started) { host = false; await go(msg); return; }
    if (msg.t === 'intent' && host && started) {
      const nation = nationOf(msg.peer);
      // Already checked against that person's own nation. commitNow would refuse it as the clock-runner's nation.
      if (orderAllowed(msg.cmd, { nation, humans })) await commit(msg.cmd, true);
      return;
    }
    if (msg.t === 'commit') { commits.push(msg); await onCommit(msg); return; }
    if (msg.t === 'wall' && started && !host && Number.isFinite(msg.w)) {
      lastWall = Date.now();
      pendingWall = { w: msg.w, seq: Number.isInteger(msg.seq) ? msg.seq : applied };
      await drain();
    }
  }

  function alive() {
    return [...peers.entries()].filter(([, p]) => Date.now() - p.seen < 8000).map(([id, p]) => ({ id, pref: p.pref, at: p.at }));
  }

  async function tick() {
    peers.get(peer).pref = pref;
    peers.get(peer).seen = Date.now();
    net.send({ t: 'hello', peer, at: arrived, pref, creator });
    if (host && !started && !closed) {
      const list = alive();
      const due = Date.now() >= startsAt || list.length >= SEATS;
      lobbyNet.send({ t: 'ad', code, seed: demo.mode?.seed, seated: list.length, phase: 'lobby' });
      if (due && list.some(p => p.id === peer)) {
        seats = assignSeats(list);
        const view = seats.find(s => s.id === peer)?.nation;
        const msg = { t: 'start', seats, viewer: view, humans: seats.map(s => s.nation), seed: demo.mode?.seed };
        net.send(msg);
        await go(msg);
      } else paint();
    } else if (host && started) {
      net.send({ t: 'wall', w: demo.wall(), seq });
      for (const [id, p] of peers) {
        if (id === peer || p.gone || Date.now() - p.seen < 10000) continue;
        p.gone = true;
        const n = nationOf(id);
        if (n === null) continue;
        if (n === viewer) await commit({ op: 'resume' }, true);
        else await commit({ op: 'release', nation: n }, true);
      }
    } else if (!host && started && Date.now() - lastWall > 8000) {
      const ids = alive().map(p => p.id).sort();
      if (ids[0] === peer) {
        host = true;
        demo.run();
        const n = nationOf([...peers.entries()].find(([id, p]) => p.creator)?.[0] ?? '');
        if (n === viewer && n !== myNation) await commit({ op: 'resume' }, true);
      }
    } else if (!started) paint();
    if (phase === 'play' && box.querySelector('.on-act')?.hidden !== false) paintOrders().catch(() => {});
  }

  box.addEventListener('click', async ev => {
    const prefBtn = ev.target.closest?.('[data-online-pref]');
    if (prefBtn && phase !== 'play') {
      pref = Number(prefBtn.dataset.onlinePref);
      const me = peers.get(peer);
      if (me) me.pref = pref;
      paint();
      return;
    }
    if (ev.target.closest?.('[data-online="alone"]')) { alone(); return; }
    if (ev.target.closest?.('[data-online="copy"]')) {
      const link = new URL(withParams({ net: null }), globalThis.location.origin).href;
      try { await navigator.clipboard.writeText(link); ev.target.textContent = lang().copied; } catch { /* the code is on the page */ }
    }
  });
  paint();
  const timer = setInterval(() => { tick().catch(() => {}); }, 500);
  tick().catch(() => {});
  globalThis.__wyllsMatch = {
    seat: () => myNation,
    phase: () => (closed ? 'closed' : phase),
    code: () => code,
    act: cmd => ask(myNation === null ? cmd : { ...cmd, nation: myNation, op: cmd.op ?? (cmd.do === 'build' || cmd.do === 'train' || cmd.do === 'harvest' || cmd.do === 'muster' || cmd.do === 'plot' ? 'live' : 'for') }),
    snapshot: async () => {
      const live = await demo.world();
      const g = readGoal ? readGoal() : live.goal();
      const { snapshot } = await import('./matchsync.mjs');
      return { ...snapshot(g), rulers: g?.result ? (g.pact?.rulers ?? null) : null, me: live.summary().me?.nation ?? null, seats: live.testPlay.seats?.() ?? null };
    },
  };
  return { box, stop: () => { clearInterval(timer); net.close(); lobbyNet.close(); } };
}

function style() {
  return `<style>
#wylls-online.lobby{position:fixed;inset:0;z-index:2147483001;background:#122622;color:#f3ead2;display:flex;align-items:center;justify-content:center;font:16px/1.4 system-ui,sans-serif}
#wylls-online.lobby section{width:min(520px,92vw);display:flex;flex-direction:column;gap:8px}
#wylls-online.lobby h2{font-size:22px;margin:0;color:#f3ead2}
#wylls-online.lobby button{background:#1d3a34;color:#f3ead2;border:1px solid #c9a24a;border-radius:8px;padding:6px 10px;font:600 14px/1.2 system-ui,sans-serif;cursor:pointer}
#wylls-online.lobby button[aria-pressed="true"]{outline:2px solid #f3ead2}
#wylls-online .on-nations{display:flex;flex-wrap:wrap;gap:6px}
#wylls-online .on-hint{opacity:.85;font-size:14px}
#wylls-online .on-row{display:flex;gap:8px}
#wylls-online.play{position:fixed;right:12px;bottom:14px;z-index:26;width:min(300px,92vw);background:rgba(18,38,34,.94);color:#f3ead2;border:1px solid #c9a24a;border-radius:10px;padding:8px;font:13px/1.35 system-ui,sans-serif}
#wylls-online.play button{background:#1d3a34;color:#f3ead2;border:1px solid #c9a24a;border-radius:6px;padding:4px 7px;font:600 12px/1.2 system-ui,sans-serif;cursor:pointer}
#wylls-online.play .on-you{margin:0 0 4px;font-weight:700}
#wylls-online.play .on-act{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}
body[data-online-play] .nations{display:none!important}
</style>`;
}
