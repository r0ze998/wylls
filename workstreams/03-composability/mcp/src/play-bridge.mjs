// (2026-12-23, p1-mcp-world4-public) The LOCAL play bridge behind bin/wylls-mcp-play.mjs: how a desktop MCP client
// (Claude Desktop, Cursor, OpenClaw, Claude Code) enters a devnet world and plays it as its own resident.
//
//   the MCP client ──stdio──▶ this bridge (the agent's OWN two TEST keys, on its own machine)
//                               │ reads its own records: the world's public herald (/h/*), as a page does
//                               └─https──▶ the public MCP server (/public/mcp): its read tools as they are, and the
//                                          play tools — transactions this bridge already signed, forwarded by the server
//                                          to the operator's sponsored relay inside the server's and the operator's caps
//
// Nothing new is invented here. The world's rules, the orders and their bytes are ⑬'s devnet resident
// (workstreams/13-citizens/resident/devnet/transport.mjs: the page's own builders, checked and signed locally; the
// journal that never sends the same transaction twice; the resident's own daily budget) and ⑬'s rule brain names what
// may be asked this turn (resident/local/brain.mjs `localCandidates`). The MCP client only CHOOSES among those orders
// (`play_act {choice}`), through the same fail-closed boundary an injected provider goes through (decideLive): something
// not offered, or held, is not sent. Wide claims and anything the operator does not pay are never offered.
//
// (2026-12-26) MARCHES: where the world's operator pays them and the server forwards them, ⑬'s march port
// (resident/devnet/march.mjs) adds at most one to the options: an army of the player's to the keep that the war rule
// picks. src/play-march.mjs is what the player hears of it; everything about the march itself is the port's.
//
// (2026-12-26) Several clients on one computer may play the same player, each through a bridge of its own: src/player-turn.mjs.
// What the world shows of a player's orders whose answers were lost, or are not in its record yet: src/play-orders.mjs.
// The key that signs a player's orders works for 30 days at most: ⑬'s rule gives it a later end (resident/devnet/orderkey.mjs),
// here with an order that somebody asks for, never with a look.
//
// The only difference from ⑬'s client: its gateway requests are not sent to the gateway but to the public MCP server's
// play tools (`gatewayShim`: one gateway route ↔ one tool), so the server's sessions, rates, day caps and halt apply.
// The package-free plumbing (arguments, the server client, the shim, the tool texts, stdio) is src/play-remote.mjs.
// KEY-FREE module: the two keys are `{address, signMessage}` objects made by the caller (bin: key files, mode 0600).
import path from 'node:path';
import { existsSync, appendFileSync, openSync, fstatSync, readFileSync, readSync, closeSync } from 'node:fs';
import { chainSecondsOf, publicHomes } from '../examples/external-resident/public.mjs';
import { bellOf, BELL_SECS } from '../../../../permutation-gateway/src/frontier/local-play-operator-policy.mjs';
import { createObserver } from '../../../13-citizens/resident/local/observe.mjs';
import { createStateStore } from '../../../../permutation-gateway/src/state-store.mjs';
import { openState, settleIntendedOnOpen, blockedWhy, openLines, OPEN_LINE_MS } from '../../../13-citizens/resident/local/journal.mjs';
import { localStep } from '../../../13-citizens/resident/local/runner.mjs';
import { MARCH_LIMITS, MARCH_ORDER, turnKeptFor } from '../../../13-citizens/resident/local/war.mjs';
import { createDevnetMarches } from '../../../13-citizens/resident/devnet/march.mjs';
import { createOrderKey } from '../../../13-citizens/resident/devnet/orderkey.mjs';
import { localCandidates, localRule, failKey, noteOutcome, LOCAL_LIMITS } from '../../../13-citizens/resident/local/brain.mjs';
import { noteCaravan } from '../../../13-citizens/resident/local/caravan.mjs';
import { discoverDevnet, createDevnetTransport, createBudget, createSigMap, heraldGetJson, operatorDay, WORST_LAMPORTS, FIRST_VILLAGE_ORDERS } from '../../../13-citizens/resident/devnet/transport.mjs';
import { SHIM_BASE, BRIDGE_INFO, SERVER_PLAY_TOOLS, BRIDGE_TOOLS, BRIDGE_INSTRUCTIONS, DRY_RUN_SAYS, DRY_RUN_AHEAD, HALTED, nationNote, nationOf, storeName, gatewayShim, heraldUrl, mayAct, saidCode, DRY_RUN_OUTCOME, TOO_OLD, sentOn, sendsOnSays } from './play-remote.mjs';
import { NEVER_OFFERED, isMarch, sameAim, aimOf, tellMarch, marchNote, marchNext, newsOf, musterFor, marchesView, armiesOf, keepWords, chosenWar } from './play-march.mjs';
import { LOOK_AGAIN_SECS, UNHEARD_MS, isFirst, shows, asItIs, notShownYet, notHeardYet, entryNext, villageNext, lostRequest, NO_MORE, oneVillage, mustAsk, placeGone, lostSays } from './play-orders.mjs';
import { createHomes, allAsked, NO_PLACES_READ } from './play-homes.mjs';
import { createHerald } from '../../../../permutation-server/web/frontier/herald.mjs';
import { BUILDINGS, UNITS } from './world-guide.mjs';
import { playerTurn } from './player-turn.mjs';
import { queueNow } from '../../../../permutation-server/web/frontier/hud/rulebook.mjs';
import { RENEW_EVERY_MS, RENEW_LEAST_MS } from '../../../../permutation-server/web/frontier/fkeyrenew.mjs';

export * from './play-remote.mjs';
export * from './play-march.mjs';
export * from './play-orders.mjs';

const plain = v => JSON.parse(JSON.stringify(v ?? null, (_, x) => (typeof x === 'bigint' ? x.toString() : x)));
let liveBridge = false;
/** A turn kept for an army that a late province still holds up: when to look again (the wait is never longer than some minutes, 13-citizens war.mjs SETTLE_WAIT_SECS). */
const ASK_AGAIN_SECS = 120;
/** Whose limits `myLimits` are, and whose money they count. */
const LIMITS_ARE = 'this bridge\'s own limits for one day of yours, so that nothing runs away; the lamports are the most that your orders can cost the operator, who pays them: nothing of yours';
/** When this player's last order was sent, from its day's count (transport.mjs createBudget); 0: none yet. */
const lastSendOf = dir => { try { return Number(JSON.parse(readFileSync(path.join(dir, 'devnet-budget.json'), 'utf8')).lastSendMs) || 0; } catch { return 0; } };
/**
 * The most that this player's orders of one day may cost the operator, each counted at its worst: its entry, three first villages (the operator may pay for so many where requests go to
 * others) and the question whether there is another one, and every other order of the day.
 */
const DAY_LAMPORTS = 32_000_000;
/** An order goes by what the server said of itself so long ago at most; a look asks anew. */
const HEARD_MS = 120_000;
/** How long a suggestion that was told still counts once its turn is over (somebody may think across a turn's end). */
const TOLD_MS = 300_000;
/**
 * Whether what is suggested now (`now`) is another thing than what this player was last told (`told`; null: nothing yet, or an
 * order went since): both `{choice, aim, turn, at}`. What was told in another turn counts for some minutes only, so a player that
 * asks for the suggestion once a turn, without looking, gets the one of that turn.
 */
export const otherThanTold = (told, now) => told !== null && (told.turn === now.turn || now.at - told.at < TOLD_MS)
  && (told.choice !== now.choice || (isMarch(now.choice) && !sameAim(told.aim, now.aim)));
/** The code under which an order that was only rehearsed is kept. The transport takes a dry run for a refusal (nothing left); the player is not told one. */
const REHEARSED = 'McpDryRun';
/** ⑬'s texts in the words of this player: a castle is a keep, the plan is the built-in rule's and not the player's, and a rehearsal was no refusal. */
const inWords = text => (typeof text === 'string' ? keepWords(text).replace(/\bmy plan\b/g, 'the built-in plan').replace(/^my village request for \S+ \(turn (\d+)\).*/, 'your request for a first village (turn $1) is not decided yet').replace(/held after \d+ refusal\(s\) until turn (\d+) \(McpDryRun\)/g, 'an order like this was rehearsed in this dry run and was in order: offered again in turn $1') : text);
/** `detail` of an order that the relay took: its transaction has a name, only its landing is not confirmed. */
const TAKEN = /^transaction [1-9A-HJ-NP-Za-km-z]{64,90}$/;
/** The `march` lines at the end of this player's decision log (the last half megabyte: some hundred calls of play_act); [] when it cannot be read. */
function marchLines(file, most = 512 * 1024) {
  let fd = null;
  try {
    fd = openSync(file, 'r');
    const { size } = fstatSync(fd), b = Buffer.alloc(Math.min(size, most));
    readSync(fd, b, 0, b.length, size - b.length);
    // (a line cut in two, at the start of the piece or by a crash, is none)
    return b.toString('utf8').split('\n').flatMap(t => { try { const l = JSON.parse(t); return l?.step === 'march' ? [l] : []; } catch { return []; } });
  } catch { return []; } finally { if (fd !== null) closeSync(fd); }
}

/** What a place for a first village is to this player: given at once, or asked for (⑬'s own words on both are a resident's). */
const PLACE_SAYS = { PlaceHome: 'a free place of your nation for your first village: it stands as soon as the order has landed', FileTicket: 'a free place of your nation for your first village, beside the other newcomers: asked for now, decided in the next turn' };
const ASKED_FOR = 'In this province a first village is asked for (FileTicket): all requests of a turn are decided together, in the next turn. Yours names the places in "sites". Where others ask for the same place a draw decides: as a rule you get one of yours, but a request can also end without a village. Then you can ask again.';

/** The name of what a village builds, by the id in the order. */
const buildingName = item => (item === 7 ? 'the next village tier' : BUILDINGS.find(b => b.item === item)?.name ?? null);
/** What the village has under way, and its troops that are in no army (`obs`: the observation, with its village worked out). */
function villageNow(obs) {
  return { building: queueNow(obs.settled, obs.nowSecs).map(w => ({ what: buildingName(w.item), doneInTurn: bellOf(obs.genesisTs, w.doneAt) })),
    reserve: Object.fromEntries(UNITS.map(u => [u.name, Number(obs.settled.reserve?.[u.id] ?? 0)]).filter(([, n]) => n > 0)) };
}

/**
 * The bridge. `remote`: createRemote(...). `keys`: `{wallet, session}` — two different `{address, signMessage}`.
 * `dir`: an absolute directory of this player (state, journal, budget, decision log). `herald`: the world's public
 * herald origin, or null to take the one the server names (`get_play_info.worldUrl`). → `{listTools(), callTool(name, args, {signal}), close()}`
 * (`signal`: the client gave the call up; an order that has not left by then does not leave).
 * The transport's requests are made through `shim` (gatewayShim over `remote`), installed for SHIM_BASE on
 * `globalThis.fetch` while the bridge lives (the page's own modules call the global fetch).
 */
export function createBridge({ remote, keys, dir, herald = null, nation = null, limits = {}, now = () => Date.now(), deps = {}, log = () => {} }) {
  if (!keys?.wallet?.address || !keys?.session?.address || keys.wallet.address === keys.session.address) throw new Error('the bridge needs two different keys: the player\'s and its session key');
  // (the page's own modules keep one relay and one world per process — fchainio.mjs setRelay / setPin — so one bridge too)
  if (liveBridge) throw new Error('one play bridge per process: close the other one first');
  liveBridge = true;
  /** Asked while a call is under way (`serial`): throws when it shall not go on, because its client gave it up, or a HALT file stops the order, or another client has the turn by now. */
  let going = null;
  const stopped = () => { try { going?.(); return false; } catch { return true; } };
  const shim = gatewayShim(remote, { onDryRun: () => { dryRuns++; }, onRefused: (_name, e) => { refusal = e; }, onTx: answered => { silent = !answered; }, stopped, now, ...(deps.wait ? { wait: deps.wait } : {}) });
  let dryRuns = 0, refusal = null, silent = false, up = null, busy = Promise.resolve();
  /** What became of a signed order, by the chain's word: that is its last one, so it is kept as long as the bridge lives. */
  const ends = new Map();
  /** This call has sent something already: what it sends next (the same order signed anew, or the order after its key got a later end) goes at once, with no gap between the two. */
  let goesOn = false;
  /** The player's key could not be given a later end: why, and when that is asked for again (`{why, untilMs}`); null: it was, or nobody has asked yet. */
  let keyNo = null;
  /** The marches this player was shown: `march:<army>` → where it would go (play-march.mjs aimOf). */
  const shown = new Map();
  /** The suggestion this player was last told (otherThanTold). */
  let told = null;
  const realFetch = globalThis.fetch;
  const patched = (url, init) => (String(url instanceof Request ? url.url : url).startsWith(`${SHIM_BASE}/`) ? shim(url, init) : realFetch(url, init));
  globalThis.fetch = patched;
  const logFile = path.join(dir, 'decisions.jsonl');
  const lines = [], turn = playerTurn(dir);
  let before = [];
  const out = (step, extra = {}) => { const l = plain({ at: new Date(now()).toISOString(), step, ...extra }); lines.push(l); try { appendFileSync(logFile, `${JSON.stringify(l)}\n`, { mode: 0o600 }); } catch { /* the answer still says it */ } log(step, l); };

  /** What this bridge begins from, in the server's words: the world, what its operator pays, and its address (unless the player gave one). */
  const beginsFrom = v => JSON.stringify([v?.world ?? null, v?.gatewayInfo ?? null, herald ? null : v?.worldUrl ?? null]);
  /** Connect once (and again after a failure, or when the server names another world or address): the world, the state, the observer, the transport. */
  function world() {
    up ??= (async () => {
      const w = await discoverDevnet({ gateway: SHIM_BASE, wallet: keys.wallet.address, fetch: shim });
      const info = shim.info();   // (what the server has just answered; asked a second time at once, it may be short of room)
      const base = herald ?? (info?.worldUrl ? heraldUrl(info.worldUrl, 'the server\'s world address') : null);
      if (!base) throw Object.assign(new Error('the world\'s public address is not known: pass --herald https://<the world\'s host>'), { code: 'NoHerald' });
      const own = Number(BigInt(`0x${Buffer.from(keys.wallet.address).toString('hex').slice(0, 12)}`) % 6n);
      // (a call whose turn went to another client writes nothing into the journal any more; and every order is written down before it is sent)
      const file = turn.guarded(createStateStore(path.join(dir, 'state.json'))), kept = file.load();
      // (what it asked for in another world binds it no more)
      const here = !kept?.world || kept.world.startsWith(`${w.info.season_id}:`);
      const n = nationOf({ state: here ? kept : { ...kept, journal: {} }, asked: Number.isInteger(nation) ? nation : null, own });
      // (a player that has not entered yet may still choose: the first start keeps a nation before anyone could say one)
      if (kept && kept.nation !== n && kept.wallet === keys.wallet.address) { kept.nation = n; file.save(); }
      const store = openState({ dir, wallet: keys.wallet.address, goal: 'village-first', nation: n, store: file });
      if (settleIntendedOnOpen(store.state).length) store.save();   // (a mere look leaves the files as they are: other clients of this player would read them again)
      // (the day's count, and which transaction an order became: read from their files at each use. A client whose turn went to another one while it stood still
      //  gives a send back, or notes a transaction, all the same: into what that one wrote, not over it)
      const day = () => createBudget({ dir, maxSends: limits.maxSendsDay ?? 48, maxLamports: limits.maxLamportsDay ?? DAY_LAMPORTS, minGapMs: goesOn ? 0 : limits.minGapMs ?? 20_000, now });
      const budget = { limits: day().limits, check: w => day().check(w), spend: w => day().spend(w), refund: w => day().refund(w), view: () => day().view(),
        /** When the gap after the last send is over. */
        gapOver: () => (goesOn ? 0 : lastSendOf(dir) + (limits.minGapMs ?? 20_000)),
        // (why this bridge rests: in the words of the refusal, which say when there is room; the transport knows its code only)
        pause: (untilMs, why) => day().pause(untilMs, refusal?.message && [': RateLimited', `: ${refusal.code}`].some(x => why.endsWith(x)) ? `the last order was refused: ${refusal.code}: ${refusal.message}`.slice(0, 300) : why) };
      const sigs = { get: k => createSigMap(dir).get(k), set: (k, v) => createSigMap(dir).set(k, v) };
      const getJson = deps.getJson ?? heraldGetJson(base);
      const perDay = limits.maxMarchesDay ?? MARCH_LIMITS.perDay;
      const marches = perDay > 0 ? createDevnetMarches({ herald: base, gateway: SHIM_BASE, world: w, wallet: keys.wallet, session: keys.session, dir, perDay, log: (step, l) => out(step, { ...l, season: w.identity.seasonAddress }), now, ...(deps.marches ? { deps: deps.marches } : {}) }) : null;
      let lastObs = null, lastAt = 0;
      const land = createHomes({ herald: base, gateway: SHIM_BASE, world: w, wallet: keys.wallet.address, nation: n, now, log: out });
      /** The free places for a first village around the middle of the map, in an order of this player's own; how many of its nation's provinces did not answer. */
      let unread = 0;
      const homes = async (at, n) => { unread = 0; try { return await publicHomes(at, n, { seed: keys.wallet.address, onUnread: () => { unread++; } }); } catch (e) { unread++; throw e; } };
      /** The world's public answers as the observer reads them; of the player's record also the rent that lies in it, by the latest look: what the operator paid for a request that ended without a village. */
      let rent = 0n;
      const files = createHerald({ base, fetch: (...a) => globalThis.fetch(...a) });
      const me = async who => { const x = await files.me(who); if (x.ok) rent = BigInt(x.citizen?.ticketEscrow ?? 0); return x; };
      const observeRaw = (deps.createObserver ?? createObserver)({ base, wallet: keys.wallet.address, wide: false, identity: w.identity, war: true, orderKey: true, firstHome: land.firstHome, deps: { getJson, publicHomes: homes, herald: { ...files, me } } });   // (`war`: with the player's own record, its armies are in it)
      const observe = async () => {
        unread = 0; const x = await observeRaw(); if (!x || x.unreadable) return x;
        if (x.homes && mustAsk(store.state, rent)) x.homes = allAsked(x.homes);
        lastObs = x; lastAt = now(); return x;
      };
      /** The chain's time (whole seconds, as a turn is counted in) at a moment of this computer's clock, which may be set wrong: counted from the last look. */
      const chainAt = ms => lastObs.nowSecs + Math.floor((ms - lastAt) / 1000);
      const transport = createDevnetTransport({ gateway: SHIM_BASE, world: w, wallet: keys.wallet, session: keys.session, budget, sigs, hasHolding: () => !!lastObs?.holding, marches, log: out, now, fetch: shim,
        ...(deps.followTries !== undefined ? { followTries: deps.followTries, followEveryMs: 0 } : {}), ...(deps.relayPendingWaitMs !== undefined ? { relayPendingWaitMs: deps.relayPendingWaitMs } : {}) });
      const bellNow = async () => bellOf(lastObs?.genesisTs, chainSecondsOf(await getJson(`${base}/h/status`)));
      /** One later end for the key that signs this player's orders; one that got too old on its way is signed anew at once, as an order is. */
      const renew = async end => {
        let r;
        try { for (let i = 0; i < 2; i++) { refusal = null; r = await transport.renewKey(end); goesOn = true; if (refusal?.code !== TOO_OLD) break; } }
        catch (e) { r = { outcome: 'refused', code: e?.code ?? 'BridgeError', detail: String(e?.message ?? e) }; }   // (this computer could not write it down: nothing left)
        const named = r.untilMs ?? (r.retryAt ? r.retryAt * 1000 : r.retryIn ? now() + r.retryIn * 1000 : null);
        keyNo = r.outcome === 'landed' ? null : { untilMs: Math.max(named ?? now() + RENEW_EVERY_MS, now() + RENEW_LEAST_MS),
          why: `the key that signs your orders ended at ${keyEnds(lastObs)}, and it could not be given a later end now (${saidCode(r.code, r.detail) ?? r.outcome}${r.detail ? `: ${String(r.detail).slice(0, 200)}` : ''})` };
        return r;
      };
      // (the call that asks for it has just looked at the player)
      const orderKey = createOrderKey({ session: keys.session.address, observe: async () => null, seen: () => lastObs, renew, log: out, now });
      return { w, base, store, budget, observe, land, unreadPlaces: () => unread, chainAt, transport, sigs, orderKey, marches, bellNow, nation: n, server: info, heardAt: now(), from: beginsFrom(info) };
    })();
    up.catch(() => { up = null; });
    return up;
  }
  // (a resident ends after so many decisions, and here every `play_act` is one: a player goes on. Its orders of a day are counted
  //  by its own budget, over the operator's day; ⑬'s number is a world's day of 144 turns, and no more orders fit into one)
  const lim = { ...LOCAL_LIMITS, maxTurns: Infinity };
  /** What is told to a player who asked to wait, or for the suggestion while that is to wait (`rule`: localRule's word). */
  const waited = rule => (rule ? `nothing was sent: to wait is what is suggested this turn (${rule.why}); play_options says what holds each order back` : 'nothing was sent: you asked to wait');
  /** The same where the suggestion has become another one than the player was told (`was`: that one's id; `rule`: the one of now; `line`: its line in the options). */
  const moved = (was, rule, line) => (rule.choice === 'wait' ? `nothing was sent: what is suggested has changed: you were told "${was}", now it is to wait (${rule.why}); play_options says what holds each order back`
    : `not sent: what is suggested has changed: you were told ${was === rule.choice ? 'of another march (to another keep, or another nation held it)' : was === 'wait' ? 'to wait' : `"${was}"`}, now it is "${rule.choice}" (${line?.why ?? rule.why}). Ask for "${rule.choice}" to send it`);
  /** Where the player's own armies go, and the march on offer: the port's word (null for a bridge started without marches). */
  const placesOf = W => W.marches?.places() ?? null;
  const offer = (c, W, war) => ({ id: c.id, kind: c.kind, order: c.order.name, ...(c.kind === 'build' ? { what: buildingName(c.order.fields.item) } : {}), fields: plain(c.order.fields), why: PLACE_SAYS[c.order.name] ?? inWords(c.why ?? null), ...(c.order.name === MARCH_ORDER ? tellMarch(war, placesOf(W)) : {}), ...(c.held ? { held: c.held.map(inWords) } : {}) });
  const journalTail = (W, st) => Object.values(st.journal).sort((a, b) => b.bell - a.bell || b.at - a.at).slice(0, 8).map(l => ({ turn: l.bell, order: l.order,
    ...(l.code === REHEARSED ? { state: DRY_RUN_OUTCOME, code: null } : { state: l.state, code: l.state === 'landed' ? null : l.code ?? null, ...lostSays(l, !!W.sigs.get(l.signature)) }) }));
  /** What became of a signed order that no answer has settled: `'landed'` (the world shows it, or the chain says it), `'failed'`, or null as long as neither says so (`silent`: because nobody answered). */
  const wordOn = async (W, line, obs) => {
    silent = false;
    if (shows(line, obs)) return 'landed';
    const word = ends.get(line.signature) ?? await W.transport.follow(line.signature, line.order).catch(() => null);
    if (word) ends.set(line.signature, word);
    return word;
  };
  /**
   * What became of the open orders in `st`, as far as it is known by now (changed in place). An order that nobody saw land cannot land any more after two minutes; but an entry or a first village
   * is no lost one while the chain does not answer (play-orders.mjs UNHEARD_MS). What a failed one holds back is counted from its own turn, however late it is heard of. → the lines settled now.
   */
  const settle = async (W, st, obs) => {
    const all = [];
    for (const l of openLines(st)) {
      const word = await wordOn(W, l, obs), line = st.journal[l.key], done = { ...l, order: { name: l.order, fields: l.fields } };
      if (!word && now() - (l.signedAtMs ?? 0) < (silent && isFirst(l) ? UNHEARD_MS : OPEN_LINE_MS)) continue;
      line.state = word ?? 'expired-unknown';
      // (what the runner writes down of an order that it sees landed or failed: runner.mjs localStep)
      if (word) { noteOutcome(st, done, word, { bell: l.bell, limits: lim }); noteCaravan(st, done, word, { bell: obs.bell }); } else if (silent) line.unheard = true;
      if (word === 'failed') placeGone(st, { order: l.order, outcome: word, bell: l.bell });
      all.push({ ...l, state: line.state });
    }
    return all;
  };
  /** What entries and first villages that never landed (`done`: settled now) could have cost the operator: this bridge's own limit of the day counts it no more. (One of an earlier day is in that day's count.) */
  const notSpent = (W, done) => done.filter(l => l.state === 'expired-unknown' && isFirst(l) && operatorDay(l.signedAtMs).day === W.budget.view().day).map(l => (l.kind === 'join' ? WORST_LAMPORTS.Join : WORST_LAMPORTS.village));
  /** The player's state as its next order will find it (`st`), and what that gives back to the day's limit. A copy, for this answer only: the next order writes it down, a look writes nothing. */
  const asNext = async (W, obs) => { const st = asItIs(structuredClone(W.store.state), obs), done = await settle(W, st, obs); return { st, back: notSpent(W, done).reduce((a, b) => a + b, 0) }; };
  /** Why no first village can be asked for now, and in how many seconds to look again (`{why, secs}`): its request is not decided yet, there is no place beside the newcomers, or the places could not be read; null otherwise. */
  const noPlace = async (W, st, obs, candidates) => (obs.homeWait ? W.land.says(obs, st, W.chainAt(now()))
    : obs.joined === true && !obs.holding && !candidates.length && W.unreadPlaces() > 0 ? { why: NO_PLACES_READ, secs: LOOK_AGAIN_SECS } : null);
  /** Every order on offer is held back for the reason `why` (null: none is). */
  const holdAll = (candidates, why) => { if (why) for (const c of candidates) c.held = [why, ...(c.held ?? [])]; };
  /** What was only rehearsed leaves its line in the journal and a short hold (so that the next turn has something else to suggest), and counts for nothing else. */
  const rehearsed = (W, signature) => {
    const st = W.store.state, line = Object.values(st.journal).find(l => l.signature && l.signature === signature);
    if (!line) return;
    const hold = st.failures[failKey({ kind: line.kind, order: { name: line.order, fields: line.fields } })];
    line.code = REHEARSED; if (hold) Object.assign(hold, { count: 0, code: REHEARSED });
    st.day.acts -= 1; if (line.kind === 'home') st.triedHomes = st.triedHomes.slice(0, -1);
    W.store.save();
  };

  /** Why the world could not be read: its address only sends visitors on (asked once more, for that alone), or it did not answer just now. */
  const unread = async (at, why) => {
    const to = await globalThis.fetch(`${at}/h/status`, { redirect: 'manual', credentials: 'omit', signal: AbortSignal.timeout(5_000) }).then(async r => { await r.body?.cancel(); return sentOn(r, at); }).catch(() => null);
    return to ? Object.assign(new Error(sendsOnSays({ at, to, named: !herald })), { code: 'WrongWorldAddress' })
      : Object.assign(new Error(`the world could not be read now (${why ?? 'no answer'}): nothing was sent, ask again in a moment`), { code: 'WorldUnreadable', retryable: true });
  };
  /**
   * One look at the world, and at what the server says of itself (`ask` false: it was heard a moment ago, as a rule). Where that names
   * another world by now, or another address of it, the bridge begins again there (and stays as it is where it cannot). `anew`: an order
   * goes by the places that are free now, not by those of a minute ago.
   */
  async function look({ ask = true, anew = false } = {}) {
    const had = up !== null;
    for (let again = false; ; again = true) {
      const W = await world();
      if (anew) W.land.anew();
      const obs = await W.observe(), read = !!obs && !obs.unreadable;
      // (a bridge that has just begun has just asked; a world that is not to be read here may have moved)
      await refresh(W, had && !again && (ask || !read || now() - W.heardAt > HEARD_MS));
      if (!again && beginsFrom(W.server) !== W.from) {
        const old = up; up = null;
        if (await world().then(() => true, () => false)) continue;
        up = old;
      }
      if (!read) throw await unread(W.base, obs?.unreadable);
      // (one world is shown here, and the server plays in another one: an order would go where this player never looks. The next call begins again)
      if (obs.seasonId !== undefined && String(obs.seasonId) !== W.w.info.season_id) {
        up = null;
        throw Object.assign(new Error(`the world at ${W.base} is season ${obs.seasonId}, and this server plays in season ${W.w.info.season_id}: nothing was sent. ${herald ? 'Start the bridge without --herald, or with the address of that season' : 'The server names the wrong address: only its operator can put that right'}. (Was the world changed just now? Then ask again in a few minutes.)`), { code: 'WrongWorldAddress' });
      }
      return { W, obs };
    }
  }
  /** Whether marches are paid for by the server's own latest word (the port learns of a switch that was closed again only from a refusal, or half an hour later). */
  const paysMarches = W => W.server?.operatorPays?.marches === true;
  /** What this player sees of its armies and of the keeps they may go to (`{on, …}`, 13-citizens/resident/local/war.mjs); null without marches, or without a village. */
  const warOf = async (W, obs) => {
    if (!W.marches || !obs.holding) return null;
    let war;
    try { war = await W.marches.look(obs); } catch (e) { return { on: false, why: `your armies could not be looked at: ${String(e?.message ?? e).slice(0, 160)}` }; }
    return war.on && !paysMarches(W) ? { on: false, why: 'the operator pays no march in this world now' } : war;
  };
  /** The server's own view (mode, paused, what is left today), read again (`ask`): it changes while the bridge lives. */
  const refresh = async (W, ask) => {
    const fresh = ask ? await remote.call('get_play_info', {}, { stopped }).catch(() => null) : null; if (fresh?.ok) Object.assign(W, { server: fresh.value, heardAt: now() });
    // (the operator has switched play on: what was only rehearsed is held no longer)
    const { failures } = W.store.state;
    const held = W.server?.server?.mode === 'on' ? Object.keys(failures).filter(k => failures[k].code === REHEARSED) : [];
    for (const k of held) delete failures[k];
    if (held.length) W.store.save();
  };
  /** Until when the key that signs this player's orders works; null when the world knows another key of this player. */
  const keyEnds = obs => (obs?.orderKey?.key === keys.session.address ? new Date(obs.orderKey.at * 1000).toISOString() : null);
  /** The most that this player's next order can cost the operator: its entry, its first village, or an act of its village. */
  const nextCosts = obs => (obs.joined !== true ? WORST_LAMPORTS.Join : obs.holding ? WORST_LAMPORTS.act : WORST_LAMPORTS.village);
  /** What this bridge itself waits for longest before its next send (`{why, untilMs}`): its budget, its gap between two sends or a rest after a limit, or a later end of the player's key; null when for nothing. `back`: what its day's limit counts no more (`asNext`). */
  const waitOf = (W, obs, back = 0) => {
    const own = W.budget.check(nextCosts(obs) - back);
    // (a rest that is over before the gap between two sends: an order goes after both)
    return [own ? { ...own, untilMs: Math.max(own.untilMs, W.budget.gapOver()) } : null, W.orderKey.over() ? keyNo : null].filter(w => w?.untilMs > now()).sort((a, b) => b.untilMs - a.untilMs)[0] ?? null;
  };
  /** When such a wait is over, and in how many seconds where that is still in this turn. (A player with no village hears it over a turn's end too: its place is kept for ten minutes only.) */
  const againAt = (W, obs, untilMs) => {
    const secs = Math.max(1, Math.ceil((untilMs - now()) / 1000));
    return { until: new Date(untilMs).toISOString(), ...((!obs.holding && secs <= BELL_SECS) || bellOf(obs.genesisTs, W.chainAt(untilMs)) === obs.bell ? { askAgainInSecs: secs } : {}) };
  };
  /** The seconds until the next turn, for a player with no village whose order of this turn is used; 0 for any other, and when its next order (its entry, its first village) is held back for longer. */
  const nextTurnIn = (W, st, obs) => (obs.holding || (obs.joined === true ? FIRST_VILLAGE_ORDERS : ['Join']).some(o => (st.failures[o]?.until ?? 0) > obs.bell + 1) ? 0 : Math.max(1, obs.genesisTs + (obs.bell + 1) * BELL_SECS - W.chainAt(now())));
  const status = async () => {
    const { W, obs } = await look();
    await warOf(W, obs);   // (how the marches that arrived ended is found by a look)
    const { st } = await asNext(W, obs), late = notShownYet(st, obs) ?? oneVillage(st, obs) ?? (await W.land.says(obs, st, W.chainAt(now())))?.why ?? lostRequest(st, obs), sv = W.server?.server ?? null, mv = W.marches?.view();
    return { ...(sv?.mode === 'dry-run' ? { dryRun: DRY_RUN_AHEAD } : {}), you: { address: keys.wallet.address, sessionAddress: keys.session.address, ...(obs.joined === true ? { sessionKeyEnds: keyEnds(obs) } : {}), nation: W.nation, entered: obs.joined === true, village: obs.holding ?? null, ...(late ? { note: late } : {}),
      stores: obs.stores ? obs.stores.map(s => ({ resource: storeName(s.resource), value: Math.floor(Number(s.value)), perHour: s.perHour, cap: s.cap })) : null,
      ...(obs.holding ? { ...(obs.settled ? villageNow(obs) : {}), armies: armiesOf(obs.me?.record, obs.bell, placesOf(W)) } : {}) },
    world: { program: W.w.identity.programId, cluster: 'devnet', turn: obs.bell, turnSecs: 600, address: W.base },
    operatorPays: W.server?.operatorPays ?? null, server: sv ? { mode: sv.mode, paused: sv.paused, today: sv.today, todayIsFor: 'all players of this server together', ...(typeof sv.note === 'string' ? { note: sv.note.slice(0, 300) } : {}) } : null,
    ...(W.marches ? { marches: marchesView({ ...mv, paidNow: mv.paidNow && paysMarches(W) }, placesOf(W), newsOf([...before, ...lines], W.w.identity.seasonAddress)) } : {}),
    mySendsToday: W.budget.view(), myLimits: { ...W.budget.limits, note: LIMITS_ARE }, lastOrders: journalTail(W, st), dryRunsSeen: dryRuns,
    notice: 'Test network (devnet): no money value, no prizes; the world may stop or start over.' };
  };
  const options = async () => {
    const { W, obs } = await look();
    const { st, back } = await asNext(W, obs), war = await warOf(W, obs), late = notShownYet(st, obs), used = oneVillage(st, obs) ?? lostRequest(st, obs), unheard = notHeardYet(st, now());
    if (war) obs.war = war;
    const c = localCandidates(obs, st, { limits: lim }), own = war?.on ? localCandidates({ ...obs, war: undefined }, st, { limits: lim }).candidates : [];
    const blocked = unheard ?? blockedWhy(st, obs.bell, now()), none = await noPlace(W, st, obs, c.candidates), blind = none?.why;
    holdAll(c.candidates, late);
    // (a turn the rule would keep for an army that a late province still holds up)
    const kept = war ? turnKeptFor(c.candidates, obs) : null;
    const rule = late || blind ? { choice: 'wait', why: late ?? blind } : kept ? { choice: 'wait', why: `${kept}; ask again in a few minutes` } : localRule({ candidates: c.candidates });
    // (an entry or a first village is on its way: the first village goes in the turn of the entry, once the world shows that. And while this bridge itself waits, not before that is over)
    const wait = waitOf(W, obs, back), soon = late || openLines(st).some(isFirst) ? LOOK_AGAIN_SECS : none ? none.secs ?? 0 : blocked ? nextTurnIn(W, st, obs) : kept ? ASK_AGAIN_SECS : 0;
    const free = wait && !blocked ? againAt(W, obs, wait.untilMs).askAgainInSecs ?? null : 0, again = free === null ? 0 : Math.max(soon, free);
    const options = c.candidates.map(x => offer(x.kind === 'muster' ? musterFor(x, own.find(y => y.id === x.id)) : x, W, war)), aim = aimOf(war, placesOf(W));
    shown.clear();
    if (aim) shown.set(aim.id, aim);
    told = { choice: rule.choice, aim, turn: obs.bell, at: now() };
    return { ...(W.server?.server?.mode === 'dry-run' ? { dryRun: DRY_RUN_AHEAD } : {}), turn: obs.bell, ...mayAct({ halted: isHalted(), blocked: blocked ?? blind, wait, now: now() }),
      options, suggested: rule.choice, suggestedWhy: options.find(x => x.id === rule.choice)?.why ?? rule.why, ...(again ? { askAgainInSecs: again } : {}),
      notes: [...(obs.joined === true ? [] : [nationNote(W.nation)]), ...(obs.holding ? [marchNote(war)].filter(Boolean) : []), ...(used ? [used] : []), ...(options.some(x => x.order === 'FileTicket') ? [ASKED_FOR] : []), NEVER_OFFERED, ...(blind ? [] : c.why ?? [])], oneOrderPerTurn: true };
  };
  const act = async ({ choice }) => {
    let { W, obs } = await look({ ask: false, anew: true });
    lines.splice(0, lines.length, ...lines.filter(l => l.step === 'march'));   // (what is told later; everything is in the log)
    const from = lines.length, dryBefore = dryRuns, known = W.store.state.world, st = asItIs(W.store.state, obs);
    if (st.world !== known) out('world', { outcome: 'entered', world: st.world, worlds: st.worlds });
    const not = (why, more) => ({ did: 'wait', turn: obs.bell, sent: false, why: `not sent: ${why}`, ...more }), soon = secs => (secs ? { askAgainInSecs: secs } : {});
    const waits = ({ why, untilMs }) => { const again = againAt(W, obs, untilMs); return not(`this bridge waits (${why}); ask again after ${again.until}`, again); };
    const resting = () => { const w = waitOf(W, obs); return w ? waits(w) : null; };
    // (an order that no answer has settled may have landed by now: the chain is asked first, once in this call, and what it says is written down. What has landed is not asked for again while the
    //  world's record is late, and what keeps the next order back, this bridge's own wait or the end of its key, holds from here on as after any other)
    const settled = await settle(W, st, obs);
    if (settled.length) {
      W.store.save();
      for (const x of notSpent(W, settled)) W.budget.refund(x);
      for (const l of settled) out('reconcile', { line: l.key, order: l.order, outcome: l.state, signature: l.signature });
    }
    const yet = notShownYet(st, obs) ?? notHeardYet(st, now()), none = yet || obs.holding ? null : await noPlace(W, st, obs, localCandidates(obs, st, { limits: lim }).candidates);
    if (yet || none) return not(yet ?? none.why, soon(yet ? LOOK_AGAIN_SECS : none.secs));
    if (!blockedWhy(st, obs.bell, now())) {
      // (while the bridge itself waits nothing is asked for: an order refused by that wait would be held back for turns as if the world had refused it)
      const rest = resting();
      if (rest) return rest;
      // (a key near its end, or past it, gets a later one first; where the server only rehearses, or to wait was asked for, nothing is sent. It signs the orders of a village:
      //  an entry and a first village are signed by the player's own key)
      if (choice !== 'wait' && obs.holding && W.server?.server?.mode === 'on') {
        going();
        await W.orderKey.keep();
        try { going(); } catch (e) { up = null; keyNo = null; throw e; }   // (stopped on the way: the next order asks for it anew, with no wait)
        if (goesOn) {   // (asked for just now: the world shows whether it has the later end)
          obs = await W.observe();
          if (!obs || obs.unreadable) throw await unread(W.base, obs?.unreadable);
        }
        const no = W.orderKey.over() ? waits(keyNo) : resting();
        if (no) return no;
      }
    }
    refusal = null;
    // (the client asked now: the brain's own idle back-off does not put its explicit choice to sleep)
    st.nextDecisionBell = -1;
    let offered = null, picked = null, rule = null, was = null;
    const provider = { name: 'mcp-client', charges: false, decide: ({ candidates }) => {
      offered = candidates.map(x => offer(x, W, obs.war));
      if (choice === 'suggested') {
        rule = localRule({ candidates });
        const sug = { choice: rule.choice, aim: aimOf(obs.war, placesOf(W)), turn: obs.bell, at: now() };
        if (otherThanTold(told, sug)) was = told.choice;
        told = sug;
      }
      picked = was !== null ? 'wait' : rule?.choice ?? choice;
      return { choice: picked, why: 'chosen by the MCP client' };
    } };
    let left = false;   // (signed and written down: from here on it may be on its way, until a refusal says that it is not)
    // (a stop counts until the order leaves: a throw when it is signed, and nothing is submitted; a signed one that waits for
    //  room at the server is not sent any more. It is told as a stop, and holds nothing back as a refusal does)
    let late = null;
    const stoppedBy = e => { late = e; return { outcome: 'refused', code: e?.code ?? null, signature: null, passing: true }; };
    const send = async (order, o) => {
      for (let again = false; ; again = true) {
        let r, stop = null;
        refusal = null; if (again) goesOn = true;
        try { r = await W.transport.send(order, { ...o, onSigned: async sig => { try { going(); await o.onSigned(sig); left = true; } catch (e) { stop = e; throw e; } } }); } catch (e) { if (!stop) throw e; }
        if (stop) return stoppedBy(stop);
        if (r.outcome !== 'refused') return r;
        left = false;
        try { going(); } catch (e) { return stoppedBy(e); }
        if (refusal?.code !== TOO_OLD) return r;
        // (it got too old on its way: signed anew and sent at once, one time. An army leaves by the look it was chosen in: it is asked for again)
        if (again || order.name === MARCH_ORDER) return { ...r, code: TOO_OLD, passing: true };
        out('send', { what: 'signed-anew', order: order.name, why: refusal.message });
      }
    };
    const before = st.lastActBell, war = W.marches ? chosenWar({ port: { look: x => warOf(W, x) }, choice, shown, places: () => placesOf(W) }) : null;
    let r;
    // (what the chain says of earlier orders is written down by now)
    try { r = await localStep({ store: W.store, observe: async () => obs, send, war, follow: async () => null, bellNow: W.bellNow, halted: () => { going(); return false; }, log: out, limits: lim, provider, nowMs: now }); }
    catch (e) {   // (it ended half-way: the next call opens the player's files again, as after a restart)
      up = null;
      throw left ? Object.assign(new Error(`${e?.message ?? e}. The order was signed by then and may have left: play_status shows what was sent, look there before you order again`), { code: e?.code, sent: null }) : e;
    }
    if (late) throw late;
    const said = lines.slice(from).filter(l => ['decide', 'act', 'send', 'budget', 'reconcile', 'stop', 'key'].includes(l.step)).slice(-6);
    const decide = said.find(l => l.step === 'decide'), acted = said.find(l => l.step === 'act');
    const res = { did: r.did, turn: r.bell ?? null, ...(r.why ? { why: r.why } : {}), ...(r.until !== undefined ? { until: r.until } : {}) };
    const changed = war?.changed() ?? null, line = r.order === MARCH_ORDER ? offered?.find(x => x.id === picked)?.march ?? null : null;
    // (an army that left just now, or may have, is in the port's memory with the place it goes to; one that did not is not)
    const gone = line && placesOf(W)?.marches?.findLast(m => !m.end && m.turn >= r.bell && String(m.host) === picked.split(':')[1]), march = line && gone ? { ...line, to: { ...gone.to } } : line;
    // (its name on the chain, as soon as an answer gave one. What this bridge calls it in its own files is told to nobody: it looks like another one)
    const tx = r.did === 'act' ? W.sigs.get(acted?.signature) ?? null : null;
    if (r.did === 'act') Object.assign(res, { order: r.order, outcome: r.outcome, sent: r.outcome === 'unknown' ? (TAKEN.test(acted?.detail ?? '') ? true : null) : !['refused', 'not-sent'].includes(r.outcome), code: saidCode(acted?.code, acted?.detail), detail: TAKEN.test(acted?.detail ?? '') ? null : acted?.detail ?? null, ...(tx ? { transaction: tx } : {}) });
    else if (changed && r.did === 'wait') {
      Object.assign(res, { sent: false, why: `not sent: ${changed.why}. Ask for "${changed.aim.id}" to send it`, nowOnOffer: { id: changed.aim.id, ...changed.march } });
      shown.set(changed.aim.id, changed.aim);   // (told now, and only now)
    }
    else if (was !== null && r.did === 'wait') {
      const line = offered.find(x => x.id === rule.choice);
      Object.assign(res, { sent: false, why: moved(was, rule, line), nowSuggested: { id: rule.choice, ...(line?.march ? { march: line.march } : {}) } });
      if (told.aim?.id === rule.choice) shown.set(rule.choice, told.aim);
    }
    // (the province the army stands in is a turn late: an army cannot leave it yet)
    else if (r.did === 'war-wait') Object.assign(res, { did: 'wait', sent: false, why: `not sent: ${r.why}. Ask again in a few minutes`, askAgainInSecs: ASK_AGAIN_SECS });
    else if (r.did === 'wait') Object.assign(res, { sent: false, why: decide?.by === 'refused' ? `not sent: ${inWords(decide.why).replace('the provider chose a held candidate', 'this order is held back now')}` : picked === 'wait' ? waited(rule) : (decide?.why || 'nothing was chosen'), ...(offered && !offered.some(x => x.id === picked) ? { offered: offered.map(x => x.id) } : {}) });
    else Object.assign(res, { sent: false }, soon(nextTurnIn(W, st, obs)));
    if (march) {
      Object.assign(res, { march }, marchNext(res.outcome, march, res.sent === true));
      if (res.sent === false && refusal?.code) Object.assign(res, { code: refusal.code, detail: refusal.message });
    }
    if (r.did === 'act' && res.sent !== false) told = null;
    const elsewhere = r.did === 'act' ? placeGone(W.store.state, r, acted?.code, before) : null;
    if (elsewhere) { W.store.save(); Object.assign(res, elsewhere, res.sent === false ? {} : soon(nextTurnIn(W, W.store.state, obs))); }
    // (it did not leave, and for a reason that passes: it is not held back. A limit on marches stops no other order)
    if (res.outcome === 'not-sent' || (elsewhere && res.sent === false)) {
      const w = waitOf(W, obs), { until, askAgainInSecs: secs } = againAt(W, obs, w?.untilMs ?? now()), march = r.order === MARCH_ORDER;
      const closed = march ? W.marches.check() : null, off = march && !closed && !W.marches.view().paidNow, to = closed ? new Date(closed.untilMs).toISOString() : until;
      Object.assign(res, w && !off ? { until: to } : {}, soon(secs));
      if (march) res.next = `${closed ? `No march can go before ${to} (${closed.why})` : off ? 'The operator pays no march in this world now; play_options offers one again once it does' : 'This march did not leave: play_options says from when on an army can go again'}. ${secs ? `Another order can still go in this turn: look again (play_options) in ${secs} seconds` : 'Every other order goes on'}.`;
    }
    // (a dry run is refused for the transport — nothing left — but for the player it is a rehearsal that worked: say so)
    const dry = dryRuns > dryBefore;
    if (dry) { Object.assign(res, { dryRun: true, outcome: DRY_RUN_OUTCOME, code: null, why: DRY_RUN_SAYS }); rehearsed(W, acted?.signature); }
    else if (r.order === 'Join') Object.assign(res, entryNext(res.outcome, res.sent === true));
    else if (FIRST_VILLAGE_ORDERS.includes(r.order)) { const used = NO_MORE.includes(res.code) ? oneVillage(W.store.state, obs) : null; Object.assign(res, villageNext(res.outcome, res.sent === true, r.order === 'FileTicket' ? W.land.decidedIn(obs.bell, W.chainAt(now())) : null), used ? { next: used } : {}); }
    // (what the built-in rule saw, weighed and decided is in decisions.jsonl: the answer has only the lines of what was done)
    return { ...res, log: said.filter(l => l.step !== 'decide').map(({ seen, signature, ...l }) => (dry && l.step === 'act' ? { ...l, outcome: DRY_RUN_OUTCOME, code: null } : l)) };
  };

  const isHalted = () => existsSync(path.join(dir, 'HALT'));
  /** Another client of this player was at work since the last call here (or since this one was started): what it did is in the player's files, not in this memory. */
  const afresh = () => { up = null; before = marchLines(logFile); lines.length = 0; };
  // one play tool at a time, in this client and in every other one of this player: a second play_act never overlaps the
  // first one's signing and journal
  const serial = (fn, go) => {
    const since = Date.now(), one = () => turn.alone(async ({ changed }) => {
      if (changed) afresh();
      going = () => { go(); turn.hold(); };
      try { return await fn(); } finally { going = null; goesOn = false; }
    }, { since, go }), p = busy.then(one, one);
    busy = p.catch(() => {}); return p;
  };
  const text = o => ({ content: [{ type: 'text', text: JSON.stringify(o) }], structuredContent: o, isError: false });
  const failed = e => { const o = { ok: false, error: { code: saidCode(e?.code ?? 'BridgeError', e?.message), message: String(e?.message ?? e).slice(0, 400), sent: e?.sent === null ? null : false } }; return { content: [{ type: 'text', text: JSON.stringify(o) }], structuredContent: o, isError: true }; };
  const own = { play_status: status, play_options: options, play_act: act };

  return {
    info: BRIDGE_INFO, instructions: BRIDGE_INSTRUCTIONS, dir,
    async listTools() {
      let remoteTools = [];
      try { remoteTools = (await remote.tools()).filter(t => !SERVER_PLAY_TOOLS.includes(t.name) && !Object.hasOwn(own, t.name)); } catch { remoteTools = []; }
      return [...BRIDGE_TOOLS, ...remoteTools];
    },
    async callTool(name, args, { signal = null } = {}) {
      if (Object.hasOwn(own, name)) {
        if (name === 'play_act' && (typeof args?.choice !== 'string' || !/^[A-Za-z0-9:._,-]{1,64}$/.test(args.choice))) return failed(Object.assign(new Error('choice: an id from play_options, "suggested" or "wait"'), { code: 'BadRequest' }));
        if (name !== 'play_act' && args && Object.keys(args).length) return failed(Object.assign(new Error('this tool takes no arguments'), { code: 'BadRequest' }));
        // (asked while the call waits for its turn, and for room at the server; for an order also after the look at the world, and when it is signed)
        const go = () => {
          if (signal?.aborted) throw Object.assign(new Error('the client gave this call up: nothing was sent'), { code: 'Cancelled' });
          if (name === 'play_act' && isHalted()) throw Object.assign(new Error(HALTED), { code: 'Halted' });
        };
        try { return text(await serial(() => own[name](args ?? {}), go)); } catch (e) {
          // (a call that was stopped ends with whatever it was waiting for: the stop is why)
          if (e?.sent !== null) try { go(); } catch (stop) { return failed(stop); }
          return failed(e);
        }
      }
      if (SERVER_PLAY_TOOLS.includes(name)) return failed(Object.assign(new Error('use play_act: this bridge signs and sends for you'), { code: 'BadRequest' }));
      try { return await remote.passthrough(name, args ?? {}, { stopped: () => signal?.aborted === true }); } catch (e) { return failed(Object.assign(new Error(`the public server did not answer: ${String(e?.message ?? e).slice(0, 200)}`), { code: 'ServerUnavailable' })); }
    },
    halted: isHalted,
    close() { if (globalThis.fetch === patched) globalThis.fetch = realFetch; liveBridge = false; },
  };
}
