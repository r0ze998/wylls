// War-round results (r0ze 2026-12-07 00:17 JST, inbox 2026-12-07-0017-r0ze-round-results-script.md): an invite-only
// "war round" of N turns on devnet World 3, judged OFF CHAIN and READ ONLY from what the chain already records between
// the round's first and last turn. No money, no write, no rule change. The reading is round-results-read.mjs; this file
// is a pure function of what it read (no clock, no network), so two readers of the same chain get the same answer.
//
//   castles   the keeps that count (`rules.castles`; r0ze 2026-12-07 00:53 Q-RR-2 (a): contestable):
//               contestable  every keep that can change hands: legacy keeps without the heartland flag (World 3: 14 —
//                            2/3/3/2/2/2 for nations 0–5) and every wide keep (ring ≥ 129; none opened in World 3 on 2026-12-07)
//               wide-flags   only the devnet World goals judge's flags (wide-flags.mjs: wide keeps; Free Cities cannot be
//                            taken on devnet, P14 (b)) — every nation 0 while no wide land is open
//               all          every keep, heartland keeps too (they are never contested)
//   holder    of a castle at bell b: the `to` of its last capture at or before b, else the `from` of its first capture
//             after b, else its holder now (no capture since the round's start). Captures: CONQUEST/KEEP log records for
//             legacy keeps (every capture), the account's last capture for wide keeps (earlier ones unseen: flagged).
//   score     `rules.score`: `held` = castles a nation holds at the end of turn `end` (the brief's short-round win
//             condition); `gained` = held at the end − held at the start (r0ze Q-RR-2 (a): the DEFAULT).
//   eligible  `rules.eligible`: `with-residents` = only nations with at least one resident (Citizen) who joined by `end`
//             can win (World 3's nations hold castles from the opening whether anyone plays them); `all` = all six
//             (r0ze Q-RR-3 (a): with-residents; 00:55: invitees pick their nation freely, no cap).
//   winner    the eligible nation with the highest score. Several at the top: the TIE STEP — `rules.tieBreak`, a list of
//             step names from TIE_STEPS applied in order. The DEFAULT list (r0ze Q-RR-1 (a)): most captures in the round →
//             earliest to reach the final count and hold it to the end → shared win. An empty list (`--tie-break none`)
//             reports a tie with the tied nations and no winner.
//   resolved  the chain writes a capture only when the castle's province is resolved: a castle province not resolved
//             through the end turn makes the result PROVISIONAL (listed in `read.unresolved`), however quiet it is.
//   provisional  while the result is not FINAL (round in progress, an unresolved castle province, or a log/account
//             problem) NO WINNER IS NAMED (r0ze 2026-12-07 06:19): `result.decided` is false, `result.winners` is empty
//             and the would-be winner(s) are `result.provisionalLeaders` ("Provisional leader" / 「暫定首位」).
import { createHash } from 'node:crypto';

export const ROUND_RESULTS_KIND = 'wylls-round-results';
export const ROUND_RESULTS_VERSION = 1;
export const ROUND_RESULTS_RULESET = 'round-results-v1';
export const NATIONS = 6;
/** The nations' names as the page shows them (EN / JA, permutation-server/web/i18n.mjs CIV_NAMES in faction order 0–5). */
export const NATION_NAMES = Object.freeze({
  en: Object.freeze(['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal']),
  ja: Object.freeze(['アステル', 'ボレアリス', 'シンダー', 'ダンマール', 'エンバー', 'フィヨルダル']),
});

/**
 * The rules r0ze decided (inbox 2026-12-07-0053-r0ze-rr.md, 0055-r0ze-rr-assign.md; all option (a)):
 *   castles   Q-RR-2: 'contestable' (others: 'wide-flags' | 'all')
 *   score     Q-RR-2: 'gained' = castles at the end − at the start (other: 'held')
 *   eligible  Q-RR-3: 'with-residents' (other: 'all'); invitees choose their nation freely
 *   tieBreak  Q-RR-1: ['captures', 'earliest', 'shared'] ([] = report a tie without a winner)
 */
export const ROUND_RULES_DEFAULTS = Object.freeze({ castles: 'contestable', score: 'gained', eligible: 'with-residents', tieBreak: Object.freeze(['captures', 'earliest', 'shared']) });
export const CASTLE_SETS = Object.freeze(['contestable', 'wide-flags', 'all']);
export const SCORES = Object.freeze(['held', 'gained']);
export const ELIGIBLE = Object.freeze(['with-residents', 'all']);

const isNation = n => Number.isInteger(n) && n >= 0 && n < NATIONS;
const castleKey = k => `${k.kind === 'wide' ? 'w' : 'l'}:${k.p},${k.q}`;

/** Whether a keep is a castle of the round under `set`. */
export function isCastle(k, set) {
  if (set === 'all') return true;
  if (set === 'wide-flags') return k.kind === 'wide';
  if (set === 'contestable') return !k.heartland;
  throw new Error(`unknown castle set ${set}`);
}

/** The holder of a castle at the END of bell `b` (captures sorted by bell). */
export function holderAt(keep, captures, b) {
  let h;
  const before = captures.filter(c => c.bell <= b);
  if (before.length) h = before.at(-1).to;
  else if (captures.length) h = captures[0].from;
  else h = keep.holder;
  return isNation(h) ? h : null;
}

/**
 * THE TIE STEP (Q-RR-1 (a): captures → earliest → shared): named steps, each `(tied, ctx) → the nations it keeps` (a subset; the same list =
 * no decision). `rules.tieBreak` lists the steps to apply in order; after them, more than one nation left = a tie.
 * The step 'shared' ends the step list with every remaining nation a winner (a shared win).
 */
export const TIE_STEPS = Object.freeze({
  /** Most castle captures made in the round. */
  captures: (tied, ctx) => { const best = Math.max(...tied.map(n => ctx.nations[n].captures)); return tied.filter(n => ctx.nations[n].captures === best); },
  /** Earliest to reach its final castle count (and keep it to the end); a count never changed in the round = the start. */
  earliest: (tied, ctx) => { const best = Math.min(...tied.map(n => ctx.nations[n].finalCountSince)); return tied.filter(n => ctx.nations[n].finalCountSince === best); },
  /** Shared win: every remaining nation wins. */
  shared: tied => tied,
});

/** Applies `steps` to the tied nations → `{winners, tie, applied: [{step, kept}]}`. */
export function breakTie(tied, ctx, steps = []) {
  let left = tied.slice();
  const applied = [];
  for (const s of steps) {
    const f = TIE_STEPS[s];
    if (!f) throw new Error(`unknown tie step ${s} (known: ${Object.keys(TIE_STEPS).join(', ')})`);
    left = f(left, ctx);
    applied.push({ step: s, kept: left.slice() });
    if (s === 'shared') return { winners: left, tie: false, shared: left.length > 1, applied };
    if (left.length === 1) return { winners: left, tie: false, shared: false, applied };
  }
  return { winners: [], tie: true, shared: false, tied: left, applied };
}

const checkRules = r => {
  if (!CASTLE_SETS.includes(r.castles)) throw new Error(`castles must be one of ${CASTLE_SETS.join(', ')}`);
  if (!SCORES.includes(r.score)) throw new Error(`score must be one of ${SCORES.join(', ')}`);
  if (!ELIGIBLE.includes(r.eligible)) throw new Error(`eligible must be one of ${ELIGIBLE.join(', ')}`);
  for (const s of r.tieBreak) if (!TIE_STEPS[s]) throw new Error(`unknown tie step ${s}`);
};

/**
 * The round's results from one read (`round-results-read.mjs readRound`) → the versioned JSON (docs/frontier/devnet/
 * ROUND-RESULTS.md). Pure.
 */
export function judgeRound(read, rules = ROUND_RULES_DEFAULTS) {
  const r = { ...ROUND_RULES_DEFAULTS, ...rules, tieBreak: [...(rules.tieBreak ?? ROUND_RULES_DEFAULTS.tieBreak)] };
  checkRules(r);
  const { start, end, season } = read;
  if (!(Number.isInteger(start) && Number.isInteger(end) && start >= 0 && end >= start)) throw new Error('need 0 ≤ start ≤ end (turns)');
  const notes = [];
  const castles = [];
  const captures = [];
  for (const k of read.keeps) {
    if (!isCastle(k, r.castles)) continue;
    const h = read.history[k.key] ?? null;
    const all = (h?.captures ?? []).slice().sort((a, b) => a.bell - b.bell);
    // (checks the log against the account: consecutive captures chain from → to, the last one leaves today's holder)
    const problems = [];
    if (h && h.source === 'conquest-log') {
      for (let i = 1; i < all.length; i++) if (all[i].from !== all[i - 1].to) problems.push(`capture at bell ${all[i].bell} is from ${all[i].from}, the one before left ${all[i - 1].to}`);
      // (a capture at bell b writes since = b + 1, permutation-rules keep.rs take)
      if (k.gen > 0 && k.since - 1 >= start && !all.some(c => c.bell === k.since - 1)) problems.push(`the account says it was taken at bell ${k.since - 1} (since ${k.since}, gen ${k.gen}) but no capture record of that bell was found`);
      if (all.length && all.at(-1).to !== k.holder) problems.push(`the last capture record leaves ${all.at(-1).to}, the account says ${k.holder}`);
      if (all.length && all.at(-1).gen !== null && all.at(-1).gen !== k.gen) problems.push(`the last capture record's gen ${all.at(-1).gen} ≠ the account's ${k.gen}`);
      if (!h.complete) problems.push('the transaction history did not reach the round\'s start');
    }
    const atStart = holderAt(k, all, start - 1);
    const atEnd = holderAt(k, all, end);
    const inRound = all.filter(c => c.bell >= start && c.bell <= end);
    const resolvedThrough = k.resolvedNext - 1;
    // (a province not resolved through the end with hosts on it or a contest running may still change for bells ≤ end)
    const pending = resolvedThrough < end;
    const busy = k.nEntries > 0 || k.contender !== null;
    const uncertain = h?.source === 'account' && all.length > 0 && all[0].bell > end; // (a wide keep taken after the end: its holder at the end is the last capture's `from`, earlier captures unseen)
    const c = {
      key: castleKey(k), kind: k.kind, p: k.p, q: k.q, ring: k.ring, heartland: k.heartland,
      holderAtStart: atStart, holderAtEnd: atEnd, holderNow: k.holder, since: k.since, gen: k.gen,
      capturesInRound: inRound.length, resolvedThrough, pending, ...(pending ? { unresolvedTurns: end - resolvedThrough, hostsOrContest: busy } : {}), evidence: h ? h.source : 'account-not-taken-since-start',
      ...(uncertain ? { uncertain: 'wide keep taken after the end: holder at the end read from last_taken_from; earlier captures are not on chain' } : {}),
      ...(h?.source === 'account' ? { onlyLastCaptureVisible: true } : {}),
      ...(problems.length ? { problems } : {}),
    };
    castles.push(c);
    for (const x of inRound) captures.push({ castle: c.key, kind: k.kind, p: k.p, q: k.q, turn: x.bell, from: x.from, to: x.to, captor: x.captor ?? null, donorHost: x.donor, garrison: x.garrison, gen: x.gen, signature: x.signature, slot: x.slot, evidence: h.source });
  }
  captures.sort((a, b) => a.turn - b.turn || (a.castle < b.castle ? -1 : 1));
  // (per nation: castles at the start/end, captures made/suffered, the bell its count last changed to the final value)
  const residents = read.members.filter(m => m.joinBell <= end);
  const nations = Array.from({ length: NATIONS }, (_, n) => ({ nation: n, heldAtStart: 0, heldAtEnd: 0, captures: 0, lost: 0, residents: residents.filter(m => m.nation === n).map(m => m.wallet), castlesAtEnd: [], finalCountSince: start }));
  for (const c of castles) {
    if (isNation(c.holderAtStart)) nations[c.holderAtStart].heldAtStart += 1;
    if (isNation(c.holderAtEnd)) { nations[c.holderAtEnd].heldAtEnd += 1; nations[c.holderAtEnd].castlesAtEnd.push(c.key); }
  }
  for (const x of captures) { if (isNation(x.to)) nations[x.to].captures += 1; if (isNation(x.from)) nations[x.from].lost += 1; }
  // (count timeline: from heldAtStart, captures in bell order; finalCountSince = the bell the count last became its final value)
  for (const n of nations) {
    // (the count may pass through its final value and leave it again: the last time it reached it and stayed)
    let since = start, cur = n.heldAtStart;
    for (const x of captures) {
      const d = (x.to === n.nation ? 1 : 0) - (x.from === n.nation ? 1 : 0);
      if (!d) continue;
      cur += d;
      if (cur === n.heldAtEnd) since = x.turn; else since = null;
    }
    n.finalCountSince = since ?? start;
    n.score = r.score === 'held' ? n.heldAtEnd : n.heldAtEnd - n.heldAtStart;
    n.eligible = r.eligible === 'all' || n.residents.length > 0;
  }
  const eligible = nations.filter(n => n.eligible);
  const top = eligible.length ? Math.max(...eligible.map(n => n.score)) : null;
  const tiedTop = eligible.filter(n => n.score === top).map(n => n.nation);
  let result;
  if (!eligible.length) result = { decided: false, reasonCode: 'no-eligible', reason: 'no eligible nation (no resident joined by the end)', winners: [], tie: false, tied: [] };
  else if (tiedTop.length === 1) result = { decided: true, winners: tiedTop, tie: false, tied: [], tieStep: null };
  else {
    const t = breakTie(tiedTop, { nations }, r.tieBreak);
    result = t.tie
      ? { decided: false, tie: true, tied: t.tied, winners: [], reasonCode: r.tieBreak.length ? 'still-tied' : 'no-tie-step', reason: r.tieBreak.length ? 'still tied after the tie steps' : 'tie: no tie step given (--tie-break none); no winner is named', tieStep: { steps: r.tieBreak, applied: t.applied } }
      : { decided: true, tie: false, tied: tiedTop, winners: t.winners, shared: t.shared, tieStep: { steps: r.tieBreak, applied: t.applied } };
  }
  const pending = castles.filter(c => c.pending).map(c => c.key);
  const problems = castles.filter(c => c.problems).map(c => ({ castle: c.key, problems: c.problems }));
  const over = read.bell !== null && read.bell > end;
  const status = !over ? 'in-progress' : pending.length || problems.length ? 'provisional' : 'final';
  // (not final: no winner is named; the leader(s) are provisional — r0ze 06:19)
  if (status !== 'final') result = result.decided
    ? { ...result, decided: false, provisional: true, provisionalLeaders: result.winners, winners: [], reasonCode: status, reason: status === 'in-progress' ? 'the round is not over' : 'provisional: an unresolved castle province or a log/account problem' }
    : { ...result, provisional: true };
  if (!over) notes.push(`the chain is at turn ${read.bell}: the round (to turn ${end}) is not over; holders are those of now`);
  if (pending.length) notes.push(`UNRESOLVED: ${pending.length} of ${castles.length} castle province(s) not resolved through turn ${end} (furthest behind: resolved through turn ${Math.min(...castles.filter(c => c.pending).map(c => c.resolvedThrough))}); a capture is written on chain only when its province is resolved, so captures may be missing: re-run after the keeper resolves them`);
  if (castles.some(c => c.onlyLastCaptureVisible)) notes.push('wide keeps: only each keep\'s last capture is on chain (the wide resolve logs digests only); earlier captures in the round are not listed');
  if (!castles.length) notes.push(`no castle under the '${r.castles}' set exists in this world`);
  const players = read.members.map(m => ({ wallet: m.wallet, nation: m.nation, joinTurn: m.joinBell, joinedByEnd: m.joinBell <= end,
    captures: captures.filter(x => x.captor?.wallet === m.wallet).length, nationCastlesAtEnd: nations[m.nation]?.heldAtEnd ?? 0 }));
  const unattributed = captures.filter(x => !x.captor).length;
  if (unattributed) notes.push(`${unattributed} capture(s) without a resolvable capturing wallet (donor host released, re-settled, or a wide keep whose captor record is gone)`);
  const out = {
    schema: ROUND_RESULTS_KIND, v: ROUND_RESULTS_VERSION, ruleset: ROUND_RESULTS_RULESET,
    effects: { money: 'none', chain: 'none (read only)' },
    world: { programId: season.programId, seasonId: season.seasonId, seasonAddress: season.seasonAddress, genesisTs: season.genesisTs, bellSecs: season.bellSecs },
    round: { startTurn: start, endTurn: end, turns: end - start + 1, startsAt: isoOf(season, start), endsAt: isoOf(season, end + 1) },
    read: { chainTurn: read.bell, status, unresolved: castles.filter(c => c.pending).map(c => ({ castle: c.key, resolvedThrough: c.resolvedThrough, hostsOrContest: c.hostsOrContest })), source: read.reads?.source ?? null, rpcCalls: read.reads?.calls ?? null },
    rules: { castles: r.castles, score: r.score, eligible: r.eligible, tieBreak: r.tieBreak, decided: 'r0ze 2026-12-07 00:53/00:55 (Q-RR-1..4 (a))' },
    result,
    nations: nations.map(n => ({ nation: n.nation, eligible: n.eligible, score: n.score, castlesHeldAtEnd: n.heldAtEnd, castlesHeldAtStart: n.heldAtStart, capturesInRound: n.captures, castlesLostInRound: n.lost, finalCountSinceTurn: n.finalCountSince, residents: n.residents, castlesAtEnd: n.castlesAtEnd })),
    players,
    captures,
    castles,
    notes: [...notes, ...(read.warnings ?? [])],
  };
  out.digest = createHash('sha256').update(JSON.stringify({ ...out, read: { chainTurn: out.read.chainTurn, status, unresolved: out.read.unresolved } })).digest('hex');
  return out;
}

/** The ISO time a turn starts (genesis + turn × bell length; the chain's Clock may run a few minutes off wall time). */
export const isoOf = (season, turn) => new Date((season.genesisTs + turn * season.bellSecs) * 1000).toISOString();
/** The same, as JST text. */
const jstOf = iso => { const d = new Date(Date.parse(iso) + 9 * 3600_000); return `${d.toISOString().slice(0, 16).replace('T', ' ')} JST`; };
const short = w => `${w.slice(0, 4)}…${w.slice(-4)}`;

const REASON_JA = Object.freeze({ 'no-eligible': '勝てる国がありません（終了までに住民が入った国がない）', 'still-tied': '同点の決め方をすべて使っても同点です', 'no-tie-step': '同点です（同点の決め方を指定していないため勝者は決めていません）', 'in-progress': 'ラウンドはまだ終わっていません', provisional: '暫定の結果です' });
const TIE_EN = Object.freeze({ captures: 'most captures in the round', earliest: 'earliest to reach its final count and hold it', shared: 'shared win' });
const TIE_JA = Object.freeze({ captures: 'ラウンド中の占領数', earliest: '最終の城の数に早く到達して保った国', shared: '同率優勝' });
const sign = (v, res) => (res.rules.score === 'gained' && v > 0 ? `+${v}` : String(v));
const scoreEn = n => `${n.castlesHeldAtEnd} castles at the end, ${n.castlesHeldAtEnd - n.castlesHeldAtStart >= 0 ? '+' : ''}${n.castlesHeldAtEnd - n.castlesHeldAtStart} in the round, ${n.capturesInRound} capture(s)`;
const scoreJa = n => `終了時の城 ${n.castlesHeldAtEnd}、ラウンド中 ${n.castlesHeldAtEnd - n.castlesHeldAtStart >= 0 ? '+' : ''}${n.castlesHeldAtEnd - n.castlesHeldAtStart}、占領 ${n.capturesInRound} 件`;

/** A short human-readable recap (lang 'en' | 'ja') of a judged round, for a recap post. */
export function summaryOf(res, lang = 'en') {
  const N = NATION_NAMES[lang] ?? NATION_NAMES.en;
  const nm = n => (isNation(n) ? N[n] : lang === 'ja' ? '中立' : 'neutral');
  const R = res.result;
  const lines = [];
  const ranked = res.nations.filter(n => n.eligible).sort((a, b) => b.score - a.score || a.nation - b.nation);
  const status = { en: { final: 'FINAL', provisional: 'PROVISIONAL', 'in-progress': 'IN PROGRESS' }, ja: { final: '確定', provisional: '暫定', 'in-progress': '進行中' } }[lang === 'ja' ? 'ja' : 'en'][res.read.status];
  if (lang === 'ja') {
    lines.push(`【戦争ラウンド結果】ターン ${res.round.startTurn}–${res.round.endTurn}（${res.round.turns}ターン、${jstOf(res.round.startsAt)} 〜 ${jstOf(res.round.endsAt)}）[${status}]`);
    const L = R.provisionalLeaders ?? [];
    if (R.decided) lines.push(R.shared ? `勝者（同率優勝）: ${R.winners.map(nm).join('・')}` : `勝者: ${nm(R.winners[0])}（${scoreJa(res.nations[R.winners[0]])}）`);
    else if (L.length) lines.push(L.length > 1 ? `暫定首位（同率）: ${L.map(nm).join('・')}（${res.read.status === 'in-progress' ? '進行中' : '暫定'}。まだ勝者ではありません）` : `暫定首位: ${nm(L[0])}（${scoreJa(res.nations[L[0]])}。${res.read.status === 'in-progress' ? '進行中' : '暫定'}のため、まだ勝者ではありません）`);
    else if (R.tie) lines.push(`引き分け: ${R.tied.map(nm).join('・')}（同点。勝者は決めていません）`);
    else lines.push(`勝者なし: ${REASON_JA[R.reasonCode] ?? R.reason}`);
    if (R.tieStep?.applied?.length && R.tied.length > 1) lines.push(`同点（${R.tied.map(nm).join('・')}）の決め方: ${R.tieStep.applied.map(a => TIE_JA[a.step]).join(' → ')}`);
    lines.push(`順位（${res.rules.score === 'gained' ? '城の増減＝終了時 − 開始時' : '終了時に保持している城の数'}）: ${ranked.map(n => `${nm(n.nation)} ${sign(n.score, res)}（${n.castlesHeldAtStart}→${n.castlesHeldAtEnd}）`).join(' / ') || 'なし'}`);
    lines.push(res.captures.length ? `占領 ${res.captures.length} 件:` : '期間中の占領: なし');
    for (const c of res.captures.slice(0, 20)) lines.push(`  ターン ${c.turn}: ${nm(c.to)}${c.captor ? `（${short(c.captor.wallet)}）` : ''}が${nm(c.from)}から城 (${c.p},${c.q}) を占領`);
    if (res.captures.length > 20) lines.push(`  …ほか ${res.captures.length - 20} 件`);
  } else {
    lines.push(`War round results — turns ${res.round.startTurn}–${res.round.endTurn} (${res.round.turns} turns, ${jstOf(res.round.startsAt)} to ${jstOf(res.round.endsAt)}) [${status}]`);
    const L = R.provisionalLeaders ?? [];
    if (R.decided) lines.push(R.shared ? `Winners (shared): ${R.winners.map(nm).join(', ')}` : `Winner: ${nm(R.winners[0])} (${scoreEn(res.nations[R.winners[0]])})`);
    else if (L.length) lines.push(L.length > 1 ? `Provisional leaders (shared): ${L.map(nm).join(', ')} (${res.read.status === 'in-progress' ? 'in progress' : 'provisional'} — not a winner yet)` : `Provisional leader: ${nm(L[0])} (${scoreEn(res.nations[L[0]])}; ${res.read.status === 'in-progress' ? 'in progress' : 'provisional'} — not a winner yet)`);
    else if (R.tie) lines.push(`Tie: ${R.tied.map(nm).join(', ')} (same score; no winner is named)`);
    else lines.push(`No winner: ${R.reason}`);
    if (R.tieStep?.applied?.length && R.tied.length > 1) lines.push(`Tie between ${R.tied.map(nm).join(', ')} decided by: ${R.tieStep.applied.map(a => TIE_EN[a.step]).join(' → ')}`);
    lines.push(`Standings (${res.rules.score === 'gained' ? 'castles gained = end − start' : 'castles held at the end'}): ${ranked.map(n => `${nm(n.nation)} ${sign(n.score, res)} (${n.castlesHeldAtStart}→${n.castlesHeldAtEnd})`).join(' / ') || 'none'}`);
    lines.push(res.captures.length ? `${res.captures.length} capture(s):` : 'No captures in the round.');
    for (const c of res.captures.slice(0, 20)) lines.push(`  turn ${c.turn}: ${nm(c.to)}${c.captor ? ` (${short(c.captor.wallet)})` : ''} took castle (${c.p},${c.q}) from ${nm(c.from)}`);
    if (res.captures.length > 20) lines.push(`  …and ${res.captures.length - 20} more`);
  }
  const u = res.read.unresolved ?? [];
  if (u.length) lines.push(lang === 'ja' ? `注意（未解決）: 城のある地方 ${u.length} か所がターン ${res.round.endTurn} まで解決されていません（最も遅れている地方はターン ${Math.min(...u.map(x => x.resolvedThrough))} まで）。占領は解決されて初めてチェーンに記録されるため、この結果は暫定です。キーパーの解決後に再実行してください。` : `Note (UNRESOLVED): ${u.length} castle province(s) are not resolved through turn ${res.round.endTurn} (furthest behind: through turn ${Math.min(...u.map(x => x.resolvedThrough))}). Captures are recorded on chain only when a province is resolved, so this result is provisional — re-run after the keeper resolves them.`);
  if (res.read.status === 'in-progress') lines.push(lang === 'ja' ? '注意: ラウンドはまだ終わっていません' : 'Note: the round is not over yet');
  else if (res.read.status === 'provisional' && !u.length) lines.push(lang === 'ja' ? '注意: チェーンの記録とアカウントが一致しない城があるため暫定です（castles[].problems）' : 'Note: provisional — a castle\'s log and account disagree (castles[].problems)');
  return lines.join('\n');
}
