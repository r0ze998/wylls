// The war's pacts in the sample world (solo MVP PR 2; the rules: screens/demopact.mjs). Attached to a world by
// liveworld.mjs's `pacts` option (createLive({war, pacts: attachPacts})), as the path map changes are
// (demomapchanges-world.mjs): the walletless demo builds this file into its own bundle, frontier/demo-pacts.js, which
// boot.mjs fetches only with ?war=1 — the classic page's first load carries none of it.
//
// What the world does here: it holds the pact state; answers POST /gw/f/sample/pact {op: offer|accept|decline|extend|
// joint|gift|betray|say}; sets every province's relations bits from the pacts standing (bit a*8+b and b*8+a: the
// kernel's Relations::hostile then keeps the pair's hosts from fighting — a betrayal drops them at once, so the
// betrayer's hosts on the partner's land fight in the next resolve); rings the last bell (T60: every pact ends, no
// mark); judges joint attacks by the arrivals at the castle; moves a gift's troops and food; weakens a marked nation's
// defence after the kernel's write-back; and plays the AI nations as their PERSONAS (PR 3, screens/personaworld.mjs —
// answers 1–2 turns later, offers and joint attacks among all six nations, extensions, betrayals, marches, the twelve set
// phrases, the T45 exile vote; PR 2's minimal AI is gone, owner Q-SW2-7).
import * as PA from './demopact.mjs';
import { attachPersonas, ORDER_CAP } from './personaworld.mjs';

const NATIONS = PA.NATIONS, key = (p, q) => `${p},${q}`;

/**
 * `ctx`: the world's own — `{WAR, GOAL, R (screens/rules.mjs), hostId, provinces, castleTiles, pick, put, scriptMarch, inTransit, all, me, bellOf, rec, xs}`
 * (`rec`: the goal record now; `xs`: liveworld exploreSend — the personas' marker contests) (`all`,
 * `me`: functions, read when called). → the world's hooks.
 */
export function attachPacts(ctx) {
  const { WAR, GOAL, R, hostId, provinces, castleTiles, pick, put } = ctx, { ES, OP, MILLI } = R;
  const PACT = Object.assign(PA.createPacts(WAR.pact && typeof WAR.pact === 'object' ? WAR.pact : PA.DEMO_PACT, { allyFrom: WAR.allyFrom, lastBell: WAR.lastBell, matchBells: WAR.matchBells }),
    { bits: 0n, arrivals: [], hits: [], jointSeq: 0, over: [] });
  const no = code => ({ ok: false, code, why: { en: PA.WHY.en[code](), ja: PA.WHY.ja[code]() } });
  /** The match's posting and end, as the goal has them. */
  function sync() {
    if (PACT.posted === null && GOAL.posted !== null) PACT.posted = GOAL.posted;
    if (GOAL.result) PACT.ended = true;
  }
  /** Every province's relations bits from the pacts standing at bell b and those that ran out as it began, `PACT.over` (one write when they change). */
  function peace(b) {
    const bits = PA.peaceBits(PACT, b, PACT.over);
    if (bits === PACT.bits) return;
    PACT.bits = bits;
    for (const pv of provinces.values()) { pv.relations = bits; pv.rosterEpoch++; }
  }
  const castleOf = n => GOAL.castles.find(c => c.nation === n) ?? null;
  /** (a joint attack) Whether the partner — the nation that accepted — had a host arrive at the castle by its turn; null while that turn is not resolved. */
  function arrived(j) {
    const c = castleOf(j.castle), pv = c && provinces.get(key(c.p, c.q));
    if (!c || !pv) return false;
    if (pv.resolvedNext <= j.arrive) return null;
    return PACT.arrivals.some(x => x.faction === j.b && x.p === c.p && x.q === c.q && x.tile === c.tile && x.bell >= j.bell && x.bell <= j.arrive);
  }
  /** The nations under the traitor's mark or exiled at bell b: faction → defence bps (< 10 000). */
  function weakAt(b) {
    const out = new Map();
    for (let n = 0; n < NATIONS; n++) { const bps = PA.defenceBps(PACT, n, b); if (bps < 10_000) out.set(n, bps); }
    return out;
  }
  /**
   * A gift's troops out of village H: its reserve first, then its idle hosts at home (each keeps MIN_HOST_TROOPS). → taken.
   * (room-queue-sum) `sh`: a dry run's scratch copy (liveworld shadowKernel): the reserve and the hosts' troops as this
   * turn's queued orders left them; a full take is kept there (`dry` writes nothing else).
   */
  function troopsOut(H, n, dry = false, sh = null) {
    let left = n;
    const res = [...(sh?.reserve ?? H.reserve)];
    for (let u = 0; u < res.length && left > 0; u++) { const k = Math.min(res[u], left); res[u] -= k; left -= k; }
    const pv = provinces.get(key(H.p, H.q)), take = [];
    for (const e of pv.entries) {
      if (left <= 0) break;
      if (e.state !== ES.ROSTER || e.faction !== H.faction || e.pendOp !== OP.NONE || e.tile !== H.tile || ctx.inTransit(H, e.id)) continue;
      const k = Math.min(left, Math.max(0, Math.floor((e.troops - (sh?.taken?.get(e.id) ?? 0) * MILLI - R.MIN_HOST_TROOPS) / MILLI)));
      if (k > 0) { take.push([e, k]); left -= k; }
    }
    if (left <= 0 && dry && sh) { sh.reserve = res; sh.taken ??= new Map(); for (const [e, k] of take) sh.taken.set(e.id, (sh.taken.get(e.id) ?? 0) + k); }
    if (left > 0 || dry) return n - left;
    H.reserve = res;
    for (const [e, k] of take) { e.troops -= k * MILLI; pv.rosterEpoch++; }
    return n;
  }
  /** A gift's troops into village H: its biggest host at home, else its reserve. */
  function troopsIn(H, n) {
    const pv = provinces.get(key(H.p, H.q));
    const e = pv.entries.filter(x => x.state === ES.ROSTER && x.faction === H.faction && x.tile === H.tile && x.pendOp === OP.NONE).sort((a, c) => c.troops - a.troops)[0];
    if (e && e.troops + n * MILLI <= R.MAX_HOST_TROOPS) { e.troops += n * MILLI; pv.rosterEpoch++; } else H.reserve[0] += n;
  }
  // (online-match) a person's village in an online match is the same village on every browser (ctx.homeOf), not "ME":
  // the viewer differs per browser, so a gift from or to another person must not depend on who is looking
  const villageOf = n => { const home = ctx.homeOf?.(n); if (home) return home; const ME = ctx.me(); return ME && ME.faction === n ? ME : ctx.all().find(H => H.npc && H.faction === n) ?? null; };
  /** A gift from village `from` to nation `to` of troops / goods (food): judged, then moved. */
  // (room-queue-sum) `sh`: a dry run's scratch copy — the pact state (its last gift: GiftWait), the food and the troops as
  // this turn's queued orders left them; a gift that passes takes its food and troops there and is logged on that copy
  function giftFrom(from, to, troops, goods, b, t, dry = false, sh = null) {
    sh = dry ? sh : null;
    const why = PA.giftWhy(sh?.pact ?? PACT, { from: from.faction, to, troops, goods, bell: b });
    if (why) return why;
    const dest = villageOf(to);
    if (!dest) return no('BadData');
    // (room-order-checks: `dry` reads the food as settled at t without writing the store; lane6-stores: the whole village is
    //  settled, never its Food alone — rules.mjs settleTiered)
    if (!dry) R.settleTiered(from, Math.floor(t));
    const food = (sh ? ctx.shadowKernel(from, sh, t) : dry ? R.settledCopy(from, Math.floor(t)) : from).stores[R.RES.Food];
    const foodNow = R.accrualAt(food, Math.floor(t));
    if (goods > 0 && foodNow < goods * MILLI) return no('NoGoods');
    // (with `sh`, a full take is kept on the scratch copy: nothing below refuses any more)
    if (troops > 0 && troopsOut(from, troops, true, sh) < troops) return no('NoTroops');
    if (sh) {
      if (goods > 0) { R.settleAccrual(food, Math.floor(t)); food.value -= goods * MILLI; }
      PA.gift(sh.pact, { from: from.faction, to, troops, goods, bell: b });
    }
    if (dry) return { ok: true, dry: true };
    if (troops > 0) { troopsOut(from, troops); troopsIn(dest, troops); }
    if (goods > 0) {
      food.value -= goods * MILLI;
      R.settleTiered(dest, Math.floor(t));
      const into = dest.stores[R.RES.Food];
      into.value = Math.min(Math.max(into.cap, into.value), into.value + goods * MILLI);
    }
    return PA.gift(PACT, { from: from.faction, to, troops, goods, bell: b });
  }
  /** An AI partner of a joint attack marches a host on the castle (a new host of its village, as a wave's). */
  function jointMarch(j, b, t) {
    const H = ctx.all().find(X => X.npc && X.faction === j.b), c = castleOf(j.castle);
    if (!H || !c) return;
    const pv = provinces.get(key(H.p, H.q)), roster = pv.entries.filter(e => e.state === ES.ROSTER || e.state === ES.MUSTER_PENDING);
    if (roster.length >= R.PROVINCE_HOST_CAP || roster.filter(e => e.faction === H.faction).length >= R.FACTION_RESIDENT_CAP || !pv.entries.some(e => e.state === ES.FREE) || !H.transit.some(x => !x)) return;
    const id = hostId({ p: H.p, q: H.q, site: H.site, gen: 0, seq: 80 + ++PACT.jointSeq });
    const i = put(pv, { id, faction: H.faction, unit: 0, tile: H.tile, state: ES.ROSTER, troops: 150 * MILLI, staminaValue: R.STAMINA_CAP, staminaBell: b, dealtBps: R.dealtBps(H.faction, false), readyBell: b, fromBell: b });
    pv.rosterEpoch++;
    const r = ctx.scriptMarch(H, id, pv, pv.entries[i], { p: c.p, q: c.q, tile: c.tile }, b, t);
    PACT.log.push({ kind: 'joint', bell: b, a: j.b, b: j.a, joint: j.id, castle: j.castle, march: r.ok ? r.arrive : null, code: r.ok ? null : r.code ?? null });
  }
  /**
   * (seat-carve, from #745) One queued order of a rival seat a ruler was brought into (the local bridge, mcp/tab-mcp.mjs),
   * applied on the turn step (the same moment the personas act). `body` is personaworld's cleaned order (numbers and a
   * closed `do` only). The same judges as the player's own POST below.
   * (room-order-checks) `dry`: the same judges on a COPY of the pact state, with nothing done after them (no march, no
   * gift moved, no reply heard, no relations bits): a person's order checked on the asker's own world before it is queued.
   */
  // (room-queue-sum) `sh`: a dry run's scratch copy, kept across this turn's queued orders (`sh.pact` the pact state copy)
  function actAs(nation, body, b, t, dry = false, sh = null) {
    const op = body.do, to = Number(body.to), num = x => (x === undefined || x === null || x === '' ? NaN : Number(x));
    const st = dry ? (sh ? (sh.pact ??= structuredClone(PACT)) : structuredClone(PACT)) : PACT;
    let r;
    if (op === 'offer') r = PA.offer(st, { from: nation, to, kind: body.kind, bell: b, share: body.share_pct ?? null });
    else if (op === 'joint') r = PA.offer(st, { from: nation, to, kind: 'joint', bell: b, castle: num(body.castle), arrive: num(body.arrive), castles: GOAL.castles.map(c => c.nation) });
    else if (op === 'accept' || op === 'decline') r = PA.answer(st, { id: num(body.offer), by: nation, yes: op === 'accept', bell: b });
    else if (op === 'extend' || op === 'betray') {
      const id = Number.isInteger(num(body.pact)) ? num(body.pact) : PA.pactOf(st, nation, to, b)?.id ?? NaN;
      r = op === 'extend' ? PA.extend(st, { id, by: nation, bell: b }) : PA.betray(st, { id, by: nation, bell: b });
    } else if (op === 'gift') {
      const H = villageOf(nation);
      r = !H || PACT.ended ? no(PACT.ended ? 'Over' : 'BadData') : giftFrom(H, to, Number(body.troops ?? 0), Number(body.goods ?? 0), b, t, dry, sh);
    } else if (op === 'say') {
      const at = body.to === undefined ? null : to;
      r = PACT.ended ? no('Over') : PA.say(st, { from: nation, to: at, phrase: body.phrase, bell: b });
      if (r.ok && !dry) PS.heard(nation, at, body.phrase, b);
    } else r = no('BadData');
    if (dry) return r;
    if (r?.joint) jointMarch(r.joint, b, t);
    peace(b);
    return r;
  }
  /** A person's village orders (liveworld liveAct): the queue's step applies these by `do`, as the pre-check judges them. */
  const VILLAGE = ['build', 'train', 'harvest', 'muster', 'plot'];
  /** The persona AIs (PR 3): `rec` is the world's goal record now (their threats read it). */
  const PS = attachPersonas(ctx, PACT, { jointMarch, actAs });
  // (solo-war-p5, handoff PR 5 "war.frames()") The territory timelapse of the result screen, recorded INSIDE the world: after
  // every resolve (the world's own step at its fixed time — a replay makes the same frames), the land's owners that changed
  // since the last frame, `[p, q, tile, owner]` (255: nobody), and the threat levels first reached this turn (near / check,
  // once a nation × path × level, from the personas' own step). The first frame, at the match's first resolve, holds every
  // owned tile; the last is the result's bell. Diffs only: a 75-turn match is a few hundred entries, not 75 maps.
  const FR = { last: new Map(), frames: [], seen: new Set(), done: false };
  function frame(b) {
    if (GOAL.posted === null || FR.done || b < GOAL.posted) return;
    const set = [], th = [];
    for (const [k, land] of ctx.land) {
      const was = FR.last.get(k), [p, q] = k.split(',').map(Number), now = land.owners.map(o => (o >= 0 && o < NATIONS ? o : 255));
      now.forEach((o, tile) => { if ((was ? was[tile] : 255) !== o) set.push([p, q, tile, o]); });
      FR.last.set(k, now);
    }
    for (const t of PS.threats() ?? []) for (const x of t.paths) for (const lv of ['near', 'check']) {
      if (x.level !== lv && !(lv === 'near' && x.level === 'check')) continue;
      const id = `${t.nation}:${x.path}:${lv}`;
      if (!FR.seen.has(id)) { FR.seen.add(id); th.push([t.nation, x.path, lv]); }
    }
    if (GOAL.result) FR.done = true;
    if (set.length || th.length || FR.done || !FR.frames.length) FR.frames.push({ T: b - GOAL.posted, bell: b, set, ...(th.length ? { th } : {}) });
  }

  return {
    state: PACT,
    /** The player's pact order (POST /gw/f/sample/pact `{op, …}`) → `{ok, code?, why?, pact?, joint?, turn}`. */
    post(body, t) {
      const b = ctx.bellOf(t), op = body?.op, ME = ctx.me();
      if (!ME || GOAL.posted === null) return { ...no('NotStarted'), turn: b };
      sync();
      const me = ME.faction, to = Number(body?.to), num = x => (x === undefined || x === null || x === '' ? NaN : Number(x));
      let r;
      // (Pot PR 2: an alliance offer names its share, `share_pct` 20 / 35 / 50 — a number; missing or any other value: BadShare)
      // (seat-carve, from #745) A rival seat claimed for a ruler someone brought (the local bridge). `hold` stops that seat's
      // persona; `seat` queues one of its orders for the next turn step. Neither names the ruler, and neither is a button.
      // (online-match, from #761) `release` gives a seat back to its built-in ruler (a held seat, or a person who left; no
      // notice is written); `live` / `for` queue a person's own village order / pact order for the next turn step — the same
      // door the built-in rulers and a held seat use, so every browser applies it at the same step.
      if (op === 'hold') r = PS.hold(Number(body?.nation), body?.kind);
      else if (op === 'release') r = PS.release(Number(body?.nation));
      else if (op === 'seat') r = PS.queue(Number(body?.nation), body, b);
      else if (op === 'live' || op === 'for') r = PS.queue(Number(body?.nation), body, b, true);
      else if (op === 'offer') r = PA.offer(PACT, { from: me, to, kind: body?.kind === 'joint' ? 'bad' : body?.kind, bell: b, share: body?.share_pct ?? null });
      else if (op === 'joint') r = PA.offer(PACT, { from: me, to, kind: 'joint', bell: b, castle: num(body?.castle), arrive: num(body?.arrive), castles: GOAL.castles.map(c => c.nation) });
      else if (op === 'accept' || op === 'decline') r = PA.answer(PACT, { id: num(body?.offer), by: me, yes: op === 'accept', bell: b });
      else if (op === 'extend' || op === 'betray') {
        const id = Number.isInteger(num(body?.pact)) ? num(body.pact) : PA.pactOf(PACT, me, to, b)?.id ?? NaN;
        r = op === 'extend' ? PA.extend(PACT, { id, by: me, bell: b }) : PA.betray(PACT, { id, by: me, bell: b });
      } else if (op === 'gift') r = PACT.ended ? no('Over') : giftFrom(ME, to, Number(body?.troops ?? 0), Number(body?.goods ?? 0), b, t);
      else if (op === 'say') {
        const at = body?.to === undefined || body?.to === null ? null : to;
        r = PACT.ended ? no('Over') : PA.say(PACT, { from: me, to: at, phrase: body?.phrase, bell: b });
        if (r.ok) PS.heard(me, at, body.phrase, b);
      } else if (op === 'vote') r = PACT.ended ? no('Over') : PS.vote(me, num(body?.to), b);   // (no `to`, null, '' → BadData, not nation 0)
      else r = no('BadData');
      peace(b);
      return { ...r, turn: b };
    },
    /**
     * (room-order-checks, owner Q-OF-2 a) A person's own order in an online room (`op` live / for), checked READ-ONLY on
     * this browser's copy of the world at time t, as the solo door judges the same click at once: the queue's own checks
     * (who, shape, this turn's ORDER_CAP), then the solo judge — the pact rules on a copy of the pact state, the exile
     * vote's checks, a village order's program checks without its effects (liveworld liveAct `dry`). → the refusal, or null
     * when it passes (it is then queued and judged again at the turn step on every browser: the room's clock decides).
     * A person's march has no solo door here (the solo page's march is a sealed relay order): only the queue's checks.
     */
    // (room-inflight, D-verify-pr776-2) `more`: the asker's own orders still in flight (sent to the room's clock, not yet
    // answered), oldest first. Each is judged after the queue, as if the clock had listed it — OrderCap with the queue,
    // then its budget on the same scratch copy (one the step would refuse spends nothing) — and the order after them all:
    // eight Trains pressed at once with stores for one are judged as eight clicks in a row on a solo page (1 passes, 7 refused).
    check(body, t, more = []) {
      if (GOAL.posted === null) return null;
      const op = body?.op;
      if (op !== 'live' && op !== 'for') return null;
      sync();
      const b = ctx.bellOf(t), n = Number(body?.nation);
      const ahead = [];
      for (const x of Array.isArray(more) ? more : []) {
        if (x?.nation !== n || (x.op !== 'live' && x.op !== 'for')) continue;
        const c = PS.queueCheck(n, x, b, true, ahead.length);
        if (c.ok) ahead.push(c.o);
      }
      const q = PS.queueCheck(n, body, b, true, ahead.length);
      if (!q.ok) return q;
      const o = q.o;
      // (room-queue-sum, owner Q-ROC-1 (a)) this turn's orders of nation n already in the queue are judged first, dry, in
      // the queue's order and as the step applies them (personaworld flush: by `do`), into one scratch copy `sh` of what
      // they share — the stores, the build queue and wall slots, the reserve and roster, the action bucket, the gift's
      // food / troops / wait, the pact state, the tiles —; a queued order the step would refuse spends nothing there.
      // The order is then judged on that copy, as a solo page judges the same click after the earlier ones were paid.
      const sh = {};
      for (const x of PS.queued(n, b)) {
        if (VILLAGE.includes(x.do)) ctx.liveAct(n, x, Math.floor(t), true, sh);
        else if (x.do !== 'vote' && x.do !== 'march') actAs(n, x, b, t, true, sh);
      }
      for (const x of ahead) {
        if (VILLAGE.includes(x.do)) ctx.liveAct(n, x, Math.floor(t), true, sh);
        else if (x.do !== 'vote' && x.do !== 'march') actAs(n, x, b, t, true, sh);
      }
      let r = null;
      if (op === 'live') r = VILLAGE.includes(o.do) ? ctx.liveAct(n, o, Math.floor(t), true, sh) : null;
      else if (o.do === 'vote') r = PACT.ended ? no('Over') : PS.voteCheck(n, o.to, b);
      else if (o.do !== 'march') r = actAs(n, o, b, t, true, sh);
      return r && !r.ok ? r : null;
    },
    /**
     * (room-order-checks, owner Q-OF-1 a) A room's refusal that came back as a bare code (the clock's nack carries no text,
     * matchsync refusalOf): OrderCap gets its cap and its words here, from this world's own constant. Any other answer as it is.
     */
    explain(r) {
      if (!r || r.ok || r.code !== 'OrderCap' || r.why) return r;
      return { ...r, cap: ORDER_CAP, why: { en: PA.WHY.en.OrderCap({ cap: ORDER_CAP }), ja: PA.WHY.ja.OrderCap({ cap: ORDER_CAP }) } };
    },
    /** (room-inflight) Nation n's queued orders the turn step refused (personaworld refusals), read-only. */
    refusals: n => PS.refusals(n),
    /** The order's name in the world's orders ('Pact:' + a known op). */
    orderName: body => (['hold', 'release', 'seat', 'live', 'for'].includes(body?.op)
      ? `Seat:${body.op === 'seat' || body.op === 'live' || body.op === 'for' ? (typeof body.do === 'string' && /^[a-z]{1,12}$/.test(body.do) ? body.do : 'bad') : body.op}`
      : `Pact:${PA.OPS.includes(body?.op) ? body.op : 'bad'}`),
    /**
     * The turn's pacts (the npc step): offers lapse, pacts end (T60: all of them), the joint attacks are judged; then the
     * AI nations as their personas (screens/personaworld.mjs).
     */
    step(b, t) {
      if (GOAL.posted === null) return;
      sync();
      if (PACT.ended) return;
      // (lane 6, problem 12) The battles of turn b − 1 are resolved after this step and before the next one (their reveal window lasts a turn). A pact
      // that runs out now, or ends with the last bell, was still standing in that turn — the page said "1 turn left" — so it holds for them.
      // A betrayal takes the pact out at once, before this, and is not here.
      PACT.alone = ctx.announced?.(b) ?? [];
      const stood = [...PACT.pacts], out = PA.step(PACT, b, { arrived });
      PACT.over = stood.filter(p => !PACT.pacts.includes(p));
      PS.step(b, t, out);
      peace(b);
    },
    /** (the resolve, before the kernel's write-back) The marked nations' resident hosts' troops (or none), and every nation's standing troops (the personas' losses). */
    before(pv, b) {
      if (PACT.posted === null) return null;
      const weak = weakAt(b);
      return { weak, troops: new Map(pv.entries.filter(e => e.state === ES.ROSTER && weak.has(e.faction)).map(e => [String(e.id), e.troops])), all: PS.before(pv) };
    },
    /**
     * (the resolve, after the kernel's write-back) Defence × traitorDefBps / exileDefBps: a marked nation's resident hosts
     * lose (loss × 10 000 / bps) in a battle instead of the kernel's loss — "the attackers deal × 1/0.7 against it". The
     * kernel's dealt_bps cannot carry it: 10 000 ≤ dealt_bps ≤ 11 500 (clash.rs BadMultiplier), and a dealer's multiplier
     * is the same against every foe. A host left under the destroyed line is gone. Then the arrivals at a flag castle
     * are kept for the joint attacks.
     */
    after(pv, b, snap, recs) {
      if (snap && snap.weak.size) for (const e of pv.entries) {
        if (e.state !== ES.ROSTER || e.pendOp !== OP.NONE || !snap.weak.has(e.faction)) continue;
        const was = snap.troops.get(String(e.id));
        if (!Number.isInteger(was) || e.troops >= was) continue;
        const lost = was - e.troops, extra = Math.ceil((lost * 10_000) / snap.weak.get(e.faction)) - lost;
        PACT.hits.push({ bell: b, p: pv.p, q: pv.q, nation: e.faction, host: String(e.id), lost: Math.floor(lost / MILLI), extra: Math.floor(Math.min(extra, e.troops) / MILLI) });
        e.troops = Math.max(0, e.troops - extra);
        if (e.troops < R.DESTROYED_BELOW) R.clearEntry(e);
      }
      if (snap) PS.after(pv, b, snap.all, recs);
      const tiles = castleTiles.get(key(pv.p, pv.q));
      if (tiles) for (const r of recs) if (r && r.present === 1 && tiles.includes(r.tile)) PACT.arrivals.push({ faction: r.faction, p: pv.p, q: pv.q, tile: r.tile, bell: b });
    },
    /**
     * (the territory's arrival control, `castles` = the province's flag-castle tiles) The castle tiles an arrival may still
     * take at bell b: a castle whose standing hosts are all of nations in a pact with its holder stays its holder's — an
     * ally on its partner's castle is a joint defence, not a capture (Q-SW2-9 ★).
     */
    held(pv, state, castles, b) {
      const bits = PA.peaceBits(PACT, b, PACT.over);
      if (!bits) return castles;
      return castles.filter(t => {
        const holder = state.owners[t];
        if (!(holder >= 0 && holder < NATIONS)) return true;
        const there = pv.entries.filter(e => e.state === ES.ROSTER && e.tile === t).map(e => e.faction);
        return !(there.length && there.every(f => f === holder || (bits & (1n << BigInt(holder * 8 + f))) !== 0n));
      });
    },
    /**
     * (Pot PR 2 → demopot.mjs applyShares) The share promises of the alliances still standing WHEN THE RESULT IS APPLIED, both ways ([] before the result, or with none standing). The result of
     * turn T is applied after turn T+1's pact step: the last bell, a betrayal or an alliance's end voids them, in turn T+1 too (owner Q-VPOT2-1 (a) 12-13: kept as built; D-verify-pot-pr2-1).
     */
    shares() {
      sync();
      const at = GOAL.result ? GOAL.result.judgedBell ?? GOAL.result.bell : null;
      return Number.isInteger(at) ? PA.liveShares(PACT, at).map(({ from, to, pct }) => ({ from, to, pct })) : [];
    },
    /** The record (the goal record's `pact`) at bell b. */
    record(b) { sync(); const alone = ctx.announced?.(b) ?? []; return { ...PA.pactRecord(PACT, b, GOAL.player), ...(alone.length ? { alone } : {}), ...PS.record(b), says: PACT.log.filter(x => x.kind === 'say').slice(-12).map(x => ({ ...x })) }; },
    /** (the council) AI nation n's council vote `v` as its persona casts it: never for a nation it stops (abstains instead). */
    vote: (n, v) => PS.councilVote(n, v),
    /** A nation's persona: null until the match is over (PR 5's reveal reads it then). */
    persona: n => PS.persona(n),
    /** (seat-pace) Rival seat n's march pace (`{nextMarchTurn, marchFrom, marchEvery}`), for the bridge's seat view. */
    seatPace: n => { sync(); return PS.pace(n); },
    /** (solo-war-p5, the resolve) Record bell b's frame of the timelapse. */
    frame,
    /** (solo-war-p5) The timelapse `{v, posted, end, frames: [{T, bell, set, th?}]}` — null until the match is over (no fog at the end; none during it). */
    frames: () => (GOAL.result && FR.done ? JSON.parse(JSON.stringify({ v: 1, posted: GOAL.posted, end: GOAL.result.bell, frames: FR.frames })) : null),
    /** (tests, the playtest) the personas' minds and log. */
    personas: () => PS.debug(),
    log: () => PACT.log,
    hits: () => PACT.hits,
  };
}
