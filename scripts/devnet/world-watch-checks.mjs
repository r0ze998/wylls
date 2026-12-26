// world-watch-checks: what world-watch.mjs decides, as pure functions (no file, no network, no clock of their own).
//
// Every check is `{level: 'OK'|'WARN'|'FAIL', key, detail, ja, en?}`: `detail` is the English line of the log on this machine, `ja` one
// plain Japanese sentence for the person who gets the message (alert.mjs), `en` the same in English where `detail` holds what must not
// leave this machine: how much is in a wallet. Limits come from the world file (worlds/world-<n>.json);
// DEFAULT_LIMITS says where each number comes from.

export const DEFAULT_LIMITS = Object.freeze({
  // A turn is 600 s. In a season of layout v2 (worlds 3 and 4) EVERY province is settled EVERY turn (keeper play.rs
  // `turn_scoring`), so "behind" is a fact, not a guess. World 4's public archive of 2026-12-20: in the 11 healthy hours the
  // furthest province was 1-3 turns behind, the slowest of the 16 regions had its public seed 2-4 turns after a turn began,
  // and two settlements were never more than 10.5 minutes apart. A keeper with `rest = true` leaves resting provinces behind
  // on purpose: raise `behind` there. `catchUp`: times the clock's own pace. A late world that goes so much faster makes up what it has
  // lost in no more time than it took to lose it. (The keeper of the repair made 54 turns an hour in a stand-in world, the clock makes 6.)
  turns: { posted: { warn: 5, fail: 7 }, behind: { warn: 6, fail: 12 }, stallMin: { warn: 15, fail: 25 }, catchUp: 2 },
  // Days a wallet lasts at the rate it really shrinks (measured once there are 6 hours of readings, else `solPerDay`).
  days: { warn: 7, fail: 2 },
  // The AI residents: over five days two landed orders were at most 90 minutes apart (median 10).
  quietMin: { warn: 120, fail: 240 },
  // Refused RPC calls an hour. A warning only: refusals are a cause, a late turn is the damage.
  refusalsPerHour: { warn: 120 },
  certDays: { warn: 14, fail: 3 },
  judgeMin: { warn: 15, fail: 30 },
  disk: { warnGiB: 15, failGiB: 5 },
  backupHours: { warn: 3, fail: 12 },
  // the residents' supervisor writes its file every few seconds
  supervisorStaleMin: 10,
  // a changed process id stays a warning this long
  restartMin: 30,
  // times a day that systemd had to start a dead service again: fewer than its own limit counts (5 in 10 minutes), more than chance
  diesADay: { warn: 3 },
  // … and times an hour that anything was started again. The keeper on a server, and its job on a Mac, never give up: this is the word that a person is needed
  diesAnHour: { fail: 4 },
  // this machine's clock against the outside's. Everything here is measured with ours
  clockMin: { warn: 1, fail: 5 },
});

export const RANK = Object.freeze({ OK: 0, WARN: 1, FAIL: 2 });
export const worst = (levels) => levels.reduce((a, b) => (RANK[b] > RANK[a] ? b : a), 'OK');
/** At or above `fail` → FAIL, at or above `warn` → WARN. A limit that is missing is never reached. */
export const atLeast = (v, l) => (v >= (l.fail ?? Infinity) ? 'FAIL' : v >= (l.warn ?? Infinity) ? 'WARN' : 'OK');
/** Below `fail` → FAIL, below `warn` → WARN. */
export const below = (v, l) => (v < (l.fail ?? -Infinity) ? 'FAIL' : v < (l.warn ?? -Infinity) ? 'WARN' : 'OK');
const check = (level, key, detail, ja, en = null) => ({ level, key, detail, ja, ...(en === null ? {} : { en }) });
const DAY = 86400;
const round = (x, d = 1) => (Math.round(x * 10 ** d) / 10 ** d).toFixed(d);

/** Unix seconds → `2026-12-21 02:38:00 JST` (the stamp health.mjs writes; status-view.mjs reads it back). */
export const jst = (s) => new Date((s + 9 * 3600) * 1000).toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' JST');

/**
 * Is this machine's clock right? `own` = our time when an answer of the RPC came in, `outside` = the time written in that answer (its HTTP
 * Date; null: none was written). An hour ahead, and every world looks an hour late; an hour behind, and a stop is told an hour late.
 */
export function clockCheck({ own, outside, limits = DEFAULT_LIMITS.clockMin }) {
  if (!Number.isFinite(outside)) return null;
  const off = (own - outside) / 60, lv = atLeast(Math.abs(off), limits), min = round(Math.abs(off), 0);
  if (lv === 'OK') return check(lv, 'clock', `this machine's clock is right (${round(Math.abs(off * 60), 0)} s from the outside's)`, 'このマシンの時計は合っています');
  return check(lv, 'clock', `this machine's clock is ${min} min ${off > 0 ? 'ahead' : 'behind'}: every "late" and "ago" here is counted with it, so the other lines may be wrong`, `このマシンの時計が${min}分${off > 0 ? '進んでいます' : '遅れています'}。ほかの知らせの「遅れ」は、時計のせいかもしれません`);
}

// ---------------------------------------------------------------------------------------------------- turns

/**
 * Do turns really advance? `season` = the herald's /h/season; `nexts` = {"p,q": the turn this province settles next} (`bell`
 * of /h/province/{p},{q}/latest); `posted` = for every region the newest turn whose public seed is out (null: none among the
 * `lookedBack` newest turns; leave it out when it was not read); `prev` = the record the last run returned. The clock is OURS
 * (`now`), never the herald's: a herald that lost its RPC would stop its own clock and call the world up to date.
 * → `{checks, rec, catching}`; rec = {advancedAt, next, settled, samples: [[t, settled, the lowest of `next`]]}; `catching`: it is late and
 * makes it up (a world that is being repaired: docs/frontier/devnet/WORLD4-DEPLOY-RUNBOOK.md §10).
 */
export function turnsCheck({ season, nexts, posted, lookedBack = 0, prev = null, now, limits = DEFAULT_LIMITS.turns }) {
  const genesis = Number(season?.genesisTs), secs = Number(season?.bellSecs);
  if (!(genesis > 0 && secs > 0)) return { checks: [check('WARN', 'turns.advance', 'the herald does not say when the world began: turns not checked', '世界の開始時刻が読めず、ターンを確認できません')], rec: prev };
  const name = String(season.statusName ?? '?');
  if (name !== 'Running') return { checks: [check('OK', 'turns.advance', `the world is ${name}: no turn is due`, `世界は「${name}」のため、ターンは進みません`)], rec: null };
  const clock = Math.floor((now - genesis) / secs);
  if (clock < 0) return { checks: [check('OK', 'turns.advance', `the world begins at ${jst(genesis)}`, 'まだ始まっていない世界です')], rec: null };
  const keys = Object.keys(nexts ?? {});
  if (!keys.length && clock < limits.posted.warn) return { checks: [check('OK', 'turns.advance', `turn ${clock}: too young to have a settled turn`, '始まったばかりの世界です')], rec: prev };
  if (!keys.length) return { checks: [check('FAIL', 'turns.read', 'no province could be read: whether turns advance is unknown', '土地の状態を1つも読めず、ターンが進んでいるか分かりません')], rec: prev };

  // Settled since the last run: only provinces seen both times count. New land, or a province a run could not read, is not
  // progress (it must never reset the stall clock).
  const before = prev?.next ?? {};
  const moved = keys.reduce((n, k) => n + (k in before ? Math.max(0, nexts[k] - before[k]) : 0), 0);
  const settled = (prev?.settled ?? 0) + moved;
  const goesOn = moved > 0 && now - prev.advancedAt >= limits.stallMin.fail * 60; // after a stop
  const advancedAt = !Number.isFinite(prev?.advancedAt) || moved > 0 ? now : prev.advancedAt;
  const stalled = (now - advancedAt) / 60;
  const sorted = keys.map((k) => nexts[k]).sort((a, b) => a - b);
  const count = keys.length;
  const furthest = Math.max(0, clock - sorted[0]);
  const median = Math.max(0, clock - sorted[count >> 1]);
  const next = { ...before, ...nexts }, low = Math.min(...Object.values(next));
  // The pace: over the last 75 minutes. (After a stop: since the look before it went on, or the hour of standing still would count.)
  const seen = (prev?.samples ?? []).filter((x) => now - x[0] <= 75 * 60 && x[0] < now);
  const samples = [...(goesOn ? seen.slice(-1) : seen), [now, settled, low]];
  const hours = (now - samples[0][0]) / 3600;
  const rate = hours >= 0.75 ? `; settled ${Math.round((settled - samples[0][1]) / hours)} an hour, the clock asks ${Math.round((count * 3600) / secs)}` : '';

  // Nothing may be due (a young world whose first turn is still open): a stall counts only while somebody is behind.
  const stall = furthest >= 3 ? atLeast(stalled, limits.stallMin) : 'OK';

  // A world that is being repaired is late for hours, and everybody knows it: that is not told again and again as long as it catches up. The
  // province furthest behind decides, so that a region whose wallet is dry cannot hide behind the others.
  const from = samples.find((x) => Number.isFinite(x[2])), over = (now - from[0]) / 3600, asks = 3600 / secs, late = clock - low;
  const pace = over >= 0.75 ? (low - from[2]) / over : 0;
  const catching = stall !== 'FAIL' && furthest >= limits.behind.warn && pace > asks && pace >= limits.catchUp * asks;
  const toGo = Math.round(late / (pace - asks)), lv = atLeast(furthest, limits.behind);
  // Somebody has started the keeper again: is it enough? `tooSoon` = nobody can say yet (alert.mjs then waits for the word). After that it is said.
  // (`moved`: nobody looked for more than an hour, and there is no older look to compare with)
  const goesUp = lv === 'FAIL' && stall !== 'FAIL' && (moved > 0 || settled > samples[0][1]), tooSoon = goesUp && over < 0.75;
  const [slowEn, slowJa] = !goesUp || tooSoon ? ['', ''] : pace > asks ? [`; turns go up, but the lag gets smaller only slowly (at this pace it takes about ${toGo < 48 ? `${toGo} h` : `${Math.round(toGo / 24)} days`})`, `。ターンは進んでいますが、遅れは少しずつしか縮んでいません（この速さでは、追いつくまで約${toGo < 48 ? `${toGo}時間` : `${Math.round(toGo / 24)}日`}）`]
    : ['; turns go up, but the lag does not get smaller', '。ターンは進んでいますが、遅れは縮んでいません'];
  const checks = [
    check(stall, 'turns.advance', stall === 'OK' ? `turn ${clock}, ${count} provinces; the last settled turn is ${round(stalled, 0)} min old or less${rate}` : `NO turn settled for ${round(stalled, 0)} min (turn ${clock} on the clock, provinces at ${sorted[0]}..${sorted[count - 1]})`,
      stall === 'OK' ? 'ターンは進んでいます' : `ターンが進んでいません。最後に進んでから${round(stalled, 0)}分たちました`),
    catching ? check('WARN', 'turns.catchup', `catching up: the furthest province is ${late} turns behind and settles ${round(pace, 0)} an hour (the clock asks ${round(asks, 0)}): ${toGo < 1 ? 'done within the hour' : `about ${toGo} h to go`}; half of them are ${median} or more behind${rate}`,
      `追いついている途中です。一番遅れている土地は残り${late}ターンで、1時間に約${round(pace, 0)}ターンずつ進んでいます。この速さなら、${toGo < 1 ? '1時間以内に終わります' : `あと約${toGo}時間です`}`)
      : { ...check(lv, 'turns.behind', `furthest province ${furthest} turns behind, half of them ${median} or more (WARN from ${limits.behind.warn}, FAIL from ${limits.behind.fail})${rate}${slowEn}`,
        `一番遅れている土地は${furthest}ターン遅れ、半分の土地は${median}ターン以上の遅れです${slowJa}`), ...(tooSoon ? { tooSoon } : {}) },
  ];
  if (posted?.length) {
    // The slowest region decides: each region is posted by one of the keeper's wallets, so one dry wallet stops only its own.
    // `null` = nothing among the turns looked at: at least that late (a young world has few turns to look at).
    const lag = posted.map((x) => (x === null ? Math.min(clock + 1, lookedBack) : clock - x));
    const worstLag = Math.max(...lag), best = Math.min(...lag);
    const late = lag.filter((x) => x >= limits.posted.warn).length;
    const none = posted.every((x) => x === null), lv = atLeast(worstLag, limits.posted);
    checks.push(check(catching && lv === 'FAIL' ? 'WARN' : lv, 'turns.posted', `${none ? `no region has a seed among the last ${lookedBack} turns` : `slowest region ${worstLag} turns late, fastest ${best}; ${late} of ${lag.length} regions are ${limits.posted.warn}+ late`} (WARN from ${limits.posted.warn}, FAIL from ${limits.posted.fail})`,
      none ? 'どの地域でも、ターンを進める準備（公開乱数）が出ていません。ターンを進める係（キーパー）が止まっている疑いがあります' : `ターンを進める準備（公開乱数）が、一番遅い地域で${worstLag}ターン遅れています（${lag.length}地域のうち${late}地域が${limits.posted.warn}ターン以上の遅れ）`));
  }
  return { checks, rec: { advancedAt, next, settled, samples }, catching };
}

/** The herald's own word on the turns: `/h/status` `settling`, from the chain alone (null before the genesis and in a herald
 *  that does not have it yet). It can only make the picture worse: the turns are counted here too. `known` = this look found them late
 *  itself: "behind" is no news then. */
export function settlingCheck(status, known = false) {
  const s = status?.settling;
  if (!s || typeof s !== 'object') return null;
  const lv = { ok: 'OK', behind: known ? 'OK' : 'WARN', stopped: 'FAIL' }[s.state] ?? 'WARN';
  const word = { ok: '進んでいる', behind: '遅れている', stopped: '止まっている' }[s.state] ?? '不明';
  const lag = Number.isFinite(s.lagTurns) ? s.lagTurns : null;
  return check(lv, 'turns.herald', `the herald itself says: ${s.state ?? '?'}${lag !== null ? `, the middle province ${lag} turns behind` : ''}`, `サーバー自身の報告: ターンの処理は「${word}」${lag !== null ? `（まん中の土地で${lag}ターン遅れ）` : ''}`);
}

/** What keeps the keeper from its work, by the word of its report (`stuck.by`; the error itself stands in its log only). */
const STUCK = Object.freeze({
  feed: { en: 'the history holds a record that this keeper does not know: until a newer one takes its place no turn is settled and no march is revealed', ja: '履歴に、この版のキーパーが知らない記録があります。新しい版に替えるまで、ターンは進みません' },
  journal: { en: 'nothing can be sent, because its journal cannot be written (is the disk full?)', ja: '自分の台帳に書けないため、何も送れません（ディスクが一杯かもしれません）' },
  node: { en: 'the RPC node takes no transaction', ja: 'チェーンの窓口（RPC）が、送信を受け付けません' },
  write: { en: 'no transaction can be made', ja: '送るものを作れません' },
  pass: { en: 'every pass ends in an error (can it read the chain?)', ja: '毎回、途中で失敗しています（チェーンを読めていない疑いがあります）' },
});
const UNKNOWN_CAUSE = { en: 'the cause has a name that this watch does not know', ja: '理由はこの見張りの知らない言葉です' };

/** What only a person ends: a full disk, a history that needs a newer keeper. */
const BY_HAND = new Set(['journal', 'feed']);
/** Is the keeper at work? What only a person ends is a failure at once. A node may come back by itself, as for the herald: 15 minutes. */
function workCheck(stuck) {
  if (!stuck?.by && !Number.isFinite(stuck?.secs)) return check('OK', 'keeper.report', 'the keeper reports', 'ターンを進める係（キーパー）は報告を続けています'); // (nothing wrong, or a herald that does not say it)
  const min = Math.round((stuck.secs ?? 0) / 60), why = STUCK[stuck.by] ?? UNKNOWN_CAUSE;
  return check(BY_HAND.has(stuck.by) || stuck.secs >= 900 ? 'FAIL' : 'WARN', 'keeper.report', `the keeper has got nothing done for ${min} min: ${why.en}`, `ターンを進める係（キーパー）が${min}分間、仕事をできていません: ${why.ja}`);
}

/**
 * Marches that the keeper did not reveal in time: their players lost troops, and nothing brings them back. Told for a day after the watch
 * FOUND them. Its report alone would hide two cases: after a long stop it finds losses whose windows closed days ago, and after a restart it
 * counts from nothing. `prev` = {count, wide, lastAt: its last report; found: {n, wide, at}} → {check (null: nothing is known), rec}
 */
export function marchesCheck({ status, prev = null, now }) {
  const l = status?.keeper?.lost, told = Number.isFinite(l?.ordinary);
  let rec = prev;
  if (told) {
    const wide = Number(l.wide) || 0, count = l.ordinary + wide, lastAt = Number.isFinite(l.lastAt) ? l.lastAt : null, old = prev ?? { count: 0, wide: 0, lastAt: null };
    const again = count < old.count || (count === old.count && lastAt !== null && lastAt > (old.lastAt ?? -Infinity)); // it has started again: all of these are new
    const n = again ? count : count - old.count, whole = again ? wide : Math.max(0, wide - old.wide), was = old.found && now - old.found.at < DAY ? old.found : { n: 0, wide: 0 };
    rec = { count, wide, lastAt: lastAt ?? old.lastAt, found: n > 0 ? { n: was.n + n, wide: was.wide + whole, at: now } : old.found ?? null };
  }
  const f = rec?.found, say = (lv, detail, ja) => ({ check: check(lv, 'keeper.marches', detail, ja), rec });
  if (f && now - f.at < DAY) return say('WARN', `${f.n} marches lost troops, because the keeper did not reveal them in time${f.wide ? ` (${f.wide} of them lost all)` : ''}${rec.lastAt !== null ? `; the last window closed at ${jst(rec.lastAt)}` : ''}`,
    `ターンを進める係（キーパー）が間に合わず、プレイヤーの進軍${f.n}件が兵を失いました${rec.lastAt !== null ? `（最後は${jst(rec.lastAt)}）` : ''}`);
  return told ? say('OK', 'no march was found lost in the last 24 hours', '直近24時間に、間に合わなかった進軍は見つかっていません') : { check: null, rec };
}

/** The keeper's own report, `/h/status` `keeper` (absent unless the herald is given the keeper's health file). It sees what an
 *  address list cannot: whether the pool wallets can still pay. → [does it write, and work?, its money] */
export function keeperChecks(status, limits = DEFAULT_LIMITS.days) {
  const k = status?.keeper;
  if (!k || typeof k !== 'object') return [];
  if (k.report === 'silent') return [check('FAIL', 'keeper.report', `the keeper has written nothing for ${Math.round((k.ageSecs ?? 0) / 60)} min: it is dead or stuck`, `ターンを進める係（キーパー）が${Math.round((k.ageSecs ?? 0) / 60)}分間、何も報告していません`)];
  if (k.report !== 'fresh') return [check('WARN', 'keeper.report', 'the herald finds no report of the keeper (its health file)', 'ターンを進める係（キーパー）の報告が見つかりません')];
  const f = k.funding ?? {}, w = f.wallets ?? {}, days = Number.isFinite(f.daysLeft) ? f.daysLeft : null, unpaid = Number(f.unpaidWrites) || 0;
  const lv = worst([{ ok: 'OK', low: 'WARN', critical: 'FAIL', empty: 'FAIL' }[f.level] ?? 'WARN', days === null ? 'OK' : below(days, limits)]);
  const can = [['delay', w.delayCanPay, w.delay], ['reveal', w.revealCanPay, w.reveal]].filter(([, a, b]) => Number.isFinite(a) && Number.isFinite(b));
  const count = `the keeper's own count: ${f.level ?? '?'}${days !== null ? `, ${days.toFixed(1)} days left` : ''}${unpaid ? `, ${unpaid} writes NOT paid for` : ''}${can.length ? `; wallets that can pay: ${can.map(([n, a, b]) => `${n} ${a}/${b}`).join(', ')}` : ''}`;
  return [workCheck(k.stuck),
    check(lv, 'funds.pools', `${count}${f.solShort > 0 ? `; ${f.solShort} SOL short` : ''}`,
      `キーパー自身の計算: ${days !== null ? `あと約${days.toFixed(1)}日分` : '残り日数は不明'}${unpaid ? `。残高不足で書けなかった処理が${unpaid}件あります` : ''}${f.solShort > 0 ? '。足りない分の補充が必要です' : ''}`,
      `${count}${f.solShort > 0 ? '; more has to be sent' : ''}`)];
}

/** Is it this world the herald serves? Watching the wrong world is how the freeze of 12-21 went unseen. */
export function identityCheck({ season, program, seasonAddress, label }) {
  const wrong = [];
  if (season.programId !== program) wrong.push(`program ${String(season.programId).slice(0, 8)}… is not ${program.slice(0, 8)}…`);
  if (seasonAddress && season.seasonAddress !== seasonAddress) wrong.push(`season ${String(season.seasonAddress).slice(0, 8)}… is not ${seasonAddress.slice(0, 8)}…`);
  return wrong.length ? check('FAIL', 'world.identity', `NOT ${label}: ${wrong.join('; ')}`, `見ている相手が${label}ではありません`)
    : check('OK', 'world.identity', `${label}: program ${program.slice(0, 8)}…, ${season.statusName}`, `${label}を見ています`);
}

/** The herald's own reading of the chain. A pull that fails is a warning; one that has failed for 15 minutes, or stopped, is a failure. `unread`: its page (/h/status) gave no answer. */
export function ingestCheck(status, now) {
  const g = status?.ingest ?? {};
  const alarms = Object.entries(status?.alarms ?? {}).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`);
  const min = g.sinceMs ? (now * 1000 - g.sinceMs) / 60000 : 0;
  const lv = g.state === 'stopped' || (g.failures > 0 && min >= 15) ? 'FAIL' : g.state !== 'ok' || g.failures > 0 || alarms.length ? 'WARN' : 'OK';
  return { ...(status?.ingest ? {} : { unread: true }), ...check(lv, 'herald.ingest', `ingest ${g.state ?? '?'}${g.failures ? `, ${g.failures} failures over ${round(min, 0)} min` : ''}; alarms ${alarms.join(' ') || 'none'}`,
    lv === 'OK' ? 'サーバーはチェーンを読めています' : `サーバーがチェーンを読めていません（${g.state ?? '?'}${g.failures ? `、失敗${g.failures}回` : ''}${alarms.length ? `、警報 ${alarms.join(' ')}` : ''}）`) };
}

/**
 * The same question asked of the chain (one getProgramAccounts), only when the herald looks late: who stopped, keeper or herald? A keeper that has
 * just died is few turns late on the chain too, so the herald is blamed only for what the chain does not show: two turns or more (one may
 * begin between the two readings), or a chain on which nothing is late. That line carries `herald: true` (alert.mjs goes by it, never by the level).
 */
export function blameCheck({ chainNexts, heraldNexts = [], clock, limits = DEFAULT_LIMITS.turns }) {
  if (!chainNexts.length) return check('WARN', 'turns.cause', 'the chain shows no province of this world', 'チェーンにこの世界の土地が見つかりません');
  const c = clock - Math.min(...chainNexts), h = heraldNexts.length ? clock - Math.min(...heraldNexts) : null;
  const herald = c < limits.behind.warn && (h === null || h - c >= 2 || c < 2);
  if (!herald) return check(worst(['WARN', atLeast(c, limits.behind)]), 'turns.cause', `on chain too the furthest province is ${c} turns behind: the KEEPER does not settle (money, RPC or process)`, `チェーン上でも${c}ターン遅れ。キーパー（ターンを進める係）が止まっているか、財布が空です`);
  return { ...check('WARN', 'turns.cause', `on chain the furthest province is only ${c} turns behind${h === null ? '' : `, the herald shows ${h}`}: the HERALD is late, not the keeper`, `チェーン上の遅れは${c}ターンだけ。遅れているのは画面用のサーバーです`), herald };
}

// ---------------------------------------------------------------------------------------------------- money

const KEEP_S = 8 * DAY;
const STEP_S = 25 * 60;
/** Add a reading; at most one per 25 minutes is kept (the newest always), 8 days back. */
export function addSample(samples, now, sol) {
  const s = (Array.isArray(samples) ? samples : []).filter((x) => Array.isArray(x) && x.length === 2 && x.every(Number.isFinite) && now - x[0] <= KEEP_S && x[0] < now);
  // (the last one is replaced while it is younger than a step after the one before it)
  if (s.length >= 2 && s.at(-1)[0] - s.at(-2)[0] < STEP_S) s.pop();
  return [...s, [now, Math.round(sol * 1e9) / 1e9]];
}
/** SOL a day a group of wallets loses over the last day (or the 6+ hours there are): only decreases count, a top-up is not "negative spending".
 *  `once`: a single payment larger than all others together, left out of `perDay`. After a refill the keeper fills its pools in one go,
 *  and for a day that looked like what every day costs. */
export function spentPerDay(samples, now, windowS = DAY) {
  const s = samples.filter((x) => now - x[0] <= windowS + STEP_S);
  if (s.length < 2) return null;
  const span = s.at(-1)[0] - s[0][0];
  if (span < 6 * 3600) return null;
  const falls = s.slice(1).map((x, i) => Math.max(0, s[i][1] - x[1])), all = falls.reduce((a, b) => a + b, 0), most = Math.max(...falls), once = most * 2 > all ? most : 0;
  return { perDay: ((all - once) * DAY) / span, hours: span / 3600, once };
}

/**
 * One purse: `spec` = {key, label, ja, minSol, minEach?, solPerDay?, days?}, `wallets` = its public addresses, `sols` = their
 * balances. FAIL below `minSol`, below `days.fail`, or when ONE wallet is under `minEach` (the others may be full: it stops its
 * share all the same). A purse nobody listed is a WARN: that is a watch with a hole, and it must show.
 * `seen` = {who, samples}: the readings so far and the addresses they are of. Another list starts them again: a wallet taken off it
 * is not money spent. `counted` = whoever spends it says itself how long it lasts: the days counted here can then only warn.
 */
export function fundsCheck({ spec, wallets, sols, seen = null, counted = false, now, limits = DEFAULT_LIMITS.days }) {
  const key = `funds.${spec.key}`;
  if (!wallets?.length) return { check: check('WARN', key, `${spec.label}: no address listed, so nobody is told when it runs dry (add "${spec.group ?? spec.key}" to the wallets file)`, `${spec.ja}の住所が登録されておらず、残高を見張れていません`), seen };
  if (!sols || sols.length !== wallets.length || !sols.every(Number.isFinite)) return { check: check('WARN', key, `${spec.label}: balance not read this time`, `${spec.ja}の残高を今回は読めませんでした`), seen };
  const sol = sols.reduce((a, b) => a + b, 0);
  const who = [...wallets].sort().join(' ');
  const hist = addSample(seen?.who === who ? seen.samples : [], now, sol);
  const m = spentPerDay(hist, now);
  const days = { ...limits, ...(spec.days ?? {}) };
  const plan = spec.solPerDay ?? 0, known = m && m.perDay > 1e-6 && !(m.once && plan > m.perDay), perDay = known ? m.perDay : plan;
  const left = perDay > 0 ? sol / perDay : Infinity;
  const apart = m?.once ? ` without one payment of ${round(m.once, 2)} SOL` : '';
  const why = known ? `measured over ${round(m.hours, 0)} h${apart}` : apart ? `planning number; ${round(m.hours, 0)} h${apart} show less` : m ? 'nothing spent lately; planning number' : 'planning number until 6 h of readings';
  const dry = spec.minEach ? sols.filter((x) => x < spec.minEach).length : 0;
  const low = sol < (spec.minSol ?? 0);
  const lasting = left === Infinity ? 'OK' : below(left, days);
  const lv = worst([low || dry ? 'FAIL' : 'OK', counted && lasting === 'FAIL' ? 'WARN' : lasting]);
  const leftText = left === Infinity ? '' : left > 99 ? ', more than 99 days left' : `, about ${round(left)} days left at ${round(perDay, 2)} SOL a day (${why})`;
  // what leaves this machine says how long it lasts, never how much is there
  const lasts = left === Infinity || left > 99 ? null : round(left);
  const person = (parts, between, enough) => parts.filter(Boolean).join(between) || enough;
  return { check: check(lv, key, `${spec.label} (${wallets.length}): ${sol.toFixed(3)} SOL${dry ? `, ${dry} of them UNDER ${spec.minEach} SOL` : ''}${leftText}; FAIL below ${spec.minSol ?? 0} SOL or ${days.fail} days, WARN below ${days.warn} days`,
    `${spec.ja}の残り: ${person([lasts && `あと約${lasts}日分`, low && '決めてある最低額を下回りました', dry && `${wallets.length}個のうち${dry}個が空です`], '、', '足りています')}`,
    `${spec.label}: ${person([lasts && `about ${lasts} days left`, low && 'below the fixed minimum', dry && `${dry} of ${wallets.length} wallets empty`], ', ', 'enough')}`), seen: { who, samples: hist } };
}

// ---------------------------------------------------------------------------------------------------- what the public sees

/** A fetch error in words a person can act on. `e` = the error fetch threw. Never its message: that may repeat a secret URL. */
export function netError(e, seconds) {
  const code = e?.cause?.code ?? e?.code ?? '';
  if (e?.name === 'TimeoutError' || e?.name === 'AbortError') return { why: 'timeout', en: `no answer in ${seconds} s`, ja: `${seconds}秒待っても返事がありません` };
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN' || code === 'ENODATA') return { why: 'dns', en: 'the name does not resolve (DNS)', ja: '名前が見つかりません（DNS）' };
  if (code === 'ECONNREFUSED') return { why: 'refused', en: 'nothing listens there', ja: '受け口が閉じています（プログラムが動いていません）' };
  if (/CERT|SSL|TLS|ALTNAME|SELF_SIGNED|UNABLE_TO_/.test(String(code))) return { why: 'cert', en: `certificate problem (${code})`, ja: `証明書の問題です（${code}）` };
  return { why: 'net', en: `unreachable (${code || e?.name || 'no reason given'})`, ja: `つながりません（${code || '原因不明'}）` };
}

/** One public address. `r` = {status, ok} from the reader, or {error}. */
export function reachCheck({ key, name, ja, url, r, seconds = 15 }) {
  if (r.error) { const n = netError(r.error, seconds), gone = n.why === 'dns'; return check('FAIL', key, `${name} ${url}: ${n.en}${gone ? ': the tunnel or the domain is gone' : ''}`, `${ja}が開けません: ${n.ja}${gone ? '。トンネルかドメインが消えています' : ''}`); }
  return r.ok ? check('OK', key, `${name} ${url} HTTP ${r.status} (${r.ms} ms)`, `${ja}は開けます`) : check('FAIL', key, `${name} ${url} HTTP ${r.status}`, `${ja}が開けません（HTTP ${r.status}）`);
}

/**
 * The players' door, from inside: `r` = the answer of GET /gw/f/sponsor/join (herald → gateway); `free` = newcomers start for free here.
 * The gateway writes the operator's day into it. A day that is over means that this is no answer of now: it hangs, or something keeps an
 * old answer. (`resetsAt` = when that day ends, unix seconds; without it: once the day is over everywhere on earth.)
 */
export function doorCheck({ r, free, now, seconds = 10 }) {
  const say = (lv, detail, ja) => check(lv, 'gateway.answer', detail, ja), b = r.body;
  if (r.error || !r.ok || typeof b?.on !== 'boolean') { const why = noAnswer(r, seconds); return say('FAIL', `orders are not taken: the gateway behind the herald: ${why.en}`, `命令の受付（ゲートウェイ）が答えません: ${why.ja}`); }
  const ends = Number.isFinite(b.resetsAt) ? b.resetsAt : /^\d{4}-\d\d-\d\d$/.test(b.day ?? '') ? Date.parse(b.day) / 1000 + 36 * 3600 : null;
  if (ends !== null && now - ends > 120) return say('FAIL', `the gateway answers for ${b.day ?? 'a day'}, which is over since ${round((now - ends) / 3600)} h: it hangs, or an old answer is kept in front of it`, `命令の受付（ゲートウェイ）が、もう終わった日（${b.day ?? '不明'}）の答えを返しています。固まっている疑いがあります`);
  if (free && !b.on) return say('WARN', 'the gateway answers, but free starts are switched OFF: a newcomer cannot begin', '受付は動いていますが、無料の開始が切られています。新しい人は始められません');
  if (free && b.available === false) return say('WARN', `today's free starts are used up until ${Number.isFinite(b.resetsAt) ? jst(b.resetsAt) : b.resetsAt ?? 'tomorrow'}`, '今日の無料の開始枠が終わりました。新しい人は明日まで始められません');
  return say('OK', `the gateway answers${free ? '; a newcomer can start for free' : ''}`, '受付は動いています');
}

/**
 * Can that door send anything? The answer above comes from the gateway's own file. `r` = GET /gw/f/relay: a blockhash that the gateway read
 * from its RPC at most a second ago, and no order can be built without one. The chain makes a new one several times a second: the one
 * of the last look again means that nothing is read any more. `prev` = {hash, at} → {check, rec}
 */
export function doorChainCheck({ r, prev = null, now, seconds = 15 }) {
  const say = (lv, detail, ja) => check(lv, 'gateway.chain', detail, ja), hash = r.ok && typeof r.body?.blockhash === 'string' && r.body.blockhash ? r.body.blockhash : null;
  if (hash === null) { const why = r.ok ? { en: 'no blockhash in its answer', ja: '答えに必要な値がありません' } : noAnswer(r, seconds); return { check: say('FAIL', `the gateway answers, but does not reach the chain: ${why.en}: no order can be sent`, `受付は動いていますが、チェーンにつながりません: ${why.ja}。命令を送れません`), rec: prev }; }
  const rec = prev?.hash === hash ? prev : { hash, at: now }, old = now - rec.at;
  if (old >= 60) return { check: say('FAIL', `the gateway hands out the same blockhash as ${round(old / 60, 0)} min ago: it no longer reads the chain, and no order can land`, `受付が${round(old / 60, 0)}分前と同じ値を配っています。チェーンを読めておらず、命令は届きません`), rec };
  return { check: say('OK', 'the gateway reads the chain', '受付はチェーンとつながっています'), rec };
}
/** Why there is no usable answer, for the log and for the person. `r` = {status, ok, body} from the reader, or {error}. */
export function noAnswer(r, seconds) {
  if (r.error) return netError(r.error, seconds);
  if (r.ok) return { en: 'its answer is not the one expected', ja: '答えの形が違います' };
  const code = /^[A-Za-z]\w{2,39}$/.test(r.body?.code ?? '') ? r.body.code : null; // our own programs' word for it, as in their logs: ArchiveRefused, WritesPaused
  return { en: `HTTP ${r.status}${code ? ` (${code})` : ''}`, ja: `HTTP ${r.status}${code ? `（${code}）` : ''}` };
}

/**
 * The MCP server itself, asked on this machine: `r` = GET http://127.0.0.1:PORT/public/mcp, which it answers with 405 "POST only". `open` =
 * its settings name a public address. (The list of programs cannot tell: the servers of two worlds on one Mac have the same command line.)
 */
export function mcpCheck({ r, open, seconds = 8 }) {
  if (r.status === 405) return check('OK', 'mcp.answer', `the MCP server answers${open ? '' : ' on this machine; its settings name no public address'}`, `AI用の接続口（MCP）は動いています${open ? '' : '（公開アドレスは未設定）'}`);
  const why = noAnswer(r, seconds); return check('FAIL', 'mcp.answer', `AI players cannot connect: the MCP server on this machine: ${why.en}`, `AI用の接続口（MCP）が答えません: ${why.ja}`);
}

/** The certificate a visitor's browser gets. `cert` = {validTo (ms), authorized, reason} or {error}. */
export function certCheck({ host, cert, now, limits = DEFAULT_LIMITS.certDays }) {
  if (cert.error) return check('FAIL', 'public.cert', `${host}: no TLS answer (${cert.error})`, `${host} の証明書を確認できません`);
  if (!cert.authorized) return check('FAIL', 'public.cert', `${host}: browsers refuse this certificate (${cert.reason ?? 'not trusted'})`, `ブラウザがこの証明書を拒否します（${cert.reason ?? '信用されていません'}）`);
  const days = (cert.validTo / 1000 - now) / DAY;
  return check(below(days, limits), 'public.cert', `${host}: valid for ${round(days, 0)} more days (until ${jst(cert.validTo / 1000).slice(0, 10)})`, `証明書の期限まであと${Math.floor(days)}日です`);
}

/** Closing takes a moment, and the mark is often made first: until then (seconds) an open page does not speak against it. */
const CLOSING_S = 30 * 60;
/**
 * Is the door closed on purpose? A person says so with a file (`mark` = {at: when it was made, why: its first line}), or on a server by
 * switching the tunnel off, `systemctl disable --now` (`tunnel` = its unit, when it is). → {at, en, ja} or null.
 */
export function closedDoor({ mark = null, tunnel = null }) {
  if (mark) return { at: mark.at, en: ` since ${jst(mark.at)}${mark.why ? `: ${mark.why}` : ''}`, ja: `${jst(mark.at)}から${mark.why ? `。${mark.why}` : ''}` };
  return tunnel ? { at: null, en: `: ${tunnel.Id} is switched off`, ja: 'トンネルを切ってあります' } : null;
}
/** The page opens although `shut` = closedDoor() says that it is closed. Is that still the closing, or was the mark forgotten? */
export const forgotten = (shut, now) => shut.at === null || now - shut.at >= CLOSING_S;
/** A forgotten mark no longer counts, or it would hide the next outage. A person hears of it as long as it is there. (`at` null: no file, the tunnel is off.) */
export const forgottenMark = ({ at }) => (at === null ? check('WARN', 'public.door', 'the tunnel of this machine is switched off, but the public page opens: another machine serves it', 'このマシンのトンネルは切ってありますが、公開ページは開きます。別のマシンが出しています')
  : check('WARN', 'public.door', 'the door is marked as closed on purpose, but the page opened after the mark was made: it no longer counts. Take it away; to close the door again, make it anew', '「入口はわざと閉めてある」という印が残っていますが、そのあとページが開いたので、もう効きません。印を消してください。また閉めるときは、作り直してください'));
/** A line for what is not looked at, or not missed, because the door is closed on purpose. `meant`: whatever was told about it before is dropped without a word. */
export const closedLine = (key, shut) => ({ ...check('OK', key, `the door is closed on purpose${shut.en}`, `入口はわざと閉めてあります（${shut.ja}）`), meant: true });
/** What only players need: behind a closed door nobody misses it. (What runs is looked at as always. `relay`: the wallet that pays the players' fees.) */
const FOR_PLAYERS = new Set(['tunnel', 'gateway', 'residents', 'mcp', 'relay']);
export const forPlayers = (key) => FOR_PLAYERS.has(key);
export const offLine = (key, en, ja) => ({ ...check('OK', key, `${en} is off: the door is closed on purpose`, `${ja}は止まっています（入口はわざと閉めてあります）`), meant: true });
/**
 * A program that this machine runs without, by choice (--without). `meant`: taken out is not mended, so what was told of it before is dropped without a word.
 * `runs`: it runs all the same. So somebody has started it again, and nobody would hear that it stops. While the door is closed (`shut`) that can wait.
 */
export const leftOutLine = (key, en, ja, { runs = false, shut = false } = {}) => (runs && !shut
  ? check('WARN', key, `${en} runs, but it is left out here (--without): when it stops, nobody is told. Put it back into the settings of the watch and start the watch anew, or stop it`, `${ja}は動いていますが、見張りから外したままです。止まっても、だれにも知らせが来ません。見張りの設定に戻して、見張り（watch）を入れ直してください。使わないなら、止めてください`)
  : { ...check('OK', key, `${en} is left out here, by choice (--without)${runs ? '. It runs: put it back before the door opens' : ''}`, `${ja}は、見張りから外してあります（--without）${runs ? '。動いているので、入口を開ける前に戻してください' : ''}`), meant: true });
/**
 * What is wrong with the residents, or with the wallet that pays the players' fees, while the door is closed: nobody meets them and nobody plays, so it can
 * wait until it opens. It is a line of its own, said by day, that wakes nobody; `meant` drops what was told of it as an alarm, or a repair in which a resident
 * stops for good would never be called over.
 */
export const canWait = (c) => {
  if (c.level === 'OK') return c;
  const en = (t) => `${t}. It can wait while the door is closed: put it right before the door opens`;
  return { ...c, level: 'WARN', meant: true, ...(c.level === 'FAIL' ? { detail: en(c.detail), ja: `${c.ja}。入口を閉めている間は急ぎません。入口を開ける前に直してください`, ...(c.en === undefined ? {} : { en: en(c.en) }) } : {}) };
};

// ---------------------------------------------------------------------------------------------------- RPC refusals

/** Refused calls in log text: "throttled (429) x7 since the last line" is seven (fclient), "429 Too Many Requests" is one
 *  (web3.js). A bare 429 is none: every world has a turn 429. */
export function countRefusals(text) {
  let n = 0;
  for (const line of String(text).split('\n')) { const m = /\(429\)(?: x(\d+))?|429 Too Many|HTTP 429\b/i.exec(line); if (m) n += Number(m[1] ?? 1); }
  return n;
}
/** `counts` = {service: refused calls since the last run}, `seconds` = how long that was (null: first run). */
export function refusalsCheck({ counts, seconds, limits = DEFAULT_LIMITS.refusalsPerHour }) {
  const names = Object.keys(counts);
  if (!names.length) return check('WARN', 'rpc.refusals', 'no log to count refused RPC calls in', 'RPC（チェーンの窓口）に断られた回数を数えられません');
  if (!(seconds >= 60)) return check('OK', 'rpc.refusals', 'counting starts with this run', 'RPCに断られた回数を数え始めました');
  const perHour = (names.reduce((a, k) => a + counts[k], 0) * 3600) / seconds;
  const by = names.filter((k) => counts[k]).map((k) => `${k} ${Math.round((counts[k] * 3600) / seconds)}`).join(', ');
  return check(atLeast(perHour, limits), 'rpc.refusals', `${Math.round(perHour)} RPC calls refused (429) an hour${by ? `: ${by}` : ''} (WARN from ${limits.warn})`,
    perHour >= (limits.warn ?? Infinity) ? `RPC（チェーンの窓口）に1時間あたり${Math.round(perHour)}回断られています。専用RPCが必要です` : `RPCに断られた回数は1時間に${Math.round(perHour)}回です`);
}

// ---------------------------------------------------------------------------------------------------- residents, judges, processes, disk

export const SUPERVISOR_SCHEMA = 'wylls-ai-supervisor-health-v1';
/** Do the AI residents still act? `s` = supervisor-health.json (null: unreadable), `prev` = {day, sends, movedAt}. → {check, rec} */
export function residentsCheck({ summary: s, prev = null, now, limits = DEFAULT_LIMITS.quietMin, staleMin = DEFAULT_LIMITS.supervisorStaleMin }) {
  const key = 'residents.act';
  if (!s || s.schema !== SUPERVISOR_SCHEMA || !s.fleet) return { check: check('FAIL', key, 'the residents\' health file cannot be read: is their supervisor running?', 'AI住民の状態ファイルが読めません（見張り役が動いていない疑い）'), rec: prev };
  const f = s.fleet;
  const age = (now - Date.parse(s.updatedAt) / 1000) / 60;
  if (!(age <= staleMin)) return { check: check('FAIL', key, `the residents' supervisor last wrote ${Number.isFinite(age) ? `${round(age, 0)} min ago` : 'at an unreadable time'}: it has stopped`, `AI住民の見張り役が止まっています${Number.isFinite(age) ? `（最後の記録は${round(age, 0)}分前）` : ''}`), rec: prev };
  const sends = Number(f.totalSendsToday) || 0;
  const moved = !prev || prev.day !== s.operatorDay ? (sends > 0 || !prev) : sends > prev.sends;
  const each = Array.isArray(s.residents) ? s.residents : [], waits = {};
  // between two starts one waits for minutes; after some endings (money low, refused by a limit) for half an hour, again and again, for days. Each start is
  // only a moment, so one look at which it runs ends nothing: two in a row do. (Its day's limit is reached: that is no waiting)
  for (const r of each) { const old = prev?.waits?.[r?.id]; if (r?.state === 'backing_off' && r.lastReason !== 'DailyCapReached') waits[r.id] = { since: old?.since ?? now }; else if (old && !old.ran) waits[r.id] = { since: old.since, ran: true }; }
  const rec = { day: s.operatorDay, sends, movedAt: moved ? now : prev.movedAt, waits };
  const quiet = (now - rec.movedAt) / 60;
  // stopped by a person: with the one HALT file for them all, or with one in a resident's own folder
  const held = (f.stopped ?? 0) + (f.haltedOperator ?? 0), all = held > 0 && held + (f.disabled ?? 0) === f.totalResidents;
  const head = `${f.running}/${f.totalResidents} running, ${sends} orders today${f.haltedOperator > 0 && !all ? `, ${f.haltedOperator} halted on purpose (${each.filter((r) => r?.state === 'halted_operator').map((r) => r.id).join(', ')})` : ''}`;
  /** Who, and why. */
  const who = (list, a, b, word = {}) => (list.length ? `${a}${list.map((r) => { const why = String(r.lastReason ?? '?').slice(0, 80); return `${r.id}: ${word[why] ?? why}`; }).join(', ')}${b}` : '');
  if (f.haltedFatal > 0) {
    // (`max-turns`: it has made all the decisions of its life; started again it ends at once: ai-supervisor-lib.mjs)
    const gone = each.filter((r) => r?.state === 'halted_fatal');
    return { check: check('FAIL', key, `${head}; ${f.haltedFatal} gave up and need a person${who(gone, ' (', ')')}`,
      `AI住民${f.haltedFatal}人が停止し、人の手が必要です${who(gone, '（', '）', { 'max-turns': '決めてある判断の回数を使い切りました。起動し直しても動きません' })}`), rec };
  }
  if (f.fleetCapHit) return { check: check('OK', key, `${head}; paused until ${s.operatorDayEndsAt}: ${f.fleetCapHit}`, 'AI住民は今日の上限まで動いたので休んでいます'), rec: { ...rec, movedAt: now } };
  if (all) return { check: check('WARN', key, `${head}; all halted on purpose (the HALT file)`, 'AI住民は止められています（HALTファイル）'), rec: { ...rec, movedAt: now } };
  if (!(f.running > 0) && !(f.pausedCap > 0)) return { check: check('FAIL', key, `${head}: nobody acts`, 'AI住民が1人も動いていません'), rec };
  const lv = f.running > 0 ? atLeast(quiet, limits) : 'OK', long = each.filter((r) => { const w = waits[r?.id]; return w && !w.ran && now - w.since >= (limits.warn ?? Infinity) * 60; });
  if (lv === 'OK' && long.length) { const h = Math.floor((now - Math.min(...long.map((r) => waits[r.id].since))) / 3600); return { check: check('WARN', key, `${head}; ${long.length > 1 ? `${long.length} have` : '1 has'} not run for ${h} h${who(long, ' (', ')')}`, `AI住民${long.length}人が、${h}時間前から動いていません${who(long, '（', '）')}`), rec }; }
  return { check: check(lv, key, `${head}; last order ${round(quiet, 0)} min ago or less (WARN from ${limits.warn}, FAIL from ${limits.fail})`, lv === 'OK' ? 'AI住民は動いています' : `AI住民の命令が${round(quiet, 0)}分間1つも通っていません`), rec };
}

/** The judge's newest reading of the world (`mtime` of its archive, unix seconds; null: no archive). */
export function judgesCheck({ mtime, now, limits = DEFAULT_LIMITS.judgeMin }) {
  if (mtime == null) return check('FAIL', 'judges.read', 'the judge has written no archive', '目標の審判がまだ何も記録していません');
  const min = Math.max(0, (now - mtime) / 60);
  return check(atLeast(min, limits), 'judges.read', `the judge last read the world ${round(min, 0)} min ago`, `目標の審判の最後の記録は${round(min, 0)}分前です`);
}

/** `ps -axo pid=,etime=,command=` text → [{pid, cmd}]. */
export const parsePs = (text) => String(text).split('\n').map((l) => /^\s*(\d+)\s+\S+\s+(.*)$/.exec(l)).filter(Boolean).map((m) => ({ pid: Number(m[1]), cmd: m[2] }));
/** Those of `procs` that are the program `spec` (its fields: processCheck). */
export const runsAs = (spec, procs) => procs.filter((p) => spec.all.every((t) => p.cmd.includes(t)) && !(spec.not ?? []).some((t) => p.cmd.includes(t)));
/**
 * Nothing has died for so long (seconds): then dying again and again is over. It begins with four deaths within an hour, while the pauses between two
 * starts are still short; they grow to 5 minutes, so what lives for 20 minutes each time dies every 25 from then on. Less than that, and "over" would be
 * told in the middle of it.
 */
const CALM_S = 45 * 60;
/**
 * How often something died that is started again each time. `prev` = {at: when that was seen, one day back; loop: in how many looks it was seen to die
 * too often}, `more` = deaths since the last look. → the same, `hour` = how many within the hour before the last one, and `again`: it dies again and
 * again. One look of that may be a hiccup that is over; after the second it holds until nothing has died for CALM_S. Then all of it is forgotten, and
 * who was told hears that it is over.
 */
function deaths(prev, more, now, limit) {
  const at = [...(prev?.at ?? []), ...Array(Math.min(more, 50)).fill(now)].filter((t) => now - t < DAY).slice(-50), last = at.at(-1) ?? 0, was = prev?.loop ?? 0;
  const hour = at.filter((t) => last - t < 3600).length, calm = now - last >= CALM_S, dies = more > 0 && hour >= (limit?.fail ?? Infinity);
  const loop = dies ? was + 1 : calm ? 0 : was;
  return { at: calm && was > 1 ? [] : at, loop, hour, again: dies || loop > 1 };
}

/**
 * A process of this world: `spec` = {key, label, ja, all: [texts its command line must hold], not?: [texts it must not hold]}.
 * None → FAIL, unless the door is `shut` on purpose and only players need it; two → WARN (two writers); another pid than last time → WARN
 * for a while, FAIL when that happens again and again. → {check, rec: {pid, since, at, loop}}
 */
export function processCheck({ spec, procs, prev = null, now, shut = false, limits = DEFAULT_LIMITS }) {
  const key = `process.${spec.key}`;
  const hits = runsAs(spec, procs);
  if (!hits.length && shut && FOR_PLAYERS.has(spec.key)) return { check: offLine(key, spec.label, spec.ja), rec: null };
  const pid = hits[0]?.pid, changed = !!prev && hits.length > 0 && !hits.some((p) => p.pid === prev.pid), { at, loop, hour, again } = deaths(prev, changed ? 1 : 0, now, limits.diesAnHour);
  const rec = hits.length ? { pid: changed || !prev ? pid : prev.pid, since: changed ? now : prev?.since ?? null, at, loop } : prev && { ...prev, at, loop };
  // (a look sees one death at most)
  if (again) return { check: check('FAIL', key, `${spec.label} dies again and again: it was started anew at least ${hour} times within an hour`, `${spec.ja}が、落ちては起動し直すことを繰り返しています（1時間に少なくとも${hour}回）`), rec };
  if (!hits.length) return { check: check('FAIL', key, `${spec.label} is not running`, `${spec.ja}が動いていません`), rec };
  if (hits.length > 1) return { check: check('WARN', key, `${spec.label} runs ${hits.length} times (pids ${hits.map((p) => p.pid).join(', ')}): two at once may write twice`, `${spec.ja}が${hits.length}個同時に動いています`), rec };
  const fresh = rec.since != null && now - rec.since < limits.restartMin * 60;
  return { check: check(fresh ? 'WARN' : 'OK', key, `${spec.label} pid ${pid}${fresh ? `, restarted ${round((now - rec.since) / 60, 0)} min ago or less` : ''}`, fresh ? `${spec.ja}が再起動しました` : `${spec.ja}は動いています`), rec };
}

/**
 * A systemd service of this world: `spec` = {key, unit, ja}, `units` = parseSystemctlShow() of the status run. systemd starts a dead one
 * again and gives up only when it dies fast, the keeper never: one that dies every few minutes and always comes back would look well for ever.
 * `prev` = {n, at, loop}: systemd's count of such starts at the last look, and deaths(). `shut`: as in processCheck. → {check, rec}
 */
export function serviceCheck({ spec, units, prev = null, now, shut = false, limits = DEFAULT_LIMITS }) {
  const key = `service.${spec.key}`;
  const u = units.find((x) => x.Id === spec.unit);
  if (!u || u.LoadState === 'not-found') return { check: check('FAIL', key, `${spec.unit} is not installed`, `${spec.ja}が入っていません`), rec: prev };
  // (a count that fell was begun anew by a person's start: who did that knows of the ones before. At the first look nothing says when they were)
  const n = Number(u.NRestarts) || 0, anew = !!prev && n < prev.n, up = u.ActiveState === 'active', waits = /^auto-restart/.test(u.SubState ?? '');
  const d = deaths(anew ? null : prev, !prev ? 0 : anew ? n : n - prev.n, now, limits.diesAnHour), again = d.again && (up || waits), rec = { n, at: d.at, loop: up || waits ? d.loop : 0 }, died = rec.at.length;
  if (u.Result === 'start-limit-hit') return { check: check('FAIL', key, `${spec.unit} crashed again and again and was stopped: it needs a person`, `${spec.ja}が何度も落ちて止まりました。人の手が必要です`), rec };
  // (stopped, not crashed)
  if (shut && FOR_PLAYERS.has(spec.key) && u.ActiveState === 'inactive' && u.Result === 'success') return { check: offLine(key, spec.unit, spec.ja), rec };
  if (again) return { check: check('FAIL', key, `${spec.unit} dies again and again: ${d.hour} times within an hour. systemd starts it each time`, `${spec.ja}が、落ちては起動し直すことを繰り返しています（1時間に${d.hour}回）`), rec };
  // (the pause before the next start, 5 minutes at most: no reason to wake anybody)
  if (waits) return { check: check('WARN', key, `${spec.unit} died (${u.Result ?? '?'}); systemd starts it again within minutes`, `${spec.ja}が落ちました。まもなく自動で起動し直します`), rec };
  if (!up) return { check: check('FAIL', key, `${spec.unit} is ${u.ActiveState}/${u.SubState ?? '?'} (${u.Result ?? '?'})`, `${spec.ja}が動いていません`), rec };
  if (atLeast(died, limits.diesADay) !== 'OK') return { check: check(atLeast(died, limits.diesADay), key, `${spec.unit} active, but it died and was started again ${died} times in 24 h`, `${spec.ja}は動いていますが、24時間に${died}回落ちて、そのたびに起動し直しています`), rec };
  if (u.UnitFileState === 'disabled') return { check: check('WARN', key, `${spec.unit} runs, but it is switched off (disabled): after a restart of this machine it stays down. systemctl enable ${spec.unit}`, `${spec.ja}は動いていますが、このマシンが再起動すると動きません（systemctl enable が必要です）`), rec };
  return { check: check('OK', key, `${spec.unit} active${n > 0 ? `, ${n} restarts since it was started` : ''}`, `${spec.ja}は動いています`), rec };
}

/**
 * What a timer starts and what then ends (the hourly backup): `spec` = {key, unit, label, ja}. Between two runs it is "inactive", and
 * that is well: what counts is how its last run ended. systemd forgets that when the next run begins and when the machine restarts;
 * until a run has ended well, what was seen here last stands (`prev` = how it failed, null: it did not). → {check, rec}
 */
export function jobCheck({ spec, units, prev = null }) {
  const key = `job.${spec.key}`, u = units.find((x) => x.Id === spec.unit);
  if (!u || u.LoadState === 'not-found') return { check: check('FAIL', key, `${spec.unit} is not installed`, `${spec.ja}が入っていません`), rec: prev };
  const failed = u.ActiveState === 'failed' || (u.Result ?? 'success') !== 'success' ? u.Result ?? 'failed' : null;
  const ended = u.ActiveState === 'inactive' && Number(u.ExecMainExitTimestampMonotonic ?? 1) > 0;
  const rec = failed ?? (ended ? null : prev);
  return { check: rec === null ? check('OK', key, `${spec.label}: ${ended ? 'its last run ended well' : 'no run has ended yet'} (${spec.unit})`, `${spec.ja}に問題は出ていません`)
    : check('FAIL', key, `${spec.label}: its last run FAILED (${spec.unit}, ${rec})`, `${spec.ja}が失敗しました`), rec };
}

/** A failed unit that the world file does not name: whoever installed and started it here must hear of it (alert-send leaves it to us). */
export const strayChecks = (units, specs) => units.filter((u) => u.ActiveState === 'failed' && !specs.some((s) => s.unit === u.Id))
  .map((u) => check('FAIL', `service.${u.Id.replace(/^wylls-|\.service$/g, '')}`, `${u.Id} failed (${u.Result ?? '?'})`, `${u.Id} が失敗して止まりました`));

/** Free space. `bytes` = what an ordinary user may still write. */
export function diskCheck({ bytes, limits = DEFAULT_LIMITS.disk }) {
  const gib = bytes / 2 ** 30;
  return check(below(gib, { warn: limits.warnGiB, fail: limits.failGiB }), 'disk.free', `${round(gib)} GiB free (WARN below ${limits.warnGiB}, FAIL below ${limits.failGiB})`, `空き容量は${round(gib)} GiBです`);
}

/** The newest backup file's age (production/state-backup.mjs makes one every hour). `mtime` null = there is none. */
export function backupCheck({ mtime, now, limits = DEFAULT_LIMITS.backupHours }) {
  if (mtime === null) return check('WARN', 'backup', 'no backup of the world has been made here', '世界の控え（バックアップ）が一つもありません');
  const h = (now - mtime) / 3600, level = h > limits.fail ? 'FAIL' : h > limits.warn ? 'WARN' : 'OK';
  return check(level, 'backup', `the newest backup is ${round(h)} h old (WARN after ${limits.warn}, FAIL after ${limits.fail})`, `いちばん新しい控え（バックアップ）は${round(h)}時間前のものです`);
}

/** What alert.mjs wrote about itself: is anybody told at all? `a` = its state file (null: none), `lastLook` = when the watch ran
 *  before this run (null: never). alert.mjs runs after every look, so an older state means that it did not get to its end. */
export function channelCheck(a, lastLook = null) {
  if (lastLook !== null && !(a?.at >= lastLook)) return check('FAIL', 'alert.channel', 'alert.mjs did not finish after the last look (wrong settings, or a crash; its error is in the log): nobody is told', '知らせる係が最後まで動いていません（設定の誤りか故障）。今は止まっても誰にも届きません');
  if (!a || !a.channel || a.channel === 'none') return check('WARN', 'alert.channel', 'no alert channel chosen: a failure is written down here and told to nobody', '知らせる先が決まっていません。今は止まっても誰にも届きません');
  if (a.lastError) return check('FAIL', 'alert.channel', `the last message was not delivered (${a.lastError})`, `最後の知らせが届いていません（${a.lastError}）`);
  return check('OK', 'alert.channel', `messages go out by ${a.channel}`, `知らせは ${a.channel} に届きます`);
}

/** Who notices when this machine itself is gone? `a`, `lastLook` as above; `a.outside` = 'set' | 'none' | 'empty', `a.heartbeat` = how the last
 *  ping went (null: it was held back, because a FAIL could not be told). null: alert.mjs did not finish (channelCheck says it), or is an older one. */
export function heartbeatCheck(a, lastLook = null) {
  if (!a?.outside || (lastLook !== null && !(a.at >= lastLook))) return null;
  const line = (lv, detail, ja) => check(lv, 'alert.heartbeat', detail, ja);
  if (a.outside === 'empty') return line('WARN', 'nobody outside watches this machine (WYLLS_HEARTBEAT_URL is empty): when it loses power or network, or the watch and the alert both die, nobody is told. `none` there says that this is meant so', 'このマシンごと止まると、誰にも知らせが届きません。外の見守りサービス（WYLLS_HEARTBEAT_URL）を設定するか、使わないなら none と書いてください');
  if (a.outside === 'none') return line('OK', 'no outside heartbeat, by choice (none)', '外の見守りサービスは使わない設定です');
  if (a.heartbeat && a.heartbeat !== 'ok') return line('WARN', `the outside heartbeat did not take the last ping (${a.heartbeat}): when this machine dies, nobody may be told`, `外の見守りサービスに合図が届いていません（${a.heartbeat}）`);
  return line('OK', a.heartbeat ? 'the outside heartbeat takes our pings' : 'the pings to the outside heartbeat are held back: a FAIL could not be told', a.heartbeat ? '外の見守りサービスに合図が届いています' : '知らせられない異常があるため、外の見守りサービスへの合図を止めています');
}

/** While the key on the left is not OK, the checks on the right are not made: a line that is missing then means "unknown", not "well". */
const HIDES = Object.freeze({
  'herald.answer': ['world', 'herald', 'turns', 'keeper', 'funds.pools', 'gateway'],
  'world.identity': ['herald', 'turns', 'keeper', 'funds.pools', 'gateway'],
  'herald.ingest': ['turns.herald', 'keeper', 'funds.pools'], // /h/status itself did not answer
  'keeper.report': ['funds.pools', 'keeper.marches'], // a silent keeper
  'turns.read': ['turns'],
  'turns.catchup': ['turns.behind', 'turns.cause'], // it is late, and why is known
  'rpc.answer': ['turns.cause', 'clock'], // (our clock is compared with the time in its answers)
  'gateway.answer': ['gateway.chain'],
  'public.page': ['public.world', 'public.cert'],
  'mcp.answer': ['public.mcp', 'public.mcp-cert'],
  'public.mcp': ['mcp.answer', 'public.mcp-cert'], // (its settings file: both addresses stand in it)
  'process.list': ['process'],
  'service.list': ['service'],
  'job.list': ['job'],
  'alert.channel': ['alert.heartbeat'],
});
const covers = (by, key) => (HIDES[by] ?? []).some((k) => key === k || key.startsWith(`${k}.`));
/** Was `key`, which these checks do not mention, left out because something else is wrong? */
export const hidden = (key, checks) => checks.some((c) => c.level !== 'OK' && c.key !== key && covers(c.key, key));
/** Is nothing said about `key` because a person means it so (the door is closed on purpose)? */
export const meant = (key, checks) => checks.some((c) => c.meant && (c.key === key || covers(c.key, key)));

export function overallOf(checks) {
  const n = { OK: 0, WARN: 0, FAIL: 0 };
  for (const c of checks) n[c.level] += 1;
  return { level: n.FAIL ? 'FAIL' : n.WARN ? 'WARN' : 'OK', n };
}
