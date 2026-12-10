// item 25-3 Privy spike — the two transaction SHAPES the walletless entry needs, as legacy messages built with the
// page's own compiler (web/sdk/solana-tx.mjs, the bytes every signer signs):
//
//   join   signers [payer = operator (Q1 b), wallet = the embedded wallet]; the data carries the device key's public
//          key as the Citizen's session (the real Join 0x30 takes `faction, session, session_expiry` as data, I-40).
//   action signers [payer = operator, actor = the device session key]; no wallet at all.
//
// They are SHAPES, not the real Frontier encoding: the program id is a placeholder and the data is tagged 'SPIKE'.
// What they prove is the signer layout and that every signature is plain Ed25519 over the message bytes.
import { compileMessage } from '../../../permutation-server/web/sdk/solana-tx.mjs';
import { concat, u64le, utf8 } from '../../../permutation-server/web/sdk/bytes.mjs';

export const PLACEHOLDER_PROGRAM = 'SPiKE11111111111111111111111111111111111111';
const SYSTEM = '11111111111111111111111111111111';
const BLOCKHASH = 'GfVcyD4kkTrj4bKc7WA9sZCin9JDbdT4Zkd3EittNR1W';

/** Join shape: `{message}`; signers in order [payer, wallet]. */
export function joinMessage({ payer, wallet, session, expiry, faction = 0, blockhash = BLOCKHASH }) {
  return compileMessage({
    feePayer: payer, recentBlockhash: blockhash,
    instructions: [{
      programId: PLACEHOLDER_PROGRAM,
      keys: [{ pubkey: wallet, isSigner: true, isWritable: false }, { pubkey: payer, isSigner: true, isWritable: true }, { pubkey: SYSTEM, isSigner: false, isWritable: false }],
      data: concat(utf8('SPIKE-JOIN'), [faction], session, u64le(BigInt(expiry))),
    }],
  });
}

/** In-game action shape: signers in order [payer, actor = session key]. */
export function actionMessage({ payer, actor, what = 'BUILD', blockhash = BLOCKHASH }) {
  return compileMessage({
    feePayer: payer, recentBlockhash: blockhash,
    instructions: [{ programId: PLACEHOLDER_PROGRAM, keys: [{ pubkey: actor, isSigner: true, isWritable: false }, { pubkey: payer, isSigner: true, isWritable: true }], data: utf8(`SPIKE-${what}`) }],
  });
}
