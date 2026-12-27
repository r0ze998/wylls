// made-up.mjs REPO OUT                 : residents.json (every resident switched off) and season.json (what the read server of a world 4 that began ten hours ago would answer, by the repository's own encoder)
// made-up.mjs REPO OUT history         : OUT = a herald's records of the world, from its first transaction on (made up)
// made-up.mjs REPO OUT bundle [none]   : OUT = the opened last copy of an old machine, taken now (none = it has no AI residents)
// Its "seeds", "tokens" and "wallets" are lines of text.
import fs from 'node:fs';
const [R, OUT, what, more] = process.argv.slice(2), G = `${R}/permutation-gateway/client/src/frontier`;
if (what) {
  const { madeUpBundle, madeUpHistory } = await import(`${R}/scripts/devnet/production/bootstrap/rehearsal/made-up-state.mjs`);
  if (what === 'history') madeUpHistory(OUT); else madeUpBundle(OUT, more === 'none' ? { leave: ['residents/ai-residents.json', 'residents/state/supervisor-health.json', 'residents/state/HALT', 'residents/state/undefined/HALT'], residents: [] } : {});
} else {
  const { encodeAccount } = await import(`${G}/codec.mjs`), { PRESETS } = await import(`${G}/abi-v2-presets.mjs`);
  const w = JSON.parse(fs.readFileSync(`${R}/scripts/devnet/worlds/world-4.json`, 'utf8')), programId = /^WYLLS_MCP_PUBLIC_EXPECT_PROGRAM=(\S+)$/m.exec(fs.readFileSync(`${R}/scripts/devnet/production/env/world4/mcp-public.env.example`, 'utf8'))[1];
  const genesisTs = Math.floor(Date.now() / 1000) - 36000, bytes_b64 = Buffer.from(encodeAccount('Season', { SEASON_ID: 4n, LAYOUT_VERSION: 2, RULESET_HASH: Buffer.from(PRESETS.ruleset_hash_v3, 'hex'), PROGRAM_VERSION: 4, GENESIS_TS: BigInt(genesisTs), STATUS: 2 }, { profile: 2 })).toString('base64');
  fs.writeFileSync(`${OUT}/season.json`, JSON.stringify({ v: 1, ok: true, season: '4', programId, seasonAddress: w.seasonAddress, cluster: 'devnet', genesisTs, latestUnix: genesisTs + 35998, bytes_b64 }));
  const c = JSON.parse(fs.readFileSync(`${R}/scripts/devnet/world4-ai-residents.example.json`, 'utf8'));
  Object.assign(c, { gateway: 'http://127.0.0.1:41233', herald: 'http://127.0.0.1:41240', expectProgram: programId, expectSeason: w.seasonAddress, stateRoot: '/var/lib/wylls/ai-supervisor' }); for (const r of c.residents) r.enabled = false;
  fs.writeFileSync(`${OUT}/residents.json`, JSON.stringify(c, null, 2));
}
