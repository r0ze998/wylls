// item25-actions: writes test/fixtures/act-sponsor-vectors.json — the device session key's signatures over the two-signer
// fee-paid acts that test/frontier-act-sponsor.test.mjs submits, so that test stays KEY-FREE (it verifies, it never signs).
//   node permutation-gateway/scripts/gen-act-sponsor-vectors.mjs
// A throwaway Ed25519 key is made in memory for this one run; only its PUBLIC key and the signatures are written. Its
// private half is never printed, stored or exported, and is gone when the process exits. Re-running writes a new key and
// new signatures (the test reads whatever the file holds). The messages are rebuilt by the gateway's own builder
// (devnet-play-act.mjs's localActIntent/localActMessage + fsponsored-act.mjs sponsoredActMessage) from the constants
// below, which the test repeats.
import { generateKeyPairSync, sign as edSign } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encode } from '../client/src/base58.mjs';
import { seasonAddresses } from '../../permutation-server/web/frontier/faddr.mjs';
import { rulesetFor } from '../../permutation-server/web/sdk/frontier/profile.mjs';
import { sponsoredActMessage } from '../../permutation-server/web/frontier/fsponsored-act.mjs';
import { localActIntent, localActMessage } from '../src/frontier/local-play-act.mjs';

export const VECTOR_PINS = Object.freeze({
  program: encode(new Uint8Array(32).fill(0x61)), seasonId: '1', rulesetHash: rulesetFor(3),
  wallet: encode(new Uint8Array(32).fill(0x77)), feePayer: encode(new Uint8Array(32).fill(0x55)),
});
const blockhash = n => encode(new Uint8Array(32).fill(n));
export const VECTOR_CASES = Object.freeze([
  ['harvest-9', { name: 'Harvest', subject: { holding: { p: 128, q: -60, site: 3 } }, fields: {} }, 9],
  ['harvest-10', { name: 'Harvest', subject: { holding: { p: 128, q: -60, site: 3 } }, fields: {} }, 10],
  ['harvest-11', { name: 'Harvest', subject: { holding: { p: 128, q: -60, site: 3 } }, fields: {} }, 11],
  ['harvest-12', { name: 'Harvest', subject: { holding: { p: 128, q: -60, site: 3 } }, fields: {} }, 12],
  ['build-9', { name: 'Build', subject: { holding: { p: 128, q: -60, site: 3 } }, fields: { item: 0 } }, 9],
  ['wide-harvest-9', { name: 'WideHarvest', subject: { wide: { p: '130', q: '-60', site: 2 } }, fields: {} }, 9],
]);

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const P = VECTOR_PINS;
  const A = seasonAddresses(P.program, P.seasonId);
  const pins = { program: P.program, season: A.season, seasonId: P.seasonId, rulesetHash: P.rulesetHash, wallet: P.wallet };
  const { publicKey, privateKey: k } = generateKeyPairSync('ed25519');
  const session = encode(publicKey.export({ format: 'der', type: 'spki' }).subarray(-32));
  const out = { note: 'item25-actions test vectors: a throwaway session key\'s PUBLIC key and its signatures only (scripts/gen-act-sponsor-vectors.mjs)', session, cases: {} };
  for (const [id, body, bh] of VECTOR_CASES) {
    const intent = localActIntent(body, { wallet: P.wallet, outpost: false, wideVillage: true });
    const walletMessage = localActMessage(intent, pins, blockhash(bh)).message;
    const message = sponsoredActMessage(walletMessage, { programId: P.program, wallet: P.wallet, session, feePayer: P.feePayer });
    out.cases[id] = { body, blockhash: blockhash(bh), message_b64: Buffer.from(message).toString('base64'), session_sig_b64: edSign(null, message, k).toString('base64') };
  }
  writeFileSync(join(dirname(fileURLToPath(import.meta.url)), '../test/fixtures/act-sponsor-vectors.json'), JSON.stringify(out, null, 1) + '\n');
  console.log(`wrote ${Object.keys(out.cases).length} vectors for session ${session}`);
}
