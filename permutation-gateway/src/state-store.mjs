// The season state file's store (JSON, one file, written by rename), on its own: node: builtins only — no key code and
// no package. It was part of config.mjs, whose import of the client's key storage (client/src/keys.mjs → @solana/web3.js)
// then rode along with every reader of a state file: the resident's journal (workstreams/13-citizens resident.mjs,
// local/journal.mjs) could not even be imported in a checkout without node_modules (p2-w4-ai-residents-live-soak,
// 2026-12-23: the key-free devnet job runs with no npm install). config.mjs re-exports it; nothing else changed.
import { randomBytes } from 'node:crypto';
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/**
 * The season state (JSON) of one gateway, in one file. Every writer gets the
 * store explicitly, so a gateway (or script) with `--state` never writes
 * another season's file. `state` is the live object shared by the server,
 * the crank and the routes; `save()` writes it atomically.
 */
export function createStateStore(file) {
  return {
    file,
    state: null,
    /** Read the file (null if there is none). */
    load() {
      this.state = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
      return this.state;
    },
    /** Write `state` (and make it the live state). */
    save(state = this.state) {
      if (!state) throw new Error('no season state to save');
      mkdirSync(path.dirname(file), { recursive: true });
      const tmp = `${file}.${process.pid}.${randomBytes(8).toString('hex')}.tmp`;
      try {
        const fd = openSync(tmp, 'wx', 0o600);
        try {
          writeFileSync(fd, JSON.stringify(state, null, 2));
          fsyncSync(fd);
        } finally { closeSync(fd); }
        renameSync(tmp, file);
        const dir = openSync(path.dirname(file), 'r');
        try { fsyncSync(dir); } finally { closeSync(dir); }
      } catch (e) {
        try { unlinkSync(tmp); } catch { /* renamed or absent */ }
        throw e;
      }
      this.state = state;
      return state;
    },
    /**
     * Take away the copies that a writer killed in the middle of `save` left beside the file; nothing else ever would. For the
     * file's one writer, at its start.
     */
    dropLeftCopies() {
      const dir = path.dirname(file), name = `${path.basename(file)}.`;
      let all = [];
      try { all = readdirSync(dir); } catch { /* no folder yet */ }
      for (const n of all) {
        if (!n.startsWith(name) || !/^\d+\.[0-9a-f]{16}\.tmp$/.test(n.slice(name.length))) continue;
        try { unlinkSync(path.join(dir, n)); } catch { /* no file, or gone by now */ }
      }
    },
  };
}
