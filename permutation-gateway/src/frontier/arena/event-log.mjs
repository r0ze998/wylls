// AI General arena: the fair-play event log of one General (or of the person) in one world — owner Q-V703-6 (a),
// 2026-12-11: per-type counts are always kept, and at most EVENT_LOG_MAX_LINES lines per General go to the shared
// `arena-events.jsonl`. The counts are this writer's own file (`arena-counts-<id>.json`, written only by the one relay
// that serves that General), so a flood of requests cannot fill the disk and the 戦績カード still gets exact counts.
import { appendFileSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const EVENT_LOG_MAX_LINES = 10_000;
const safeId = id => { if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new Error(`event log: bad id ${id}`); return id; };
export const countsFile = (dir, id) => path.join(dir, `arena-counts-${safeId(id)}.json`);

/** The counts of `id` in world `dir`: `{id, lines, byType, truncated}` (zeros when none). */
export function readCounts(dir, id) {
  const f = countsFile(dir, id);
  if (!existsSync(f)) return { id, lines: 0, byType: {}, truncated: false };
  try { const c = JSON.parse(readFileSync(f, 'utf8')); return { id, lines: c.lines | 0, byType: c.byType ?? {}, truncated: !!c.truncated }; } catch { return { id, lines: 0, byType: {}, truncated: false }; }
}

/** The writer: `write(event)` counts it by `event.type` and appends it while under the line cap. Never throws. */
export function createEventLog({ dir, id, maxLines = EVENT_LOG_MAX_LINES }) {
  const events = path.join(dir, 'arena-events.jsonl'), file = countsFile(dir, id);
  const c = readCounts(dir, id);
  const save = () => { const tmp = `${file}.tmp`; writeFileSync(tmp, JSON.stringify({ id, lines: c.lines, byType: c.byType, truncated: c.truncated })); renameSync(tmp, file); };
  return Object.freeze({
    write(e) {
      try {
        const t = String(e?.type ?? 'other');
        c.byType[t] = (c.byType[t] ?? 0) + 1;
        if (c.lines < maxLines) { appendFileSync(events, JSON.stringify(e) + '\n'); c.lines++; } else c.truncated = true;
        save();
      } catch { /* the log never refuses a play */ }
    },
    counts: () => ({ id, lines: c.lines, byType: { ...c.byType }, truncated: c.truncated }),
  });
}
