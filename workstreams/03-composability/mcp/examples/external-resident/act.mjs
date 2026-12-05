#!/usr/bin/env node
// ONE order of an external resident, from the command line — for a mind that is not a program in this process (e.g.
// Claude Code deciding turn by turn and running this through its shell). LOCAL TEST worlds only, TEST keys only.
//
//   node act.mjs --launcher http://localhost:<page port> --key my-resident.json look
//   node act.mjs … Join --nation 3
//   node act.mjs … PlaceHome [--site P,Q,SITE]        (no --site: the first free home site of my nation)
//   node act.mjs … Harvest | Build --item N | Train --unit U --n N | Muster --unit U --troops N
//
// The same path as the reference resident (agent.mjs), one step at a time: discover the world as a page does, read the
// public herald (look), and send ONE order by the page's own submitLocalAct (one signature by this key, one submit),
// then follow it by its signature, never sending it again. The relay and the program decide, as for a person.
// Prints one JSON document. Only the public address and the signature leave this process.
import { pathToFileURL } from 'node:url';
import { loadKeyFile } from './key.mjs';
import { discoverWorld, sendOrder } from './agent.mjs';
import { getJson, selfView, chainSecondsOf, publicHomes, provinceFacts, walletShaped } from './public.mjs';
import { SESSION_SECONDS } from './rule.mjs';

const ORDERS = ['look', 'Join', 'PlaceHome', 'Harvest', 'Build', 'Train', 'Muster'];
const NEEDS = { look: [], Join: ['nation'], PlaceHome: [], Harvest: [], Build: ['item'], Train: ['unit', 'n'], Muster: ['unit', 'troops'] };
const loopback = u => { try { const x = new URL(u); return x.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(x.hostname) && x.pathname === '/'; } catch { return false; } };

export function parseArgs(argv) {
  const o = {}, pos = [];
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) { pos.push(argv[i]); continue; }
    const k = argv[i].slice(2);
    if (!['launcher', 'key', 'nation', 'site', 'item', 'unit', 'n', 'troops'].includes(k) || o[k] !== undefined || argv[i + 1] === undefined) throw new Error(`bad argument ${argv[i]}`);
    o[k] = argv[++i];
  }
  if (pos.length !== 1 || !ORDERS.includes(pos[0])) throw new Error(`one order: ${ORDERS.join(' | ')}`);
  if (!loopback(o.launcher ?? '')) throw new Error('--launcher: the launcher page\'s loopback origin (http://localhost:<port>)');
  if (!o.key) throw new Error('--key <TEST key file>');
  const order = pos[0];
  for (const k of NEEDS[order]) if (o[k] === undefined) throw new Error(`${order} needs --${k}`);
  const int = k => { if (o[k] === undefined) return undefined; if (!/^[0-9]{1,6}$/.test(o[k])) throw new Error(`--${k}: a whole number`); return Number(o[k]); };
  let site = null;
  if (o.site !== undefined) { const m = /^(-?\d{1,4}),(-?\d{1,4}),(\d{1,3})$/.exec(o.site); if (!m) throw new Error('--site P,Q,SITE'); site = { p: Number(m[1]), q: Number(m[2]), site: Number(m[3]) }; }
  const nation = int('nation'); if (nation !== undefined && nation > 5) throw new Error('--nation 0-5');
  return { launcher: new URL(o.launcher).origin, key: o.key, order, nation, site, item: int('item'), unit: int('unit'), n: int('n'), troops: int('troops') };
}

/** What a page would see of itself now (public herald only). */
async function look(herald, wallet) {
  const obs = selfView(await getJson(`${herald}/h/me/${wallet}`));
  let nowSecs = null; try { nowSecs = chainSecondsOf(await getJson(`${herald}/h/status`)); } catch { nowSecs = null; }
  const out = { wallet, joined: obs?.joined ?? null, nation: obs?.faction ?? null, village: obs?.holding ?? null, chainSeconds: nowSecs };
  if (obs?.joined && !obs.holding) { try { out.freeHomeSites = await publicHomes(herald, obs.faction); } catch { out.freeHomeSites = null; } }
  if (obs?.holding) { try { const f = await provinceFacts(herald, obs.holding, nowSecs); out.turn = f.bell; out.provinceResolvedNext = f.resolvedNext; out.musterReady = Number.isSafeInteger(f.bell) && Number.isSafeInteger(f.resolvedNext) ? f.resolvedNext + 1 >= f.bell : null; } catch { /* unread */ } }
  return { obs, nowSecs, out };
}

/** The order in the page's shapes (as rule.mjs builds them), or `{error}`. */
function build(a, obs, nowSecs, homes) {
  if (a.order === 'Join') {
    if (obs?.joined) return { error: 'already a citizen' };
    if (!Number.isSafeInteger(nowSecs)) return { error: 'no chain clock yet for the Join expiry' };
    return { name: 'Join', v: { faction: a.nation }, fields: { faction: a.nation, session_expiry: BigInt(nowSecs + SESSION_SECONDS) } };
  }
  if (!obs?.joined) return { error: 'not a citizen yet: Join first' };
  if (a.order === 'PlaceHome') {
    if (obs.holding) return { error: 'already has a village' };
    const s = a.site ?? homes?.[0] ?? null;
    if (!s) return { error: 'no free home site of my nation seen' };
    return { name: 'PlaceHome', v: { holding: { p: s.p, q: s.q, site: s.site }, faction: obs.faction }, fields: { p: s.p, q: s.q, site: s.site } };
  }
  if (!obs.holding) return { error: 'no village yet: PlaceHome first' };
  const h = { p: obs.holding.p, q: obs.holding.q, site: obs.holding.site };
  if (a.order === 'Harvest') return { name: 'Harvest', v: { holding: h }, fields: {} };
  if (a.order === 'Build') return { name: 'Build', v: { holding: h, item: a.item }, fields: { item: a.item } };
  if (a.order === 'Train') return { name: 'Train', v: { holding: h }, fields: { unit: a.unit, n: a.n } };
  if (obs.holding.tile === undefined) return { error: 'my village\'s tile is not read' };
  return { name: 'Muster', v: { holding: h }, fields: { unit: a.unit, troops: a.troops, tile: obs.holding.tile } };
}

const plain = v => JSON.parse(JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? x.toString() : x)));

export async function main(argv = process.argv.slice(2), { print = s => process.stdout.write(`${s}\n`) } = {}) {
  let a; try { a = parseArgs(argv); } catch (e) { process.stderr.write(`act: ${e.message}\n`); return 64; }
  let key; try { key = loadKeyFile(a.key); } catch (e) { print(JSON.stringify({ ok: false, why: e.message })); return 2; }
  const found = await discoverWorld({ launcher: a.launcher, wallet: key.address, admitWaitMs: 15000 });
  if (!found) { print(JSON.stringify({ ok: false, why: 'no world has admitted this address yet (the operator starts it with --external <address>, then the world owner presses start)' })); return 3; }
  const { herald, info, identity } = found;
  let seen; try { seen = await look(herald, key.address); } catch (e) { print(JSON.stringify({ ok: false, why: `the herald did not answer: ${e.message}` })); return 4; }
  if (a.order === 'look') { print(JSON.stringify({ ok: true, ...seen.out }, null, 2)); return 0; }
  const d = build(a, seen.obs, seen.nowSecs, seen.out.freeHomeSites);
  if (d.error) { print(JSON.stringify({ ok: false, order: a.order, why: d.error, seen: seen.out })); return 5; }
  const r = await sendOrder(d, { herald, info, identity, signer: walletShaped(key), launcher: a.launcher });
  print(JSON.stringify({ ok: r.outcome === 'landed', at: new Date().toISOString(), order: d.name, fields: plain(d.fields), ...r }, null, 2));
  return r.outcome === 'landed' ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main();
