// (pt-world-goals-devnet) GET /f/goals/state — the off-chain world-goals judge's answer (devnet-world-goals.mjs), read
// only, on the public listener (the page reads it as `/gw/f/goals/state`). The relay neither judges nor reads the chain
// for it: it serves the judge's answer file (`--world-goals-file`), re-read only when the file changed, and refuses an
// answer that is not a world-goals answer of THIS season with no money and no chain effect.
//
//   404 NotFound              no --world-goals-file (the page shows the goals as planned, not judged)
//   200 {ok: false, code: 'WorldGoalsNotYet', error}
//                             the file is missing or not (yet) a good answer (the judge has not written one). An EXPECTED
//                             state, so not an error status (p2-w4-console-noise-cleanup, 2026-12-23: it was 409, and a
//                             browser logs every non-2xx read as a failed request — World 4's page, whose relay names an
//                             answer file no judge had written, logged one at load and one more every minute). The body
//                             is no goals answer (`ok` false, no `kind`): the page keeps the goals as planned, the MCP
//                             says "not there yet", and the health monitor's goals.gateway check still WARNs on it
//   200 {the answer}          wide-flags.mjs answerOf
import { readFile, stat } from 'node:fs/promises';
import { RouteError } from '../../routes/errors.mjs';

export const WORLD_GOALS_ROUTE = 'GET /f/goals/state';

/** Whether `j` may be served for season `seasonId`: the judge's kind, no money, no chain effect, this season. */
export function servableGoals(j, seasonId) {
  return !!j && typeof j === 'object' && j.ok === true && j.v === 1 && j.kind === 'world-goals' && typeof j.ruleset === 'string'
    && j.effects?.money === 'none' && j.effects?.chain === 'none' && String(j.season?.seasonId) === String(seasonId);
}

/** A reader of the answer file that re-reads it only when its size or mtime changed. */
export function goalsFileReader(file, { statImpl = stat, readImpl = readFile } = {}) {
  let key = null, value = null;
  return async () => {
    let s;
    try { s = await statImpl(file); } catch { key = null; value = null; return null; }
    const k = `${s.size}:${s.mtimeMs}`;
    if (k !== key) {
      try { value = JSON.parse(await readImpl(file, 'utf8')); } catch { value = null; }
      key = k;
    }
    return value;
  };
}

/** The code of the "not judged yet" answer (a 200 whose `ok` is false). */
export const WORLD_GOALS_NOT_YET = 'WorldGoalsNotYet';
/** The "not judged yet" answer: never a goals answer (`servableGoals` and the page's `goodAnswer` both refuse it). */
export const worldGoalsNotYet = () => ({ ok: false, code: WORLD_GOALS_NOT_YET, error: 'the world goals are not judged yet' });

const readers = new Map();
export const worldGoalsRoutes = Object.freeze({
  [WORLD_GOALS_ROUTE]: async ctx => {
    const file = ctx.cfg.worldGoalsFile;
    if (!file) throw new RouteError(404, 'not found', 'NotFound');
    if (!readers.has(file)) readers.set(file, goalsFileReader(file));
    const j = await readers.get(file)();
    if (!servableGoals(j, ctx.cfg.seasonId)) return { body: worldGoalsNotYet() };
    return { body: j };
  },
});
