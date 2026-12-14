// The open demo tab's side of "bring a ruler" (docs/wylls-mcp/TAB.md). A button, shown once a nation is chosen.
// Pressing it talks to a bridge on this computer (127.0.0.1). The bridge is how an outside ruler plays ONE other
// nation. The button never says which nation, and this file never writes that number into the page.
//
// On this computer (the page is already http://127.0.0.1) the button talks to the bridge directly. On the public
// site (https) a browser will not let the page open a socket to 127.0.0.1, so the button opens the bridge's own
// small page and that page carries the messages. Nothing is sent until the button is pressed, so a match with no
// bridge is unchanged and makes no request.
//
// Orders go through the page's own POST /gw/f/sample/pact, the same door the player's diplomacy uses, so a reload
// replays them with the rest of the save.
import { seatView, seatResult } from './seatview.mjs';

const PORT = 17331;
const TEXT = {
  en: { open: 'Open a seat', waiting: 'Looking for the bridge…', on: 'A seat is open', off: 'No bridge on this computer', hint: 'Who takes it stays hidden until the end.' },
  ja: { open: '席を開く', waiting: '橋を探しています…', on: '席が開いています', off: 'このパソコンで橋が動いていません', hint: '誰が座るかは、最後まで分かりません。' },
};
const T = l => TEXT[l === 'en' ? 'en' : 'ja'];

/** The bridge port: `?bridge=<port>`, or 0 to show no button. Default 17331. */
export function bridgePort(search = '') {
  const q = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  if (!q.has('bridge')) return PORT;
  const n = Number(q.get('bridge'));
  return Number.isInteger(n) && n >= 0 && n <= 65535 ? n : PORT;
}

const localPage = () => { try { return /^(localhost|127\.0\.0\.1)$/.test(location.hostname); } catch { return false; } };

/**
 * Start the button. `world`: () => the live world (the demo's __wyllsDemo.world). `lang`: () => 'en' | 'ja'.
 * `fetch` and `open` are the page's (tests pass their own).
 */
export function startSeatBridge(doc = globalThis.document, { world = () => globalThis.__wyllsDemo?.world?.(), lang = () => 'en', search = globalThis.location?.search ?? '' } = {}) {
  const port = bridgePort(search);
  if (!doc || !port) return null;
  const origin = `http://127.0.0.1:${port}`;
  let seat = null, player = null, stop = false, pop = null;
  const box = doc.createElement('div');
  box.id = 'wylls-seat';
  box.innerHTML = `<style>
#wylls-seat{position:fixed;left:12px;bottom:14px;z-index:24;display:flex;flex-direction:column;gap:2px;max-width:240px}
#wylls-seat button{background:#122622;color:#f3ead2;border:1px solid #c9a24a;border-radius:8px;padding:6px 10px;font:600 13px/1.2 system-ui,sans-serif;cursor:pointer}
#wylls-seat button[disabled]{cursor:default;opacity:.85}
#wylls-seat small{color:#f3ead2;background:rgba(18,38,34,.9);border-radius:6px;padding:2px 6px;font:12px/1.3 system-ui,sans-serif}
</style><button type="button" data-seat="open"></button><small data-seat="hint"></small>`;
  const btn = box.querySelector('button'), hint = box.querySelector('small');
  const paint = (which) => { const t = T(lang()); btn.textContent = t[which]; hint.textContent = t.hint; btn.disabled = which === 'on' || which === 'waiting'; };
  paint('open');
  box.hidden = true;
  doc.body.appendChild(box);
  const arm = async () => {
    const w = await live();
    let g = null;
    try { g = w?.goal?.(); } catch { g = null; }
    if (stop) return;
    if (g?.player === null || g?.player === undefined) { setTimeout(arm, 400); return; }
    box.hidden = false;
  };

  const live = async () => { try { return await world(); } catch { return null; } };
  const postPact = async body => {
    const r = await fetch('/gw/f/sample/pact', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return r.json();
  };
  const snapshot = async () => {
    const w = await live();
    if (!w || seat === null) return null;
    let goal = null, summary = null, log = [];
    try { goal = w.goal(); } catch { /* not yet */ }
    try { summary = w.summary(); } catch { /* the viewer's summary */ }
    try { log = w.pactLog?.() ?? []; } catch { log = []; }
    return seatView({ goal, summary, seat, log });
  };
  const identities = async () => {
    const w = await live();
    let goal = null;
    try { goal = w?.goal(); } catch { goal = null; }
    return seatResult(goal, seat);
  };

  async function claim(nation) {
    const w = await live();
    let goal = null;
    try { goal = w?.goal(); } catch { goal = null; }
    player = goal?.player ?? null;
    if (player === null) return { ok: false, code: 'NotStarted' };
    const want = Number.isInteger(nation) && nation >= 0 && nation < 6 && nation !== player ? nation : [0, 1, 2, 3, 4, 5].find(n => n !== player);
    const r = await postPact({ op: 'hold', nation: want });
    if (!r?.ok) return { ok: false, code: r?.code ?? 'BadData' };
    seat = want;
    paint('on');
    return { ok: true, nation: want, player };
  }
  async function act(body) {
    if (seat === null) return { ok: false, code: 'NoSeat' };
    const r = await postPact({ op: 'seat', nation: seat, ...body });
    return { ok: !!r?.ok, code: r?.code ?? null, queued: !!r?.queued, turn: r?.turn ?? null };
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
    if (cmd.t === 'refresh') { await send('/state', await snapshot()); await send('/reply', { id: cmd.id, ok: true }); }
    else if (cmd.t === 'claim') { const r = await claim(cmd.nation); await send('/reply', { id: cmd.id, ...r }); }
    else if (cmd.t === 'act') { const r = await act(cmd.body ?? {}); await send('/reply', { id: cmd.id, ...r }); }
    else if (cmd.t === 'commit') { const r = await commit(); await send('/reply', { id: cmd.id, ...r }); }
    else if (cmd.t === 'result') { const r = await identities(); await send('/reply', { id: cmd.id, ...r }); }
  }

  async function direct() {
    const send = async (path, body) => { await fetch(origin + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) }); };
    while (!stop) {
      let cmds = [];
      try {
        const r = await fetch(origin + '/wait');
        cmds = (await r.json())?.cmds ?? [];
      } catch { paint('off'); return; }
      for (const c of cmds) await handle(c, send);
    }
  }
  function viaPopup() {
    pop = window.open(`${origin}/pair`, 'wylls-seat-pair', 'width=440,height=560');
    if (!pop) { paint('off'); return; }
    window.addEventListener('message', async ev => {
      if (ev.source !== pop || ev.data?.wylls !== 1 || !ev.data.cmd) return;
      await handle(ev.data.cmd, async (path, body) => { pop.postMessage({ wylls: 1, path, body }, origin); });
    });
  }

  btn.addEventListener('click', () => {
    paint('waiting');
    if (localPage()) direct();
    else viaPopup();
  });
  arm();
  return { box, claim, act, snapshot, stop: () => { stop = true; } };
}
