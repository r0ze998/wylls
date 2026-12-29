// The guide on the map (UI plan G1, G2; Civ VII's advisors): the onboarding
// step points at its target — the nearest barbarian camp for the first
// march (with a ready host and the destination filled in, one press from
// "seal and depart"), the holding for the build and the scouts, free land
// for settling — and the viewer chooses how loud the guide is:
//   all    the guide card, its map highlight, every to-do item
//   warn   no card, no highlight; the to-do pill only for warnings
//   off    no card, no highlight, no pill (the rail's list stays)
import { L } from '../../lang.mjs';
import { activeHolding } from '../fstate.mjs';
import { onboardingState, factsOf, demoCastles, demoEnded, standsGuard } from '../onboarding.mjs';
import { holdingModel } from '../screens/holding.mjs';
import { maxTrain } from './rulebook.mjs';
import { hostRows } from '../screens/host.mjs';
import { SCOUT, SETTLER } from '../fland.mjs';
import { territoryEnabled } from '../territory.mjs';
import { ringOf } from '../fgeo.mjs';
import { conquestOn, waitOf, roughAt, choosableWait } from './keephand.mjs';
import { campChoice, campFights, ownProvinceOf } from './firstbattle.mjs';
import { viewTile } from '../map/fog.mjs';
import { campsOn } from '../democamps.mjs';
import { conquestObjective, campReach } from '../screens/conquestguide.mjs';

export const GUIDE_LEVELS = Object.freeze(['all', 'warn', 'off']);
export const GUIDE_TEXT = { all: () => L`すべて`, warn: () => L`警告だけ`, off: () => L`オフ` };
/** The to-do kinds that are warnings (shown at "warn"). */
export const WARN_KINDS = Object.freeze(new Set(['incoming', 'dormant', 'full', 'settle']));

export const guideLevel = FS => (GUIDE_LEVELS.includes(FS.ui?.guide) ? FS.ui.guide : 'all');

const dist = (a, b) => { const dq = a.q - b.q, dp = a.p - b.p; return (Math.abs(dp) + Math.abs(dq) + Math.abs(dp + dq)) / 2; };

/**
 * The current step's target: `{step, kind, p, q, tile?, host?}` or null —
 * `march` the nearest loaded camp and the first ready host (not a scout or settler),
 * `build` / `scout` the active holding.
 */
export function guideTarget(FS) {
  if (guideLevel(FS) !== 'all' || FS.mode !== 'play') return null;
  let st;
  try { st = onboardingState(factsOf(FS), FS.ui?.dismissed ?? [], FS.clock ?? null); } catch { return null; }
  if (st.dismissed) return null;
  const step = st.current, h = activeHolding(FS);
  // joining is choosing a nation (owner decision V2): the guide never points at land to choose
  if (!h) return null;
  // a conquest season (program version 3; S1 is 4): the drawer teaches the seven conquest steps, so the map points
  // where that step is done — the village for build, train and muster — and nowhere for the march and the hold, whose
  // keep the drawer names. It followed the instant-home steps of M1 instead, and on S1 the map said "the barbarian
  // camp" and "scout from here" while the drawer said "train" (workstream 07, claim 5)
  if (conquestOn(FS) && !territoryEnabled(FS)) {
    let o = null;
    try { o = conquestObjective(FS); } catch { return null; }
    // (the step's own press says where: while the first host forms, the muster step points at training or building)
    const pop = o?.go?.act === 'cg-go' ? o.go.data?.pop : null;
    // (pt-first-battle, Q-PT-2 "march first": the camp step points at the camp its ready host beats, as the M1 march did)
    if (o?.id === 'camp' && o.go?.act === 'ob-go') {
      const c = campTarget(FS);
      if (c) return { step: 'camp', kind: 'march', p: c.p, q: c.q, tile: c.tile, host: c.host };
    }
    const kind = ['build', 'train', 'muster', 'camp'].includes(o?.id) && ['build', 'train', 'muster'].includes(pop) ? pop : null;
    return kind ? { step: kind, kind, p: h.p, q: h.q, tile: h.tile } : null;
  }
  if (territoryEnabled(FS)) {
    const building = (h.queue ?? []).some(q => q && q.kind === 1 && Number(q.doneAt) > (FS.chain?.now?.() ?? 0));
    const kind = step === 'build' && building ? 'train' : step;
    if (kind === 'train' || kind === 'muster') return { step, kind, p: h.p, q: h.q, tile: h.tile };
    // (Q-LP36-2 (a): the castle step with only tired hosts and stores for a new one: the village, with its amount)
    if (step === 'castle') { const x = castleNewHost(FS, h); if (x) return { step, kind: x.kind, p: h.p, q: h.q, tile: h.tile, n: x.n }; }
    if (step === 'march' || step === 'claim' || step === 'castle') return null;
  }
  if (step === 'build') return { step, kind: 'build', p: h.p, q: h.q, tile: h.tile };
  if (step === 'scout') return { step, kind: 'scout', p: h.p, q: h.q, tile: h.tile };
  if (step === 'march') {
    let best = null;
    for (const env of FS.provinces?.values() ?? []) {
      const pr = env.province, c = pr?.camp;
      // (fix-firstcamp: a camp in a province of 12 villages sits every battle out — never the guide's target)
      if (c?.state !== 1 || !campFights(pr)) continue;
      const d = dist(pr, h) * 100 + ringOf(pr.p, pr.q);
      if (!best || d < best.d) best = { d, p: pr.p, q: pr.q, tile: c.tile };
    }
    const host = hostRows(FS).find(r => r.state === 1 && !r.inTransit && !r.pending && r.unit !== SCOUT && r.unit !== SETTLER) ?? null;
    return best ? { step, kind: 'march', p: best.p, q: best.q, tile: best.tile, host: host ? String(host.id) : null } : null;
  }
  return null;
}

/** How soon a host must be able to march for the castle step to wait for it (turns), and the new host's least troops. */
export const CASTLE_SOON_TURNS = 5;
export const CASTLE_NEW_HOST = 200;
/**
 * (owner r0ze 2026-11-30 Q-LP36-2 (a); loop-play36: after the camp win the only host was tired for ~9 minutes while the
 * stores could train 500–800, and the castle step said 「軍勢の準備を確かめる」) In the walletless demo's goal world, when every
 * combat host of the viewer waits to march (resting or short of stamina) more than CASTLE_SOON_TURNS turns and the village
 * can make a host of at least CASTLE_NEW_HOST troops: `{kind: 'muster', n}` when its reserve already holds them (trained:
 * the host is formed next), else `{kind: 'train', n}` with what the stores pay for; null otherwise (and when the game has a
 * result). Guidance only: Train and Form check and refuse as before.
 */
export function castleNewHost(FS, h = activeHolding(FS)) {
  if (!h || !demoCastles(FS) || demoEnded(FS)) return null;
  const bell = FS.nowBell ?? 0;
  const rows = hostRows(FS).filter(r => r.unit !== SCOUT && r.unit !== SETTLER && !standsGuard(FS, r));
  if (!rows.length) return null;
  for (const r of rows) {
    const w = waitOf(FS, r);
    if (!w || (w.why !== 'resting' && w.why !== 'stamina') || !(Number(w.turn) > bell + CASTLE_SOON_TURNS)) return null;
  }
  const reserve = Number(h.reserve?.[0] ?? 0);
  if (reserve >= CASTLE_NEW_HOST) return { kind: 'muster', n: Math.floor(reserve / 100) * 100 };
  let m = null;
  try { m = holdingModel(FS); } catch { m = null; }
  if (!m || m.blocks?.Train?.length) return null;
  let n = 0;
  try { n = maxTrain(0, m.have ?? [], FS.season?.programVersion, m.techs ?? 0); } catch { n = 0; }
  return n >= CASTLE_NEW_HOST ? { kind: 'train', n } : null;
}

/** (pt-first-battle) The camp the conquest guide's camp step names, with the ready host: `{p, q, tile, host}` or null. */
export function campTarget(FS) {
  const host = hostRows(FS).find(r => r.unit !== SCOUT && r.unit !== SETTLER && choosableWait(waitOf(FS, r), r)) ?? null;
  if (!host) return null;
  // (fix-camp-reach: the same reachable camp the guide step names — campReach, the march card's route question; fix-loop25:
  //  with the same one fog exception, a camp in a province of the viewer's own village — hud/firstbattle.mjs ownProvinceOf)
  const c = campChoice(FS, host, { seen: (p, q, t) => viewTile(p, q, t, 2), own: ownProvinceOf(FS), rough: (p, q, t) => roughAt(FS, p, q, t), reach: camp => campReach(FS, host, camp) });
  return c?.winnable ? { p: c.camp.p, q: c.camp.q, tile: c.camp.tile, host: String(host.id) } : null;
}

/** The troops the guide's train and form cards start at (outside a world with bandit camps). */
export const GUIDE_TROOPS = 200;
/**
 * (demo-design-batch, owner r0ze 2026-11-29 15:03 Q-LP33-3 "defaults win") The troops the guide's train and form cards
 * start at: in a world with bandit camps (democamps.mjs campsOn: the walletless demo) the troops that beat the nearest
 * camp the guide would point the village's first host at even at the worst roll — campChoice's own `need`, with the
 * guide's fog and its care for rough terrain —, rounded up to a hundred and never under GUIDE_TROOPS; else GUIDE_TROOPS.
 * loop-play33 game 1: the defaults 200 / 200 met a 300 camp and retreated. The cards still cap it at what the stores
 * pay for and what the reserve holds.
 */
export function guideTroops(FS, h = activeHolding(FS)) {
  if (!h || !campsOn(FS) || !Number.isInteger(h.p) || !Number.isInteger(h.q)) return GUIDE_TROOPS;
  // (as every call: the march card's route question too — a camp no march from the village reaches is not the one)
  let c = null;
  const host = { unit: 0, troops: 100, p: h.p, q: h.q, tile: h.tile };
  try { c = campChoice(FS, host, { seen: (p, q, t) => viewTile(p, q, t, 2), own: ownProvinceOf(FS), rough: (p, q, t) => roughAt(FS, p, q, t), reach: camp => campReach(FS, host, camp) }); } catch { c = null; }
  return Number.isInteger(c?.need) && c.need > 0 ? Math.max(GUIDE_TROOPS, Math.ceil(c.need / 100) * 100) : GUIDE_TROOPS;
}

/** The guide card's button for a target. */
export function goText(t) {
  return { train: L`訓練する兵を選ぶ`, muster: L`軍勢を編成する`, march: t.host ? L`この野営地へ進軍を準備する` : L`野営地を地図で見る`, build: L`建設をひらく`, scout: L`村と軍勢を見る` }[t.kind] ?? '';
}

/** The map's label at the target. */
export const guideLabel = t => ({ train: L`ガイド：ここで兵を訓練`, muster: L`ガイド：ここで軍勢を編成`, march: L`ガイド：蛮族の野営地`, build: L`ガイド：あなたの村`, scout: L`ガイド：ここから探索` }[t.kind] ?? L`ガイド`);
