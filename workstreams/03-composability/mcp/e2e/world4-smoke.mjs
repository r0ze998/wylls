#!/usr/bin/env node
// (2026-12-25, launch) One whole pass over a running public MCP server in front of the shared world, as an AI that has only
// its address: connect, tool list, the guide, every world read once, then the play tools in DRY-RUN. A report at the end.
//
//   node e2e/world4-smoke.mjs --url http://127.0.0.1:<port> [--token-file <file>] [--reads-only] [--max-behind <turns>]
//        [--expect-program <id>] [--expect-cluster <name>] [--expect-world <id>] [--out <report.json>]
//   node e2e/world4-smoke.mjs --stand-in          the same pass over a stand-in it starts itself (no world needed)
//
// It never plays. A write tool is called only after the server itself says its mode is `dry-run` (get_play_info), and what
// it submits then only LOOKS filled in: made-up addresses and fixed bytes where a signature goes. No key exists here, so
// even a server switched to `on` in that same second could only have it refused by the chain. In any other mode the play
// part is skipped and said so. A dry run is counted like a real one: a pass uses 1 entry and 3 orders of the server's day,
// and where this server forwards marches 1 march more.
//
// A world that is behind its clock is reported (WARN), and is a failure only over --max-behind: give it before an opening.
// So is a clock of this machine that differs from the server's: then nobody can say how old the world is.
// The world's own address, which the server names for the players' bridges, is asked once too (one GET): one that only sends
// its visitors on is a failure (no bridge follows it); one that does not answer from here is a warning, a failure with --max-behind.
// A data server that has stopped reading the chain, a file that should be there and is not, and an answer with nothing in
// it are failures always. Exit 0: no check failed (the last line says OK only when there was no warning either). 1: one
// did. 64: wrong arguments. Node >= 20 built-ins only.
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { compileMessage, wireTransaction } from '../../../../permutation-server/web/sdk/solana-tx.mjs';
import { encode } from '../../../../permutation-server/web/sdk/base58.mjs';
import { sentOn } from '../src/play-remote.mjs';

const VERSION = '2025-11-25';
/** What an answer of 25,000 tokens is, roughly, in characters: some clients cut there. */
const LONG = 64 * 1024;
export const READS = Object.freeze(['get_world_guide', 'get_world_season', 'get_world_status', 'get_standings', 'get_nations', 'get_sieges', 'get_season_final', 'get_public_holding',
  'get_map_view', 'get_map_ring', 'get_keep_history', 'get_war_report', 'get_chronicle', 'get_events', 'get_world_goals']);
const UNDATED = new Set(['get_world_guide', 'get_season_final']);
/** Not published, or nothing there: an answer, not a fault. */
const MAY_BE_ABSENT = new Set(['get_season_final', 'get_public_holding', 'get_keep_history', 'get_world_goals']);
/** What the data server writes with the first turns it settles: only a world in its first two hours may not have it yet. */
const SETTLED_FIRST = new Set(['get_standings', 'get_nations', 'get_sieges', 'get_chronicle']);
const YOUNG_TURNS = 12;
/** Turns an answer may be older than the last turn the world is settled through (its file is written a little later). */
const OLDER_TURNS = 6;
/** From here on a reading of the chain's clock is old: the server's own number (src/world-guide.mjs freshness). */
const OLD_READING_SECS = 1800;
/** How far this machine's clock and the time on the server's answers may lie apart (that time is in whole seconds, and an answer may be slow). */
const APART_SECS = 120;
const isList = (v, least = 0) => Array.isArray(v) && v.length >= least;
/** What a read's answer must hold: a well-formed shell with nothing in it is a fault too. `seen.events`: the feed's length by the status. */
const HOLDS = {
  get_world_guide: o => typeof o.game === 'string' && isList(o.firstMoves, 1),
  get_world_season: o => !!o.season && !!o.record?.programId,
  get_world_status: o => !!o.world?.id && !!o.world.programId && Number.isInteger(o.clock?.turn),
  get_standings: o => Number.isInteger(o.standings?.bell) && isList(o.standings.factions, 6) && o.standings.factions.every(x => Number.isInteger(x?.faction) && Number.isInteger(x.provinces)),
  get_nations: o => isList(o.nations?.stances, 6),
  get_sieges: o => isList(o.sieges?.sieges) && isList(o.sieges.keeps),
  get_season_final: o => !!o.final,
  get_public_holding: o => !!o.holding,
  get_map_view: o => o.kind === 'province',
  get_map_ring: o => isList(o.provinces, 1),
  get_keep_history: o => isList(o.keep?.holders),
  get_war_report: o => isList(o.wars) && isList(o.sieges) && isList(o.contestedKeeps),
  get_chronicle: o => Number.isInteger(o.day) && isList(o.events),
  get_events: (o, seen) => isList(o.events, seen.events > 0 ? 1 : 0),
  get_world_goals: o => isList(o.goals) || o.goals?.cut === true,
};
/** The tools a player's bridge uses to play (src/public-play.mjs PLAY_TOOLS), and the one a server lists only when its operator gave it marches. */
const MARCH = 'submit_signed_march';
const PLAYS = ['get_play_info', 'get_play_relay', 'get_play_act_context', 'get_play_transaction', 'submit_signed_entry', 'submit_signed_village', 'submit_signed_act'];

/** Refusals of an order that say how the server is set or how much of its day is used. */
const SET_SO = new Set(['PlayDailyCap', 'PlayMarchCap', 'SponsorMarchOff', 'TooManySessions', 'WritesPaused', 'KeyRequired']);

/** `--url`: https anywhere, http on this machine only; the path is `/public/mcp` when none is given. */
export function smokeUrl(text) {
  let u; try { u = new URL(String(text)); } catch { return null; }
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname);
  if (!(u.protocol === 'https:' || (u.protocol === 'http:' && local)) || u.username || u.password || u.search || u.hash) return null;
  if (u.pathname === '/') u.pathname = '/public/mcp';
  return u.href;
}

/** A transaction that looks filled in by `who`, paid by `payer`: fixed bytes in its slot, made by no key. */
function lookalike({ payer, who, program, blockhash }) {
  const message = compileMessage({ feePayer: payer, recentBlockhash: blockhash, instructions: [{ programId: program,
    keys: [{ pubkey: who, isSigner: true, isWritable: false }, { pubkey: payer, isSigner: true, isWritable: true }], data: new Uint8Array(40).fill(3) }] });
  return Buffer.from(wireTransaction(message, { [who]: new Uint8Array(64).fill(9) })).toString('base64');
}

/**
 * The pass. → `{ok, rows: [{id, what, result: PASS|WARN|FAIL|SKIP, ms, …}], world, asOf, play}`.
 * `fetch`, `now`, `wait` and `log` can be given (tests); `visit`: the `fetch` for the world's own address, which the server names. `stamped`: whether the time on the server's answers (HTTP `Date`) can
 * be held against `now` (a stand-in's world has a clock of its own, its answers carry this machine's).
 */
export async function smoke({ url, token = null, readsOnly = false, maxBehind = null, expect = {}, fetch: f = (...a) => globalThis.fetch(...a), now = Date.now, stamped = now === Date.now, wait = ms => new Promise(r => setTimeout(r, ms)), log = () => {}, visit = (...a) => globalThis.fetch(...a) }) {
  const rows = [];
  let session = null, id = 0, version = null;
  const clean = v => (token ? JSON.parse(JSON.stringify(v).replaceAll(token, '[token]')) : v);
  const note = (rid, what, result, more = {}) => { const row = clean({ id: rid, what, result, ...more }); rows.push(row); log(`${result.padEnd(4)} ${rid.padEnd(4)} ${row.what}${row.detail ? `  (${row.detail})` : ''}`); return result === 'PASS'; };
  const check = (rid, what, ok, more) => note(rid, what, ok ? 'PASS' : 'FAIL', more);
  async function rpc(method, params, { notify = false } = {}) {
    for (let i = 0; ; i++) {
      const t0 = performance.now();
      let res, text;
      // (no answer is an answer of this pass: the check at this place fails, and the report is still written)
      const lost = says => ({ status: 0, body: null, chars: 0, ms: Math.round(performance.now() - t0), session: null, lost: says });
      try { res = await f(url, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(45_000), body: JSON.stringify({ jsonrpc: '2.0', ...(notify ? {} : { id: ++id }), method, ...(params ? { params } : {}) }),
        headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(version ? { 'mcp-protocol-version': version } : {}), ...(session ? { 'mcp-session-id': session } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) } });
        text = await res.text(); } catch (e) { return lost(`no answer: ${e.cause?.code ?? e.name}`); }
      const to = sentOn(res, url); if (to) return lost(`it only sends its visitors on, to ${to}: this pass follows no redirect`);
      const retry = Number(res.headers.get('retry-after'));
      // (a limit is waited out as an honest client does, not reported as a fault)
      if (res.status === 429 && i < 4 && retry > 0 && retry <= 30) { await wait(retry * 1000); continue; }
      let body = null; try { body = text ? JSON.parse(text) : null; } catch { /* said by the caller's check */ }
      const stamp = Date.parse(res.headers.get('date') ?? '');
      return { status: res.status, body, chars: text.length, ms: Math.round(performance.now() - t0), session: res.headers.get('mcp-session-id'), stamp: Number.isFinite(stamp) ? stamp : null };
    }
  }
  const tool = async (name, args = {}) => {
    let r;
    for (let i = 0; ; i++) {
      r = await rpc('tools/call', { name, arguments: args });
      // (the play tools say their own limit inside the answer: nothing was sent, and it names the wait)
      const e = r.body?.result?.structuredContent?.error;
      if (e?.code === 'PlayRateLimited' && e.sent === false && i < 4 && e.retryAfterSecs > 0 && e.retryAfterSecs <= 30) { await wait(e.retryAfterSecs * 1000); continue; }
      break;
    }
    return { ...r, out: r.body?.result?.structuredContent ?? null, isError: r.body?.result ? r.body.result.isError === true : null, code: r.body?.result?.structuredContent?.error?.code ?? r.body?.error?.data?.code ?? null };
  };
  /** An AI reads the text of an answer; the data beside it is for programs. Both must say the same. */
  const sameText = r => { try { return JSON.stringify(JSON.parse(r.body.result.content[0].text)) === JSON.stringify(r.out); } catch { return false; } };
  /** Why a tool's answer is not the one hoped for, in the server's own words. */
  const why = r => { if (r.lost) return r.lost; const e = r.out?.error ?? r.body?.error; return `HTTP ${r.status}, ${[e?.code, e?.data?.reason, e?.message].filter(Boolean).join(': ').slice(0, 200) || JSON.stringify(r.out ?? r.body).slice(0, 200)}`; };
  /** What stands where a player's bridge would read the world → [result, detail]. */
  const worldAt = async at => {
    if (!at) return ['WARN', 'it names none (WYLLS_MCP_PUBLIC_WORLD_URL): every player has to give it (--herald)'];
    const none = maxBehind === null ? 'WARN' : 'FAIL';
    let r, record; try { r = await visit(`${at}/h/season`, { redirect: 'manual', credentials: 'omit', signal: AbortSignal.timeout(15_000) }); record = await r.json().catch(() => null); } catch (e) { return [none, `${at}: no answer: ${e.cause?.code ?? e.name}`]; }
    const to = sentOn(r, at); if (to) return ['FAIL', `${at} only sends its visitors on, to ${to}: a bridge follows no redirect, name the address where the world itself answers (WYLLS_MCP_PUBLIC_WORLD_URL)`];
    if (!record?.programId) return [none, `${at}: HTTP ${r.status}, no record of a world`];
    return !world?.programId || record.programId === world.programId ? ['PASS'] : ['FAIL', `${at} is the world of ${record.programId}, not the one that is read here`];
  };
  const end = extra => ({ ok: !rows.some(r => r.result === 'FAIL'), rows, ...clean(extra) });
  let world = null, asOf = null, play = null;

  // ---- A: a stranger's client connects
  const init = await rpc('initialize', { protocolVersion: VERSION, capabilities: {}, clientInfo: { name: 'wylls-world-smoke', version: '1' } });
  if (init.lost) { check('A1', 'the server answers', false, { detail: init.lost }); return end({ world, asOf, play }); }
  const hello = init.body?.result;
  if (!check('A1', 'initialize answers with the server\'s name and a version both sides speak', init.status === 200 && hello?.serverInfo?.name === 'wylls-mcp-public' && typeof hello.protocolVersion === 'string', { ms: init.ms, detail: `HTTP ${init.status}, ${hello?.serverInfo?.name ?? 'no name'}, ${hello?.protocolVersion ?? 'no version'}` })) return end({ world, asOf, play });
  session = init.session; version = hello.protocolVersion;
  await rpc('notifications/initialized', undefined, { notify: true });
  const first = String(hello.instructions ?? '').slice(0, 512);
  check('A2', 'the first 512 characters of the instructions say what this is, where to start, and that nothing here has money value', /get_world_guide/.test(first) && /read-only/.test(first) && /no money value/.test(first));
  const list = await rpc('tools/list'), listed = list.body?.result?.tools ?? [];
  const names = listed.map(t => t.name), missing = READS.filter(n => !names.includes(n));
  check('A3', 'every world read is listed', missing.length === 0, { detail: list.lost ?? (missing.length ? `missing: ${missing.join(', ')}` : `${names.length} tools`) });
  const plain = listed.filter(t => !(t.title && t.description && t.inputSchema?.type === 'object' && typeof t.annotations?.readOnlyHint === 'boolean' && t.name.length <= 64));
  check('A4', 'every tool has a title, a description, a schema and says whether it is read-only', listed.length > 0 && plain.length === 0, { detail: plain.map(t => t.name).join(', ') || undefined });
  const lying = listed.filter(t => t.annotations?.readOnlyHint !== t.name.startsWith('get_'));
  check('A5', 'exactly the get_* tools say they are read-only', lying.length === 0, { detail: lying.map(t => t.name).join(', ') || undefined });

  // ---- B: every world read once
  const place = { p: 1, q: 0 };
  const args = { get_map_ring: { ring: 2 }, get_events: { limit: 5 }, get_public_holding: { p: 1, q: 0, site: 0 } };
  let clock = null, clockAt = 0, stamp = null, seen = { events: 0 };
  for (const [i, name] of READS.entries()) {
    if (!names.includes(name)) continue;
    const rid = `B${i + 1}`;
    const r = await tool(name, args[name] ?? (['get_map_view', 'get_keep_history'].includes(name) ? place : {}));
    const facts = { ms: r.ms, chars: r.chars };
    if (r.isError !== false) {
      const young = Number.isInteger(clock?.turn) && clock.turn < YOUNG_TURNS;
      const absent = r.isError === true && r.code === 'NotFound' && (MAY_BE_ABSENT.has(name) || (SETTLED_FIRST.has(name) && young));
      if (absent) note(rid, `${name}: nothing published there (NotFound)`, 'PASS', facts);
      else check(rid, name, false, { ...facts, detail: `${why(r)}${r.code === 'NotFound' && SETTLED_FIRST.has(name) ? `; the clock is at turn ${clock?.turn ?? '?'}: it should be there by now` : ''}` });
      continue;
    }
    const turn = r.out?.asOf?.turn, older = Number.isInteger(turn) && Number.isInteger(asOf?.turn) ? asOf.turn - turn : 0;
    const fault = !UNDATED.has(name) && typeof r.out?.asOf?.says !== 'string' ? 'does not say how old it is (asOf)'
      : !HOLDS[name](r.out ?? {}, seen) ? 'the answer does not hold what it should: nothing in it, an empty list or row, or no turn'
        : isList(r.out.unavailable, 1) && !(clock?.turn < YOUNG_TURNS) ? `without its ${r.out.unavailable.join(' and ')}: not published`
          : older > OLDER_TURNS ? `of turn ${turn}: ${older} turns older than the world it is about`
            : !sameText(r) ? 'its text, which is what an AI reads, does not say what its data says'
              : r.chars > LONG ? `${r.chars} characters` : null;
    check(rid, name, fault === null, { ...facts, detail: fault ?? undefined });
    if (name === 'get_world_status') {
      world = r.out?.world ?? null; asOf = r.out?.asOf ?? null; clock = r.out?.clock ?? null; clockAt = now(); stamp = r.stamp; seen = { events: Number(r.out?.herald?.events) || 0 };
      for (const [key, field, want] of [['program', 'programId', expect.program], ['cluster', 'cluster', expect.cluster], ['world', 'id', expect.world]]) if (want) check(`W-${key}`, `the world's ${key} is the one expected`, String(world?.[field]) === String(want), { detail: String(world?.[field]) });
    }
    if (name === 'get_map_view' && r.out?.kind === 'province') check(`${rid}b`, 'the province names nations, not numbers', r.out?.keep === null || typeof r.out?.keep?.nation === 'string');
  }
  if (names.includes('get_world_guide')) {
    const topics = [];
    for (const topic of ['rules', 'names']) topics.push(await tool('get_world_guide', { topic }));
    check('B16', 'the guide has the rules and the names too', topics.every(t => t.isError === false && t.chars < 12_000));
  }
  const wrong = await tool('get_map_view', { p: 'one', q: 0 });
  check('B17', 'a wrong argument is refused with its reason', wrong.body?.error?.code === -32602 && /p must be/.test(wrong.body.error.message), { detail: wrong.lost ?? wrong.body?.error?.message });

  // ---- how old the world is: the turns it is settled behind its clock, and those gone by since the data server read that clock
  // (turns alone say nothing about a data server that has stopped: its clock stands still with the world. A local test
  //  world's clock may be set apart from this machine's on purpose: it has no age.)
  const test = ['localnet', 'fixture'].includes(world?.cluster);
  // (two clocks that differ: which one is wrong is not known here. The ages below go by the server's, so that a wrong clock
  //  on this machine is not told as a data server that stopped; and this line keeps the pass from saying OK)
  const apart = stamped && stamp !== null ? Math.round((clockAt - stamp) / 1000) : 0, agree = Math.abs(apart) <= APART_SECS;
  const clocks = 'this machine\'s clock and the server\'s agree', differ = `this machine's is ${Math.round(Math.abs(apart) / 60)} minutes ${apart > 0 ? 'ahead of' : 'behind'} the time on the server's answers: put the wrong one right, then run this again`;
  if (stamped && stamp === null && clock) note('T0', clocks, 'WARN', { detail: 'the server\'s answers carry no time' });
  else if (stamped && clock) note('T0', clocks, agree ? 'PASS' : maxBehind !== null ? 'FAIL' : 'WARN', { detail: agree ? undefined : differ });
  if (!agree) clockAt = stamp;
  const read = Number.isInteger(clock?.chainTime) && !test ? Math.max(0, Math.floor(clockAt / 1000) - clock.chainTime) : null;
  const age = Math.max(read ?? 0, (asOf?.clockReadMinutesAgo ?? 0) * 60), since = Math.floor(age / (clock?.turnSecs > 0 ? clock.turnSecs : 600));
  const b = asOf?.turnsBehind ?? null, behind = b === null ? null : b + since;
  const said = b === null ? 'not known' : `settled through turn ${asOf.turn}, clock at ${asOf.clockTurn}: ${b} behind${since ? `, and ${since} more turns since that clock was read` : ''}`;
  if (maxBehind !== null) check('T1', `the world is at most ${maxBehind} turns behind`, behind !== null && behind <= maxBehind, { detail: said });
  else note('T1', 'how far the world is behind', behind !== null && since === 0 && /^Up to date/.test(asOf.says) ? 'PASS' : 'WARN', { detail: said });
  if (read === null && !test && age === 0) note('T2', 'the data server goes on reading the chain', 'WARN', { detail: 'not known: no reading of the chain\'s clock in its answers' });
  else if (test && age === 0) note('T2', 'the data server goes on reading the chain', 'SKIP', { detail: 'a local test world: its clock says nothing about that' });
  // (a reading is some seconds old while all is well: from a turn on it is worth a look, before it is an old picture)
  else note('T2', 'the data server goes on reading the chain', age > OLD_READING_SECS ? 'FAIL' : since > 0 ? 'WARN' : 'PASS',
    { detail: since > 0 || age > OLD_READING_SECS ? `its last reading of the chain's clock is ${Math.floor(age / 60)} minutes old${age > OLD_READING_SECS ? ': everything above is an old picture' : ''}` : undefined });

  // ---- C: the play tools, dry run only
  const skip = reason => { play = { tested: false, why: reason }; note('C0', 'play tools', 'SKIP', { detail: reason }); return end({ world, asOf, play }); };
  if (readsOnly) return skip('--reads-only');
  if (rows.some(r => r.id.startsWith('W-') && r.result === 'FAIL')) return skip('this is not the world that was expected: nothing is submitted to it');
  const plays = PLAYS.filter(n => !names.includes(n));
  if (plays.length === PLAYS.length) return skip('this server lists no play tools');
  if (!check('A6', 'every play tool is listed', plays.length === 0, { detail: plays.length ? `missing: ${plays.join(', ')}` : undefined })) return skip('a play tool is missing: nothing is submitted');
  const info = await tool('get_play_info'), mode = info.out?.server?.mode ?? null;
  if (!check('C1', 'get_play_info answers', info.isError === false && mode !== null, { ms: info.ms, detail: info.isError === false ? `mode ${mode}` : why(info) })) return end({ world, asOf, play });
  const [stands, detail] = await worldAt(info.out.worldUrl); note('C1b', 'the world answers at the address the server names for it', stands, { detail });
  if (mode !== 'dry-run') return skip(`the server's mode is "${mode}", not "dry-run": nothing is submitted`);
  play = { tested: true, mode, operatorPays: info.out.operatorPays ?? null, today: info.out.server.today ?? null };
  if (info.out.server.paused) return skip('the operator has paused play');
  const program = info.out.world?.program;
  if (!check('C2', 'the gateway serves the world that is read here', !!program && program === world?.programId, { detail: `${program ?? 'no program named'}` })) return skip('the gateway\'s world is not the one that is read here');
  const relay = await tool('get_play_relay');
  const pool = relay.out?.body?.feePayer, blockhash = relay.out?.body?.blockhash;
  if (!check('C3', 'the relay names who pays and a fresh blockhash', relay.isError === false && relay.out.status === 200 && !!pool && !!blockhash, { ms: relay.ms, detail: relay.isError === false ? undefined : why(relay) })) return skip('no relay');
  const junk = await tool('submit_signed_entry', { tx: 'AAAA' });
  check('C4', 'bytes that are no transaction are refused', !junk.lost && junk.isError !== false && junk.out?.dryRun !== true, { detail: junk.code ?? junk.lost ?? junk.body?.error?.message });
  const who = encode(randomBytes(32)), tx = lookalike({ payer: pool, who, program, blockhash });
  const orders = [['C5', 'submit_signed_entry', { tx }, 'POST /f/join'], ['C6', 'submit_signed_village', { tx }, 'POST /f/relay'],
    ['C7', 'submit_signed_act', { wallet: who, name: 'Harvest', subject: {}, fields: {}, transaction_b64: tx }, 'POST /f/devnet-play/act/sponsored']];
  // (listed, but the world's operator pays none: the server refuses it before anything is asked of the gateway, and this pass says so)
  if (names.includes(MARCH)) orders.push(['C7b', MARCH, { wallet: who, name: 'Depart', subject: {}, fields: {}, transaction_b64: tx }, 'POST /f/devnet-play/march/sponsored']);
  play.sentNothing = true;
  let counted = 0;
  for (const [rid, name, a, route] of orders) {
    const r = await tool(name, a), e = r.isError === true ? r.out?.error : null;
    // (a used-up day, a pause, a server that wants a key for orders: how it is set, not a fault; it says it sent nothing)
    if (e?.sent === false && SET_SO.has(e.code)) { note(rid, `${name}: not taken now, not sent`, 'WARN', { ms: r.ms, detail: why(r) }); continue; }
    // (the one line that matters most: the server says it sent nothing)
    const good = r.isError === false && r.out?.dryRun === true && r.out.sent === false && JSON.stringify(r.out.wouldForward?.route ?? '').includes(route.split(' ')[1]);
    // (an error of the protocol — an unknown tool, a limit, a key — comes before any tool runs; an internal one, or no answer, may not)
    const unasked = !r.lost && !r.body?.result && r.status < 500 && Number.isInteger(r.body?.error?.code) && r.body.error.code !== -32603;
    if (!check(rid, `${name}: checked, counted, not sent`, good, { ms: r.ms, detail: good ? undefined : why(r) })) { play.sentNothing = e?.sent === false || unasked; break; }
    counted++;
  }
  if (!counted) return end({ world, asOf, play });
  const after = await tool('get_play_info'), left = [play.today?.writesLeft, after.out?.server?.today?.writesLeft];
  // (a rehearsing server goes on when its day is used up: then there is nothing left to count down)
  check('C8', 'the dry run was counted against the day', Number.isFinite(left[0]) && (left[1] < left[0] || (left[0] === 0 && left[1] === 0)), { detail: `${left[0]} → ${left[1]} orders left today` });
  return end({ world, asOf, play });
}

/** What the pass can say about the play tools, in one line. */
export const playLine = r => (!r.play?.tested ? 'Play: not tested.' : r.play.sentNothing ? 'Play: dry run only, nothing was sent.' : 'Play: THE DRY RUN FAILED, a trial order MAY HAVE LEFT the server: pause play and read its log.');

/** The last line of a pass: OK only when nothing failed and nothing was warned of. */
export function lastLine(r, { local = false } = {}) {
  const n = k => r.rows.filter(x => x.result === k).length;
  return `${!r.ok ? 'FAILED' : n('WARN') ? 'NO FAILURE, BUT READ THE WARNINGS' : 'OK'}: ${n('PASS')} pass, ${n('FAIL')} fail, ${n('WARN')} warn, ${n('SKIP')} skipped. ${local ? 'Stand-in, not a world.' : `World ${r.world?.id ?? '?'} on ${r.world?.cluster ?? '?'}.`} ${playLine(r)}`;
}

/** A stand-in: the real MCP server over a scripted world (test helpers: no key, no chain, this machine only). */
export async function standIn({ mode = 'dry-run', turn = 31, publicLimits = {}, marches = 0, paid = marches > 0 } = {}) {
  const { playServer, scriptedGateway, gatewayInfo, worldRecord } = await import('../test/play-fixture.mjs');
  const gw = scriptedGateway({ goals: { ok: true, v: 1, kind: 'world-goals', ruleset: 'stand-in', effects: { money: 'none', chain: 'none' }, season: { seasonId: String(worldRecord().season) }, bell: null, goals: [{ id: 'stand-in', live: true }] } });
  if (paid) gw.o.info = gatewayInfo({ marches: { sponsored: true, commands: ['Depart'] } });
  const record = worldRecord();
  gw.o.status = { live: [1, record.genesisTs + turn * 600 + 30], provinces: 7, events: 1 };
  const nat = [0, 1, 2, 3, 4, 5];
  const ring = Array.from({ length: 12 }, (_, i) => ({ p: i, q: 2, owners: Array(12).fill(7), sites: Array(12).fill(0), siegeStates: Array(12).fill(0), hosts: [0, 0, 0, 0, 0, 0, 0], clash: false, dormant: false, keepTile: 1, keepTroops: 100 }));
  const state = { record, standings: { v: 1, bell: 30, factions: nat.map(faction => ({ faction, provinces: 11 })) }, nations: { v: 1, stances: nat.map(() => Array(6).fill(1)), proposals: [], expelled: [], domesticRaids: [] },
    sieges: { v: 1, bell: 30, sieges: [], keeps: [] }, provinces: { '1,0': { p: 1, q: 0, siteCount: 12, sites: new Uint8Array(12), siteMirror: [], entries: [], terrain: new Uint8Array(61), resource: new Uint8Array(61), keep: { tile: 1, holder: 0, contender: 255, progress: 0, required: 36, troops: 100, flags: 0, consolidatedUntilBell: 0 } } },
    rings: { 2: ring }, keeps: { '1,0': { v: 1, p: 1, q: 0, holder: 0, holders: [] } }, days: { 0: [] }, events: [{ seq: '1', bell: 0, kind: 1, decoded: { name: 'ANNOUNCE' } }], wide: true };
  const s = await playServer(gw, { mode, state, publicLimits, worldUrl: 'https://world4.example', limits: marches ? { globalMarchesPerDay: marches } : {} });
  s.clock.t = (record.genesisTs + turn * 600 + 40) * 1000;
  /** What answers at the world's own address (this machine only: nothing is asked of a network). */
  const visit = async () => new Response(JSON.stringify({ v: 1, programId: record.programId, cluster: record.cluster }), { headers: { 'content-type': 'application/json' } });
  return { url: s.url, gw, server: s, now: () => s.clock.t, visit, close: s.close };
}

const USAGE = 'usage: world4-smoke.mjs (--url <https://host | http://127.0.0.1:port> | --stand-in) [--token-file <file>] [--reads-only] [--max-behind <turns>] [--expect-program <id>] [--expect-cluster <name>] [--expect-world <id>] [--out <report.json>]';
export async function main(argv, { out = console.log, err = console.error } = {}) {
  let v;
  try { ({ values: v } = parseArgs({ args: argv, strict: true, options: { url: { type: 'string' }, 'stand-in': { type: 'boolean' }, 'token-file': { type: 'string' }, 'reads-only': { type: 'boolean' }, 'max-behind': { type: 'string' }, 'expect-program': { type: 'string' }, 'expect-cluster': { type: 'string' }, 'expect-world': { type: 'string' }, out: { type: 'string' } } })); }
  catch (e) { err(e.message); err(USAGE); return 64; }
  const url = v.url === undefined ? null : smokeUrl(v.url), maxBehind = v['max-behind'] === undefined ? null : Number(v['max-behind']);
  if ((url === null) === !v['stand-in'] || (v.url !== undefined && v['stand-in']) || (maxBehind !== null && !(Number.isInteger(maxBehind) && maxBehind >= 0 && v['max-behind'] !== ''))) { err(USAGE); return 64; }
  const token = v['token-file'] ? readFileSync(v['token-file'], 'utf8').trim() : null;
  const local = v['stand-in'] ? await standIn() : null;
  try {
    const started = new Date().toISOString();
    const r = await smoke({ url: local?.url ?? url, token, readsOnly: v['reads-only'], maxBehind, expect: { program: v['expect-program'], cluster: v['expect-cluster'], world: v['expect-world'] }, now: local?.now ?? Date.now, log: out, ...(local ? { visit: local.visit } : {}) });
    out(`\n${lastLine(r, { local: !!local })}`);
    if (r.asOf) out(r.asOf.says);
    if (v.out) writeFileSync(v.out, `${JSON.stringify({ started, target: local ? 'stand-in' : new URL(url).host, ...r }, null, 2)}\n`);
    return r.ok ? 0 : 1;
  } finally { await local?.close(); }
}
/** Is `file` (as typed) this script? A link to it, or to a folder above it, is: a release folder is often one. */
export function startedAs(file) { try { return realpathSync(file ?? '') === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } }
if (startedAs(process.argv[1])) process.exitCode = await main(process.argv.slice(2));
