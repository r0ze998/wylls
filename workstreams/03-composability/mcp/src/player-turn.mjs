// (2026-12-26, launch) ONE PLAYER, SEVERAL CLIENTS ON ONE COMPUTER. An AI program starts a bridge for each of its windows
// (Claude Code: one a session), and without `--dir` all of them use the same folder: the same two test keys, so the same
// player. Each bridge keeps that player's journal, day's count and marches in its memory and writes them whole. Side by
// side, two of them sent two orders in one turn and twice the player's own limit a day, and neither knew of the other's.
//
// So a player's folder has a turn: one call of a play tool at a time, whichever client makes it; and a bridge that finds
// the files written by another client since its own last call reads them again before it goes on. Reads of the world, and a
// client that only starts, take no turn. KEY-FREE, node built-ins only: the turn's file holds a process id and a time.
import { closeSync, mkdirSync, openSync, readFileSync, renameSync, statSync, unlinkSync, writeSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';

/** How long a call waits for another client's call to end. Many clients give a tool call up after 60 seconds: half of that is left for the call itself. */
export const TURN_WAIT_MS = 30_000;
/** No call lasts this long: an older turn was left behind, whoever has its process id now. */
export const TURN_OLD_MS = 600_000;
/** What a bridge keeps of its player (state-store.mjs; ⑬ devnet/transport.mjs and march.mjs). */
const FILES = ['state.json', 'devnet-budget.json', 'devnet-sigs.json', 'devnet-marches.json'];
const running = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e?.code !== 'ESRCH'; } };

/** → `{alone(fn)}`: runs `fn({changed})` while no other client of the player in `dir` is at work. `changed`: the files are not as this client left them (another one was at work since), or this is its first call. */
export function playerTurn(dir, { waitMs = TURN_WAIT_MS, oldMs = TURN_OLD_MS, everyMs = 200, now = () => Date.now(), alive = running } = {}) {
  const file = path.join(dir, 'bridge.turn');
  let seen = null, empty = 0;
  const written = () => FILES.map(f => { try { const s = statSync(path.join(dir, f)); return `${s.ino}-${s.size}-${s.mtimeMs}`; } catch { return '-'; } }).join(' ');
  const read = f => { try { return readFileSync(f, 'utf8'); } catch { return null; } };

  /** → what this client wrote into the turn it took, or null: another one has it. */
  function take() {
    const mine = `${process.pid} ${now()} ${randomBytes(6).toString('hex')}`;
    let fd = null;
    try { fd = openSync(file, 'wx', 0o600); } catch (e) { if (e?.code !== 'EEXIST') throw e; }
    if (fd !== null) {
      // (a full disk: an empty turn is not left there)
      try { writeSync(fd, mine); } catch (e) { try { unlinkSync(file); } catch { /* gone already */ } throw e; } finally { closeSync(fd); }
      return mine;
    }
    const had = read(file);
    if (had === null) return null;   // (given back in this moment)
    // (nothing in it yet: it is being written; still nothing after ten looks: its program ended in between)
    empty = had === '' ? empty + 1 : 0;
    const [pid, at] = had.split(' ').map(Number);
    if (had === '' ? empty < 10 : alive(pid) && now() - at < oldMs) return null;
    // left behind by a program that was ended in the middle of a call. Of two clients that find it so, the slower one moves
    // the turn that the quicker one has taken by now: it looks at what it moved, and puts that back
    const aside = `${file}.${process.pid}`;
    try { renameSync(file, aside); if (read(aside) === had) unlinkSync(aside); else renameSync(aside, file); } catch { /* the other one was quicker */ }
    return null;
  }

  return {
    async alone(fn) {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      const end = now() + waitMs;
      let mine = take();
      while (mine === null) {
        if (now() >= end) throw Object.assign(new Error('another client of this player on this computer (another window of your AI program, or another program) is in the middle of a call; nothing was done here: ask again in a moment'), { code: 'PlayerBusy', retryable: true });
        await new Promise(r => setTimeout(r, everyMs));
        mine = take();
      }
      try { return await fn({ changed: written() !== seen }); }
      finally { seen = written(); if (read(file) === mine) try { unlinkSync(file); } catch { /* gone already */ } }
    },
  };
}
