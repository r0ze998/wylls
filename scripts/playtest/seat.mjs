#!/usr/bin/env node
// A chair in a War match for a Claude player (or anyone at a keyboard): the page in words and short commands, one call at
// a time, no browser, no key, no network.
//
//   node scripts/playtest/seat.mjs new <game> --seed 1 --seat 2 --style warrior [--tree <checkout>] [--view page|port] [--model <name>]
//   node scripts/playtest/seat.mjs do <game> "build farm; train spearmen 200; end"      (view page)
//   node scripts/playtest/seat.mjs tool <game> get_match_state '{"detail":"compact"}'   (view port: the six tools as an agent gets them)
//   node scripts/playtest/seat.mjs finish <game> '{"fun":3,"again":"no","stuck":"…","bored":"…","cheated":"…","best":"…","worst":"…","change":"…"}'
//   node scripts/playtest/seat.mjs collect <set> <game> [<game> …]                       → a set for compare.mjs
//
// <game> is a folder: game.json holds the seed, the seat and every call in order. Each call plays the calls so far again in
// a fresh world (a match is a pure function of them) and goes on from there; nothing can be taken back. `finish` plays it
// once more under the same watch as the scripted matches and writes the record. Everything goes through the Match Port
// (permutation-gateway/screens/warport.mjs), so the player can do what an agent can do, no more.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { base, NATION_NAMES as N } from './lib/record.mjs';
import { HELP, NOTE, parse, PATH, refusedText, split } from './lib/seatwords.mjs';
import { createPageNews } from './lib/pagenews.mjs';
import { createView } from './lib/seatview.mjs';
import { playersText, summarize } from './lib/report.mjs';
import { writeSet, writeSums } from './lib/store.mjs';
import { describeTree, openTree, REPO } from './lib/tree.mjs';
import { createWatch } from './lib/watch.mjs';

const { values: o, positionals: [cmd, at, ...rest] } = parseArgs({ allowPositionals: true, options: { seed: { type: 'string', default: '1' }, seat: { type: 'string', default: '0' }, style: { type: 'string', default: 'player' }, tree: { type: 'string', default: REPO }, view: { type: 'string', default: 'page' }, model: { type: 'string', default: '' } } });
const die = t => { console.error(t); process.exit(64); };
/** Say it and leave once it is written (a pipe takes a long text in pieces; the world's own timers would keep us here). */
const leave = text => new Promise(() => process.stdout.write(`${text}\n`, () => process.exit(0)));
const USAGE = 'node scripts/playtest/seat.mjs new|do|tool|finish|collect <game> … (see the head of the file)';
if (!at || !['new', 'do', 'tool', 'finish', 'collect'].includes(cmd)) die(USAGE);
const HERE = dirname(fileURLToPath(import.meta.url));
/** The chair itself is part of what was played: its digest goes into the set. */
const chair = () => { const h = createHash('sha256'); for (const f of ['seat.mjs', 'lib/pagenews.mjs', 'lib/seatwords.mjs', 'lib/seatview.mjs']) h.update(readFileSync(join(HERE, f))); return h.digest('hex'); };
const file = dir => join(resolve(dir), 'game.json');
const load = dir => { if (!existsSync(file(dir))) die(`no game in ${dir}`); return JSON.parse(readFileSync(file(dir), 'utf8')); };
const save = (dir, g) => { writeFileSync(`${file(dir)}.tmp`, `${JSON.stringify(g, null, 1)}\n`); renameSync(`${file(dir)}.tmp`, file(dir)); };

/** The tree's modules the chair needs (the page's own words in English). */
async function modules(dir) {
  const X = await openTree(dir), get = m => import(pathToFileURL(join(resolve(dir), m)).href);
  const LANG = await get('permutation-server/web/lang.mjs');
  try { LANG.setLang('en'); } catch { /* a page-only step of it: the words are set before that */ }
  const [HM, G, GEO, K, W, PA, MASK, FC, MC, FM, CHRON, BATTLE, CODEC, BYTES, MARCH, OWNCLASH, WORDS] = await Promise.all(['permutation-gateway/mcp/headless-match.mjs', 'permutation-gateway/demo/src/goalhud.mjs', 'permutation-server/web/frontier/fgeo.mjs', 'permutation-gateway/screens/kernel.mjs', 'permutation-gateway/screens/world.mjs', 'permutation-gateway/screens/demopact.mjs', 'permutation-gateway/demo/src/warmask.mjs',
    'permutation-server/web/frontier/hud/forecast.mjs', 'permutation-server/web/frontier/hud/marchcard.mjs', 'permutation-server/web/frontier/fmarch.mjs',
    'permutation-gateway/demo/src/pathchron.mjs', 'permutation-server/web/frontier/people/battle.mjs', 'permutation-server/web/frontier/fcodec.mjs', 'permutation-server/web/sdk/bytes.mjs', 'permutation-server/web/frontier/screens/march.mjs', 'permutation-server/web/frontier/map/ownclash.mjs', 'permutation-server/web/frontier/fi18n.mjs'].map(get));
  const { goalAlerts, alertNotice, WARNING, castleClashTiles, castleGuards, tileFactions } = G;
  return { ...X, X, HM, GEO, PA, goalAlerts, alertNotice, WARNING, castleClashTiles, castleGuards, tileFactions, pathEvents: CHRON.pathEvents, battleScene: BATTLE.battleScene, recordScene: OWNCLASH.recordScene, FATE_TEXT: WORDS.FATES, decode: CODEC.decode, bytes: BYTES.fromBase64, TEXT: G.TEXT.en, anyRule: g => G.anyRuleOf(G.cardModel(g), G.TEXT.en), K: K.kernel(), GENESIS: W.GENESIS_TS, RINGS: W.seasonRecord().rings.map(r => ({ ring: r.d, seed: r.seed })), rep: MASK.seatRep, refused: r => refusedText(r),
    FORECAST: (host, dest, depart, arrive, province, nation) => FC.forecast(K.kernel(), { host: { ...host, staminaValue: host.stamina, staminaBell: depart }, dest, departBell: depart, arriveBell: arrive, stance: 0, retreat: 'never' }, province, nation), ODDS: MC.forecastOdds, ODDS_BY_NUMBER: MC.oddsWord, AGAIN: MC.readyAgain, MARCH_COST: FM.setDepartStamina, SHIELDED: MARCH.destShieldedOf ?? null };
}

/** The match at the end of its call list: `{live, port, view, …}`; `watch`: a createWatch to read it with on the way. */
async function open(g, M, watch = null) {
  const { live, port } = await M.HM.createHeadlessMatch({ seed: g.seed, nation: g.seat });
  // (`dests`: host id → the name of the place it was sent to; `going`: host id → {p, q, tile, arriveTurn}, its march)
  const armies = new Map(), dests = new Map(), going = new Map(), T = () => live.summary().turn - live.goal().posted;
  const number = () => { for (const h of live.summary().me?.hosts ?? []) if (!armies.has(h.id)) armies.set(h.id, armies.size + 1); };
  const S = { live, port, armies, dests, going, T, number, news: null, view: createView({ live, seat: g.seat, M, armies, dests, going }) };
  S.call = async (tool, input) => {
    const r = tool === 'submit_orders' ? await port.submit(input) : tool === 'send_diplomacy' ? await port.diplomacy(input) : tool === 'place_deduction_pin' ? port.pin(input) : tool === 'get_match_events' ? await port.events(input) : tool === 'get_match_result' ? await port.result() : port.state(input);
    number();
    for (const x of (tool === 'submit_orders' && r?.applied) || []) { const o = input.orders[x.index]; if (o?.kind === 'march') going.set(o.host, { p: o.dest.p, q: o.dest.q, tile: o.dest.tile, arriveTurn: x.result?.arriveTurn }); }
    if (tool === 'submit_orders' && input.commit && r?.nextTurn !== undefined) watch?.look(live, live.summary());
    return r;
  };
  watch?.look(live, live.summary());
  number();
  // (the news of the next turn begins where the last one ended: orders sent since then are part of it)
  const last = g.calls.findLastIndex(c => c.tool === 'submit_orders' && c.input.commit), begin = () => { S.news = createPageNews({ live, seat: g.seat, M, armies, going, placeAt: (p, q, tile) => S.view.place({ province: [p, q], tile }, S.view.now()) }); };
  if (last < 0) begin();
  for (const [i, c] of g.calls.entries()) { if (c.to) dests.set(c.input.orders[0].host, c.to); await S.call(c.tool, c.input); if (i === last) begin(); }
  if (g.hash && g.calls.length && port.state({ detail: 'full' }).match.stateHash !== g.hash) throw new Error('the calls so far no longer make the same match: was the game\'s code changed under it?');
  return S;
}

// ------------------------------------------------------------------ the news between two looks
const who = (n, me) => (n === me ? 'you' : N[n] ?? 'nobody');
function newsOf(e, me, M, held) {
  const a = who(e.a, me), b = who(e.b, me), cap = t => String(t).charAt(0).toUpperCase() + String(t).slice(1), both = `${cap(a)} and ${b}`;
  switch (e.kind) {
    case 'pact-formed': return `${both} are now ${e.what === 'ally' ? `allies (${e.sharePct}% share)` : 'at truce'}`;
    case 'pact-extended': return `${both} extended their alliance`;
    case 'pact-expired': return `The ${e.what === 'ally' ? 'alliance' : 'truce'} of ${a} and ${b} ran out`;
    case 'offer-received': return `${cap(a)} made you an offer (#${e.offer})`;
    case 'offer-declined': return `${cap(a)} turned down your offer`;
    case 'betrayal': return `${cap(a)} BETRAYED ${b}`;
    case 'exile-vote': return e.b === undefined ? 'Exile vote: nobody is exiled (no lone top with 3 votes)' : null;
    case 'exiled': return `Exile vote: ${a} ${e.a === me ? 'are' : 'is'} exiled until turn ${e.until}`;
    case 'last-bell': return 'The last bell rang: every pact is over';
    case 'joint-came': case 'joint-missed': return `${who(e.a === me ? e.b : e.a, me)} ${e.kind === 'joint-came' ? 'came to' : 'missed'} the joint attack on ${N[e.castle.nation]} castle`;
    case 'gift-received': return `${cap(a)} sent you a gift: ${[e.troops ? `${e.troops} troops` : '', e.goods ? `${e.goods} food` : ''].filter(Boolean).join(' and ')}`;
    case 'phrase-received': return `${cap(a)} says: ${e.phrase !== undefined ? `"${M.PE.PHRASES.en[e.phrase - 1]}"` : `(${e.emoji})`}`;
    // (what concerns the player, the council and a rival near a win: the page's own notices, lib/pagenews.mjs)
    // (the page has no notice for a castle that nobody holds any more, nor for the player's own going from nobody to a rival)
    case 'castle-changed': {
      const was = held.get(e.a) ?? null, to = e.b === undefined || e.b > 5 ? null : e.b;
      if (to === me || (to !== null && (was === me || (e.a === me && was !== null)))) return null;
      return `${e.a === me ? 'Your own' : N[e.a]} castle ${to !== null ? `was taken by ${b}` : was === me ? 'is no longer yours: nobody holds it' : 'is held by nobody now'} (turn ${e.turn})`;
    }
    default: return null;
  }
}
/** The player's own things now: its armies, the length of its building queue, who holds each castle. */
function mine(S) {
  const x = S.view.now(), k = S.live.testPlay.kernel();
  return { castles: new Map(x.g.castles.map(c => [c.nation, c.holder])), hosts: new Map(x.me.hosts.map(h => [h.id, { troops: h.troops, at: S.view.place(h, x) }])), away: new Set(S.view.onWay(x).map(m => m.host)), known: new Set(S.armies.keys()), queue: (k?.queue ?? []).filter(q => q && q.kind).length };
}
/** What a person sees change by themself: an army that was thrown back is home again, a building is finished. (Arrivals and battles are the page's reports, lib/pagenews.mjs.) */
function changes(was, is, S) {
  const out = [], [p, q] = S.view.now().me.village;
  for (const id of S.armies.keys()) {
    // (an army sent to a place in the home province has its own report of what happened there)
    const a = was.hosts.get(id), b = is.hosts.get(id), sent = S.going.get(id);
    if (b?.at === 'home' && was.known.has(id) && !is.away.has(id) && (!a || was.away.has(id)) && !(sent?.p === p && sent.q === q)) out.push(`Your army #${S.armies.get(id)} is back at home: ${b.troops} troops`);
  }
  if (is.queue < was.queue) out.push('A building is finished');
  return out;
}

/** The end, as the page tells it. */
async function ending(S, g) {
  const r = await S.port.result();
  if (!r.ended) return null;
  const won = r.winners.includes(g.seat), names = r.winners.map(n => who(n, g.seat)).join(' and ');
  const paths = S.live.goal().result?.paths ?? [];
  return [`===== THE MATCH IS OVER on turn ${r.turn} =====`, r.outcome === 'timeout' ? `Time ran out. Closest to a win: ${names}.` : `${names} won: ${[...new Set(paths.map(p => PATH[p.path]))].join(', ')}.`, won ? 'YOU WON.' : 'You lost.',
    ...(r.outcome === 'timeout' ? [`Places: ${r.ranks.map(x => `${x.rank} ${who(x.nation, g.seat)} (${x.bestPath ? `${PATH[x.bestPath]} ${Math.round(x.frac * 100)}%` : '—'})`).join(', ')}`] : []),
    `The rulers unmasked: ${r.identities.filter(i => i.persona).map(i => `${N[i.nation]} — ${typeof i.persona === 'string' ? i.persona : i.persona.id ?? ''}`).join(', ')}.${g.said.some(x => x.ok && x.line.startsWith('guess')) ? ` Your guesses: ${r.pin.right ?? r.pin.correct ?? 0} right.` : ''}`].join('\n');
}

// ------------------------------------------------------------------ the commands
if (cmd === 'new') {
  const seat = Number(o.seat), seed = Number(o.seed);
  if (!(Number.isInteger(seat) && seat >= 0 && seat < 6) || !(Number.isInteger(seed) && seed > 0)) die('--seat 0 to 5, --seed 1 and up');
  if (!['page', 'port'].includes(o.view)) die('--view page | port');
  if (existsSync(file(at))) die(`${at} already holds a game`);
  const tree = describeTree(o.tree), M = await modules(tree.dir);
  mkdirSync(resolve(at), { recursive: true });
  const g = { v: 1, seed, seat, style: o.style, view: o.view, model: o.model, tree: { dir: tree.dir, commit: tree.commit, engine: tree.engine }, chair: chair(), calls: [], said: [], notes: [], looks: {}, since: 0, hash: null, end: null, answers: null };
  const S = await open(g, M);
  g.hash = S.port.state({ detail: 'full' }).match.stateHash;
  save(at, g);
  if (o.view === 'port') { const { TOOLS } = await import(pathToFileURL(join(tree.dir, 'permutation-gateway/screens/warport-schema.mjs')).href); await leave(JSON.stringify({ tools: TOOLS })); }
  await leave([`You are the ruler of ${N[seat]}, one of six nations. The other five rulers are played by the game.`, S.view.look('rules'), '', HELP, '', S.view.glance()].join('\n'));
}

if (cmd === 'do') {
  const g = load(at), text = rest.join(' ');
  if (g.view !== 'page') die('this game is played with the six tools: seat.mjs tool <game> <tool> \'<json>\'');
  if (g.end) die('the match is over: answer with finish <game> \'<answers>\'');
  const M = await modules(g.tree.dir), S = await open(g, M), out = [];
  const send = async (tool, input, to = null) => {
    const call = { tool, input: { requestId: `playtest-${g.calls.length}`, turn: S.T(), ...input }, ...(to ? { to } : {}) }, r = await S.call(tool, call.input);
    g.calls.push(call);
    return r;
  };
  const said = (line, r) => { const bad = r.refused?.[0] ?? (Array.isArray(r.refused) ? null : r.refused); const ok = r.ok || (!bad && r.applied?.length); g.said.push({ T: S.T(), line, ok: !!ok, ...(bad ? { code: bad.detail ?? bad.code } : {}) }); return ok; };
  // (a person sees at once that an order was refused: time does not pass on the same line after that)
  const refusals = () => g.said.filter(x => !x.ok).length, before = refusals();
  for (const line of split(text)) {
    const c = parse(line);
    if (c.end && refusals() > before) { out.push(`NOT RUN: "${line}" and what follows it — something before it on this line was refused. Nothing has happened since; put it right, or say "${line}" again.`); break; }
    if (c.error) { g.said.push({ T: S.T(), line, ok: false, code: 'Unknown' }); out.push(c.error); continue; }
    if (c.help) { out.push(HELP); continue; }
    if (c.look) { g.looks[c.look] = (g.looks[c.look] ?? 0) + 1; out.push(S.view.look(c.look)); continue; }
    if (c.note) { g.notes.push({ T: S.T(), ...c.note }); out.push(`noted (${c.note.kind})${c.note.text.includes(';') ? `: "${c.note.text}"` : ''}`); continue; }
    if (c.end) {
      let was = mine(S), news = [], n = 0, stopped = false;
      // (after the last turn the world confirms the result: nothing is left to decide, so those turns pass by themselves)
      const last = S.live.goal().war?.rules?.matchBells ?? 75;
      for (; n < c.end || (S.T() >= last && n < c.end + 5); n++) {
        const r = await send('submit_orders', { commit: true, orders: [] });
        if (r.refused?.length) { out.push(refusedText(r.refused[0])); break; }
        const e = await S.port.events({ since: g.since, limit: 200 }), goal = S.live.goal();
        g.since = e.nextSince;
        const is = mine(S), held = was.castles, page = S.news.since(), told = e.events.map(x => ({ x, t: newsOf(x, g.seat, M, held) })).filter(y => y.t), own = changes(was, is, S);
        was = is;
        news.push(...page.map(x => x.text), ...told.map(y => y.t), ...own);
        if (goal.result) { g.end = S.T(); break; }
        // (a person playing on stops when something is addressed to them or happens to them)
        if (S.T() < last && (own.length || page.some(x => x.stop) || told.some(({ x }) => x.b === g.seat || x.a === g.seat || x.kind === 'last-bell' || (x.kind === 'castle-changed' && held.get(x.a) === g.seat)))) { n++; stopped = n < c.end; break; }
      }
      g.said.push({ T: S.T(), line: `end ${n}`, ok: true });
      out.push(g.end ? [...news.map(t => `  - ${t}`), await ending(S, g), 'Now answer, with the program you played with: finish <game> \'{"fun":1-5,"again":"yes|no","stuck":"…","bored":"…","cheated":"…","best":"…","worst":"…","change":"…"}\''].join('\n') : `${stopped ? `(${n} of ${c.end} turns have passed: the news asks for you)\n` : ''}${S.view.glance(news)}`);
      if (g.end) break;
      continue;
    }
    if (c.pin) { const r = await send('place_deduction_pin', c.pin); out.push(said(line, r) ? `ok: ${line}` : `REFUSED ${line}: ${refusedText(r.refused)}`); continue; }
    if (c.action) {
      const r = await send('send_diplomacy', { action: c.action }), then = { offer: ' — the answer comes in 1 to 2 turns', extend: ' — you said yes to the extension', aid: r.applied?.[0]?.result?.arriveTurn !== undefined ? ` — arrives on turn ${r.applied[0].result.arriveTurn}` : '' }[c.action.op] ?? '';
      out.push(said(line, r) ? `ok: ${line}${then}` : `REFUSED ${line}: ${refusedText(r.refused[0])}`);
      continue;
    }
    let order = c.order, to = null, then = '';
    const me = S.view.now().me, idOf = k => [...S.armies].find(([, v]) => v === k)?.[0];
    if (c.form) order = { kind: 'muster', ...c.form, tile: me.tile };
    if (c.dissolve) order = { kind: 'dissolve', host: idOf(c.dissolve) };
    if (c.march) {
      const id = idOf(c.march.army), h = me.hosts.find(x => x.id === id), p = S.view.placeOf(c.march.to, h);
      if (!h) { g.said.push({ T: S.T(), line, ok: false, code: 'NoArmy' }); out.push(`you have no army #${c.march.army} standing anywhere`); continue; }
      if (typeof p === 'string') { g.said.push({ T: S.T(), line, ok: false, code: 'NoPlace' }); out.push(p); continue; }
      order = { kind: 'march', host: id, dest: { p: p.p, q: p.q, tile: p.tile } }; to = p.name;
      const x = S.view.now(), way = S.view.reach({ p: h.province[0], q: h.province[1], tile: h.tile }, p, h.unit), both = way.ok ? S.view.arrivalTaken(p, way.turns, x) : null;
      // (the page's march card does not let a second army arrive in a province on the same turn; it offers the next free one)
      if (both) { g.said.push({ T: S.T(), line, ok: false, code: 'ArrivalTaken' }); out.push(`REFUSED ${line}: ${refusedText({ code: 'ArrivalTaken' })}: your army #${both} arrives there on turn ${x.T + way.turns}`); continue; }
      const shut = way.ok ? S.view.shielded(p, way.turns, x) : null;
      if (shut) { const code = shut === 'own' ? 'OwnShielded' : 'Shielded'; g.said.push({ T: S.T(), line, ok: false, code }); out.push(`REFUSED ${line}: ${refusedText({ code })}`); continue; }
      if (way.ok) then = `; ${S.view.outlook(h, p, way.turns, x).text}`;
    }
    if (order.kind === 'dissolve' && !order.host) { g.said.push({ T: S.T(), line, ok: false, code: 'NoArmy' }); out.push(`you have no army #${c.dissolve}`); continue; }
    const r = await send('submit_orders', { orders: [order] }, to), ok = said(line, r);
    if (ok && to) S.dests.set(order.host, to);
    const arrive = r.applied?.[0]?.result?.arriveTurn;
    out.push(ok ? `ok: ${line}${arrive !== undefined ? ` — arrives${to ? ` at ${to}` : ''} on turn ${arrive}${then}` : ''}` : `REFUSED ${line}: ${refusedText(r.refused[0])}`);
  }
  g.hash = S.port.state({ detail: 'full' }).match.stateHash;
  save(at, g);
  await leave(out.join('\n'));
}

if (cmd === 'tool') {
  const g = load(at), [tool, json = '{}'] = rest, READ = ['get_match_state', 'get_match_events', 'get_match_result'], WRITE = ['submit_orders', 'send_diplomacy', 'place_deduction_pin'];
  if (g.view !== 'port') die('this game is played in words: seat.mjs do <game> "<commands>"');
  if (tool === 'note') { const [, kind, ...words] = rest; if (!NOTE.includes(kind) || !words.length) die(`note ${NOTE.join('|')} "<text>"`); const M = await modules(g.tree.dir), S = await open(g, M); g.notes.push({ T: S.T(), kind, text: words.join(' ') }); save(at, g); await leave('noted'); }
  if (![...READ, ...WRITE].includes(tool)) die(`tools: ${[...READ, ...WRITE].join(', ')}`);
  let input; try { input = JSON.parse(json); } catch (e) { die(`the input is not JSON: ${e.message}`); }
  const M = await modules(g.tree.dir), S = await open(g, M), T = S.T(), r = await S.call(tool, input);
  g.looks[tool] = (g.looks[tool] ?? 0) + 1;
  if (WRITE.includes(tool)) {
    g.calls.push({ tool, input });
    for (const [i, x] of (input.orders ?? [input.action ?? input]).entries()) { const bad = (Array.isArray(r.refused) ? r.refused : [r.refused]).filter(Boolean).find(y => y.index === i || y.index === -1); g.said.push({ T, line: x.kind ?? x.op ?? 'pin', ok: !bad, ...(bad ? { code: bad.detail ?? bad.code } : {}) }); }
    if (S.live.goal().result) g.end = S.T();
    g.hash = S.port.state({ detail: 'full' }).match.stateHash;
  }
  save(at, g);
  await leave(JSON.stringify(r));
}

if (cmd === 'finish') {
  const g = load(at);
  let answers; try { answers = JSON.parse(rest.join(' ') || '{}'); } catch (e) { die(`the answers are not JSON: ${e.message}`); }
  if (!g.end && !answers.quit) die('the match is not over. To leave it for good, say why: {"quit":"…", …}');
  const M = await modules(g.tree.dir), w = createWatch(M.X), t0 = Date.now(), S = await open(g, M, w), goal = S.live.goal(), r = goal.result, log = S.live.pactLog(), T = r ? r.bell - goal.posted : null;
  const winners = [...(r?.nations ?? [])], ranks = r?.timeout ? (r.ranks ?? []).map(x => ({ nation: x.nation, rank: x.rank, path: x.path ?? null, frac: +(x.frac ?? 0).toFixed(3), tiles: x.tiles ?? null })) : null;
  g.answers = answers;
  const tree = { ...describeTree(g.tree.dir) };
  if (tree.engine !== g.tree.engine) die('the game\'s code changed since this game began');
  const orders = {}; for (const x of g.said) { const k = x.line.split(' ')[0]; orders[k] = (orders[k] ?? 0) + 1; }
  g.record = { ...base({ kind: 'claude', tree, style: g.style, seat: g.seat, seed: g.seed, device: g.view }),
    result: r ? (winners.includes(g.seat) ? 'won' : 'lost') : 'none', timeout: r ? !!r.timeout : null, T, winners, paths: r && !r.timeout ? [...new Set((r.paths ?? []).map(p => p.path))] : [], shared: r ? winners.length > 1 : null, ranks,
    rank: r ? (winners.includes(g.seat) ? 1 : ranks?.find(x => x.nation === g.seat)?.rank ?? null) : null, ...w.done(winners[0] ?? null, T ?? S.T()),
    social: { pacts: log.filter(x => x.kind === 'pact').length, says: log.filter(x => x.kind === 'say').length, betrayals: log.filter(x => x.kind === 'betray').map(x => ({ by: x.a, on: x.b, T: x.bell - goal.posted })), exiled: log.find(x => x.kind === 'exiled')?.a ?? null, personas: null },
    player: { view: g.view, model: g.model || null, chair: g.chair, commands: g.said.length, orders, refused: g.said.filter(x => !x.ok).map(x => ({ T: x.T, line: x.line.slice(0, 80), code: x.code ?? null })), looks: g.looks, notes: g.notes, answers, quit: r ? null : S.T() },
    frozen: 0, errors: [], ms: Date.now() - t0 };
  save(at, g);
  await leave(`written. ${N[g.seat]} (${g.style}, seed ${g.seed}): ${g.record.result}${T !== null ? ` on turn ${T}` : ''}. Thank you for playing.`);
}

// collect
const games = rest.map(d => ({ d, g: load(d) })), missing = games.filter(x => !x.g.record);
if (!games.length) die(USAGE);
if (missing.length) die(`not finished: ${missing.map(x => basename(x.d)).join(', ')}`);
if (existsSync(join(resolve(at), 'matches.jsonl.gz'))) die(`${at} already holds a finished set`);
mkdirSync(join(resolve(at), 'games'), { recursive: true });
for (const { d, g } of games) writeFileSync(join(resolve(at), 'games', `${basename(d)}.json`), `${JSON.stringify({ ...g, tree: { commit: g.tree.commit, engine: g.tree.engine } }, null, 1)}\n`);
const first = games[0].g.record, records = games.map(x => x.g.record);
if (records.some(r => r.engine !== first.engine)) die('these games were not played on the same code');
const set = writeSet(resolve(at), records, { kind: 'claude', commit: first.commit, dirty: first.dirty, engine: first.engine, harness: first.harness, chairs: [...new Set(games.map(x => x.g.chair))], games: records.length });
writeFileSync(join(resolve(at), 'summary.md'), `${summarize(records, set).text}\n`);
writeFileSync(join(resolve(at), 'words.md'), `${playersText(records)}\n`);
writeSums(resolve(at));
console.log(`${records.length} records, plays ${set.plays}\nwritten: ${resolve(at)}`);
