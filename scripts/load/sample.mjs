// v1-load-test: RSS / CPU / open TCP sockets of the stack's processes (`ps`, `lsof`), read only.
import { execFile } from 'node:child_process';
import { sleep } from './lib.mjs';

const round = x => Math.round(x * 100) / 100;
// ------------------------------------------------------------------ process samples

const run = (cmd, args) => new Promise(resolve => execFile(cmd, args, { timeout: 10_000, maxBuffer: 16 << 20 }, (e, out) => resolve(e ? '' : String(out))));

/** `ps` for these PIDs: {pid: {rssMb, cpu}} (missing = exited). */
export async function psSample(pids) {
  const out = {};
  if (!pids.length) return out;
  const text = await run('ps', ['-o', 'pid=,rss=,%cpu=', '-p', pids.join(',')]);
  for (const line of text.trim().split('\n')) {
    const [pid, rss, cpu] = line.trim().split(/\s+/).map(Number);
    if (pid) out[pid] = { rssMb: round(rss / 1024), cpu };
  }
  return out;
}

/** Open TCP sockets per PID (`lsof -a -p PID -i TCP`). */
export async function socketCount(pid) {
  const text = await run('lsof', ['-nP', '-a', '-p', String(pid), '-iTCP']);
  return Math.max(0, text.trim().split('\n').length - 1);
}

/** Sample `pids` every `everyMs` until stop(); returns {stop(): Promise<{byPid: {pid: {rssMb, cpu, sockets}}}>}. */
export function sampler(pids, { everyMs = 2_000 } = {}) {
  const rows = Object.fromEntries(pids.map(p => [p, { rss: [], cpu: [], sockets: [] }]));
  let stopped = false;
  const tick = async () => {
    const ps = await psSample(pids);
    await Promise.all(pids.map(async p => {
      if (!ps[p]) return;
      rows[p].rss.push(ps[p].rssMb);
      rows[p].cpu.push(ps[p].cpu);
      rows[p].sockets.push(await socketCount(p));
    }));
  };
  const loop = (async () => { while (!stopped) { await tick(); await sleep(everyMs); } })();
  return {
    async stop() {
      stopped = true;
      await loop;
      await tick();
      const byPid = {};
      for (const [p, r] of Object.entries(rows)) {
        byPid[p] = { rssMbMax: r.rss.length ? Math.max(...r.rss) : null, rssMbEnd: r.rss.at(-1) ?? null, cpuMean: r.cpu.length ? round(r.cpu.reduce((a, b) => a + b, 0) / r.cpu.length) : null,
          cpuMax: r.cpu.length ? Math.max(...r.cpu) : null, socketsMax: r.sockets.length ? Math.max(...r.sockets) : null, samples: r.rss.length };
      }
      return byPid;
    },
  };
}

