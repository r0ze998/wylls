// AI General arena, Phase 1: one local TEST world's arena side, for the launcher (local-play-launcher.mjs
// `--ai-generals <register.json>`). The register's lineup becomes the world's external residents (the ⑤B path, a
// General = an external resident: its own key, its own relay pinned to it, its own public proxy); this module adds
// what the arena needs on top: `arena.json` beside the world (who played as which General, the caps in force) and one
// fair-play gate per General's proxy, whose events go to `arena-events.jsonl` (the 戦績カード's fairPlay summary).
// Nothing reaches the page; nothing here holds a key.
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { arenaLineup } from './generals.mjs';
import { ARENA_FAIRPLAY, createFairPlayGate } from './fairplay.mjs';

export const ARENA_WORLD_SCHEMA = 'wylls-arena-world-v1';

/** `--ai-generals <file>` → the lineup `[{id, playKey, creator}]` (admitted Generals, one per creator), or a refusal code. */
export function lineupFromRegisterFile(file, read = f => readFileSync(f, 'utf8')) {
  let reg;
  try { reg = JSON.parse(read(file)); } catch { return { error: 'InvalidAiGenerals' }; }
  let lineup;
  try { lineup = arenaLineup(reg); } catch { return { error: 'InvalidAiGenerals' }; }
  if (!lineup.length) return { error: 'NoAdmittedGenerals' };
  return { lineup: Object.freeze(lineup.map(x => Object.freeze({ ...x }))) };
}

/**
 * The arena side of one world: writes `arena.json` (flag wx: one per world) and returns `gateFor(playKey)` — the
 * fair-play gate of that General's proxy, logging to `arena-events.jsonl`.
 */
export function startArenaWorld({ dir, lineup, register, now = () => Date.now(), limits = ARENA_FAIRPLAY }) {
  const byKey = new Map(lineup.map(g => [g.playKey, g]));
  const events = path.join(dir, 'arena-events.jsonl');
  writeFileSync(path.join(dir, 'arena.json'), JSON.stringify({ schema: ARENA_WORLD_SCHEMA, test_only: true, register, startedAt: now(), generals: lineup, limits, personCaps: { actsPerDay: limits.actsPerDay, oneActionPerTurn: true } }), { flag: 'wx' });
  const log = e => { try { appendFileSync(events, JSON.stringify(e) + '\n'); } catch { /* the log never refuses a play */ } };
  return Object.freeze({
    events,
    /** (owner Q-AIM-8 "equal caps") the person's proxy gate: the same daily allowance, no action timeout (a page waits for its owner). */
    personGate(wallet) {
      return createFairPlayGate({ generalId: 'person', limits: { ...limits, actionTimeoutMs: Number.MAX_SAFE_INTEGER }, now, onEvent: e => log({ ...e, person: wallet }) });
    },
    gateFor(playKey) {
      const g = byKey.get(playKey);
      if (!g) return null;
      return createFairPlayGate({ generalId: g.id, limits, now, onEvent: log });
    },
  });
}

/** The events of one General in a world's `arena-events.jsonl`. */
export function arenaEventsOf(text, generalId) {
  return String(text).split('\n').filter(Boolean).flatMap(l => { try { const e = JSON.parse(l); return e.general === generalId ? [e] : []; } catch { return []; } });
}
