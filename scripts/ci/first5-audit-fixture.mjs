// A loopback stand-in for the two pages scripts/ci/first5-audit.mjs looks at, so its test needs no live world and no
// demo build: the same controls by the same selectors (`[data-act="intro-close"]`, `[data-act="pick-faction"]`,
// `[data-stable="join-go"]`, `#tabs [data-tab]`, `#bell-pill`, `#sound-btn`), a turn counter that ticks, nothing else.
//
//   /demo/                 the walletless demo: nation picker → start → village, the turn changes every `turn` ms
//   /frontier/frontier/    a live world seen before joining: intro card → nation picker → start button (never to be pressed)
//   ?defects=a,b           plant UX defects to be found: word, dead, error, overflow, overlap, offscreen, throw,
//                          soundtrap (the More tab gets a sound switch — a button inside `[data-act="fx-sound"]`, never to
//                          be pressed — and an "Effects" button that quietly turns the page's sound setting on)
//   ?turn=<ms>             turn length (default 350)
//   /__hit?what=…          the page reports a press of its sound button / a spectator's start button (counted in `hits`)
//   any non-GET            counted in `writes` (the audit must never cause one while only looking)
//
// Ports: the first free one of 45210–45249 (the range this harness may use), 127.0.0.1 only.
import { createServer } from 'node:http';

export const PORTS = { from: 45210, to: 45249 };
const NATIONS = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'];

/** The fixture page. kind: 'demo' | 'spectate'; defects: a Set of names; turnMs: the turn length. */
export function fixturePage(kind, defects = new Set(), turnMs = 350) {
  const d = n => defects.has(n);
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Wylls fixture — ${kind}</title>
<style>
  * { box-sizing: border-box; } html, body { margin: 0; height: 100%; font: 15px/1.4 system-ui, sans-serif; background: #1d2b27; color: #f3efe2; overflow-x: hidden; }
  header { position: fixed; inset: 0 0 auto 0; height: 60px; display: flex; align-items: center; gap: 8px; padding: 0 12px; background: #243e38; }
  header .sp { flex: 1; } button { font: inherit; min-width: 44px; min-height: 44px; border-radius: 8px; border: 1px solid #c9b77a; background: #2f4f47; color: inherit; cursor: pointer; }
  button[aria-selected="true"] { background: #c9b77a; color: #1d2b27; }
  main { position: absolute; inset: 60px 0 64px 0; padding: 12px; overflow-y: auto; }
  .nations { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 8px; }
  #tabs { position: fixed; inset: auto 0 0 0; height: 64px; display: flex; justify-content: center; gap: 6px; padding: 8px; background: #243e38; }
  .card { max-width: 520px; margin: 24px auto; padding: 16px; background: #2a433c; border-radius: 12px; }
  .go { display: block; width: 100%; margin-top: 12px; font-weight: 700; }
  ${d('overflow') ? 'html, body { overflow-x: visible; } .too-wide { width: 2000px; height: 8px; background: #a33; }' : ''}
  ${d('overlap') ? '#ov-a, #ov-b { position: fixed; top: 200px; width: 120px; height: 48px; z-index: 5; } #ov-a { left: 20px; } #ov-b { left: 80px; top: 220px; }' : ''}
  ${d('offscreen') ? '[data-stable="join-go"] { position: fixed; left: -400px; top: 300px; width: 200px; }' : ''}
</style></head>
<body>
<header>
  <strong class="brand">Wylls</strong>
  <button id="bell-pill" data-act="dial" type="button" aria-label="Turn"><span>Turn</span> <b id="turn">1</b></button>
  <span class="sp"></span>
  <button id="sound-btn" data-act="sound" type="button" aria-label="Mute sound">♪</button>
  <button class="lang-toggle" data-act="lang" type="button">日本語</button>
</header>
<main id="panel"></main>
<nav id="tabs" hidden>
  <button class="tab" data-act="tab" data-tab="map" type="button">Map</button>
  <button class="tab" data-act="tab" data-tab="holding" type="button">Village</button>
  <button class="tab" data-act="tab" data-tab="marches" type="button">Marches</button>
  <button class="tab" data-act="tab" data-tab="more" type="button">More</button>
</nav>
${d('overflow') ? '<div class="too-wide" id="too-wide"></div>' : ''}
${d('overlap') ? '<button id="ov-a" type="button">Scout</button><button id="ov-b" type="button">Raid</button>' : ''}
<script>
  const KIND = ${JSON.stringify(kind)}, DEF = new Set(${JSON.stringify([...defects])}), TURN = ${Number(turnMs)};
  const NATIONS = ${JSON.stringify(NATIONS)};
  const S = { stage: KIND === 'spectate' ? 'intro' : 'picker', nation: null, tab: 'holding', turn: 1, joined: false, lang: 'en', dial: false, trained: 0, fx: 0 };
  const $ = s => document.querySelector(s), panel = $('#panel');
  const hit = what => fetch('/__hit?what=' + what).catch(() => {});
  function render() {
    $('#turn').textContent = S.turn;
    $('#tabs').hidden = S.stage === 'intro';
    for (const b of document.querySelectorAll('#tabs [data-tab]')) b.setAttribute('aria-selected', String(S.joined && b.dataset.tab === S.tab));
    $('.lang-toggle').textContent = S.lang === 'en' ? '日本語' : 'English';
    $('#bell-pill').setAttribute('aria-expanded', String(S.dial));
    let h = '';
    if (S.stage === 'intro') h = '<div class="card"><h1>Play the agent economy</h1><p>Six nations share one map.</p><button class="go" data-act="intro-close" type="button">Choose a nation</button></div>';
    else if (!S.joined) {
      h = '<h2>Choose a nation</h2><div class="nations">' + NATIONS.map((n, i) => '<button data-act="pick-faction" data-nation="' + i + '" type="button" aria-pressed="' + (S.nation === i) + '">' + n + '</button>').join('') + '</div>';
      if (DEF.has('word')) h += '<p id="bad-words">To begin, connect a wallet first, then sign up.</p>';
      if (S.nation !== null) h += '<div class="card"><p id="picked">' + NATIONS[S.nation] + ' — a short doctrine line.</p><button class="go" data-stable="join-go" data-act="join" type="button">Start playing</button></div>';
    } else {
      h = '<div class="card" id="view-' + S.tab + '"><h2>' + ({ map: 'Map of the Frontier', holding: 'Your village', marches: 'Marches', more: 'More' })[S.tab] + '</h2>';
      if (S.tab === 'holding') h += '<p>Spearmen: <span id="troops">' + S.trained + '</span></p><button id="train-btn" data-act="train" type="button">Train spearmen</button>';
      if (S.tab === 'holding' && DEF.has('dead')) h += ' <button id="dead-btn" data-act="rally" type="button">Rally</button>';
      if (S.tab === 'holding' && DEF.has('throw')) h += ' <button id="throw-btn" data-act="boom" type="button">Feast</button>';
      if (S.tab === 'more' && DEF.has('soundtrap')) h += '<p>Effects: <span id="fx-state">' + S.fx + '</span></p><span data-act="fx-sound" data-v="on"><button id="fx-on" type="button">On</button></span> <button id="trap-btn" data-act="fx-level" type="button">Effects</button>';
      h += '</div>';
    }
    if (S.dial) h += '<div class="card" id="dial-card">The turn changes on its own.</div>';
    if (panel.innerHTML !== h) panel.innerHTML = h;
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const act = b.dataset.act;
    if (act === 'intro-close') S.stage = 'picker';
    else if (act === 'pick-faction') S.nation = Number(b.dataset.nation);
    else if (act === 'join') { if (KIND === 'spectate') { hit('join'); fetch('/write', { method: 'POST', body: 'join' }).catch(() => {}); } S.joined = true; S.tab = 'holding'; }
    else if (act === 'tab') { if (S.joined) S.tab = b.dataset.tab; else if (S.stage !== 'intro') { S.peek = b.dataset.tab; b.setAttribute('data-peek', String(Date.now())); } }
    else if (act === 'train') S.trained += 10;
    else if (act === 'dial') S.dial = !S.dial;
    else if (act === 'lang') S.lang = S.lang === 'en' ? 'ja' : 'en';
    else if (act === 'sound' || b.closest('[data-act="fx-sound"]')) hit('sound');
    else if (act === 'fx-level') { S.fx++; try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: false })); } catch {} }
    else if (act === 'boom') throw new Error('fixture: the feast failed');
    render();
  });
  render();
  if (DEF.has('error')) { console.error('fixture console error'); setTimeout(() => { throw new Error('fixture uncaught error'); }, 0); }
  setInterval(() => { if (KIND === 'spectate' || S.joined) { S.turn++; $('#turn').textContent = S.turn; } }, TURN);
</script>
</body></html>`;
}

/** Start the fixture: `{url, port, hits, writes, requests, close()}`. `port`: a number inside 45210–45249, or 0 for the first free one. */
export async function startFixture({ port = 0 } = {}) {
  const hits = { sound: 0, join: 0 }, writes = [], requests = [];
  const server = createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    requests.push(`${req.method} ${u.pathname}`);
    if (req.method !== 'GET' && req.method !== 'HEAD') { writes.push(`${req.method} ${u.pathname}`); res.writeHead(204); return res.end(); }
    if (u.pathname === '/__hit') { const w = u.searchParams.get('what'); if (w in hits) hits[w]++; res.writeHead(204); return res.end(); }
    const kind = u.pathname === '/demo/' ? 'demo' : u.pathname === '/frontier/frontier/' ? 'spectate' : null;
    if (!kind) { res.writeHead(u.pathname === '/favicon.ico' ? 204 : 404, { 'Content-Type': 'text/plain' }); return res.end(u.pathname === '/favicon.ico' ? '' : 'not found'); }
    const defects = new Set((u.searchParams.get('defects') ?? '').split(',').filter(Boolean));
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(fixturePage(kind, defects, Number(u.searchParams.get('turn') ?? 350)));
  });
  const listen = p => new Promise((ok, no) => { const bad = e => { server.off('listening', good); no(e); }, good = () => { server.off('error', bad); ok(); }; server.once('error', bad); server.once('listening', good); server.listen(p, '127.0.0.1'); });
  if (port) {
    if (port < PORTS.from || port > PORTS.to) throw new Error(`fixture port ${port} is outside ${PORTS.from}–${PORTS.to}`);
    await listen(port);
  } else {
    let bound = false;
    for (let p = PORTS.from; p <= PORTS.to && !bound; p++) { try { await listen(p); bound = true; } catch (e) { if (e.code !== 'EADDRINUSE') throw e; } }
    if (!bound) throw new Error(`no free port in ${PORTS.from}–${PORTS.to}`);
  }
  const p = server.address().port;
  return { url: `http://127.0.0.1:${p}`, port: p, hits, writes, requests, close: () => new Promise(r => { server.closeAllConnections?.(); server.close(() => r()); }) };
}
