// (lp44-display, owner r0ze 2026-12-01 21:54 「Q-LP44は全部おすすめで」, inbox 2026-12-01-2154-r0ze-lp44-answers.md) The
// walletless demo's outlook to the next step, display only — no rule, cost or rate changes:
//
//   Q-LP44-1 (a)  the "While you wait" panel says what limits the next 200 troops and when they are paid for ("Next 200
//                 Spearmen: Food 81/120 · Ore 45/40 ✓ — about turn 95"), the building that makes it sooner, and what the
//                 piled-up wood, stone and gold can pay for. Precedents (reports/research-midgame.md §1): Unciv's
//                 Next-turn button that names the pending decision (NextTurnAction.kt) and Sid Meier's "informed" decision.
//   Q-LP44-2 (c)  the science line: the village's science grows by itself and nothing is lost by waiting (one press gives
//                 what the village holds, goalhud.mjs scienceRows; paths-balance-2 §D: one press a tech wins at t85 with 3
//                 presses vs t90 with 29). Precedent (research-midgame §2): Nielsen #7 / Fischer — remove the false chore.
//   Q-LP44-3 (a)  the goal warnings read `answerOf` (what the player can answer with now) — demo/src/goalhud.mjs.
//
// Built only from the viewer's own village and hosts (screens/holding.mjs holdingModel, screens/host.mjs hostRows) and the
// demo's goal digest the goal card publishes (FS.demoOutlook). Nothing here sends, fetches or reads another player.
import { L, fmtNum, lang } from '../../lang.mjs';
import { RESOURCES, BUILDINGS, unitCount } from '../fi18n.mjs';
import { UNIT_ORDER, SCOUT, SETTLER, BUILD_ITEMS } from '../fland.mjs';
import { BELL_SECS, bellAt, turnTermsOn, rateShown } from '../clock.mjs';
import { RESOURCE_ORDER } from '../resources.mjs';
import { activeHolding } from '../fstate.mjs';
import { trainCost } from './rulebook.mjs';
import { waitOf } from './keephand.mjs';
import { holdingModel } from '../screens/holding.mjs';
import { hostRows } from '../screens/host.mjs';
import { demoEnded } from '../onboarding.mjs';
import { plotNoTile, plotsOn } from './plots.mjs';

/** The next host the outlook counts toward (the castle step's new host: hud/guide.mjs CASTLE_NEW_HOST). */
export const NEXT_TROOPS = 200;
/** A store of food, wood, stone or gold at least this big, and not needed by the next troops, is "idle". */
export const IDLE_MIN = 300;
// (recs-lp45-46, owner Q-LP45-2 (a): food counts too — a science player's food piled up to ~800 while the line counted wood,
//  stone and gold only and named a Farm first; reports/research-midgame-2.md §3, Unciv's top bar keeps off what the player
//  cannot use now)
const IDLE_RES = [0, 1, 2, 5];
/** The Farm (build item 0): never named as a use while food itself is idle (its output would pile up too). */
const FARM = 0;
/** The building that raises a short resource (Food → Farm, Ore → Mine), by resource index. */
const LEVER = new Map([[0, 0], [3, 3]]);
/** The buildings named as uses of idle stores: Farm, Mine, Library (build items). */
const USE_ITEMS = [0, 3, 5];

const secsTo = (have, perHour, need) => (have >= need ? 0 : perHour > 0 ? Math.ceil(((need - have) * 3600) / perHour) : null);

/**
 * When the stores pay for `n` troops of `unit`: `{unit, n, parts: [{r, have, need, secs}], secs, lever}` — `secs` null when
 * a short store does not grow; `lever` `{item, resource, perHour, secs}` when building one more of the binding resource's
 * building (affordable now, a free slot) gets there sooner, else null. `m`: holdingModel's `{have, stores, offers}`. Pure.
 */
export function troopOutlook(m, { unit = 0, n = NEXT_TROOPS, programVersion = 1 } = {}) {
  const cost = trainCost(unit, n, programVersion, m?.techs ?? 0);
  if (!m || !cost) return null;
  const rate = r => Number(m.stores?.[r]?.perHour ?? 0);
  const parts = cost.map((need, r) => ({ r, have: Number(m.have?.[r] ?? 0), need })).filter(x => x.need > 0).map(x => ({ ...x, secs: secsTo(x.have, rate(x.r), x.need) }));
  const secs = parts.some(x => x.secs === null) ? null : Math.max(0, ...parts.map(x => x.secs));
  let lever = null;
  const bind = parts.filter(x => x.secs !== 0).sort((a, b) => (b.secs ?? Infinity) - (a.secs ?? Infinity))[0];
  const item = bind ? LEVER.get(bind.r) : undefined;
  const o = item !== undefined ? (m.offers ?? []).find(x => x.item === item) : null;
  if (o && !(o.blocks ?? []).length && o.perHour > 0) {
    const done = Number(o.doneIn ?? o.secs ?? 0);
    const after = parts.map(x => {
      const have = x.have - Number(o.cost?.[x.r] ?? 0), r0 = rate(x.r), r1 = r0 + (x.r === bind.r ? o.perHour : 0);
      if (have >= x.need) return 0;
      const atDone = have + (r0 * done) / 3600;
      if (r0 > 0 && atDone >= x.need) return Math.ceil(((x.need - have) * 3600) / r0);
      return r1 > 0 ? done + Math.ceil(((x.need - atDone) * 3600) / r1) : null;
    });
    const ls = after.some(x => x === null) ? null : Math.max(0, ...after);
    if (ls !== null && (secs === null || ls < secs)) lever = { item, resource: RESOURCE_ORDER[bind.r], perHour: o.perHour, secs: ls };
  }
  return { unit, n, parts, secs, lever };
}

/** The idle stores: `[{r, value}]` — food, wood, stone, gold of at least IDLE_MIN that the next troops (`out`) do not need. Pure. */
export function idleStores(m, out = null) {
  const need = new Set((out?.parts ?? []).filter(x => x.secs !== 0).map(x => x.r));
  return IDLE_RES.filter(r => !need.has(r) && Number(m?.have?.[r] ?? 0) >= IDLE_MIN).map(r => ({ r, value: Number(m.have[r]) }));
}

/**
 * What idle stores can pay for now: building items (Farm, Mine, Library) the stores afford — no Farm while food is one of
 * the `idle` stores (Q-LP45-2 (a)) —, `caravan` (the goal digest), and `train` `{unit, n}` while food is idle and the next
 * troops (`out`, troopOutlook) can be trained now: what food buys in the demo, a guard against a rival's castle win. Pure.
 */
export function idleUses(m, digest = null, { idle = [], out = null, noTile = () => false } = {}) {
  const food = idle.some(s => s.r === 0);
  // (fix-lp66b, owner Q-LP66-1 (a): `noTile(item)` — buildings on tiles, no free tile for it: not offered)
  const items = USE_ITEMS.filter(i => !(food && i === FARM)).filter(i => !noTile(i)).filter(i => { const o = (m?.offers ?? []).find(x => x.item === i); return o && !(o.short ?? []).length && !(o.blocks ?? []).includes('AboveCap'); });
  const train = food && out && out.secs === 0 ? { unit: out.unit, n: out.n } : null;
  return { items, caravan: !!digest?.economy?.caravan, train };
}

/**
 * The science outlook from the goal digest: `{village, perTurn, next: {id, name, left, secs}}` or null (no science path, not started). Pure.
 * (`next.warn`, `next.give`: the goal card's own words when the next tech announces the win — what ends, what comes, and the button that says so. `hold`: the
 * War, where science wins only by an announcement and a hold after it; `by` the last turn on which announcing can still win, null once that is over.)
 */
export function scienceOutlook(digest) {
  const s = digest?.science;
  if (!s || !s.started || !s.next) return null;
  const perHour = Number(s.perHour ?? 0), village = Number(s.village ?? 0), left = Number(s.next.left ?? 0);
  return { village, perHour, perTurn: (perHour * BELL_SECS) / 3600, ...(s.hold > 0 ? { hold: s.hold, by: s.by ?? null } : {}), next: { id: Number.isInteger(s.next.id) ? s.next.id : null, name: s.next.name ?? null, left, secs: secsTo(village, perHour, left), ...(s.next.warn ? { warn: String(s.next.warn), give: s.next.give ?? null } : {}) } };
}

const combat = r => r && r.unit !== SCOUT && r.unit !== SETTLER;

/**
 * What the viewer can answer a rival's race with now (Q-LP44-3 (a)), from its own records: `{hosts, ready, restTurn,
 * settling, reserve, troops: {n, turn, now} | null, known: true}` — or null while the page has not read the village's own
 * province yet (then nothing is claimed about hosts). `hosts` counts its combat hosts and its marches.
 * `settling` (fix-loop45, loop-play45 nit-1): no host is ready and at least one is in the province's record of the turn
 * before (keephand.mjs waitOf 'settling': the turn has just changed and the province has not caught up), so neither
 * `ready` nor `restTurn` is known yet — the race warnings are built at that very moment and wait for it (goalhud.mjs
 * settleTails). Display only.
 */
export function answerOf(FS) {
  const h = activeHolding(FS);
  if (!h || !FS?.provinces?.get?.(`${h.p},${h.q}`)) return null;
  let rows = [];
  try { rows = hostRows(FS).filter(combat); } catch { return null; }
  const bell = Number(FS.nowBell ?? 0);
  let ready = false, restTurn = null, behind = false;
  for (const r of rows) {
    const w = waitOf(FS, r);
    if (!w) { ready = true; continue; }
    if (w.why === 'settling') { behind = true; continue; }
    if (Number.isInteger(w.turn) && w.turn > bell) restTurn = restTurn === null ? w.turn : Math.min(restTurn, w.turn);
  }
  const reserve = [0, 1, 2, 3, 4, 5].reduce((a, u) => a + Number(h.reserve?.[u] ?? 0), 0);
  let troops = null;
  try {
    const m = holdingModel(FS), o = troopOutlook(m, { programVersion: Number(FS.season?.programVersion ?? 1) });
    if (o) troops = { n: o.n, now: o.secs === 0, turn: o.secs === null ? null : turnAt(FS, o.secs) };
  } catch { troops = null; }
  return { hosts: rows.length + (FS.marches ?? []).length, ready, restTurn, settling: behind && !ready, reserve, troops };
}

/** The turn that runs `secs` from now on the world's clock (FS.clock), else the turn count from FS.nowBell. */
export function turnAt(FS, secs) {
  const now = FS?.chain?.now?.() ?? null, g = Number(FS?.clock?.genesisTs);
  if (Number.isFinite(now) && Number.isFinite(g) && now >= g) return bellAt(g, now + secs);
  return Number(FS?.nowBell ?? 0) + Math.ceil(secs / BELL_SECS);
}

/**
 * The panel's outlook items (the demo only, no finished game): `[{kind: 'troops' | 'idle' | 'science', ...}]`. `rows`:
 * the viewer's combat host rows (a ready host: no troop line — the panel's own "can march now" stands).
 */
export function demoOutlook(FS, { ready = false } = {}) {
  if (!FS?.sample?.demo || demoEnded(FS)) return [];
  let m = null;
  try { m = holdingModel(FS); } catch { m = null; }
  if (!m) return [];
  const out = [], digest = FS.demoOutlook ?? null;
  const sci = scienceOutlook(digest);
  const sciItem = sci ? { kind: 'science', ...sci, turn: sci.next.secs === null ? null : turnAt(FS, sci.next.secs) } : null;
  let rows = [];
  try { rows = hostRows(FS).filter(combat); } catch { rows = []; }
  // (fix-loop45, loop-play45 nit-2: the line of the path the player is on comes first — its next host for a player with
  //  hosts, the science for a player with none; the science line led for everyone, and on a phone the castle player's
  //  own next host was below the fold of the raised sheet)
  if (sciItem && !rows.length) out.push(sciItem);
  const unit = rows[0]?.unit ?? 0;
  // (fix-lp66b, owner Q-LP66-1 (a): a building with no free tile is not offered — "Another Farm …" / "Build: Library")
  const noTile = i => plotNoTile(FS, i);
  const t0 = troopOutlook(m, { unit, programVersion: Number(FS.season?.programVersion ?? 1) });
  const t = t0?.lever && noTile(t0.lever.item) ? { ...t0, lever: null } : t0;
  const plots = plotsOn(FS) ? { plots: true } : {};
  if (t && !ready) out.push({ kind: 'troops', ...t, ...plots, turn: t.secs === null ? null : turnAt(FS, t.secs), leverTurn: t.lever ? turnAt(FS, t.lever.secs) : null });
  if (sciItem && rows.length) out.push(sciItem);
  const idle = idleStores(m, t);
  if (idle.length) { const u = idleUses(m, digest, { idle, out: t, noTile }); if (u.items.length || u.caravan || u.train) out.push({ kind: 'idle', idle, ...u, ...plots }); }
  return out;
}

/**
 * (recs-lp45-46, owner Q-LP45-1 (a)) What an outlook item's line can do at once: `[{act, data, label, dg?}]` — the
 * building that makes the next troops sooner ("Another Farm …" → Build: Farm), one press per use of idle stores (a
 * building, the troops food buys, the caravan), and Contribute while the next tech is within reach now. `act` is a page
 * action (app.mjs: `build` / `train` — the same orders as the village's own cards); `dg` an action of the demo's goal
 * card (demo/src/goalhud.mjs: `sci` Contribute, `eco` the caravan). Pure; labels in the current language. Precedents:
 * Unciv's NextTurnAction (the button names the pending decision) — reports/research-midgame.md §1.
 */
export function outlookActs(x) {
  if (!x) return [];
  // (buildings on tiles, bld-impl-1 — owner Q-BLD-11 (a): these "Build: Farm" presses are quick buttons: in a world with
  //  plots they build on the best tile at once, `best` — app.mjs; elsewhere `best` changes nothing)
  // (bld-impl-3, owner Q-BLD3-4 (a), r0ze 2026-12-06 09:15: in a world with plots — `x.plots`, demoOutlook — the quick
  //  press names what it does, "Build: Mine (best tile)": the card's own "Build: Mine" opens the tile choice instead)
  //  `short`: the same in fewer words for the phone's guide row, whose one line cut 「鉱山を建てる（いちばん良…」)
  const build = (item, name) => (x.plots ? { act: 'build', data: { item, best: 1 }, label: L`${name}を建てる（いちばん良いマスに）`, short: L`${name}を最良マスに建設` }
    : { act: 'build', data: { item, best: 1 }, label: L`${name}を建てる` });
  if (x.kind === 'troops') return x.lever && x.leverTurn !== null ? [build(x.lever.item, BUILDINGS[x.lever.resource])] : [];
  if (x.kind === 'idle') {
    return [...x.items.map(i => build(i, BUILDINGS[BUILD_ITEMS[i].resource])),
      ...(x.train ? [{ act: 'train', data: { unit: x.train.unit, n: x.train.n }, label: L`${unitCount(UNIT_ORDER[x.train.unit], x.train.n)} を訓練する` }] : []),
      ...(x.caravan ? [{ dg: 'eco', data: {}, label: L`隊商を送る` }] : [])];
  }
  if (x.kind === 'science' && x.next?.secs === 0 && Number.isInteger(x.next.id)) {
    const n = Math.min(Math.floor(x.village), x.next.left);
    return n > 0 ? [{ dg: 'sci', data: { tech: x.next.id, amount: n }, label: x.next.give && n >= x.next.left ? x.next.give : L`${fmtNum(n)} を差し出す` }] : [];
  }
  return [];
}

/**
 * (Q-LP45-1 (a), on a phone) The guide row's "next thing" while the guide only says "Open the build list" — the step the
 * middle game sat on (loop-play45: 「ガイド 5/6 · 建設をひらく」 for the whole middle game) —: the panel's first outlook item
 * that can act, as the row's one press, the guide's kicker kept. Otherwise `next` itself. `next`: hud/hud.mjs nextThing.
 * The build list is the conquest guide's `cg-go` {pop: 'build'}, or the map guide's `ob-go` whose target is the village's
 * build (`buildTarget`: hud/guide.mjs guideTarget(FS).kind === 'build' — its press says goText 「建設をひらく」). Pure.
 */
export function outlookNext(next, outlook = [], { buildTarget = false } = {}) {
  const buildList = next?.act === 'cg-go' ? next.data?.pop === 'build' : next?.act === 'ob-go' && buildTarget;
  if (!next || next.kind !== 'guide' || !buildList) return next;
  const x = (outlook ?? []).find(o => outlookActs(o).some(a => a.act));
  if (!x) return next;
  const a = outlookActs(x).find(y => y.act), line = String(lineOf(x));   // (one line, and read aloud: no joiners)
  return { ...next, title: line, short: a.short ?? a.label, label: a.short ?? a.label, text: L`${next.kicker}：${line}（${a.label}）`, hint: line, act: a.act, data: a.data, outlook: x.kind };
}

const one = x => fmtNum(Math.round(x * 10) / 10, { maximumFractionDigits: 1 });
const usesWords = x => [...x.items.map(i => BUILDINGS[BUILD_ITEMS[i].resource]), ...(x.train ? [L`ライバルの城の勝ちに備える ${unitCount(UNIT_ORDER[x.train.unit], x.train.n)}`] : []), ...(x.caravan ? [L`大建造物への隊商`] : [])].join(lang() === 'ja' ? '\u30fb' : ', ');

/**
 * (p3-outlook-phone-readability) A name and its figure stay on one line where the words wrap — 「金 155/20 ✓」, "turn 118",
 * "200 Spearmen" —, and a dot between two stores ends a line, never starts one: no-break spaces, and word joiners inside a
 * Japanese name (else the line would break in it: 「鉱 / 石 45/40」). The same words. Pure. (\u30fc is the long-vowel mark, which
 * Unicode counts to no one script. No look-behind in either rule: an iPhone before iOS 16.4 cannot read a module that has one.)
 */
const together = s => String(s).replace(/(\p{L}) (?=[+\d])|(\d) (?=\p{Lu})| (?=[✓·])/gu, (_, a = '', b = '') => `${a}${b}\u00a0`)
  .replace(/(?:\p{sc=Han}+\p{sc=Hira}*|[\p{sc=Kana}\u30fc]+|\p{sc=Hira}+)(?=\u00a0[+\d])/gu, w => [...w].join('\u2060'));

/** One outlook item in one line (plain text, the current language). */
export const outlookLine = x => together(lineOf(x));
function lineOf(x) {
  if (x.kind === 'troops') {
    const who = unitCount(UNIT_ORDER[x.unit], x.n);
    const parts = x.parts.map(p => `${RESOURCES[RESOURCE_ORDER[p.r]]} ${fmtNum(p.have)}/${fmtNum(p.need)}${p.secs === 0 ? ' ✓' : ''}`).join(' · ');
    const when = x.secs === 0 ? L`いま訓練できます` : x.turn === null ? L`今の産出では貯まりません` : L`ターン ${fmtNum(x.turn)} ごろにそろいます`;
    // (war-per-turn-rates, owner Q-LPT-8 (a): per turn in the War — clock.mjs rateShown)
    const lever = !(x.lever && x.leverTurn !== null) ? '' : turnTermsOn() ? L`${BUILDINGS[x.lever.resource]}をもう1つ建てると、ターン ${fmtNum(x.leverTurn)} ごろに早まります（${RESOURCES[x.lever.resource]} +${fmtNum(rateShown(x.lever.perHour))}/ターン）。`
      : L`${BUILDINGS[x.lever.resource]}をもう1つ建てると、ターン ${fmtNum(x.leverTurn)} ごろに早まります（${RESOURCES[x.lever.resource]} +${fmtNum(x.lever.perHour)}/時）。`;
    return `${L`次の ${who}：${parts} — ${when}。`}${lever ? `${lang() === 'ja' ? '' : ' '}${lever}` : ''}`;
  }
  if (x.kind === 'idle') {
    const what = x.idle.map(s => `${RESOURCES[RESOURCE_ORDER[s.r]]} ${fmtNum(s.value)}`).join(' · ');
    return L`使われずに貯まっています：${what}。使い道：${usesWords(x)}。`;
  }
  if (x.kind === 'science') {
    const n = x.next;
    const when = n.secs === 0 ? L`いま覚えられます（「差し出す」を1回）` : x.turn === null ? L`今の産出では届きません` : L`ターン ${fmtNum(x.turn)} ごろに届きます`;
    // ("waiting loses nothing" is the owner's Q-LP44-2 (c), of a game without an end: in the War an announcement comes too late one day, so it says until when)
    const line = x.hold > 0 ? L`科学：村に ${fmtNum(x.village)}（1ターン +${one(x.perTurn)}）。次の技術（${n.name ?? ''}、あと ${fmtNum(n.left)}）は${when}。科学はひとりでに増えます。`
      : L`科学：村に ${fmtNum(x.village)}（1ターン +${one(x.perTurn)}）。次の技術（${n.name ?? ''}、あと ${fmtNum(n.left)}）は${when}。科学はひとりでに増え、待っても損はしません。`;
    return [line, x.hold > 0 && x.by !== null ? L`科学で勝つには、ターン ${fmtNum(x.by)} までに発表します。` : '', n.warn ?? ''].filter(Boolean).join(lang() === 'ja' ? '' : ' ');
  }
  return '';
}
