#!/usr/bin/env node
// War-round results, OFF CHAIN and READ ONLY (docs/frontier/devnet/ROUND-RESULTS.md). No key, no signature, no write:
// the only network is one public devnet RPC (getGenesisHash / getAccountInfo / getMultipleAccounts / getProgramAccounts
// / getSignaturesForAddress / getTransaction).
//
//   node scripts/round-results.mjs --start <turn> --end <turn>
//        [--rpc https://api.devnet.solana.com]      a PUBLIC devnet RPC (https, host naming devnet; never mainnet/testnet)
//        [--program GGFRJr9d…] [--season 3]           the world (default: devnet World 3)
//        [--castles contestable|wide-flags|all] [--score gained|held] [--eligible with-residents|all]
//        [--tie-break captures,earliest,shared|none] the tie step (default: captures,earliest,shared — r0ze Q-RR-1 (a);
//                                                    none = report a tie without a winner)
//        [--out results.json] [--summary en|ja|both|none] [--scan-all] [--gap-ms 350]
//        [--record DIR]                              keep every RPC exchange (fixtures)
//        [--replay DIR]                              answer from a recorded DIR, no network
//   node scripts/round-results.mjs --turn-at 2026-12-12T21:00:00+09:00 [--rpc …]
//                                                   the turn running at that time (from the Season's genesis) and now
import fs from 'node:fs';
import { DEFAULT_RPC, readRound, rpcClient, WORLD3 } from '../src/frontier/round-results-read.mjs';
import { chainReader } from '../src/frontier/local-play-world-goals.mjs';
import { CASTLE_SETS, ELIGIBLE, judgeRound, ROUND_RULES_DEFAULTS, SCORES, summaryOf, TIE_STEPS } from '../src/frontier/round-results.mjs';
import { checkRpcUrl } from '../src/frontier/round-results-read.mjs';

export function parseArgs(argv) {
  const o = { rpc: DEFAULT_RPC, program: WORLD3.programId, season: WORLD3.seasonId, start: null, end: null, out: null, summary: 'both', record: null, replay: null, scanAll: false, gapMs: 350, turnAt: null,
    rules: { ...ROUND_RULES_DEFAULTS, tieBreak: [...ROUND_RULES_DEFAULTS.tieBreak] } };
  const need = (i, a) => { if (i + 1 >= argv.length) throw new Error(`${a} needs a value`); return argv[i + 1]; };
  const int = (v, a) => { if (!/^\d{1,9}$/.test(v)) throw new Error(`${a}: a turn number`); return Number(v); };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--scan-all') { o.scanAll = true; continue; }
    if (a === '--final' || /^--(key|keypair|signer|payer|send|write|mainnet|testnet)/.test(a)) throw new Error(`${a}: refused — this tool only reads`);
    const v = need(i, a); i++;
    if (a === '--start') o.start = int(v, a);
    else if (a === '--end') o.end = int(v, a);
    else if (a === '--rpc') o.rpc = v;
    else if (a === '--program') o.program = v;
    else if (a === '--season') o.season = String(int(v, a));
    else if (a === '--out') o.out = v;
    else if (a === '--summary') { if (!['en', 'ja', 'both', 'none'].includes(v)) throw new Error('--summary en|ja|both|none'); o.summary = v; }
    else if (a === '--record') o.record = v;
    else if (a === '--replay') o.replay = v;
    else if (a === '--gap-ms') { if (!/^\d{1,6}$/.test(v)) throw new Error('--gap-ms: milliseconds (an integer)'); o.gapMs = Number(v); }
    else if (a === '--castles') o.rules.castles = v;
    else if (a === '--score') o.rules.score = v;
    else if (a === '--eligible') o.rules.eligible = v;
    else if (a === '--tie-break') o.rules.tieBreak = v === 'none' ? [] : v.split(',').filter(Boolean);
    else if (a === '--turn-at') { if (Number.isNaN(Date.parse(v))) throw new Error('--turn-at: an ISO time'); o.turnAt = v; }
    else throw new Error(`unknown argument ${a}`);
  }
  // (checked before any read: a bad value must not cost a round of RPC calls)
  if (!o.replay) checkRpcUrl(o.rpc);
  if (o.turnAt) return o;
  if (!CASTLE_SETS.includes(o.rules.castles)) throw new Error(`--castles: one of ${CASTLE_SETS.join(', ')}`);
  if (!SCORES.includes(o.rules.score)) throw new Error(`--score: one of ${SCORES.join(', ')}`);
  if (!ELIGIBLE.includes(o.rules.eligible)) throw new Error(`--eligible: one of ${ELIGIBLE.join(', ')}`);
  for (const t of o.rules.tieBreak) if (!TIE_STEPS[t]) throw new Error(`--tie-break: steps among ${Object.keys(TIE_STEPS).join(', ')} (or none)`);
  if (o.start === null || o.end === null) throw new Error('--start and --end (turns) are required');
  if (o.end < o.start) throw new Error('--end must be ≥ --start');
  return o;
}

export async function main(argv, { stdout = s => process.stdout.write(s), stderr = s => process.stderr.write(s), fetchImpl = globalThis.fetch } = {}) {
  const o = parseArgs(argv);
  const call = rpcClient({ url: o.replay ? null : o.rpc, replay: o.replay, record: o.record, gapMs: o.gapMs, fetchImpl, log: m => stderr(`${m}\n`) });
  if (o.turnAt) {
    const R = chainReader({ call, programId: o.program, seasonId: BigInt(o.season) });
    const g = await R.season();
    const now = await R.bell();
    const t = Math.floor((Date.parse(o.turnAt) / 1000 - g.ts) / g.bellSecs);
    const at = turn => new Date((g.ts + turn * g.bellSecs) * 1000).toISOString();
    stdout(`${JSON.stringify({ at: o.turnAt, turn: t, turnStartsAt: at(t), nextTurn: t + 1, nextTurnStartsAt: at(t + 1), chainTurnNow: now, bellSecs: g.bellSecs, genesis: at(0) }, null, 2)}\n`);
    return null;
  }
  const read = await readRound({ call, programId: o.program, seasonId: o.season, start: o.start, end: o.end, scanAll: o.scanAll, log: m => stderr(`${m}\n`) });
  const res = judgeRound(read, o.rules);
  const json = `${JSON.stringify(res, null, 2)}\n`;
  if (o.out) fs.writeFileSync(o.out, json); else stdout(json);
  if (o.summary === 'en' || o.summary === 'both') stdout(`\n${summaryOf(res, 'en')}\n`);
  if (o.summary === 'ja' || o.summary === 'both') stdout(`\n${summaryOf(res, 'ja')}\n`);
  stderr(`round-results: ${res.read.status}; ${call.stats.calls} RPC reads (${Object.entries(call.stats.byMethod).map(([k, v]) => `${k} ${v}`).join(', ')}), ${call.stats.retries} retries\n`);
  return res;
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2)).catch(e => { process.stderr.write(`round-results: ${e.message}\n`); process.exit(1); });
