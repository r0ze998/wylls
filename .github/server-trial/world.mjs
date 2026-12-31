// world.mjs REPO : the made-up world behind the services: its chain on 127.0.0.1:8899, and on :8898 the lane's own stand-in for the read server
// (bootstrap/rehearsal/programs.mjs), which the stand-in under the real unit asks (standin.py). Nothing here is real, and no key is made.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const R = path.resolve(process.argv[2]), F = path.join(R, 'scripts/devnet/test/fixtures'), ROOT = process.env.WYLLS_REHEARSAL_ROOT ?? '/', [CHAIN, WORLD] = [process.env.TRIAL_CHAIN_PORT ?? 8899, process.env.TRIAL_WORLD_PORT ?? 8898].map(Number);
const { chainFetch, freezeWorld, GENESIS, PROGRAM } = await import(pathToFileURL(path.join(F, 'freeze-world.mjs')).href);
const world = freezeWorld({ minutes: 1000, stopAt: Infinity }), t0 = Date.now(), answer = chainFetch(world, { get now() { return GENESIS + 600 * 60 + Math.floor((Date.now() - t0) / 1000); } }, { sol: () => [5, 5, 5, 5] });
http.createServer((q, r) => {
  let t = ''; q.on('data', (d) => { t += d; });
  q.on('end', async () => {
    let a; try { a = await (await answer(q.url, { body: t })).json(); } catch { a = { jsonrpc: '2.0', id: 1, error: { code: -32601, message: 'not in the made-up chain' } }; }
    r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(a));
  });
}).listen(CHAIN, '127.0.0.1');
const { origin } = JSON.parse(fs.readFileSync(path.join(R, 'scripts/devnet/worlds/world-4.json'), 'utf8'));
const rel = path.join(ROOT, 'opt/wylls/releases'), web = [R, ...(fs.existsSync(rel) ? fs.readdirSync(rel).map((d) => path.join(rel, d, 'src')) : [])].map((d) => path.join(d, 'permutation-server/web')).find((d) => fs.existsSync(path.join(d, 'frontier'))); // (the stage's clone need not hold the page)
const c = spawn(process.execPath, [path.join(R, 'scripts/devnet/production/bootstrap/rehearsal/programs.mjs'), 'frontier-herald', '--program', PROGRAM, '--season', '4', '--cluster', 'devnet', '--rpc', 'https://rpc.trial.invalid/made-up',
  '--web', web, '--data', path.join(ROOT, 'var/lib/wylls/herald/data'), '--listen', `127.0.0.1:${WORLD}`, '--relay', '127.0.0.1:1', '--keeper-health', path.join(ROOT, 'run/wylls/keeper/health.json'), '--origin', origin.signature],
{ stdio: 'inherit', env: { ...process.env, WYLLS_REHEARSAL_ROOT: ROOT, WYLLS_REHEARSAL_FIXTURES: F } });
c.on('exit', (code) => { console.error(`the stand-in for the read server ended (${code})`); process.exit(1); });
const owner = Number(process.env.WYLLS_REHEARSAL_OWNER); // (only on the checker's own machine: it ends with its driver)
if (owner) setInterval(() => { try { process.kill(owner, 0); } catch { c.kill(); process.exit(0); } }, 1000);
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { c.kill(); process.exit(0); });
