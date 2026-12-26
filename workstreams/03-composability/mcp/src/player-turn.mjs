// (2026-12-26, launch) ONE PLAYER, SEVERAL CLIENTS ON ONE COMPUTER. An AI program starts a bridge for each of its windows
// (Claude Code: one a session), and without `--dir` all of them use the same folder: the same two test keys, so the same
// player. Each bridge keeps that player's journal, day's count and marches in its memory and writes them whole. Side by
// side, two of them sent two orders in one turn and twice the player's own limit a day, and neither knew of the other's.
//
// So a player's folder has a turn: one call of a play tool at a time, whichever client makes it; and a bridge that finds
// the files written by another client since its own last call reads them again before it goes on. Reads of the world, and a
// client that only starts, take no turn.
//
// The client at work writes a count into the turn's file every other second. A turn that is still the same after a hundred
// looks of another client was left behind: its program was ended, or stands still. Looks are counted, not seconds: when a
// computer wakes from sleep, the client at work writes again before the other one has looked a dozen times. Should one that
// stood still go on after all, its turn is another's by then: it writes no order down any more, and so sends none (`hold`).
// Nor does what it was writing just then go over what the other one wrote: a copy takes the journal's place only in its
// writer's turn (`guarded`), and what lies there half-written when a turn begins is taken away.
// KEY-FREE, node built-ins only: the turn's file holds a process id, where that is one (`placeOf`), and that count.
import { closeSync, mkdirSync, openSync, readdirSync, readFileSync, readlinkSync, renameSync, statSync, unlinkSync, writeSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { hostname } from 'node:os';
import path from 'node:path';

/** How long a call waits for another client's call to end, from its own arrival on. Many clients give a tool call up after 60 seconds: half of that is left for the call itself. */
export const TURN_WAIT_MS = 30_000;
/** How often the client at work says so, and how many looks (one every `TURN_LOOK_MS`) a turn may stay the same before it counts as left behind. */
export const TURN_BEAT_MS = 2_000, TURN_LOOK_MS = 200, TURN_LOOKS = 100;
/** No call lasts this long: one that hangs says no longer that it is at work. */
export const TURN_LONGEST_MS = 600_000;
/** What a bridge keeps of its player (state-store.mjs; ⑬ devnet/transport.mjs and march.mjs). */
const FILES = ['state.json', 'devnet-budget.json', 'devnet-sigs.json', 'devnet-marches.json'];
/** Where a process id says something: on this computer, and on Linux among the programs that see each other (a container or a sandboxed editor counts its own, often under the computer's name). */
export const placeOf = (ids = () => readlinkSync('/proc/self/ns/pid')) => { let own = ''; try { own = ` ${ids()}`; } catch { /* not Linux */ } return encodeURIComponent(`${hostname()}${own}`); };
const HERE = placeOf();
const running = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e?.code !== 'ESRCH'; } };

/**
 * → `{alone(fn, {since, go}), hold()}`. `alone` runs `fn({changed})` while no other client of the player in `dir` is at work;
 * `changed`: the files are not as this client left them (another one was at work since), or this is its first call. `since`:
 * when the call arrived. `go()` is asked before every look at the turn: it throws when the call shall not begin any more.
 * `hold()` throws when the turn of the call at work here has gone to another client. `guarded(store)`: a store
 * (state-store.mjs) that writes in its own turn only.
 */
export function playerTurn(dir, { waitMs = TURN_WAIT_MS, beatMs = TURN_BEAT_MS, everyMs = TURN_LOOK_MS, looks = TURN_LOOKS, longestMs = TURN_LONGEST_MS, alive = running } = {}) {
  const file = path.join(dir, 'bridge.turn');
  let seen = null, mine = null, last = null, same = 0;
  const written = () => FILES.map(f => { try { const s = statSync(path.join(dir, f)); return `${s.ino}-${s.size}-${s.mtimeMs}`; } catch { return '-'; } }).join(' ');
  const read = f => { try { return readFileSync(f, 'utf8'); } catch { return null; } };
  const remove = f => { try { unlinkSync(f); } catch { /* gone already */ } };
  const holds = () => mine !== null && read(file)?.startsWith(mine) === true;
  /** Copies of the player's files that another client had begun when it was ended, or stood still: one that goes on finds its copy gone, and cannot put it over what is written from here on. */
  const dropCopies = () => { for (const n of readdirSync(dir)) if (n.endsWith('.tmp') && FILES.some(f => n.startsWith(`${f}.`))) remove(path.join(dir, n)); };

  /** → what gives the turn back, or null: another client has it. */
  function take() {
    let fd = null;
    try { fd = openSync(file, 'wx', 0o600); } catch (e) { if (e?.code !== 'EEXIST') throw e; }
    if (fd !== null) {
      const words = `${process.pid} ${HERE} ${randomBytes(6).toString('hex')} `;
      // (a full disk: an empty turn is not left there)
      try { writeSync(fd, words); } catch (e) { closeSync(fd); remove(file); throw e; }
      let beats = 0;
      // (into the file it opened, also when that is no longer the one in the folder: another client's turn is never written to)
      const beat = setInterval(() => { beats += 1; if (beats * beatMs < longestMs) try { writeSync(fd, String(beats), words.length); } catch { /* a full disk */ } }, beatMs);
      beat.unref();
      mine = words;
      return () => { const kept = holds(); seen = kept ? written() : null; if (kept) remove(file); mine = null; clearInterval(beat); closeSync(fd); };
    }
    const had = read(file);
    same = had !== null && had === last ? same + 1 : 0; last = had;
    if (had === null) return null;   // (given back in this moment)
    // (a folder may be shared with another computer, or with a container: a process id of theirs says nothing here)
    const [pid, where] = had.split(' ');
    if (!(where === HERE && !alive(Number(pid))) && same < looks) return null;
    // left behind. Of two clients that find it so, the slower one moves the turn that the quicker one has taken by now: it
    // looks at what it moved, and puts that back
    const aside = `${file}.${process.pid}`;
    try { renameSync(file, aside); if (read(aside) === had) unlinkSync(aside); else renameSync(aside, file); } catch { /* the other one was quicker */ }
    return null;
  }

  const hold = () => {
    if (!holds()) throw Object.assign(new Error('this program stood still in the middle of a call, and another client of this player went on meanwhile (play_status shows what it did)'), { code: 'TurnLost', retryable: true });
  };
  return {
    hold,
    // (a disk can take longer for a write than the others wait. So the turn is asked for before it; again when the copy is written, right before that takes the
    //  file's place; and once more at its end, also when it failed: whoever lost the turn meanwhile hears that, and does not send what it has just written down)
    guarded(store) { const { save } = store; store.save = function guardedSave(state) { hold(); try { return save.call(this, state, { beforeReplace: hold }); } finally { hold(); } }; return store; },
    async alone(fn, { since = Date.now(), go = () => {} } = {}) {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      let back = null;
      while (back === null) {
        go();
        back = take();
        if (back !== null) break;
        if (Date.now() - since >= waitMs) throw Object.assign(new Error('another client of this player on this computer (another window of your AI program, or another program) is in the middle of a call; nothing was done here: ask again in a moment'), { code: 'PlayerBusy', retryable: true });
        await new Promise(r => setTimeout(r, everyMs));
      }
      try { dropCopies(); return await fn({ changed: written() !== seen }); } finally { back(); }
    },
  };
}
