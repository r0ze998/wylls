// The walletless demo world's side of the PATH MAP CHANGES (path-map-changes, owner r0ze 2026-12-08 07:02; the rules:
// demomapchanges.mjs). Kept out of liveworld.mjs: the demo build bundles this file alone as frontier/demo-mapchanges.js,
// and boot.mjs imports it beside the kernel on every page but ?mapchanges=0 (pmc-enable: ON by default); Node callers
// (tests, the headless playtests) import it directly. liveworld.mjs calls `attachMapChanges(env)` — `createLive({
// mapChanges: {attach: attachMapChanges, rules?}})` — with what the world lends it (`env`: its path states, its villages,
// its tile and road lookups) and calls back the hooks below. Off (no `attach`), nothing here runs.
import * as MCH from './demomapchanges.mjs';
import { hexDistance, tileHex } from '../../permutation-server/web/frontier/fgeo.mjs';

/**
 * → `{rules, log, roadCosts(caravan), delivered(caravans, b), done(nations, b), judge(b, t), record(t), findParties(b, t, EXP)}`.
 * `env`: `{rules?, GOAL, SCI, ECO, EXP, DIP, plots, MILLI, RES, LIBRARY, plotDoneAt, NATIONS, all(), me(), homeOf(n)?, aiNation(n)?, bellOf(t),
 * settleHolding(H, t), econHosts(), tileOf(q, r), diploRoad(a, b), warsOf(b), favours(n, path), exploreSend(H, troops, b, t, kind)}`.
 */
export function attachMapChanges(env) {
  const { GOAL, SCI, ECO, EXP, DIP, MILLI, RES } = env;
  const MC = MCH.createMapChanges({ ...MCH.DEMO_MAP_CHANGES, ...(env.rules ?? {}) });
  /** The village a nation's map income goes to: a person's own (in a room: every person's, whoever is looking — room-guest-drop), else the nation's first AI village. */
  const villageOf = n => env.homeOf?.(n) ?? (n === GOAL.player ? env.me() : env.all().filter(H => H.npc && H.faction === n && H.faction !== GOAL.player).sort((a, c) => a.p - c.p || a.q - c.q || a.site - c.site)[0]) ?? null;
  const add = (H, res, milli) => { const s = H.stores[res]; if (milli > 0) s.value = Math.min(Math.max(s.value, s.cap), s.value + milli); };
  /** The techs a nation knows at bell b (science path), else 0. */
  const known = (n, b) => (!SCI ? 0 : SCI.nations[n].learnedAt.filter(x => x !== null && x <= b).length);
  /** Every village's learning quarter now (its standing plots at time t). */
  function quarters(t) {
    if (!env.plots) return [];
    const b = env.bellOf(t), out = [];
    for (const H of env.all()) {
      if (!(H === env.me() || H.npc || env.homeOf?.(H.faction) === H) || !H.plots?.length) continue;
      const list = H.plots.map(x => ({ item: x.item, hex: tileHex(x.p, x.q, x.tile), standing: env.plotDoneAt(x, Math.floor(t)) > 0 }));
      const qx = MCH.quarterOf(MC.rules, list, { library: env.LIBRARY, known: known(H.faction, b) });
      if (qx.libraries.length) out.push({ nation: H.faction, village: H, ...qx });
    }
    return out;
  }
  /** The free passable tiles within the finds' ring of the marker. */
  function findCandidates(m) {
    const out = [], hi = MC.rules.findRing[1];
    for (let dq = -hi; dq <= hi; dq++) for (let dr = -hi; dr <= hi; dr++) {
      const h = { q: m.q + dq, r: m.r + dr };
      if (hexDistance(h.q, h.r, m.q, m.r) > hi) continue;
      const at = env.tileOf(h.q, h.r);
      if (at && at.passable && at.free) out.push({ p: at.p, q: at.q, tile: at.tile, hex: h });
    }
    return out;
  }
  return {
    rules: MC.rules, log: MC.log,
    /** A caravan just sent walks the highways faster: its step costs and arrival from the road as it is now. */
    roadCosts(c) {
      if (!c || !ECO) return;
      c.cum = MCH.stepCosts(MC, c.path);
      c.arrive = c.depart + MCH.turnsOnCosts(c.cum, c.speed ?? ECO.rules.speed);   // (econ-levers: a caravan's own speed first)
      const rec = ECO.log.findLast(x => x.kind === 'send' && x.caravan === c.id);
      if (rec) rec.arrive = c.arrive;
    },
    /** Caravans that arrived count passages on their road (highways). */
    delivered(list, b) { for (const c of list ?? []) MCH.countPassage(MC, c.path, b, c.nation); },
    /** Great works finished: wonder tiles on their sites. */
    done(nations, b) { for (const n of nations ?? []) MCH.addWonder(MC, n, ECO.sites.find(s => s.nation === n), b); },
    /** After the bell's resolve: finds appear / are taken, trade posts rise / fall, and every village earns its map income. */
    judge(b, t) {
      if (EXP?.marker && !MC.finds.length) {
        const first = EXP.log.find(x => x.kind === 'planted');
        if (first) MCH.revealFinds(MC, MCH.placeFinds(MC.rules, findCandidates(EXP.marker.hex), EXP.marker.hex), b, first.nation);
      }
      if (MC.finds.length) {
        const hosts = env.econHosts();
        // (the marker's holder counts as standing on every find within `holderReach` of the marker: it surveys them)
        const m = EXP.marker.hex, onMarker = hosts.filter(h => h.hex.q === m.q && h.hex.r === m.r);
        const r = MCH.judgeFinds(MC, b, hex => [...hosts.filter(h => h.hex.q === hex.q && h.hex.r === hex.r), ...(hexDistance(hex.q, hex.r, m.q, m.r) <= MC.rules.holderReach ? onMarker : [])]);
        for (const { find, nation } of r.excavated) {
          const H = villageOf(nation);
          if (!H) continue;
          env.settleHolding(H, Math.floor(t));
          // (lane6, playtest problem 7: the goods came without a word) `got`: what the village really received — a full store
          //  takes no more than its room —, whole units; the page's notice (record, below)
          const got = {};
          for (const [k, res] of [['wood', RES.Wood], ['stone', RES.Stone], ['gold', RES.Gold], ['science', RES.Science]]) {
            const was = H.stores[res].value;
            add(H, res, (MC.rules.ruinCache[k] ?? 0) * MILLI);
            got[k] = Math.round((H.stores[res].value - was) / MILLI);
          }
          find.got = got;
        }
      }
      if (DIP) {
        for (const tr of DIP.truces) {
          if (tr.posted) continue;
          tr.posted = true;
          const road = env.diploRoad(tr.a, tr.b);
          if (!road || road.length < 3) continue;
          const mid = road[Math.floor(road.length / 2)], at = env.tileOf(mid.q, mid.r);
          if (at) MCH.addPost(MC, tr.a, tr.b, { p: at.p, q: at.q, tile: at.tile, hex: { q: mid.q, r: mid.r } }, b, tr.by);
        }
        MCH.razePosts(MC, env.warsOf(b), b);
        // (Q-PMC-8 (b), off by default: the mediator of a standing post's truce earns favour while the peace pays)
        if (MC.rules.postFavour > 0) for (const x of MC.posts) if (x.state === 'up' && Number.isInteger(x.by) && x.by >= 0 && x.by < env.NATIONS && b > x.bell && (b - x.bell) % MC.rules.postFavourEvery === 0) {
          DIP.favour[x.by] += MC.rules.postFavour; DIP.earned[x.by] += MC.rules.postFavour;
          MC.log.push({ bell: b, kind: 'post-favour', post: x.id, by: x.by, favour: MC.rules.postFavour });
        }
      }
      const science = Array(MCH.NATIONS).fill(0);
      for (const x of quarters(t)) if (x.village === villageOf(x.nation)) science[x.nation] += x.science;
      MCH.incomeOf(MC, science).forEach((inc, n) => {
        if (!inc.gold && !inc.science) return;
        const H = villageOf(n);
        if (!H) return;
        env.settleHolding(H, Math.floor(t));
        add(H, RES.Gold, inc.gold); add(H, RES.Science, inc.science);
        MC.paid ??= Array.from({ length: MCH.NATIONS }, () => ({ gold: 0, science: 0 }));
        MC.paid[n].gold += inc.gold; MC.paid[n].science += inc.science;
      });
    },
    /** The goal record's `mapChanges` (the map overlay draws it). */
    record(t) {
      const rec = MCH.recordOf(MC, { quarters: quarters(t) });
      for (const x of rec.quarters) delete x.village;
      // (what a ruin gave is its finder's own business: how full another nation's stores are is not public)
      for (const f of rec.finds) if (f.got && (f.by !== GOAL.player || villageOf(f.by) !== env.me())) delete f.got;
      rec.paid = (MC.paid ?? []).map(x => ({ gold: Math.floor(x.gold / MILLI), science: Math.floor(x.science / MILLI) }));
      return rec;
    },
    /**
     * The npc step (exploreStep): once the finds are out, an AI nation that favours exploration sends a party of
     * `aiFindTroops` to the nearest find it has not got — a ruin not yet excavated, a vein it does not own —, one party at
     * a time, again every `aiEvery` turns while it has none on its way. A party is an expedition with a `dest`.
     */
    findParties(b, t, X) {
      if (!MC.finds.length || !X) return;
      // (verify-pr782: an AI nation is the world's `aiNation` — in a room every person's nation is not one, whoever is
      //  looking; GOAL.player is only the page's own "you", so a person's nation sent parties on every other browser)
      const ai = n => (env.aiNation ? env.aiNation(n) : n !== GOAL.player);
      for (const H of env.all().filter(Y => Y.npc && ai(Y.faction) && env.favours(Y.faction, 'exploration')).sort((a, c) => a.faction - c.faction)) {
        if ([...X.hosts.values()].some(x => x.H.faction === H.faction && x.dest)) continue;
        const last = X.sent.get(`find:${H.faction}`);
        if (last !== undefined && b - last < X.rules.aiEvery) continue;
        const home = tileHex(H.p, H.q, H.tile);
        const f = MC.finds.filter(y => (y.kind === 'ruin' ? y.taken === null : y.owner !== H.faction)).sort((a, c) => hexDistance(a.hex.q, a.hex.r, home.q, home.r) - hexDistance(c.hex.q, c.hex.r, home.q, home.r) || a.id - c.id)[0];
        if (!f) continue;
        X.sent.set(`find:${H.faction}`, b);
        const id = env.exploreSend(H, MC.rules.aiFindTroops, b, t, 'find');
        if (id) X.hosts.get(id).dest = { p: f.p, q: f.q, tile: f.tile, hex: f.hex };
      }
    },
  };
}
