// ONE AI RESIDENT IN THE SIMULATED WORLD 4 (launch-lane3, 2026-12-25), put together as the devnet client puts it
// together (workstreams/13-citizens/resident/devnet/client.mjs `main`): the observer, the rule brain in the runner, the
// daily budget, the operator-paid transport and, with `perDay`, the march port. Only what a test or a play has to give
// differs: the keys are the caller's (a stand-in for the signature is enough where no signature is checked), the clock is
// the world's, and nothing sleeps: the caller asks for one step at a time.
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { localStep } from '../../../workstreams/13-citizens/resident/local/runner.mjs';
import { openState, settleIntendedOnOpen } from '../../../workstreams/13-citizens/resident/local/journal.mjs';
import { createObserver } from '../../../workstreams/13-citizens/resident/local/observe.mjs';
import { discoverDevnet, createDevnetTransport, createBudget, createSigMap, heraldGetJson } from '../../../workstreams/13-citizens/resident/devnet/transport.mjs';
import { createDevnetMarches } from '../../../workstreams/13-citizens/resident/devnet/march.mjs';
import { createOrderKey } from '../../../workstreams/13-citizens/resident/devnet/orderkey.mjs';
import { devnetLimits } from '../../../workstreams/13-citizens/resident/devnet/limits.mjs';
import { createDevnetHomes } from '../../../workstreams/13-citizens/resident/devnet/homes.mjs';

/**
 * → `{name, address, session, dir, log, store, budget, marches, transport, step()}`; `step()` is one look of the client's
 * loop (runner.mjs `localStep`) and answers what the resident did. `wallet`, `session`: `{address, …}`; `sign(bytes)`: the
 * session key's signature of a march (default: the session's own); `act(order, {onSigned})`: how every order but the
 * march is sent (default: the transport); `renew(end)`: how its key gets a later end (default: the transport). `perDay`: null for a resident without `--marches`. `now()`: milliseconds.
 * Made again over the same `dir`, it is the same resident after a restart.
 */
export async function createResident({ name, wallet, session, base, gateway, dir, now, bellNow, goal = 'village-first', nation, archetype = null, perDay = null, sign = null, act = null, renew = null, log = [], maxSends = 48, tries = 2, every = 0 }) {
  mkdirSync(join(dir), { recursive: true });
  const say = (step, x = {}) => { log.push({ step, at: Math.floor(now() / 1000), ...JSON.parse(JSON.stringify(x, (_, v) => (typeof v === 'bigint' ? String(v) : v))) }); };
  const world = await discoverDevnet({ gateway, wallet: wallet.address });
  const store = openState({ dir, wallet: wallet.address, goal, nation });
  settleIntendedOnOpen(store.state);
  if (archetype) store.state.archetype = archetype;
  store.save();
  const budget = createBudget({ dir, maxSends, minGapMs: 0, now });
  const marches = perDay === null ? null : createDevnetMarches({ herald: base, gateway, world, wallet, session, dir, perDay, log: say, now, deps: { tries, every, ...(sign ? { sign } : {}) } });
  const firstHome = createDevnetHomes({ herald: base, gateway, world, wallet: wallet.address, nation, log: say, now });
  const look = createObserver({ base, wallet: wallet.address, identity: world.identity, war: marches !== null, firstHome, orderKey: true, deps: { getJson: heraldGetJson(base) } });
  let last = null;
  const observe = async () => { const x = await look(); if (!x.unreadable) last = x; return x; };
  const transport = createDevnetTransport({ gateway, world, wallet, session, budget, sigs: createSigMap(dir), hasHolding: () => !!last?.holding, hasRent: () => last?.deposit === true, marches, log: say, now, followTries: tries, followEveryMs: every });
  const orderKey = createOrderKey({ session: session.address, observe, seen: () => last, renew: renew ?? transport.renewKey, log: say, now });
  const guarded = orderKey.guard((order, x) => (act && order.name !== 'Depart' ? act(order, x, world) : transport.send(order, x)));
  const send = async (order, x) => { const r = await guarded(order, x); if (r.code) say('send', { order: order.name, outcome: r.outcome, code: r.code, detail: r.detail ?? null }); return firstHome.heard(r); };
  const step = async () => (!await orderKey.keep() ? { did: 'key' } : localStep({ store, observe, send, follow: (s, n) => transport.follow(s, n), bellNow, log: say, limits: devnetLimits(maxSends), war: marches, nowMs: now }));
  return { name, address: wallet.address, session: session.address, nation, dir, log, store, budget, marches, transport, observe, step };
}
