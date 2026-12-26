// ONE PROCESS PER FOLDER (launch-lane3, 2026-12-26; found by the lane's checker). A resident's day — how many orders and
// marches it has sent, when the last one left, which one still has no answer — is kept in its `--dir`: read once at the
// start, then written from memory. Two processes over one folder would each count for themselves and together pass the
// daily limits and the turns between two marches. So the second one does not start, and says why.
//
// `<dir>/resident.lock` (0600) names its holder (process, machine, since when, a token drawn at the start); the file's own
// time is when the holder was last seen: it touches it every BEAT_MS, and takes it away at the end of its run. One that was
// left behind blocks nobody for good:
//   its process is gone (on this machine)                      taken over at once
//   the number belongs to some process now, or the holder is   taken over once nobody has touched the file for STALE_MS and
//   on another machine: this one cannot tell                   for one more beat, watched (a machine that has just woken up
//                                                              from sleep looks like that for a moment, and is not)
// A holder that finds another's token in the file (it was deleted by hand while the resident ran, and a second one was
// started) stops itself.
import { openSync, writeSync, closeSync, readFileSync, statSync, unlinkSync, utimesSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import path from 'node:path';

export const LOCK_FILE = 'resident.lock', BEAT_MS = 30_000, STALE_MS = 120_000;
/** After taking the file: long enough for a second starter that judged the same old lock to have acted, so exactly one goes on. */
const SETTLE_MS = 500;
/** Whether a process of this number lives here (signal 0 asks, it stops nothing; "not yours" is alive too). */
const lives = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e?.code === 'EPERM'; } };

/**
 * Take `dir` for this process → `{release(), beat()}`, or throw `ResidentFolderInUse` with the reason in words.
 * `onLost`: another process holds the folder now (see above). The rest is the tests' to replace.
 */
export async function lockFolder(dir, { onLost = () => {}, now = () => Date.now(), wait = ms => new Promise(r => setTimeout(r, ms)), alive = lives, host = hostname(), pid = process.pid } = {}) {
  const file = path.join(dir, LOCK_FILE), token = randomUUID();
  const read = () => {
    let at, text;
    try { at = statSync(file).mtimeMs; text = readFileSync(file, 'utf8'); } catch { return null; }
    let v = null; try { v = JSON.parse(text); } catch { /* being written, or not a lock: judged by its time alone */ }
    return { at, token: v?.token ?? text, pid: v?.pid ?? null, host: v?.host ?? null, since: v?.since ?? null };
  };
  const make = () => {
    let fd; try { fd = openSync(file, 'wx', 0o600); } catch (e) { if (e?.code === 'EEXIST') return false; throw e; }
    try { writeSync(fd, `${JSON.stringify({ pid, host, since: new Date(now()).toISOString(), token })}\n`); } finally { closeSync(fd); }
    return true;
  };
  const inUse = h => Object.assign(new Error(`another resident is running in this folder (process ${h?.pid ?? 'unknown'} on ${h?.host ?? 'unknown'}, since ${h?.since ?? 'unknown'}; ${LOCK_FILE}). What it sent today is counted here, so a folder is for one process: stop that one first, or give this one a --dir of its own`), { code: 'ResidentFolderInUse' });
  for (let n = 0; !make(); n++) {
    const h = read();
    if (!h) continue;                                       // (let go this very moment)
    if (n > 4) throw inUse(h);
    // (this process's own number on this machine: whoever wrote it is gone, or the number would not be free)
    const gone = h.host === host && Number.isInteger(h.pid) && (h.pid === pid || !alive(h.pid));
    if (!gone) {
      if (Math.abs(now() - h.at) < STALE_MS) throw inUse(h);
      await wait(BEAT_MS + 5_000);
      const later = read();
      if (later && (later.at !== h.at || later.token !== h.token)) throw inUse(later);
    }
    if (read()?.token === h.token) try { unlinkSync(file); } catch { /* another starter was faster: the next round finds its lock */ }
  }
  await wait(SETTLE_MS);
  if (read()?.token !== token) throw inUse(read());
  const beat = () => {
    const h = read();
    if (h && h.token !== token) { clearInterval(timer); onLost(); return false; }
    try { if (h) utimesSync(file, new Date(now()), new Date(now())); else make(); } catch { /* the next beat tries again */ }
    return true;
  };
  const timer = setInterval(beat, BEAT_MS); timer.unref?.();
  return Object.freeze({ beat, release() { clearInterval(timer); if (read()?.token === token) try { unlinkSync(file); } catch { /* gone already */ } } });
}
