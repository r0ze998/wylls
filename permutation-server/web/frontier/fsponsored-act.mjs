// item25-actions (r0ze 2026-12-07 15:05, Q-I25-3-3 (a)): an in-game act on devnet whose FEE the operator pays — the
// TWO-SIGNER form of the devnet page's wallet-paid act. The Citizen's device session key signs as the actor; one of the
// relay's pool payers (the operator's) signs as fee payer and as the instruction's `payer`. Everything else in the
// transaction is byte for byte what the game's own builder makes for the wallet-paid act (devnet-play-act.mjs
// `localActMessage` for the wallet): the same compute-budget prefix, the same Frontier instruction data and accounts, the
// same blockhash. Shared by the gateway (which rebuilds and compares) and a page (which builds the same bytes).
//
// Which commands (DEVNET_SPONSORED_ACT_COMMANDS), from the program's own rules:
//   * the player prologue (frontier-abi prologue.rs `player_prologue`) takes `[actor s] [payer s,w] [season] [citizen w]`
//     and accepts as actor the Citizen's wallet OR its unexpired SESSION key (`session_ok`); only SetSession passes
//     `session_ok = false` (proc/citizen.rs `set_session_as`: "a session key cannot replace itself") and the ② rights
//     IssueGrant is wallet-only (proc/rights.rs). The payer is any signer: it need not be the wallet.
//   * of the devnet page's acts (DEVNET_ACT_COMMANDS) the operator pays the FEE only (Q-I25-3-3: "action fees"). A
//     command that always makes the payer fund an account's rent or an escrow stays wallet-paid: PlaceHome (the Holding),
//     FileTicket (the Holding-rent escrow, proc/citizen.rs `init::transfer(payer, citizen, top)`), FileOutpost (its
//     escrow), WideClaim (the wide Holding). Sponsoring the first village is a separate PR (r0ze Q-I25-1-2 (b)).
//   * Join has its own sponsored route (POST /f/join, item25-1); SetSession needs the wallet as actor.
//   * a listed command that MAY create an account from the payer (the first WideMuster of a province creates its roster;
//     a first TerritoryClaim creates the territory records) is refused at the gateway's simulation when the payer would
//     lose more than the fee (`SponsorActPaysRent`, nothing sent): the page sends that one wallet-paid.
import { compileMessage, parseMessage } from '../sdk/solana-tx.mjs';
import { WIDE_VILLAGE_ACTS } from './flocalplay-wide-host.mjs';
import { TERRITORY_CLAIM } from './flocalplay-territory.mjs';
import { WIDE_CLAIM } from './flocalplay-wide.mjs';
import { OUTPOST_ACT } from './fdevnet-outpost.mjs';
import { RESEARCH_PLEDGE, RESEARCH_APPLY } from './flocalplay-research.mjs';

export const DEVNET_SPONSORED_ACT_ROUTE = 'POST /f/devnet-play/act/sponsored';
export const DEVNET_SPONSORED_ACT_PATH = '/gw/f/devnet-play/act/sponsored';
export const DEVNET_SPONSORED_ACT_SUBMIT_SCHEMA = 'frontier-devnet-play-act-sponsored-submit-v1';
/** {schema, wallet} → {wallet, blockhash, fee_payer}: the pool payer to build on (a read of the pool, one blockhash). */
export const DEVNET_SPONSORED_ACT_CONTEXT_SCHEMA = 'frontier-devnet-play-act-sponsored-context-v1';
/** The acts the operator pays the fee of, signed by the device session key. */
export const DEVNET_SPONSORED_ACT_COMMANDS = Object.freeze(['Harvest', 'Build', 'Train', 'Muster', ...WIDE_VILLAGE_ACTS, TERRITORY_CLAIM]);
/** Why each other command is not sponsored here (the refusal code and its reason; docs and tests read it). */
export const DEVNET_UNSPONSORED_ACTS = Object.freeze({
  Join: Object.freeze({ code: 'SponsorActNotAllowed', why: 'Join has its own sponsored route (POST /f/join, item25-1)' }),
  SetSession: Object.freeze({ code: 'SponsorActNotAllowed', why: 'the program takes SetSession from the wallet only (session_ok = false)' }),
  PlaceHome: Object.freeze({ code: 'SponsorActPaysRent', why: 'the payer funds the new Holding\'s rent (first village: separate PR, Q-I25-1-2)' }),
  FileTicket: Object.freeze({ code: 'SponsorActPaysRent', why: 'the payer tops up the Holding-rent escrow' }),
  [OUTPOST_ACT]: Object.freeze({ code: 'SponsorActPaysRent', why: 'the payer funds the outpost\'s escrow' }),
  [WIDE_CLAIM]: Object.freeze({ code: 'SponsorActPaysRent', why: 'the payer funds the wide Holding\'s rent' }),
  // (world4-research-driver: world goal ②'s acts stay wallet-paid — not on the reviewed fee-paid list; the apply has no
  //  actor at all, its one signer is "anyone pays", which the two-signer form cannot carry)
  [RESEARCH_PLEDGE]: Object.freeze({ code: 'SponsorActNotAllowed', why: 'research pledges are not on the fee-paid list (wallet-paid only)' }),
  [RESEARCH_APPLY]: Object.freeze({ code: 'SponsorActNotAllowed', why: 'the research apply has no actor for a session key (anyone pays; wallet-paid only)' }),
});
/** Each signature costs the base fee (the prefix sets the unit price 0): two signers → 10,000 lamports. */
export const LAMPORTS_PER_SIGNATURE = 5000;
export const SPONSORED_ACT_FEE = 2 * LAMPORTS_PER_SIGNATURE;

/**
 * The two-signer message of a wallet-paid act message `walletMessage` (bytes, fee payer = actor = payer = `wallet`):
 * in its ONE Frontier instruction (program `programId`) the actor (account 0) becomes `session` (signer, read-only) and
 * the payer (account 1) becomes `feePayer` (signer, writable), and `feePayer` pays the fee. Throws when the message is
 * not of that form: not exactly one Frontier instruction, its first two accounts not the wallet, the wallet named
 * anywhere else, or `session` / `feePayer` equal to the wallet, each other, or a key the message already names.
 */
export function sponsoredActMessage(walletMessage, { programId, wallet, session, feePayer }) {
  const m = parseMessage(walletMessage);
  if (m.accountKeys[0] !== wallet) throw new Error('the wallet-paid message is not paid by the wallet');
  if (new Set([wallet, session, feePayer]).size !== 3) throw new Error('wallet, session key and fee payer must be three different keys');
  if (m.accountKeys.includes(session) || m.accountKeys.includes(feePayer)) throw new Error('the session key or the fee payer is already named in the act');
  const frontier = m.instructions.filter(ix => ix.programId === programId);
  if (frontier.length !== 1) throw new Error('exactly one Frontier instruction');
  const instructions = m.instructions.map(ix => {
    if (ix.programId !== programId) {
      if (ix.keys.some(k => k.pubkey === wallet)) throw new Error('the wallet is named outside the Frontier instruction');
      return { programId: ix.programId, keys: ix.keys.map(k => ({ ...k })), data: ix.data };
    }
    if (ix.keys.length < 4 || ix.keys[0].pubkey !== wallet || ix.keys[1].pubkey !== wallet) throw new Error('the act\'s actor and payer are not the wallet');
    if (ix.keys.slice(2).some(k => k.pubkey === wallet)) throw new Error('the wallet is named beyond the actor and payer');
    return { programId: ix.programId, data: ix.data, keys: [
      { pubkey: session, isSigner: true, isWritable: false },
      { pubkey: feePayer, isSigner: true, isWritable: true },
      ...ix.keys.slice(2).map(k => ({ ...k })),
    ] };
  });
  return Uint8Array.from(compileMessage({ feePayer, recentBlockhash: m.recentBlockhash, instructions }));
}

// item25-depart (r0ze Q-I25-A-4 (a), 18:57): the MARCH in the same two-signer form — the ordinary sealed march (Depart,
// legacy 0x50) and the boundary departure (ExpeditionDepart, 0x4804 kind 0). Both take the player prologue with
// `session_ok = true` (proc/host.rs `depart_as` → holding.rs `player_as`; proc/wide.rs `player_start_as`), so the device
// session key may act and any signer may pay. But neither is fee-only: the program moves `tip + march_fee + seal_bond`
// from the instruction's payer into the Holding's escrow (host.rs `init::transfer(payer, holding, total)`;
// wide_expedition_exec.rs the same), and ExpeditionDepart also funds its 336-byte transit record's rent from the payer.
// So the operator funds the march's escrow too, only behind its own switch (`--sponsor-marches`, Q-I25-D-1), with the
// tip pinned to the Season's minimum (the Standard preset) and the whole cost counted in the shared daily SOL book.
// The message is `sponsoredActMessage` of the wallet-paid march message (local-play-march.mjs `localMarchMessage` /
// fexpedition-depart-message.mjs `departUnsignedMessage` with the wallet as payer): same instructions, actor → session
// key, payer → pool payer.
export const DEVNET_SPONSORED_MARCH_ROUTE = 'POST /f/devnet-play/march/sponsored';
export const DEVNET_SPONSORED_MARCH_PATH = '/gw/f/devnet-play/march/sponsored';
/** {schema, wallet, name: 'Depart', subject, fields, transaction_b64} or {schema, wallet, name: 'ExpeditionDepart', request, blockhash, transaction_b64}. */
export const DEVNET_SPONSORED_MARCH_SUBMIT_SCHEMA = 'frontier-devnet-play-march-sponsored-submit-v1';
export const DEVNET_SPONSORED_MARCH_COMMANDS = Object.freeze(['Depart', 'ExpeditionDepart']);

/**
 * The most the operator's payer may lose on one march (lamports, BigInt): the two-signer fee, the escrow
 * (`tip + march_fee + seal_bond`) and, for a boundary departure, the transit record's rent. The gateway holds this in
 * the book before the simulation and refuses a simulation that moves more (SponsorMarchOverCost).
 */
export function sponsoredMarchWorst({ tip, marchFee, sealBond, transitRent = 0n }) {
  const v = [tip, marchFee, sealBond, transitRent].map(x => BigInt(x));
  if (v.some(x => x < 0n)) throw new Error('march costs are non-negative');
  return BigInt(SPONSORED_ACT_FEE) + v[0] + v[1] + v[2] + v[3];
}
