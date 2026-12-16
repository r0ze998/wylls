// (online-match, rebuilt from #761 by the Cursor agent) The "Play online" button of the War page — and NOTHING else. This
// chunk opens no connection, sends nothing and loads no other code until the person presses a button: the online stack
// (matchplay.mjs → matchnet.mjs: the public trackers, WebRTC, the room) is its own chunk, fetched from the page's own host
// at that press. A solo war that never presses it makes no request off the page (README, "Play it now").
//
//   solo page      a pill right of "Relations" while no nation is chosen yet (the seat pill takes that spot later);
//                  pressed: the menu — New match / Quick join / a match code — loads the online chunk.
//   a room's page  (?room=CODE) a person who pressed New match / Join on the page before goes straight in; a link opened
//                  from elsewhere first shows "Online match CODE — Join this match / Play alone": nothing is sent before Join.
// Not in filming mode (?film=1) and not with ?online=0.

const TEXT = {
  en: { open: 'Play online', gate: c => `Online match ${c}`, join: 'Join this match', alone: 'Play alone', note: 'Nothing is sent until you join.', privacy: 'Finds players through public servers; players in your match can see your IP address.', tip: 'Play this war with other people. Empty seats are the built-in rulers.' },
  ja: { open: 'いっしょに戦う', gate: c => `みんなの戦い ${c}`, join: 'この戦いに入る', alone: 'ひとりで戦う', note: '入るまで、何も送りません。', privacy: '公開のサーバーで相手を探します。同じ戦いの人にはあなたの IP アドレスが見えます。', tip: 'この戦争をほかの人といっしょに戦います。空いた席は組み込みの君主が治めます。' },
};
const T = l => TEXT[l === 'ja' ? 'ja' : 'en'];
const CODE_RE = /^[A-HJ-NP-Z2-9]{4,12}$/;
/** sessionStorage: this tab pressed New match / Join for room CODE (value 'host' | 'go'); read once, kept for a reload. */
export const GO_KEY = code => `wylls-online-${code}`;

/** Whether the button may show: the War page, not filming, not ?online=0. */
export function onlineAllowed(search = globalThis.location?.search ?? '') {
  try { const q = new URLSearchParams(search); return q.get('film') !== '1' && q.get('online') !== '0' && q.get('classic') !== '1'; } catch { return false; }
}

/**
 * Start the button (or the room's gate). `lang`: () => 'en' | 'ja'. `load`: the online chunk (tests pass their own).
 * `failText`: the page's words for a refusal (fi18n failureText, the toast's), handed to the room's panel.
 * `toast(id, words)`: the page's notice (a line in its notices; `words()` is called once per language), for a queued order
 * the turn step refused (room-inflight).
 */
export function startOnlineButton(doc = globalThis.document, { lang = () => 'en', name = null, failText = null, toast = null, search = globalThis.location?.search ?? '', session = globalThis.sessionStorage, load = () => import('./matchplay.mjs') } = {}) {
  if (!doc?.body || !onlineAllowed(search)) return null;
  const room = globalThis.__wyllsDemo?.online?.room ?? null;
  const box = doc.createElement('div');
  box.id = 'wylls-online-btn';
  box.innerHTML = `<style>
#wylls-online-btn{position:fixed;left:-999px;top:150px;z-index:4;visibility:hidden}
#wylls-online-btn.placed{visibility:visible}
#wylls-online-btn button{white-space:nowrap;touch-action:manipulation;background:rgba(15,32,29,.94);color:#f4efe0;border:1px solid #c9a24a;border-radius:18px;padding:6px 12px;min-height:32px;font:600 var(--t2,13px)/1.2 var(--ui,system-ui,sans-serif);cursor:pointer;box-shadow:0 3px 10px rgba(0,0,0,.35)}
#wylls-online-btn button:focus-visible{outline:3px solid #f0d48a;outline-offset:2px}
#wylls-online-gate{position:fixed;inset:0;z-index:2147483001;background:#122622;color:#f3ead2;display:flex;align-items:center;justify-content:center;font:16px/1.4 var(--ui,system-ui,sans-serif)}
#wylls-online-gate section{width:min(460px,92vw);display:flex;flex-direction:column;gap:10px}
#wylls-online-gate h2{margin:0;font-size:22px}
#wylls-online-gate button{background:#1d3a34;color:#f3ead2;border:1px solid #c9a24a;border-radius:8px;padding:8px 12px;font:600 15px/1.2 var(--ui,system-ui,sans-serif);cursor:pointer}
#wylls-online-gate .row{display:flex;gap:8px;flex-wrap:wrap}
#wylls-online-gate small{opacity:.85;display:block}
</style>`;
  doc.body.appendChild(box);
  let stop = false, loading = null;
  const online = () => (loading ??= load());

  if (room) {
    let go = null;
    try { go = session?.getItem(GO_KEY(room)) ?? null; } catch { go = null; }
    const enter = () => online().then(m => m.startRoom(doc, { lang, name, failText, toast, room, host: go === 'host' })).catch(e => { globalThis.__wyllsDemo?.log?.errors?.push(`online: ${e?.message ?? e}`); });
    if (go === 'host' || go === 'go' || go === 'played') { enter(); return { box, stop: () => { stop = true; } }; }
    // a link opened from elsewhere: ask first (nothing has been sent)
    const t = T(lang()), gate = doc.createElement('div');
    gate.id = 'wylls-online-gate';
    gate.setAttribute('role', 'dialog');
    gate.setAttribute('aria-modal', 'true');
    gate.innerHTML = '<section><h2></h2><p class="row"><button type="button" data-online="join"></button><button type="button" data-online="alone"></button></p><small></small><small data-online="privacy"></small></section>';
    gate.querySelector('h2').textContent = t.gate(CODE_RE.test(room) ? room : '');
    gate.querySelector('[data-online="join"]').textContent = t.join;
    gate.querySelector('[data-online="alone"]').textContent = t.alone;
    gate.querySelector('small').textContent = t.note;
    // (owner r0ze 00:53, Q-OM-5 (a): one line about who sees what — the same words as the Play online menu, matchroom.mjs)
    gate.querySelector('[data-online="privacy"]').textContent = t.privacy;
    // (not inside the pill's box: that one is hidden until placed; and only once the loading cover is gone — its click
    //  fence, index.html #demo-cover, swallows every click outside the cover while it stands)
    const coverUp = () => { const c = doc.getElementById('demo-cover'); return !!c && c.isConnected && !c.hidden && doc.defaultView?.getComputedStyle(c).display !== 'none'; };
    const show = (k = 0) => { if (stop) return; if (coverUp() && k < 300) { setTimeout(() => show(k + 1), 200); return; } doc.body.appendChild(gate); gate.querySelector('[data-online="join"]').focus?.(); };
    show();
    gate.querySelector('[data-online="join"]').addEventListener('click', () => {
      try { session?.setItem(GO_KEY(room), 'go'); } catch { /* the room still opens */ }
      go = 'go';
      gate.remove();
      enter();
    });
    gate.querySelector('[data-online="alone"]').addEventListener('click', () => {
      const u = new URL(globalThis.location.href);
      for (const k of ['room', 'wait']) u.searchParams.delete(k);
      globalThis.location.assign(u.pathname + u.search + u.hash);
    });
    return { box, gate, stop: () => { stop = true; } };
  }

  const btn = doc.createElement('button');
  btn.type = 'button';
  btn.dataset.online = 'open';
  box.appendChild(btn);
  const paint = () => { const t = T(lang()); btn.textContent = t.open; btn.title = t.tip; };
  paint();
  btn.addEventListener('click', () => { online().then(m => m.openMenu(doc, { lang, anchor: btn })).catch(() => {}); });
  // placed right of "Relations" (relhud.mjs #demo-rel-btn), shown only while no nation is chosen; hidden with Relations
  const place = async () => {
    if (stop) return;
    let chosen = false;
    try { const g = (await globalThis.__wyllsDemo?.world?.())?.goal?.(); chosen = g?.player !== null && g?.player !== undefined; } catch { chosen = false; }
    const rel = doc.getElementById('demo-rel-btn'), view = doc.defaultView;
    const r = rel && !rel.hidden && view?.getComputedStyle(rel).visibility === 'visible' ? rel.getBoundingClientRect() : null;
    // (a phone held sideways, ≤ 500 px tall: the nation picker hides "Relations" — the pill stands under the logo instead)
    const short = !chosen && !(r && r.width > 0) && (view?.innerHeight ?? 999) <= 500;
    const on = !chosen && (!!r && r.width > 0 || short);
    box.classList.toggle('placed', on);
    if (on && !short) { box.style.left = `${Math.round(r.right + 8)}px`; box.style.top = `${Math.round(r.top)}px`; }
    else if (short) { box.style.left = '12px'; box.style.top = '62px'; }
    box.style.zIndex = short ? '60' : '';
    if (chosen) { box.remove(); return; }
    paint();
    setTimeout(place, 500);
  };
  place();
  return { box, btn, stop: () => { stop = true; } };
}
