// Living map (workstream 07): a KEYLESS sample world that a person can open in an ordinary browser.
//
// The fixture server (../server.mjs, started keyless: the viewer is named without deriving a key) sits behind a small
// front server that
//  - gives the page the test wallet of ../ws07/nokey-page.mjs (an address and NO key: it refuses to sign, WebCrypto key
//    operations and Workers refuse and are counted) by adding one module script before app.mjs, and serves
//    web/session.mjs with its key functions replaced by refusals — what `prepare` does for a Playwright context, done
//    here for any browser;
//  - answers /start: a page that writes the language, "title seen" and the wallet's name to storage (only what is not
//    there yet) and goes to the game with devWallet=off (frontier/config.mjs), so the page never makes a dev wallet;
//  - passes everything else through unchanged (the fixture's files, its fake herald and its fake relay).
// Nothing here derives a key, signs, or touches a chain. It listens on 127.0.0.1 only. The viewer's orders are refused
// by the fixture (a keyless viewer signs nothing): this is for LOOKING at the map, not for playing a season.
//
// Run from permutation-gateway/screens:
//   node --import ./codex/no-key-node.mjs livingmap/serve.mjs --port 41760 [--stage holding] [--live] [--turn 20]
//                                                             [--script] [--dense] [--out <folder for measurements>]
//                                                             [--query living=1]   (what the game page opens with)
//                                                             [--s1 | --s1 dry | --s1 cold]    (the S1 sample world: s1-world.mjs)
// `--live --script`: the showcase's script gives the viewer's orders from the world's side (director.mjs), and the
// page says so in a tag.
// Then open http://127.0.0.1:41760/start — or http://p1.localhost:41760/start for an origin with no earlier storage.
// A query on /start is kept (e.g. /start?lang=en&probe=2).
// With `--script`, http://127.0.0.1:41760/ is a still page (the door) whose link opens the world at an address of this
// run's own, so no storage of an earlier run is met there; the world's clock starts when the world is first opened.
import { createServer, request } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { startServer, CSP } from '../server.mjs';
import * as NK from '../ws07/nokey-page.mjs';
import { HOME, LATEST_UNIX } from '../world.mjs';
import { denseWorld } from './dense-world.mjs';
import { createDirector } from './director.mjs';
import { s1World } from './s1-world.mjs';

/** `--name value` and bare `--flag` arguments as an object. */
export function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) out[a.slice(2)] = true;
    else { out[a.slice(2)] = next; i++; }
  }
  return out;
}

const ENTRY = '<script type="module" src="app.mjs"></script>';
const START_PAGE = '<!doctype html><html lang="ja"><meta charset="utf-8"><title>Wylls</title><body><p>世界を開いています…</p><script type="module" src="/__lm/start.mjs"></script></body></html>';
/** The bare origin of a world with a script: a still page with the link into the world and the link to this work's notes (nothing here reads the world, so its clock has not started). */
// (`fresh`: the world at an address of this run's own — `lm-<run>.localhost`, which a browser takes for this machine —
// so that the page finds no storage of an earlier run there: a world that is started again is another world, and what
// a page kept of the last one (its march book above all, its guide's place, what it has shown) is not this one's.
// `/start` at the address the door was opened at stays as the second link, for a browser that does not take such a name)
const DOOR_HEAD = '<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/__lm/door.css">';
// (`s1`: the world is the S1 sample — only that one has the neighbours' villages and the keeps the second paragraph
// speaks of; a door without them said so all the same until 2026-11-21)
const doorPage = (lang, fresh, s1 = false) => (lang === 'en'
  ? `<!doctype html><html lang="en">${DOOR_HEAD}<title>Wylls — sample world</title><body><main><h1>Wylls — sample world</h1><p>This is a sample replay. The village's orders are given by a script (nothing is signed, no key is used). The world's clock starts when you open it.</p>${s1 ? '<p>The other nations\' villages and the three province keeps round the home village are sample values, placed so that every nation\'s way of building can be seen side by side. They are not the record of a world being played.</p>' : ''}<p>The script opens the seal of its own march a few seconds into the turn it arrives in. A player's page opens its seal a turn later, once that turn has ended and its key is out: in this sample your own seal opens one turn sooner than it would in play.</p><p><a class="go" href="${fresh}">Open the sample world</a></p><p><a href="/__lm/notes/UNSEAL.ja.html">The moment a seal opens — sealed, due, opened, waiting for the draw, the battle: before and after (Japanese, with photographs)</a></p><p><a href="/__lm/notes/ITEMS.ja.html">More kinds of thing on the map — woods, towns, castles: before and after (Japanese, with photographs)</a></p><p><a href="/__lm/notes/DETAIL.ja.html">The detail of the tiles and the buildings, and the player's figure: before and after (Japanese, with photographs)</a></p><p><a href="/__lm/notes/CHECKPOINT-1.ja.html">Read the notes of checkpoint 1 (Japanese, with photographs)</a></p><p><small>If the button does not open: <a href="/start">open it at this address</a>.</small></p></main></body></html>`
  : `<!doctype html><html lang="ja">${DOOR_HEAD}<title>Wylls — 見本の世界</title><body><main><h1>Wylls — 見本の世界</h1><p>これは見本の再生です。村の命令は台本が入れます（署名も鍵も使いません）。世界の時計は、開いたときに動き始めます。</p>${s1 ? '<p>自分の村のまわりにある他国の村と 3 つの州の砦は、国ごとの建て方を並べて見るために置いた見本の値です。遊んでいる世界の記録ではありません。</p>' : ''}<p>台本は、自分の進軍の封を、着いたターンの数秒後に開けます。遊ぶ人のページは、そのターンが終わって鍵が出てから開けるので、1 ターン遅くなります。この見本では、自分の封が、実際より 1 ターン早く開きます。</p><p><a class="go" href="${fresh}">見本の世界を開く</a></p><p><a href="/__lm/notes/UNSEAL.ja.html">封が開く瞬間（封じる・待つ・開く・決着を待つ・戦い）：前と後（写真つき）を読む</a></p><p><a href="/__lm/notes/ITEMS.ja.html">地図の上の物を増やす（森・街・城）：前と後（写真つき）を読む</a></p><p><a href="/__lm/notes/DETAIL.ja.html">タイルと建物の細部・プレイヤーの置き方：前と後（写真つき）を読む</a></p><p><a href="/__lm/notes/CHECKPOINT-1.ja.html">節目①の資料（写真つき）を読む</a></p><p><small>上のボタンで開かないとき：<a href="/start">この番地のまま開く</a></small></p></main></body></html>`);
/** The folder of this work's records, and the kinds of file of it a page may be given (GET /__lm/notes/<file>). */
const NOTES = new URL('../../../workstreams/07-player-experience/living-map/', import.meta.url);
const NOTE_TYPES = Object.freeze({ '.html': 'text/html; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.md': 'text/markdown; charset=utf-8', '.json': 'application/json' });

/** The module the game page runs before app.mjs: the key guard and the test wallet (no storage is written here). */
export const nokeyModule = viewer => `(${NK.init.toString()})(${JSON.stringify({ store: {}, address: viewer.wallet, name: NK.TEST_WALLET })});\n`;

/** The module of /start: storage for a returning player of the keyless viewer, then the game with devWallet=off. */
export function startModule({ lang = 'ja', query = '' } = {}) {
  const values = NK.storage({ lang });
  // (`query`: what the game page is opened with unless /start's own query says otherwise, e.g. "living=1")
  return `const values = ${JSON.stringify(values)};
const q = new URLSearchParams(location.search);
for (const [k, v] of new URLSearchParams(${JSON.stringify(String(query ?? ''))})) if (!q.has(k)) q.set(k, v);
const lang = q.get('lang');
q.delete('lang');
if (lang === 'ja' || lang === 'en') localStorage.setItem('ps-lang', lang);
for (const [k, v] of Object.entries(values)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v);
q.set('devWallet', 'off');
location.replace('/frontier/index.html?' + q);
`;
}

/**
 * Start the sample world: `{url, port, fixture, close()}`. `fixture` is the keyless fixture server (stage, live,
 * advance, heraldWith, … as ../server.mjs gives them). `answer(req, url)` may answer a request in the fixture's place:
 * `{status?, type?, body}` or null.
 */
export async function serve({ port = 0, stage = 'holding', live = false, turn = 20, lang = 'ja', dense = false, script = false, s1 = false, query = '', out = null, answer = null } = {}) {
  const fixture = await startServer({ keyless: true });
  fixture.stage(stage);
  if (live) fixture.live(true, { turn });
  // (`dense`: a crowded still world for measuring — every site of rings 2 and 3 held, the viewer's home kept as it is)
  if (dense) { fixture.openRings(4); fixture.heraldWith(denseWorld({ keep: [HOME] })); }
  // (`script`: the showcase's script gives the viewer's orders from the world's side — director.mjs; needs `live`)
  const director = script && live ? createDirector({ fixture }) : null;
  // (this run of the world, by the second it was started in: the door's link and the page's helper name it)
  const run = Date.now().toString(36);
  // (`s1`: the S1 sample world over the fixture — s1-world.mjs: a workshop, storehouses, caravans, towers, stances;
  // 'dry': the workshop is short of ore)
  // 'cold': it stands cold — a state the rules allow only to a village whose own ore is nothing, kept for looking at
  // how the cold forge is drawn, not for a showcase)
  const sample = s1 ? s1World({ fixture, now: () => fixture.world()?.now?.() ?? LATEST_UNIX, dry: s1 === 'dry' || s1 === 'cold' ? s1 : false }) : null;
  const answers = [answer, sample?.answer].filter(Boolean);
  const inner = new URL(fixture.url);
  const send = (res, status, type, body, extra = {}) => { res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra }); res.end(body); };
  const fetchInner = path => fetch(new URL(path, inner));

  const front = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const path = url.pathname;
    try {
      // (an answer in the fixture's place: the caller's own, then the S1 sample world's; each may ask for the fixture's answer with `inner`)
      // (`bytes`: the body as it came, for an answer made from a binary file; `text`: the same as words)
      const ask = async p => { const r = await fetchInner(p), bytes = new Uint8Array(await r.arrayBuffer()); return { ok: r.ok, status: r.status, bytes, text: Buffer.from(bytes).toString('utf8'), type: r.headers.get('content-type') ?? 'application/json' }; };
      for (const a of answers) {
        const own = await a(req, url, { inner: ask });
        if (own) return send(res, own.status ?? 200, own.type ?? 'application/json', typeof own.body === 'string' || own.body instanceof Uint8Array ? own.body : JSON.stringify(own.body));
      }
      // (the bare origin goes to /start: served at "/", the game page's relative addresses would not resolve.
      // A world with a script: the bare origin is a still page with the one link — the script's opening is meant to
      // be watched from its first second, and the world's clock starts when a page first reads it; a tool that opens
      // the bare origin on its own would otherwise have played the opening to nobody)
      if (req.method === 'GET' && path === '/' && director) return send(res, 200, 'text/html; charset=utf-8', doorPage(lang, `http://lm-${run}.localhost:${front.address()?.port ?? port}/start`, !!s1), { 'Content-Security-Policy': CSP });
      if (req.method === 'GET' && path === '/') { res.writeHead(302, { Location: '/start', 'Cache-Control': 'no-store' }); res.end(); return; }
      if (req.method === 'GET' && path === '/start') return send(res, 200, 'text/html; charset=utf-8', START_PAGE, { 'Content-Security-Policy': CSP });
      if (req.method === 'GET' && path === '/__lm/start.mjs') return send(res, 200, 'text/javascript; charset=utf-8', startModule({ lang, query }));
      if (req.method === 'GET' && path === '/__lm/nokey.mjs') return send(res, 200, 'text/javascript; charset=utf-8', nokeyModule(fixture.viewer));
      // (a measurement the page hands back is kept as a file under `out`, when one was named: POST /__lm/save?name=…)
      if (req.method === 'POST' && path === '/__lm/save') {
        if (!out) return send(res, 404, 'application/json', JSON.stringify({ code: 'NoOut', error: 'started without --out' }));
        const name = (url.searchParams.get('name') ?? 'result').replace(/[^\w.-]/g, '_').slice(0, 80) || 'result';
        const parts = []; for await (const chunk of req) parts.push(chunk);
        const text = Buffer.concat(parts).toString('utf8');
        JSON.parse(text);   // (only JSON is kept)
        await mkdir(out, { recursive: true });
        await writeFile(join(out, `${name}.json`), text);
        return send(res, 200, 'application/json', JSON.stringify({ ok: true, name }));
      }
      // (the showcase's script: the page's helper, its tag's style, the march book entries and the script's log)
      // (the page's helper is told which run of the world this is and where the page keeps its march book: what the
      // book holds of an earlier run is put away before the page reads it — director-page.mjs)
      if (director && req.method === 'GET' && path === '/__lm/director-page.mjs') return send(res, 200, 'text/javascript; charset=utf-8', (await readFile(new URL('./director-page.mjs', import.meta.url), 'utf8')).replace('"__LM_RUN__"', JSON.stringify(run)).replace('"__LM_BOOK_KEY__"', JSON.stringify(String(director.book().key ?? ''))));
      if (director && req.method === 'GET' && path === '/__lm/director.css') return send(res, 200, 'text/css; charset=utf-8', await readFile(new URL('./director.css', import.meta.url)));
      if (director && req.method === 'GET' && path === '/__lm/door.css') return send(res, 200, 'text/css; charset=utf-8', await readFile(new URL('./door.css', import.meta.url)));
      if (director && req.method === 'GET' && path === '/__lm/book.json') return send(res, 200, 'application/json', JSON.stringify(director.book()));
      if (director && req.method === 'GET' && path === '/__lm/director.json') return send(res, 200, 'application/json', JSON.stringify({ log: director.log, state: director.state() }));
      // (the frame stopwatch a person or a tool runs in the page: frames-page.mjs)
      if (req.method === 'GET' && path === '/__lm/frames.mjs') return send(res, 200, 'text/javascript; charset=utf-8', await readFile(new URL('./frames-page.mjs', import.meta.url)));
      // (the cast's rules, asked of the page itself: check-page.mjs)
      if (req.method === 'GET' && path === '/__lm/check.mjs') return send(res, 200, 'text/javascript; charset=utf-8', await readFile(new URL('./check-page.mjs', import.meta.url)));
      // (the bench for the pictures drawn by code: lab-page.mjs)
      if (req.method === 'GET' && path === '/__lm/lab.mjs') return send(res, 200, 'text/javascript; charset=utf-8', await readFile(new URL('./lab-page.mjs', import.meta.url)));
      // (this work's own records, for reading beside the sample world: the checkpoint page and its photographs. A
      // page opened as a file shows no photograph in the desktop app's preview; served from here it does. Only a file
      // of that one folder, by a plain relative name, of a kind a page shows)
      if (req.method === 'GET' && path.startsWith('/__lm/notes/')) {
        let rel = '';
        try { rel = decodeURIComponent(path.slice('/__lm/notes/'.length)); } catch { rel = ''; }
        const type = NOTE_TYPES[rel.slice(rel.lastIndexOf('.'))];
        if (!type || !/^[\w.\-/]+$/.test(rel) || rel.split('/').some(s => s === '' || s === '.' || s === '..')) return send(res, 404, 'text/plain; charset=utf-8', 'not a note');
        try { return send(res, 200, type, await readFile(new URL(rel, NOTES))); } catch { return send(res, 404, 'text/plain; charset=utf-8', 'no such note'); }
      }
      if (req.method === 'GET' && (path === '/' || path === '/frontier' || path === '/frontier/' || path.endsWith('.html'))) {
        const r = await fetchInner(path + url.search);
        let body = await r.text();
        // (a page with the game's entry gets the key guard and the test wallet first; any other page is passed as it is)
        if (r.ok && body.includes(ENTRY)) body = body.replace(ENTRY, `<script type="module" src="/__lm/nokey.mjs"></script>\n${director ? '<script type="module" src="/__lm/director-page.mjs"></script>\n' : ''}${ENTRY}`);
        const headers = {};
        for (const h of ['content-type', 'content-security-policy', 'referrer-policy', 'x-content-type-options', 'cache-control']) if (r.headers.get(h)) headers[h] = r.headers.get(h);
        res.writeHead(r.status, headers); res.end(body);
        return;
      }
      if (req.method === 'GET' && /\/session\.mjs$/.test(path)) {
        const r = await fetchInner(path + url.search);
        const body = await r.text();
        if (!/export async function keyFromSeed/.test(body) || !/export async function publicKeyOf/.test(body)) return send(res, 500, 'application/json', JSON.stringify({ code: 'GuardStale', error: 'web/session.mjs changed: the keyless guard no longer knows its key functions' }));
        return send(res, r.status, 'text/javascript; charset=utf-8', body + NK.SESSION_GUARD);
      }
      // everything else: the fixture's own answer, passed through
      const p = request({ host: inner.hostname, port: inner.port, path: req.url, method: req.method, headers: { ...req.headers, host: inner.host } }, r => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
      p.on('error', e => { if (!res.headersSent) send(res, 502, 'application/json', JSON.stringify({ code: 'FixtureDown', error: String(e?.message ?? e) })); else res.destroy(); });
      req.pipe(p);
    } catch (e) {
      if (!res.headersSent) send(res, 500, 'application/json', JSON.stringify({ code: 'FrontError', error: String(e?.message ?? e) })); else res.destroy();
    }
  });
  await new Promise((resolve, reject) => { front.once('error', reject); front.listen(port, '127.0.0.1', resolve); });
  const at = front.address().port;
  return {
    url: `http://127.0.0.1:${at}`,
    port: at,
    fixture,
    director,
    sample,
    close: async () => { director?.stop(); await new Promise(r => { front.closeAllConnections?.(); front.close(r); }); await fixture.close(); },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const a = parseArgs(process.argv.slice(2));
  const world = await serve({ port: Number(a.port ?? 0), stage: typeof a.stage === 'string' ? a.stage : 'holding', live: !!a.live, turn: Number(a.turn ?? 20), lang: a.lang === 'en' ? 'en' : 'ja', dense: !!a.dense, script: !!a.script, s1: a.s1 === 'dry' || a.s1 === 'cold' ? a.s1 : !!a.s1, query: typeof a.query === 'string' ? a.query : '', out: typeof a.out === 'string' ? resolve(a.out) : null });
  console.log(`living-map sample world (keyless): ${world.url}/start`);
  const stop = async () => { await world.close().catch(() => {}); process.exit(0); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
}
