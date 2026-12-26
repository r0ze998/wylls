// What the stale banner says (app.mjs renderChip). On the ordinary page: reload before an action that needs the latest
// state (unchanged). On local play a reload would lose the page's memory-only key and the world could not be
// continued, so it says not to reload and offers a re-read instead (controller.mjs `state-reread`: a read only).
import { L, fmtNum } from '../lang.mjs';
import { worldEndedText, launcherLostText } from './flocalplay-ended.mjs';

/** `{ hidden, text, reread }` for `stale` = herald.mjs staleness(…) and `localPlay` = whether this page is local play. */
export function staleBannerView({ stale, localPlay = false }) {
  if (!stale?.stale) return { hidden: true, text: '', reread: false };
  const behind = Math.round(Number(stale.behind) || 0);
  if (!localPlay) return { hidden: false, text: L`表示が ${behind} 秒遅れています。最新の状態が必要な操作の前に再読み込みしてください。`, reread: false };
  return { hidden: false, text: L`表示が ${behind} 秒遅れています。再読み込みはしないでください（この世界の鍵が消え、続けられなくなります）。下のボタンで最新の状態を読み直せます。`, reread: true };
}

/**
 * The banner of a local-play world confirmed ended (the loop-play report B5; flocalplay-ended.mjs): it is not "behind" —
 * it says that the world ended, and offers no re-read, since nothing is left to read.
 */
export const endedBannerView = ({ kept = false } = {}) => ({ hidden: false, text: worldEndedText({ kept }), reread: false, ended: true, ...(kept ? { paused: true } : {}) });

/**
 * B21 (loop-play3): the banner while the launcher itself cannot be reached (stopped): a plain line instead of only the
 * dial's red mark. Not an end — a launcher started again takes it away — and no re-read (nothing answers).
 */
export const launcherLostBannerView = ({ kept } = {}) => ({ hidden: false, text: launcherLostText({ kept }), reread: false, lost: true });

/**
 * Whether the world's turns are being resolved, from the season record (`settling`, a herald since 2026-12-25; crate
 * herald `settling.rs`, computed from the chain alone, so it holds when the program that resolves them is dead):
 * `{state: 'ok' | 'behind' | 'stopped', turn, through, late, provinces}` — the turn it is, the last turn the middle
 * province has resolved (−1: none yet), and how many of the provinces are more than three turns late. Null when the
 * record does not say so (an older herald, no turn yet, a season that is closed) or says something else.
 */
export function settlingOf(record) {
  const s = record?.settling;
  if (!s || !['ok', 'behind', 'stopped'].includes(s.state)) return null;
  const turn = s.turn, through = s.settledThrough;
  if (!Number.isSafeInteger(turn) || !Number.isSafeInteger(through) || turn < 0 || through < -1 || through > turn) return null;
  const count = n => (Number.isSafeInteger(n) && n >= 0 ? n : 0);
  const provinces = count(s.provinces);
  return { state: s.state, turn, through, late: Math.min(count(s.lateProvinces), provinces), provinces };
}

/** One province in so many is late: said, though the middle one is resolved in time. */
const LATE_PART = 10;
/** The server has not had everything its node knows for so many seconds: said. (A busy public node leaves it behind for a minute or two.) */
const UNREAD_SECS = 300;

/**
 * (loud-keeper, 2026-12-25) The world's turns are resolved late, or not at all: World 4 stood still for days and the
 * page said nothing. `record` = the season record (settlingOf). Not the page's own delay (staleBannerView):
 * a reload changes nothing, so none is offered. What does not work meanwhile is the program's rule (fland.mjs
 * actionBlocks, NotResident): orders to hosts; harvest, building and training go on. Also when only a part of the
 * provinces is late, and when the server has not been able to read the world for minutes (the record's `unreadSecs`):
 * then nobody knows how it stands. Hidden when all is well, and when the record does not say.
 *
 * `standing` = what stands on the line already (app.mjs renderChip), kept unless it is the page's own delay, which says
 * "reload": where the world stands still, or the server cannot read it, that is the wrong advice.
 */
export function settlingBannerView(record, standing = null) {
  const own = worldLine(record);
  if (!standing || standing.hidden) return own;
  // (a local play's own line warns of a reload)
  const delay = !standing.reread && !standing.ended && !standing.lost && !standing.notOpen;
  return delay && (own.settling === 'stopped' || own.settling === 'unread') ? own : standing;
}

function worldLine(record) {
  const unread = record?.unreadSecs;
  if (Number.isSafeInteger(unread) && unread >= UNREAD_SECS) {
    return { hidden: false, text: L`サーバーが ${fmtNum(Math.floor(unread / 60))} 分以上、世界の最新の状態を読めていません。いま見えているのはそのときのもので、再読み込みしても変わりません。`, reread: false, settling: 'unread' };
  }
  const s = settlingOf(record);
  if (s?.state === 'ok' && s.late > 0 && s.late * LATE_PART >= s.provinces) {
    return { hidden: false, text: L`一部の州で、ターンの決着が遅れています（${fmtNum(s.provinces)} 州のうち ${fmtNum(s.late)} 州）。その州では、戦いの結果は遅れて出て、進軍と編成は通らないことがあります。`, reread: false, settling: 'part' };
  }
  if (!s || s.state === 'ok') return { hidden: true, text: '', reread: false };
  const turn = fmtNum(s.turn);
  const at = s.through < 0 ? L`（いまはターン ${turn}、決着したターンはまだありません）` : L`（いまはターン ${turn}、決着はターン ${fmtNum(s.through)} まで）`;
  const text = s.state === 'stopped'
    ? L`ターンの決着が止まっています${at}。再開するまで、戦いの結果は出ず、進軍と編成は通りません。`
    : L`ターンの決着が遅れています${at}。追いつくまで、戦いの結果は遅れて出て、進軍と編成は通らないことがあります。`;
  return { hidden: false, text, reread: false, settling: s.state };
}

/** The re-read button's words. */
export const rereadLabel = () => L`最新の状態を読み直す`;
