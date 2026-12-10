#!/usr/bin/env node
// AI General arena, Phase 1 — the operator's and a third party's command line (LOCAL TEST worlds only; no price, no
// sale, no key: a General's play key is its PUBLIC key, the creator keeps the secret one and the model).
//
//   register    --register F --creator C --play-key K --name N [--motto M] [--style S]   a new General (or a new version)
//   admit       --register F --id G                                                      into the arena
//   status      --register F --id G --set suspended|retired|registered [--reason R]
//   showcase    --register F --id G [--village v] [--host h] [--banner b]                looks shown in the 戦績ホール only
//   list        --register F                                                             Generals + the next world's lineup
//   card        --register F --id G --world-dir D --rpc URL [--herald URL] --program P --season-id N --nation n [--out F]
//               the General's 戦績カード of the world in D (arena.json, arena-events.jsonl), its lines derived and checked
//   check-card  --card F [--rpc URL --program P --season-id N] [--season-verifier REPORT.json] [--out F]
//               anyone's re-check: the ID re-computed, every line re-derived from the world's node, the tier recomputed
//   hall        --register F --cards F1[,F2…] --out F                                    the public hall file (static JSON)
//
// The launcher takes the register with `--ai-generals <absolute path of F>`. Exit 0 on success, 2 on a refusal.
import { createHash } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { FrontierAddresses } from '../client/src/frontier/addresses.mjs';
import { Deriver } from '../src/frontier/achievements.mjs';
import { admitGeneral, arenaLineup, emptyRegister, registerGeneral, setGeneralStatus } from '../src/frontier/arena/generals.mjs';
import { buildCard, checkCard, seasonVerifierOf } from '../src/frontier/arena/record.mjs';
import { arenaEventsOf } from '../src/frontier/arena/arena-world.mjs';
import { fairPlaySummary } from '../src/frontier/arena/fairplay.mjs';
import { buildHall, setShowcase } from '../src/frontier/arena/hall.mjs';
import { keepProvincesOf, rpcCaller, worldIo } from '../src/frontier/arena/world-io.mjs';

const OPTIONS = Object.fromEntries(['register', 'creator', 'play-key', 'name', 'motto', 'style', 'id', 'set', 'reason', 'village', 'host', 'banner', 'world-dir', 'rpc', 'herald', 'program', 'season-id', 'nation', 'out', 'card', 'season-verifier', 'cards'].map(k => [k, { type: 'string' }]));
const sha = b => createHash('sha256').update(b).digest('hex');
const PARAMS = JSON.parse(readFileSync(new URL('../src/frontier/prize-params.json', import.meta.url), 'utf8'));

export async function main(argv, { now = Date.now(), out = s => process.stdout.write(s + '\n'), fetch: f = globalThis.fetch } = {}) {
  const [cmd, ...rest] = argv;
  const { values: o } = parseArgs({ args: rest, options: OPTIONS, strict: true });
  const need = (...ks) => { for (const k of ks) if (o[k] === undefined) throw Object.assign(new Error(`--${k} is required`), { code: 'Usage' }); };
  const loadReg = () => (existsSync(o.register) ? JSON.parse(readFileSync(o.register, 'utf8')) : emptyRegister());
  const saveReg = reg => { const tmp = `${o.register}.tmp-${process.pid}`; writeFileSync(tmp, JSON.stringify(reg, null, 1) + '\n'); renameSync(tmp, o.register); };
  const write = (v, file) => { const s = JSON.stringify(v, null, 1); if (file) writeFileSync(file, s + '\n'); else out(s); };
  const deriverOf = () => {
    need('rpc', 'program', 'season-id');
    const addresses = new FrontierAddresses({ programId: o.program, seasonId: BigInt(o['season-id']) });
    const io = worldIo({ rpc: rpcCaller(o.rpc, f), heraldUrl: o.herald ?? null, fetch: f });
    return { deriver: new Deriver({ io, addresses, profile: 2 }), io, addresses };
  };
  switch (cmd) {
    case 'register': {
      need('register', 'creator', 'play-key', 'name');
      const reg = loadReg();
      const g = registerGeneral(reg, { creator: o.creator, playKey: o['play-key'], persona: { name: o.name, motto: o.motto ?? '', style: o.style ?? '' }, now });
      saveReg(reg); write({ id: g.id, version: g.version, status: g.status, personaDigest: g.personaDigest }); return 0;
    }
    case 'admit': { need('register', 'id'); const reg = loadReg(); const g = admitGeneral(reg, o.id, { now }); saveReg(reg); write({ id: g.id, status: g.status }); return 0; }
    case 'status': { need('register', 'id', 'set'); const reg = loadReg(); const g = setGeneralStatus(reg, o.id, o.set, { now, reason: o.reason }); saveReg(reg); write({ id: g.id, status: g.status }); return 0; }
    case 'showcase': {
      need('register', 'id'); const reg = loadReg();
      const g = setShowcase(reg, o.id, { village: o.village ?? null, host: o.host ?? null, banner: o.banner ?? null }); saveReg(reg); write({ id: g.id, showcase: g.showcase }); return 0;
    }
    case 'list': {
      need('register'); const reg = loadReg(), lineup = arenaLineup(reg);
      write({ generals: Object.values(reg.generals).map(g => ({ id: g.id, creator: g.creator, name: g.persona.name, version: g.version, status: g.status })), nextWorld: lineup,
        launcher: lineup.length ? `--ai-generals ${path.resolve(o.register)}` : 'no admitted General: admit one first' });
      return 0;
    }
    case 'card': {
      need('register', 'id', 'world-dir', 'nation');
      const reg = loadReg(), g = reg.generals[o.id];
      if (!g) throw Object.assign(new Error(`${o.id} is not registered`), { code: 'UnknownGeneral' });
      const dir = path.resolve(o['world-dir']);
      const arena = JSON.parse(readFileSync(path.join(dir, 'arena.json'), 'utf8'));
      if (!arena.generals.some(x => x.id === g.id && x.playKey === g.playKey)) throw Object.assign(new Error(`${g.id} did not play in ${dir}`), { code: 'NotInWorld' });
      const events = existsSync(path.join(dir, 'arena-events.jsonl')) ? arenaEventsOf(readFileSync(path.join(dir, 'arena-events.jsonl'), 'utf8'), g.id) : [];
      const { deriver, io, addresses } = deriverOf();
      const lines = await deriver.lines(await keepProvincesOf({ io, addresses }));
      const card = buildCard({ general: g, match: { world: path.basename(dir), season: `${o.program}:${o['season-id']}`, nation: Number(o.nation), startedAt: arena.startedAt, endedAt: now }, lines, fairPlay: fairPlaySummary(events) });
      write(await checkCard(card, { deriver, now }), o.out); return 0;
    }
    case 'check-card': {
      need('card');
      const card = JSON.parse(readFileSync(o.card, 'utf8'));
      const sv = o['season-verifier'] ? seasonVerifierOf(readFileSync(o['season-verifier']), sha) : null;
      const checked = await checkCard(card, { deriver: o.rpc ? deriverOf().deriver : null, seasonVerifier: sv, now });
      write(checked, o.out);
      return 0;
    }
    case 'hall': {
      need('register', 'cards', 'out');
      const cards = o.cards.split(',').map(f => JSON.parse(readFileSync(f, 'utf8')));
      write(buildHall({ register: loadReg(), cards, params: PARAMS, now }), o.out); return 0;
    }
    default: throw Object.assign(new Error('commands: register admit status showcase list card check-card hall'), { code: 'Usage' });
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2)).then(c => process.exit(c), e => { process.stderr.write(`${e.code ?? 'Error'}: ${e.message}\n`); process.exit(2); });
}
