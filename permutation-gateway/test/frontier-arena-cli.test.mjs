// AI General arena, Phase 1: the command line (scripts/ai-general.mjs) end to end over a scripted world served by a
// JSON-RPC + herald stand-in (test/fixtures/arena-world.mjs): register → admit → (a world ran: arena.json +
// arena-events.jsonl as the launcher writes them) → card (lines derived from the node, checked: tier A) → a third
// party's check-card (A again; a tampered file → C) → the hall file. Temp dir only; no port, no key, no chain.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { main } from '../scripts/ai-general.mjs';
import { arenaWorld, SEASON_ID } from './fixtures/arena-world.mjs';
import { surfaceProblems } from '../src/frontier/arena/hall.mjs';
import { startArenaWorld } from '../src/frontier/arena/arena-world.mjs';
import { createRelayArenaGate, readArenaCaps } from '../src/frontier/arena/relay-caps.mjs';

const T0 = Date.UTC(2026, 11, 11, 2);

test('ai-general.mjs: register → admit → card → check-card → hall, over a node stand-in; refusals exit by name', async t => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'wylls-arena-cli-'));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const w = arenaWorld();
  const reg = path.join(tmp, 'generals.json');
  const said = [];
  const run = (args, now = T0) => main(args, { now, out: s => said.push(JSON.parse(s)), fetch: w.fetch });
  assert.equal(await run(['register', '--register', reg, '--creator', 'kai', '--play-key', w.gen.wallet, '--name', '風林', '--motto', '静かなること林の如し']), 0);
  const id = said.at(-1).id;
  assert.match(id, /^G-/);
  await assert.rejects(run(['register', '--register', reg, '--creator', 'kai', '--play-key', w.gen.wallet, '--name', 'NFT将軍']), e => e.code === 'SurfaceWord');
  await assert.rejects(run(['register', '--register', reg, '--creator', 'kai']), e => e.code === 'Usage');
  const node = ['--rpc', 'http://127.0.0.1:41509', '--herald', 'http://127.0.0.1:41506', '--program', w.program, '--season-id', String(SEASON_ID)];
  // Q-AIM-17: no admission before one smoke match; the next world gives the General a smoke slot
  await assert.rejects(run(['admit', '--register', reg, '--id', id]), e => e.code === 'SmokeMatchRequired');
  await run(['list', '--register', reg]);
  assert.deepEqual(said.at(-1).nextWorld.map(g => [g.id, g.smoke]), [[id, true]]);
  const smokeDir = path.join(tmp, 'smoke-1'); mkdirSync(smokeDir);
  const smokeArena = startArenaWorld({ dir: smokeDir, lineup: said.at(-1).nextWorld, register: reg, now: () => T0 });
  // (F-D2: the gate counts only the General's own order — scripted here, no key: the relay itself checks the signature)
  const own = body => (body?.own === true ? { ok: true, digest: String(body.n).padStart(64, '0') } : { ok: false });
  let n = 0;
  const actOnce = g => { g.before('/f/local-play/act/context'); const r = g.before('/f/local-play/act/submit', { own: true, n: n++ }); g.settle(r.ticket, true); };
  const sg = createRelayArenaGate(readArenaCaps(smokeArena.capsFileFor(w.gen.wallet)), { now: () => T0, scriptedOwner: own }); actOnce(sg);
  const smokeCard = path.join(tmp, 'smoke-card.json');
  await run(['card', '--register', reg, '--id', id, '--world-dir', smokeDir, '--nation', '0', '--out', smokeCard, ...node], T0 + 1800_000);
  assert.equal(JSON.parse(readFileSync(smokeCard, 'utf8')).match.smoke, true, 'a smoke match card is marked (never rated)');
  await run(['smoke-pass', '--register', reg, '--card', smokeCard, ...node]);
  assert.deepEqual([said.at(-1).tier, said.at(-1).smoke.version], ['A', 1]);
  await run(['admit', '--register', reg, '--id', id]);
  await run(['showcase', '--register', reg, '--id', id, '--banner', 'laurel']);
  await run(['list', '--register', reg]);
  assert.deepEqual(said.at(-1).nextWorld.map(g => g.id), [id]);
  assert.equal(said.at(-1).nextWorld[0].smoke, undefined);
  assert.equal(said.at(-1).launcher, `--ai-generals ${reg}`);
  // the world the launcher ran (its arena side, as startArenaWorld writes it; three acts, no timeout)
  const dir = path.join(tmp, 'world-1'); mkdirSync(dir);
  const arena = startArenaWorld({ dir, lineup: [{ id, playKey: w.gen.wallet, creator: 'kai' }], register: reg, now: () => T0 });
  // (the General's RELAY gate, as `--arena-caps` builds it — Q-V703-1 (b); its counts are what the card reads — Q-V703-6)
  const gate = createRelayArenaGate(readArenaCaps(arena.capsFileFor(w.gen.wallet)), { now: () => T0, scriptedOwner: own });
  for (let i = 0; i < 3; i++) actOnce(gate);
  // (F-D2: another process's posts to the same relay are not this General's: refused, not counted, not on the card)
  for (let i = 0; i < 5; i++) { gate.before('/f/local-play/act/context'); assert.equal(gate.before('/f/local-play/act/submit', {}).error, 'ArenaOrderNotOwn'); }
  const cardFile = path.join(tmp, 'card.json');
  await assert.rejects(run(['card', '--register', reg, '--id', id, '--world-dir', dir, '--nation', '0', '--goal', 'won', ...node]), e => e.code === 'Usage');
  await run(['card', '--register', reg, '--id', id, '--world-dir', dir, '--nation', '0', '--goal', 'achieved', '--out', cardFile, ...node], T0 + 3600_000);
  const card = JSON.parse(readFileSync(cardFile, 'utf8'));
  assert.deepEqual([card.tier, card.lines.map(l => l.kind), card.fairPlay.acts, card.match.world, card.match.season], ['A', ['joined', 'reinforcement', 'capture'], 3, 'world-1', `${w.program}:${SEASON_ID}`]);
  // Q-AIM-3 (c): the nation's result — keeps held at the end, counted from the node (1 of 1), and the judge's goal word
  assert.deepEqual(card.match.result, { keepsHeld: 1, keepsTotal: 1, goal: 'achieved' });
  assert.deepEqual(card.checks.nation, { ok: true, problems: [] });
  // a third party: the same card re-checked from the node → A; without a node → C; edited → C
  const recheck = path.join(tmp, 'recheck.json');
  await run(['check-card', '--card', cardFile, '--out', recheck, ...node]);
  assert.equal(JSON.parse(readFileSync(recheck, 'utf8')).tier, 'A');
  await run(['check-card', '--card', cardFile]);
  assert.equal(said.at(-1).tier, 'C');
  const edited = path.join(tmp, 'edited.json');
  writeFileSync(edited, JSON.stringify({ ...card, fairPlay: { ...card.fairPlay, timeouts: 0, acts: 99 } }));
  await run(['check-card', '--card', edited, ...node]);
  assert.deepEqual([said.at(-1).tier, said.at(-1).checks.idOk], ['C', false]);
  // a season verifier PASS of another season does not make B
  const report = path.join(tmp, 'verify.json');
  writeFileSync(report, JSON.stringify({ verdict: 'PASS', season: '8', program: w.program, mutated_build: false }));
  await run(['check-card', '--card', cardFile, '--season-verifier', report]);
  assert.equal(said.at(-1).tier, 'C');
  writeFileSync(report, JSON.stringify({ verdict: 'PASS', season: String(SEASON_ID), program: w.program, mutated_build: false }));
  await run(['check-card', '--card', cardFile, '--season-verifier', report]);
  assert.equal(said.at(-1).tier, 'B');
  // a General that did not play in the world gets no card of it
  await run(['register', '--register', reg, '--creator', 'mio', '--play-key', 'C676sUVBzYBPsrUhf931tBwdM4XczCaG4jpChGnmMSwJ', '--name', '火山']);
  await assert.rejects(run(['card', '--register', reg, '--id', said.at(-1).id, '--world-dir', dir, '--nation', '1', ...node]), e => e.code === 'NotInWorld');
  // the hall
  const hall = path.join(tmp, 'hall.json');
  await run(['hall', '--register', reg, '--cards', recheck, '--out', hall]);
  const h = JSON.parse(readFileSync(hall, 'utf8'));
  assert.deepEqual([h.cards.length, h.cards[0].tier, h.generals.find(g => g.id === id).showcase.banner, surfaceProblems(h).length], [1, 'A', 'laurel', 0]);
  await assert.rejects(run(['nope']), e => e.code === 'Usage');
});
