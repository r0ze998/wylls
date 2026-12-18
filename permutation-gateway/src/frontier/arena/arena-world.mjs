// AI General arena, Phase 1: one local TEST world's arena side, for the launcher (local-play-launcher.mjs
// `--ai-generals <register.json>`). The register's lineup becomes the world's external residents (the ⑤B path, a
// General = an external resident: its own key, its own relay pinned to it, its own public proxy); this module adds
// what the arena needs on top: `arena.json` beside the world (who played as which General, the caps in force) and one
// CAPS FILE per relay (owner Q-V703-1 (b), 2026-12-11: the caps live in the relay — relay-caps.mjs; the launcher
// starts each General's relay, and the person's, with `--arena-caps <file>`). The daily count is summed per General
// across all worlds in the register's ledger (`<register>.acts.d/` (append-only, hash-chained; F-D3), Q-V703-2 (c)); events go to
// `arena-events.jsonl` with per-type counts in `arena-counts-<id>.json` (Q-V703-6). Nothing reaches the page; nothing
// here holds a key.
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { arenaLineup, GENERAL_REGISTER_SCHEMA, noteWorldStart } from './generals.mjs';
import { ARENA_FAIRPLAY } from './fairplay.mjs';
import { capsFor } from './relay-caps.mjs';
import { ledgerFileOf, readChain } from './act-ledger.mjs';
import { createGeneralSight } from './fog-sight.mjs';
import { createHerald } from '../../../../permutation-server/web/frontier/herald.mjs';

export const ARENA_WORLD_SCHEMA = 'wylls-arena-world-v1';

/** `--ai-generals <file>` → the lineup `[{id, playKey, creator, smoke?}]` (one per creator), or a refusal code. */
export function lineupFromRegisterFile(file, read = f => readFileSync(f, 'utf8')) {
  let reg;
  try { reg = JSON.parse(read(file)); } catch { return { error: 'InvalidAiGenerals' }; }
  let lineup;
  try { lineup = arenaLineup(reg); } catch { return { error: 'InvalidAiGenerals' }; }
  if (!lineup.length) return { error: 'NoAdmittedGenerals' };
  return { lineup: Object.freeze(lineup.map(x => Object.freeze({ ...x }))) };
}

/**
 * Write `lastWorldStartedAt` on each General in `lineup` inside the register file (Q-F703T-1 (a)). A path that is
 * missing or not a register is left alone (the relay tests pass the ledger's path before any register exists). A
 * register that cannot be written fails the world start: the next lineup would otherwise keep the old idle order.
 */
function recordWorldStart(file, lineup, now) {
  if (typeof file !== 'string' || !existsSync(file)) return;
  let reg;
  try { reg = JSON.parse(readFileSync(file, 'utf8')); } catch { return; }
  if (!reg || reg.schema !== GENERAL_REGISTER_SCHEMA) return;
  noteWorldStart(reg, lineup, { now });
  const tmp = `${file}.tmp-${process.pid}`;
  writeFileSync(tmp, JSON.stringify(reg, null, 1) + '\n');
  renameSync(tmp, file);
}

/**
 * The arena side of one world: writes `arena.json` (flag wx: one per world) and returns the caps file of each relay:
 * `capsFileFor(playKey)` (a General's) and `personCapsFile(wallet)` (the person's: Q-AIM-8 equal caps, no staleness window).
 * Also records each lineup General's last world start on the register (Q-F703T-1 (a)), when `register` is a register file.
 */
export function startArenaWorld({ dir, lineup, register, now = () => Date.now(), limits = ARENA_FAIRPLAY }) {
  const startedAt = now();
  recordWorldStart(register, lineup, startedAt);
  const byKey = new Map(lineup.map(g => [g.playKey, g]));
  const ledger = ledgerFileOf(register);
  writeFileSync(path.join(dir, 'arena.json'), JSON.stringify({ schema: ARENA_WORLD_SCHEMA, test_only: true, register, startedAt, generals: lineup, limits, ledger,
    personCaps: { actsPerDay: limits.actsPerDay, oneActionPerTurn: true }, capsAt: 'relay' }), { flag: 'wx' });
  // (F-D3) the head of a key's ledger chain now — the relay refuses a later shorter or different chain; a chain already
  // broken now is passed on as `{tampered}` (that key's relay refuses its counted actions; the world still starts)
  const anchorOf = key => { try { return readChain(ledger, key).head; } catch (e) { return { tampered: String(e.message).slice(0, 300) }; } };
  const write = (name, caps) => { const f = path.join(dir, name); writeFileSync(f, JSON.stringify(caps), { flag: 'wx' }); return f; };
  return Object.freeze({
    events: path.join(dir, 'arena-events.jsonl'), ledger,
    capsFileFor(playKey) {
      const g = byKey.get(playKey);
      return g ? write(`arena-caps-${g.id}.json`, capsFor({ id: g.id, ledgerKey: g.id, limits, ledger, dir, ledgerAnchor: anchorOf(g.id) })) : null;
    },
    /** (Q-V703-3 (b)) the fog of a General's proxy, over the world's herald at `heraldBase` (built, not live-verified). */
    sightFor(playKey, heraldBase) { return byKey.has(playKey) ? createGeneralSight({ wallet: playKey, herald: createHerald({ base: heraldBase, fetch: (...a) => globalThis.fetch(...a) }), now }) : null; },
    personCapsFile(wallet) { return write('arena-caps-person.json', capsFor({ id: 'person', ledgerKey: `person:${wallet}`, person: true, limits, ledger, dir, ledgerAnchor: anchorOf(`person:${wallet}`) })); },
  });
}

/** The events of one General in a world's `arena-events.jsonl` (lines are capped — prefer event-log.mjs readCounts). */
export function arenaEventsOf(text, generalId) {
  return String(text).split('\n').filter(Boolean).flatMap(l => { try { const e = JSON.parse(l); return e.general === generalId ? [e] : []; } catch { return []; } });
}
