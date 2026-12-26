// item25-depart: writes test/fixtures/march-sponsor-vectors.json — the device session key's signatures over the two-signer
// operator-paid marches (Depart, ExpeditionDepart) that test/frontier-march-sponsor.test.mjs submits, so that test stays
// KEY-FREE (it verifies, it never signs).
//   node permutation-gateway/scripts/gen-march-sponsor-vectors.mjs
// A throwaway Ed25519 key is made in memory for this one run; only its PUBLIC key and the signatures are written. Its
// private half is never printed, stored or exported, and is gone when the process exits. The messages are rebuilt by the
// gateway's own builders (local-play-march.mjs localMarchIntent/localMarchMessage, fexpedition-depart-message.mjs
// departUnsignedMessage, then fsponsored-act.mjs sponsoredActMessage) from the constants below, which the test repeats.
import { generateKeyPairSync, sign as edSign } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encode } from '../client/src/base58.mjs';
import { seasonAddresses, hostId } from '../../permutation-server/web/frontier/faddr.mjs';
import { worldIdOf } from '../../permutation-server/web/frontier/map/wide.mjs';
import { minTipLamports } from '../../permutation-server/web/sdk/frontier/fees.mjs';
import { sponsoredActMessage } from '../../permutation-server/web/frontier/fsponsored-act.mjs';
import { departUnsignedMessage } from '../../permutation-server/web/frontier/fexpedition-depart-message.mjs';
import { localMarchIntent, localMarchMessage } from '../src/frontier/local-play-march.mjs';
import { canonicalDepartProposal, DEPART_PREPARE_REQUEST_SCHEMA, DEPART_PREPARE_PROGRAM_VERSION } from '../src/frontier/expedition-depart-prepare.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const MARCH_VECTOR_PINS = Object.freeze({
  program: encode(new Uint8Array(32).fill(0x61)), seasonId: '1', rulesetHash: 'c3'.repeat(32),
  wallet: encode(new Uint8Array(32).fill(0x77)), feePayer: encode(new Uint8Array(32).fill(0x55)),
  // the Season's reveal fields (tip floor) and escrow fields the test's Season bytes carry
  season: Object.freeze({ minRevealPriorityMilli: 1000, revealCuLimit: 200_000, revealLoadedLimit: 65_536, marchFee: 20_000n, sealBond: 50_000n }),
});
export const marchTipMin = () => { const s = MARCH_VECTOR_PINS.season; return minTipLamports(s.minRevealPriorityMilli, s.revealCuLimit, s.revealLoadedLimit); };
const blockhash = n => encode(new Uint8Array(32).fill(n));
const departBody = tip => ({ name: 'Depart', subject: { holding: { p: 128, q: -60, site: 3 }, province: { p: 128, q: -60 } },
  fields: { host_id: String(hostId({ p: 128, q: -60, site: 3, gen: 1, seq: 0 })), commit: 'cd'.repeat(32), seal: '80' + 'ab'.repeat(164), arrive_bell: 21, tip: String(tip), transit_slot: 0 } });

/** The canonical wallet-paid boundary-departure request on the test pins (the recorded Rust request, re-pinned). */
export function marchExpeditionRequest(tip) {
  const P = MARCH_VECTOR_PINS, A = seasonAddresses(P.program, P.seasonId);
  const R = JSON.parse(readFileSync(join(here, '../test/fixtures/frontier-expedition-depart-prepare-wallet-payer-heap256k-rust.json'), 'utf8')).request;
  const host = Buffer.from(R.host, 'hex'); Buffer.from(worldIdOf(A.season, P.program), 'hex').copy(host, 1);
  const scope = { schema: DEPART_PREPARE_REQUEST_SCHEMA, request_id: 'sponsored_march_1', cluster: 'devnet', program: P.program, season: A.season,
    deployment: { program_version: DEPART_PREPARE_PROGRAM_VERSION, ruleset_hash: P.rulesetHash }, wallet: P.wallet, payer: P.wallet,
    host: host.toString('hex'), standing: { ...R.standing }, transit_slot: R.transit_slot, arrive_bell: R.arrive_bell, tip: String(tip),
    public_commit: R.public_commit, public_seal: R.public_seal, min_slot: R.min_slot };
  return { ...scope, proposal: canonicalDepartProposal(scope) };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const P = MARCH_VECTOR_PINS, A = seasonAddresses(P.program, P.seasonId);
  const pins = { program: P.program, season: A.season, seasonId: P.seasonId, rulesetHash: P.rulesetHash, wallet: P.wallet };
  const { publicKey, privateKey: k } = generateKeyPairSync('ed25519');
  const session = encode(publicKey.export({ format: 'der', type: 'spki' }).subarray(-32));
  const out = { note: 'item25-depart test vectors: a throwaway session key\'s PUBLIC key and its signatures only (scripts/gen-march-sponsor-vectors.mjs)', session, cases: {} };
  const tip = marchTipMin();
  const put = (id, body, bh, walletMessage) => {
    const message = sponsoredActMessage(walletMessage, { programId: P.program, wallet: P.wallet, session, feePayer: P.feePayer });
    out.cases[id] = { body, blockhash: blockhash(bh), message_b64: Buffer.from(message).toString('base64'), session_sig_b64: edSign(null, message, k).toString('base64') };
  };
  for (const [id, t, bh] of [['depart-9', tip, 9], ['depart-10', tip, 10], ['depart-11', tip, 11], ['depart-12', tip, 12], ['depart-decisive-9', (tip * 3n + 1n) / 2n, 9]]) {
    const body = departBody(t);
    put(id, body, bh, localMarchMessage(localMarchIntent(body), pins, blockhash(bh)));
  }
  for (const [id, bh] of [['expedition-9', 9], ['expedition-10', 10]]) {
    const request = marchExpeditionRequest(tip);
    put(id, { name: 'ExpeditionDepart', request, blockhash: blockhash(bh) }, bh, departUnsignedMessage({ request, blockhash: blockhash(bh) }).message);
  }
  writeFileSync(join(here, '../test/fixtures/march-sponsor-vectors.json'), JSON.stringify(out, null, 1) + '\n');
  console.log(`wrote ${Object.keys(out.cases).length} vectors for session ${session}`);
}
