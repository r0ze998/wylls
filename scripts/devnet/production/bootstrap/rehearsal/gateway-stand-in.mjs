// The gateway's place in the rehearsal. The real server.mjs makes the paying wallets from its seed as its first act, and the
// rehearsal makes no key. So: the REAL settings reader of the release judges the unit's own command line, every file it names is
// opened, and then this answers what the move and the watch ask. The gateway itself is proven by its own tests.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const [server, ...argv] = process.argv.slice(2);
const { loadFrontierConfig } = await import(pathToFileURL(path.join(path.dirname(server), 'config.mjs')).href);
const cfg = loadFrontierConfig(argv, process.env);
const flag = (k) => argv[argv.indexOf(k) + 1];
for (const k of ['--keeper-token-file', '--master-seed-file', '--operator-token-file', '--world-goals-file']) if (!fs.readFileSync(flag(k)).length) throw new Error(`${k} is empty`);
for (const f of ['relay-state.json', 'invite.secret']) fs.accessSync(path.join(flag('--data-dir'), f), fs.constants.R_OK | fs.constants.W_OK);
const say = (r, code, body) => { r.writeHead(code, { 'content-type': 'application/json' }); r.end(JSON.stringify(body)); };
const answer = (q, r) => { const p = q.url.split('?')[0]; if (p === '/f/goals/state') say(r, 200, JSON.parse(fs.readFileSync(flag('--world-goals-file'), 'utf8'))); else if (p === '/f/sponsor/join') say(r, 200, { on: true, resetsAt: Math.floor(Date.now() / 1000) + 3600, available: true, requireGuest: true }); else if (p === '/f/relay') say(r, 200, { blockhash: `made-up-${Date.now()}`, lastValidBlockHeight: 1 }); else say(r, 404, { error: 'NotHere' }); };
http.createServer(answer).listen(cfg.port, '127.0.0.1');
http.createServer(answer).listen(cfg.publicPort, '127.0.0.1', () => console.log(`stand-in gateway: settings read, program ${cfg.programId}, season ${cfg.seasonId}`));
