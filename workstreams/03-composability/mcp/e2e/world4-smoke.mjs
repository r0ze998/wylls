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
// part is skipped and said so. A dry run is counted like a real one: a pass uses 1 entry and 3 orders of the server's day.
//
// A world that is behind its clock is reported (WARN), and is a failure only over --max-behind.
// Exit 0: no check failed. 1: one did. 64: wrong arguments. Node >= 20 built-ins only.
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { compileMessage, wireTransaction } from '../../../../permutation-server/web/sdk/solana-tx.mjs';
import { encode } from '../../../../permutation-server/web/sdk/base58.mjs';

const VERSION = '2025-11-25';
/** What an answer of 25,000 tokens is, roughly, in characters: some clients cut there. */
const LONG = 64 * 1024;
export const READS = Object.freeze(['get_world_guide', 'get_world_season', 'get_world_status', 'get_standings', 'get_nations', 'get_sieges', 'get_season_final', 'get_public_holding',
  'get_map_view', 'get_map_ring', 'get_keep_history', 'get_war_report', 'get_chronicle', 'get_events', 'get_world_goals']);
const UNDATED = new Set(['get_world_guide', 'get_season_final']);
/** Not published yet, or nothing there: an answer, not a fault. */
const MAY_BE_ABSENT = new Set(['get_season_final', 'get_public_holding', 'get_keep_history', 'get_chronicle', 'get_world_goals', 'get_standings', 'get_sieges']);

/** Refusals of an order that say how the server is set or how much of its day is used. */
const SET_SO = new Set(['PlayDailyCap', 'TooManySessions', 'WritesPaused', 'KeyRequired']);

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
 * `fetch`, `wait` and `log` can be given (tests).
 */
export async function smoke({ url, token = null, readsOnly = false, maxBehind = null, expect = {}, fetch: f = (...a) => globalThis.fetch(...a), wait = ms => new Promise(r => setTimeout(r, ms)), log = () => {} }) {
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
      const lost = e => ({ status: 0, body: null, chars: 0, ms: Math.round(performance.now() - t0), session: null, lost: `no answer: ${e.cause?.code ?? e.name}` });
      try { res = await f(url, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(45_000), body: JSON.stringify({ jsonrpc: '2.0', ...(notify ? {} : { id: ++id }), method, ...(params ? { params } : {}) }),
        headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(version ? { 'mcp-protocol-version': version } : {}), ...(session ? { 'mcp-session-id': session } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) } });
        text = await res.text(); } catch (e) { return lost(e); }
      const retry = Number(res.headers.get('retry-after'));
      // (a limit is waited out as an honest client does, not reported as a fault)
      if (res.status === 429 && i < 4 && retry > 0 && retry <= 30) { await wait(retry * 1000); continue; }
      let body = null; try { body = text ? JSON.parse(text) : null; } catch { /* said by the caller's check */ }
      return { status: res.status, body, chars: text.length, ms: Math.round(performance.now() - t0), session: res.headers.get('mcp-session-id') };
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
  /** Why a tool's answer is not the one hoped for, in the server's own words. */
  const why = r => { if (r.lost) return r.lost; const e = r.out?.error ?? r.body?.error; return `HTTP ${r.status}, ${[e?.code, e?.data?.reason, e?.message].filter(Boolean).join(': ').slice(0, 200) || JSON.stringify(r.out ?? r.body).slice(0, 200)}`; };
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
  for (const [i, name] of READS.entries()) {
    if (!names.includes(name)) continue;
    const rid = `B${i + 1}`;
    const r = await tool(name, args[name] ?? (['get_map_view', 'get_keep_history'].includes(name) ? place : {}));
    const facts = { ms: r.ms, chars: r.chars };
    if (r.isError !== false) {
      const absent = r.isError === true && r.code === 'NotFound' && MAY_BE_ABSENT.has(name);
      if (absent) note(rid, `${name}: nothing published there (NotFound)`, 'PASS', facts);
      else check(rid, name, false, { ...facts, detail: why(r) });
      continue;
    }
    const undated = !UNDATED.has(name) && typeof r.out?.asOf?.says !== 'string';
    check(rid, name, !undated && r.chars <= LONG, { ...facts, detail: undated ? 'does not say how old it is (asOf)' : r.chars > LONG ? `${r.chars} characters` : undefined });
    if (name === 'get_world_status') {
      world = r.out.world ?? null; asOf = r.out.asOf ?? null;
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

  // ---- how old the world is
  const b = asOf?.turnsBehind ?? null;
  if (maxBehind !== null) check('T1', `the world is at most ${maxBehind} turns behind its clock`, b !== null && b <= maxBehind, { detail: asOf?.says });
  else note('T1', 'how far the world is behind its clock', b !== null && /^Up to date/.test(asOf.says) ? 'PASS' : 'WARN', { detail: b === null ? 'not known' : `settled through turn ${asOf.turn}, clock at ${asOf.clockTurn}: ${b} behind` });

  // ---- C: the play tools, dry run only
  const skip = reason => { play = { tested: false, why: reason }; note('C0', 'play tools', 'SKIP', { detail: reason }); return end({ world, asOf, play }); };
  if (readsOnly) return skip('--reads-only');
  if (rows.some(r => r.id.startsWith('W-') && r.result === 'FAIL')) return skip('this is not the world that was expected: nothing is submitted to it');
  if (!names.includes('get_play_info')) return skip('this server lists no play tools');
  const info = await tool('get_play_info'), mode = info.out?.server?.mode ?? null;
  if (!check('C1', 'get_play_info answers', info.isError === false && mode !== null, { ms: info.ms, detail: info.isError === false ? `mode ${mode}` : why(info) })) return end({ world, asOf, play });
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
  play.sentNothing = true;
  let counted = 0;
  for (const [rid, name, a, route] of orders) {
    const r = await tool(name, a), e = r.isError === true ? r.out?.error : null;
    // (a used-up day, a pause, a server that wants a key for orders: how it is set, not a fault; it says it sent nothing)
    if (e?.sent === false && SET_SO.has(e.code)) { note(rid, `${name}: not taken now, not sent`, 'WARN', { ms: r.ms, detail: why(r) }); continue; }
    // (the one line that matters most: the server says it sent nothing)
    const good = r.isError === false && r.out?.dryRun === true && r.out.sent === false && JSON.stringify(r.out.wouldForward?.route ?? '').includes(route.split(' ')[1]);
    if (!check(rid, `${name}: checked, counted, not sent`, good, { ms: r.ms, detail: good ? undefined : why(r) })) { play.sentNothing = e?.sent === false; break; }
    counted++;
  }
  if (!counted) return end({ world, asOf, play });
  const after = await tool('get_play_info'), left = [play.today?.writesLeft, after.out?.server?.today?.writesLeft];
  check('C8', 'the dry run was counted against the day', Number.isFinite(left[0]) && left[1] < left[0], { detail: `${left[0]} → ${left[1]} orders left today` });
  return end({ world, asOf, play });
}

/** What the pass can say about the play tools, in one line. */
export const playLine = r => (!r.play?.tested ? 'Play: not tested.' : r.play.sentNothing ? 'Play: dry run only, nothing was sent.' : 'Play: THE DRY RUN FAILED, a trial order MAY HAVE LEFT the server: pause play and read its log.');

/** A stand-in: the real MCP server over a scripted world (test helpers: no key, no chain, this machine only). */
export async function standIn({ mode = 'dry-run', turn = 31, publicLimits = {} } = {}) {
  const { playServer, scriptedGateway, worldRecord } = await import('../test/play-fixture.mjs');
  const gw = scriptedGateway({ goals: { ok: true, v: 1, kind: 'world-goals', ruleset: 'stand-in', effects: { money: 'none', chain: 'none' }, season: { seasonId: String(worldRecord().season) }, bell: null, goals: [{ id: 'stand-in', live: true }] } });
  const record = worldRecord();
  gw.o.status = { live: [1, record.genesisTs + turn * 600 + 30], provinces: 7, events: 1 };
  const nat = [0, 1, 2, 3, 4, 5];
  const ring = Array.from({ length: 12 }, (_, i) => ({ p: i, q: 2, owners: Array(12).fill(7), sites: Array(12).fill(0), siegeStates: Array(12).fill(0), hosts: [0, 0, 0, 0, 0, 0, 0], clash: false, dormant: false, keepTile: 1, keepTroops: 100 }));
  const state = { record, standings: { v: 1, bell: 30, factions: nat.map(faction => ({ faction, provinces: 11 })) }, nations: { v: 1, stances: nat.map(() => Array(6).fill(1)), proposals: [], expelled: [], domesticRaids: [] },
    sieges: { v: 1, bell: 30, sieges: [], keeps: [] }, provinces: { '1,0': { p: 1, q: 0, siteCount: 12, sites: new Uint8Array(12), siteMirror: [], entries: [], terrain: new Uint8Array(61), resource: new Uint8Array(61), keep: { tile: 1, holder: 0, contender: 255, progress: 0, required: 36, troops: 100, flags: 0, consolidatedUntilBell: 0 } } },
    rings: { 2: ring }, keeps: { '1,0': { v: 1, p: 1, q: 0, holder: 0, holders: [] } }, days: { 0: [] }, events: [], wide: true };
  const s = await playServer(gw, { mode, state, publicLimits });
  s.clock.t = (record.genesisTs + turn * 600 + 40) * 1000;
  return { url: s.url, gw, server: s, close: s.close };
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
    const r = await smoke({ url: local?.url ?? url, token, readsOnly: v['reads-only'], maxBehind, expect: { program: v['expect-program'], cluster: v['expect-cluster'], world: v['expect-world'] }, log: out });
    const n = k => r.rows.filter(x => x.result === k).length;
    out(`\n${r.ok ? 'OK' : 'FAILED'}: ${n('PASS')} pass, ${n('FAIL')} fail, ${n('WARN')} warn, ${n('SKIP')} skipped. ${local ? 'Stand-in, not a world.' : `World ${r.world?.id ?? '?'} on ${r.world?.cluster ?? '?'}.`} ${playLine(r)}`);
    if (r.asOf) out(r.asOf.says);
    if (v.out) writeFileSync(v.out, `${JSON.stringify({ started, target: local ? 'stand-in' : new URL(url).host, ...r }, null, 2)}\n`);
    return r.ok ? 0 : 1;
  } finally { await local?.close(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main(process.argv.slice(2));
