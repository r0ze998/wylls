// What moves with World 4 from one machine to another, and the pure half of world-move.mjs: which file goes where, whether a bundle
// may be used, the keeper's settings rewritten for the server. No child process, no network, no key: test/move-lib.test.mjs runs in
// the key-free CI job. (No file content is ever put in a message: names only.)

import { KEEPER_REPORT } from '../release-files.mjs';

export const BUNDLE_SCHEMA = 'wylls-state-bundle-v1';
const CRED = '/etc/wylls/credentials', LIB = '/var/lib/wylls';

/**
 * Everything that must be carried over (runbook §10, §11). `from`: the name in the bundle; `to`: the place on the server, with its
 * owner and mode. `need`: without it the world would lose something for good. `tree`: a whole directory (`list`: the file of it that names
 * the others, written after them). `special`: rewritten.
 */
export const STATE = Object.freeze([
  { from: 'keeper/keeper.seed', to: `${CRED}/keeper.seed`, user: 'root', group: 'root', mode: 0o400, need: true, secret: true, what: 'the keeper\'s wallets come from it' },
  { from: 'keeper/keeper.token', to: `${CRED}/keeper.token`, user: 'root', group: 'root', mode: 0o400, need: true, secret: true, what: 'the gateway shows it to the keeper' },
  { from: 'keeper/keeper.toml', to: `${CRED}/keeper.toml`, user: 'root', group: 'root', mode: 0o400, need: true, secret: true, special: 'keeper', what: 'the keeper\'s roles, pools and limits' },
  { from: 'keeper/keeper.journal.sqlite', to: `${LIB}/keeper/keeper.journal.sqlite`, user: 'wylls-keeper', group: 'wylls', mode: 0o600, need: true, secret: true, sqlite: true, what: 'marches accepted but not yet revealed' },
  { from: 'keeper/keeper.journal.sqlite.feed', to: `${LIB}/keeper/keeper.journal.sqlite.feed`, user: 'wylls-keeper', group: 'wylls', tree: true, list: 'manifest.json', what: 'what the keeper has read of the chain. Without it the keeper reads the whole history again at its start, about one transaction a second, and settles nothing until it is through' },
  { from: 'gateway/relay-master.seed', to: `${CRED}/relay-master.seed`, user: 'root', group: 'root', mode: 0o400, need: true, secret: true, what: 'the wallets that pay the players\' fees come from it' },
  { from: 'gateway/invite.secret', to: `${LIB}/gateway/invite.secret`, user: 'wylls-gateway', group: 'wylls', mode: 0o600, need: true, secret: true, what: 'the gateway refuses its state without it' },
  { from: 'gateway/relay-state.json', to: `${LIB}/gateway/relay-state.json`, user: 'wylls-gateway', group: 'wylls', mode: 0o600, need: true, secret: true, what: 'who had a free start today, the daily limits' },
  { from: 'gateway/resident-turns', to: `${LIB}/gateway/resident-turns`, user: 'wylls-gateway', group: 'wylls', tree: true, secret: true, what: 'the residents\' turn notes' },
  { from: 'judges/archive-w4.jsonl', to: `${LIB}/world-goals/archive-w4.jsonl`, user: 'wylls-goals', group: 'wylls', mode: 0o640, need: true, what: 'the judge\'s history of the goals: it cannot be made again' },
  { from: 'judges/answer.json', to: `${LIB}/world-goals/answer.json`, user: 'wylls-goals', group: 'wylls', mode: 0o640, what: 'the judge\'s last answer' },
  { from: 'residents/ai-residents.json', to: '/etc/wylls/ai-residents.json', user: 'root', group: 'wylls', mode: 0o640, special: 'residents', what: 'who the AI residents are' },
  { from: 'residents/state', to: `${LIB}/ai-supervisor`, user: 'wylls-ai', group: 'wylls', tree: true, secret: true, what: 'the AI residents\' wallets and memory' },
  { from: 'mcp/keys.json', to: `${LIB}/mcp/keys.json`, user: 'wylls-mcp', group: 'wylls', mode: 0o600, what: 'the keys given to AI players (hashes only)' },
]);
/** The directories those files live in: systemd would make them, but only at the first start. */
export const STATE_DIRS = Object.freeze([['keeper', 'wylls-keeper', 0o700], ['gateway', 'wylls-gateway', 0o700], ['world-goals', 'wylls-goals', 0o750], ['ai-supervisor', 'wylls-ai', 0o700], ['mcp', 'wylls-mcp', 0o700]]);

/** Which processes own that state on the old machine: all must have ended before the last copy (worlds/world-4.json `processes`). */
export const WRITERS = Object.freeze(['keeper', 'gateway', 'judges', 'residents']);
/** The start order (runbook §6), herald first and alone; the way in from outside is last, behind the watch and the backup. */
export const ORDER = Object.freeze({
  readers: ['wylls-herald.service'],
  writers: ['wylls-keeper.service', 'wylls-world4-judges.service', 'wylls-gateway.service', 'wylls-mcp-public.service', 'wylls-ai-supervisor.service'],
  public: ['nginx.service', 'wylls-status.timer', 'wylls-backup.timer', 'wylls-tunnel.service'],
});
/** Everything that writes or lets people in, last started first: what `back` stops. The herald and nginx only read. */
export const STOP_ORDER = Object.freeze(['wylls-tunnel.service', 'wylls-status.timer', 'wylls-backup.timer', ...[...ORDER.writers].reverse()]);

/**
 * The port a step asks a service on. A rehearsal (--root) runs its services `portShift` higher; without that number it would ask the ones
 * that run on THIS machine, and on the machine of the world those are the live ones.
 */
export function servicePort(port, { real, portShift }) {
  const n = Number(portShift ?? 0);
  if (real) { if (n) throw new Error('--port-shift is for a rehearsal under --root'); return port; }
  if (!Number.isInteger(n) || n <= 0) throw new Error('a rehearsal under --root needs --port-shift N: without it this step would ask the services that run on this machine');
  return port + n;
}

/** `history gap` (findex/src/ingest.rs): the RPC has forgotten what the herald still needs, and waiting does not help → '' or that, in words. */
export function historyGap(ingest) {
  const gap = /history gap: ([^"]*)/.exec(ingest?.error ?? '')?.[1];
  return gap ? `the RPC does not have all that is missing here (${gap}). Bring the history along from a machine that has it, and a fresh copy: \`cutover history\`` : '';
}
/**
 * Has the herald read the whole chain? → '' or what is missing, in words. `ingest`: as its /h/status says it (frontier-node/crates/herald/
 * src/fold.rs). From each start until its first look is over it does not know how much is left ("unknown"), and that is not "nothing".
 */
export function notReadYet(ingest) {
  const { state, backlog } = ingest ?? {}, look = 'journalctl -u wylls-herald -n 100';
  if (state === undefined) return 'it does not say how far it has read the chain';
  if (historyGap(ingest)) return historyGap(ingest);
  if (state !== 'ok') return state === 'stopped' ? `it has stopped reading the chain: ${look}` : `it cannot read the chain at this moment: ${look}`;
  if (!Number.isInteger(backlog)) return 'it is still reading the chain: it does not know yet how much is left';
  return backlog > 0 ? `it is still reading the chain: ${backlog} transactions are left` : '';
}

/** Programs that only show or change a file: a command line of theirs that names a loop script runs nothing of it. (mac/mac-job.sh has the same list.) */
export const VIEWERS = Object.freeze(['bat', 'cat', 'code', 'diff', 'ed', 'emacs', 'git', 'grep', 'head', 'less', 'man', 'more', 'nano', 'nvim', 'open', 'rg', 'sed', 'shellcheck', 'tail', 'vi', 'view', 'vim', 'vimdiff', 'wc']);
const viewed = new RegExp(`^\\s*(?:\\S*/)?(?:${VIEWERS.join('|')})\\s`);
/**
 * The old machine's writers in a `ps -Ao pid=,command=` text → what runs, by name and number, in the order in which a person stops them: a loop
 * comes first, or it would start its program again. (One that sleeps between two starts counts too.) Another world's keeper, gateway and judges are not in it.
 */
export function runningWriters(ps, processes) {
  const lines = String(ps).split('\n').map((l) => /^\s*(\d+) (.*)$/.exec(l)?.slice(1) ?? ['?', l]).filter(([, l]) => !viewed.test(l)), out = [];
  const look = (name, is) => { const n = lines.filter(([, l]) => is(l)).map(([pid]) => pid); if (n.length) out.push(`${name} (${n.join(', ')})`); };
  for (const n of ['world-goals', 'gateway', 'keeper']) look(`the loop run-${n}-w4.sh`, (l) => new RegExp(`run-${n}-w4\\.sh(?![\\w.-])`).test(l)); // (also in the middle of a shell's own text: `while …; do run-keeper-w4.sh; done`)
  // (then as `back` stops them on the server, STOP_ORDER, the keeper last: a gateway without one would take orders whose secrets nobody keeps)
  for (const k of ['residents', 'gateway', 'judges', 'keeper']) {
    for (const p of processes.filter((x) => x.key === k)) look(p.label, (l) => p.all.every((w) => l.includes(w)));
    if (k === 'residents') look('an AI resident', (l) => /\/resident\/devnet\/client\.mjs/.test(l));
  }
  return out;
}
/**
 * relay-state.json as a backup may keep it → {text, left: what was taken out}. The gateway counts visitors' addresses under codes made with
 * two random values of the day, and deletes those within a day; a copy that holds them would let its reader work the addresses back for as
 * long as the copy is kept. A gateway that starts without them makes new ones: only that day's counts by address and network begin again.
 * An older gateway (the one World 4 ran on before the move) wrote the addresses themselves down, also beside a transaction that it sent, or a
 * plain hash that anybody can try out. Those go too, in the way the newer one takes them out of its own file (quota.mjs, join-sponsor.mjs).
 */
export function forKeeping(text) {
  const s = JSON.parse(text), left = [], code = /^(?:addr:)?[0-9a-f]{24}$/, day = s?.sponsorJoin; let n = 0;
  for (const [counts, ofAddress] of [[s?.quota, (k) => k.startsWith('addr:')], ...[day?.ips, day?.villages?.ips, day?.groups, day?.returns, day?.acts?.ips, day?.acts?.groups].map((c) => [c, () => true])]) {
    for (const k of Object.keys(counts ?? {})) if (ofAddress(k) && !code.test(k)) { delete counts[k]; n++; }
  }
  for (const sent of Object.values(s?.relayPending ?? {})) if (String(sent?.quotaKey).startsWith('addr:')) { sent.quotaKey = 'address'; n++; }
  if (s?.quotaSecret !== undefined) { delete s.quotaSecret; left.push('quotaSecret'); }
  if (s?.sponsorJoin?.secret !== undefined) { delete s.sponsorJoin.secret; left.push('sponsorJoin.secret'); }
  if (n) left.push(`what an older gateway wrote down of addresses (${n} place${n > 1 ? 's' : ''})`);
  return { text: left.length ? `${JSON.stringify(s)}\n` : text, left };
}
/**
 * The keeper's store of what it has read (frontier-node/crates/findex/src/archive.rs): is every file there that its list names, and as long
 * as the list says? → '' or what is wrong. A longer one is fine: it was written to meanwhile. One that is wrong the keeper would put aside,
 * and read everything again. `list`: the text of its manifest.json; `size(name)`: the bytes of a file of it, or undefined.
 */
export function storeProblem(list, size) {
  let m = null; try { m = JSON.parse(list); } catch { /* said in the next line */ }
  if (!Array.isArray(m?.segments)) return 'its manifest.json is not whole';
  const bad = m.segments.find((s) => !(size(s.name) >= s.bytes));
  return bad ? `${bad.name} is missing, or shorter than its manifest.json says` : '';
}
/** The records in a herald's or keeper's store file: length, the start of its sha256, its text (findex/src/archive.rs) → {n, first} or {n, bad}. */
function recordsOf(bytes, sha256) {
  let n = 0, first = null;
  for (let at = 0; at < bytes.length; n++) {
    const end = at + 12 <= bytes.length ? at + 12 + bytes.readUInt32LE(at) : Infinity; if (end > bytes.length) return { n, bad: `record ${n + 1} is cut off` };
    const text = bytes.subarray(at + 12, end); if (!sha256(text).subarray(0, 8).equals(bytes.subarray(at + 4, at + 12))) return { n, bad: `record ${n + 1} is damaged` };
    first ??= JSON.parse(text); at = end;
  }
  return { n, first };
}
/**
 * May this copy of a herald's store be the history of the world on another machine? → {problem} in words, or {problem: '', transactions, files}.
 * An RPC keeps old transactions for a time only, and what an account held after a past turn it never knows: a herald that reads the chain
 * late has fewer pages of past turns, and one that reads it too late begins in the middle. `list`: the text of the store's manifest.json;
 * `size(name)`, `read(name)`: a file of it; `origin`: the world's first transaction (worlds/world-4.json).
 */
export function historyOf({ list, size, read, sha256, origin }) {
  const no = (problem) => ({ problem }), bad = storeProblem(list, size); if (bad) return no(bad);
  const m = JSON.parse(list), files = m.segments.map((s) => ({ name: s.name, bytes: s.bytes }));
  if (!files.length) return no('it is empty');
  if (m.codec !== undefined) return no('its records are packed: this server\'s herald reads open ones only');
  for (const [i, s] of m.segments.entries()) {
    if (!/^seg-\d{6,}\.log$/.test(s.name)) return no(`"${s.name}" is not a name of a herald's file`);
    const r = recordsOf(read(s.name).subarray(0, s.bytes), sha256); if (r.bad) return no(`${s.name}: ${r.bad}`);
    if (r.n !== s.records) return no(`${s.name} holds ${r.n} records, its manifest.json says ${s.records}`);
    if (i) continue;
    if (typeof m.cursor?.rpc_last !== 'string' || !r.first?.post?.length) return no('it holds the transactions, but not what each of them changed: that is the keeper\'s own store. The herald\'s is findex/archive in its data directory');
    if (r.first.signature !== origin.signature) return no(`it begins at slot ${r.first.slot}, the world at slot ${origin.slot}${r.first.slot === origin.slot ? ', and with another transaction' : ''}`);
  }
  return { problem: '', transactions: m.next_seq - 1, files };
}
/**
 * Does the herald know the world from its first transaction on, and no less of it than the old machine's herald did? → '' or what is
 * missing, in words. `status`: its /h/status; `old`: {transactions, provinces} as the last copy of the move brought them, if it did. (Not the number of
 * its `events`: two versions of the herald may count those differently. The transactions are the chain's own number.)
 */
export function historyMissing(status, origin, old) {
  const begins = status?.ingest?.coverage?.range?.firstSlot, bring = 'Bring the history along (`cutover history`)';
  if (!Number.isInteger(begins)) return 'it does not say where its history begins';
  if (begins !== origin.slot) return `its history begins at slot ${begins}, the world at slot ${origin.slot}: the beginning is missing. ${bring}`;
  for (const [what, has, had] of [['transactions', status.foldedThrough, old?.transactions], ['provinces', status.provinces, old?.provinces]]) if (had !== undefined && !(has >= had)) return `it knows ${has} ${what}, the old machine's knew ${had} when the last copy was taken. ${bring}`;
  return '';
}
/** A file of lines that was copied while it was written to → its whole lines. The last one may have been cut anywhere, also inside a letter. */
export const wholeLines = (bytes) => bytes.subarray(0, bytes.lastIndexOf(10) + 1);
/** How old a last copy may be (hours) when the writers start from it. An older one: the world stood still too long, or it went on without this copy. */
export const COPY_HOURS = 6;
const LOST = 'would be lost: the marches it accepted would never be revealed. Take a new last copy there, and here: `back --go`, then `cutover state --from <the new one> --put-aside --go`. Did nothing run there since (its MOVED-TO-SERVER is still there)? Then say --restore as well';
/** The copy in --from (`about`: its BUNDLE.json, null = none) and the one whose state lies here (`state` in move.json): the same? → '' or why not, in words. */
export function anotherCopy(state, about) {
  if (!about?.takenAt) return 'the directory in --from has no BUNDLE.json that says when the copy was taken: nobody can tell whether it is the one that lies here';
  return about.takenAt === state.takenAt ? '' : `the copy that lies here was taken ${state.takenAt}, the one in --from ${about.takenAt}`;
}
/**
 * After `back`: is the copy in --from newer than the one that the try before began with? → '' or why it cannot be used, in words.
 * `before`: when that one was taken (move.json); `about`: the BUNDLE.json of the one in --from.
 */
export function triedBefore(before, about) {
  if (!before || Date.parse(about?.takenAt) > Date.parse(before)) return '';
  return `it was taken ${about?.takenAt}, and the try that was given up began with one taken ${before}: what ran on the old machine since is not in it. Take a new last copy there. Did nothing run there since (its MOVED-TO-SERVER is still there)? Then say --restore as well`;
}
/**
 * From what would the writers start here, and may they? `done`: move.json → {text, problem}. A second try must not start from the copy of the
 * first: what the old machine did in between would be lost. Once the writers have run here, the state here is the living one and its copy's age says nothing.
 * `began` (the keeper was started here) alone does not say that they have: it may have ended at once. `runs`: it runs here at this moment, on this
 * state (`cutover state` lays none under a keeper that runs). `waits`: it died here, and systemd starts it again within minutes.
 */
export function startsFrom({ state, began, writers }, nowMs, { restore = false, runs = false, waits = false } = {}) {
  if (!state || writers || runs) return { text: '', problem: '' };
  const hours = Math.round((nowMs - Date.parse(state.takenAt ?? '')) / 360_000) / 10, here = began || waits;
  const text = Number.isFinite(hours) ? `the state that lies here is a copy taken ${state.takenAt}, ${hours < 1 ? 'less than an hour' : `${hours} hours`} ago${here ? `, the keeper was started here${began ? ` ${began}` : ''}, and ${waits ? 'has died: systemd starts it again within minutes' : 'does not run now'}` : ''}` : 'nobody knows when the copy was taken whose state lies here';
  if (restore || state.restored || hours <= COPY_HOURS) return { text, problem: '' };
  return { text, problem: `${text}. ${here ? 'Did it settle turns here before it ended (journalctl -u wylls-keeper)? Then what lies here is the newer state: lay no other over it, and say --restore as well. ' : ''}If anything ran on the old machine since, that ${LOST}` };
}
/** What a keeper sent before it was stopped may land a minute or two later, and this machine's clock is not the chain's (minutes). */
const LAST_WORDS = 5;
/**
 * Has a keeper gone on since the copy was taken that lies here? The copy's own one was stopped before. The chain knows: `status` = the /h/status of a
 * herald that has caught up, and its `settling.lastSettledAt` (seconds) is when a turn was settled last. (null: this herald was started after that. Then
 * only the copy's age speaks.) → '' or why nothing may start from this copy, in words. Once the keeper was started here (`began`, `writers`, or it `waits` for
 * its next start) it may have been that one: `wrote` = when it last wrote down what it reads of the chain (ms). It reads every turn that it settles, so one
 * that was settled later was another's; null: nobody can tell whose it was. (`runs`: it runs here now; what it reads next is on its way.) What it accepted
 * itself is in this state alone, so then the old machine's copy may not simply be laid over it.
 */
export function settledSince({ state, began, writers }, status, { restore = false, runs = false, waits = false, wrote = null } = {}) {
  const ran = began || writers || waits, own = ran && wrote, at = status?.settling?.lastSettledAt, late = Math.floor((at * 1000 - (own || Date.parse(state?.takenAt ?? ''))) / 60_000);
  if (!state || runs || restore || state.restored || !(late >= LAST_WORDS)) return '';
  return `on the chain a turn was settled at ${new Date(at * 1000).toISOString()}, ${late} minutes after ${own ? 'the keeper here wrote down for the last time what it reads: another one has run since' : `the copy was taken that lies here: ${ran ? 'by the keeper here or by another one, nobody can tell (its store has no seg-* file)' : 'a keeper has run since'}`}. ${ran ? 'Did the keeper here settle turns too (journalctl -u wylls-keeper)? Then this state has marches that no other machine knows: lay no other over it before somebody has looked at both. ' : ''}If it was the old machine's, what that did ${LOST} (it was ${ran && !own ? 'this server\'s own, or ' : ''}somebody else's keeper then)`;
}
/** Which backup files may go: all but the newest `keep`, the first of each of the last `days` days, and every last copy of a move. */
export function keepList(names, keep, days = 14) {
  const all = [...names].sort(), stay = new Set(all.slice(-keep)), first = new Map();
  for (const n of all) { const d = /-(\d{8})T/.exec(n)[1]; if (!first.has(d)) first.set(d, n); if (/-last\.tar\.cms$/.test(n)) stay.add(n); }
  for (const d of [...first.keys()].sort().slice(-days)) stay.add(first.get(d));
  return all.filter((n) => !stay.has(n));
}

/** SHA256SUMS text → Map(relative path → digest); throws on a line it does not know or a path that leaves the bundle. */
export function parseBundleSums(text) {
  const out = new Map();
  for (const l of String(text).split('\n').filter(Boolean)) {
    const m = /^([0-9a-f]{64}) {2}(\S.*)$/.exec(l);
    if (!m || m[2].startsWith('/') || m[2].split('/').some((p) => p === '..' || p === '.' || p === '') || out.has(m[2])) throw new Error('SHA256SUMS has a line that is not "sha256  relative/path"');
    out.set(m[2], m[1]);
  }
  return out;
}

/**
 * May this bundle be put on this server? → problems in words. `about` = BUNDLE.json, `files` = every file really there (relative),
 * `digest(file)` = its sha256, `world` = {world, program, season}. `restore`: an older backup is meant (no age limit, and the
 * writers may have been running when it was taken).
 */
export function bundleProblems({ about, sums, files, digest, world, nowMs, restore = false }) {
  const bad = [];
  if (about?.schema !== BUNDLE_SCHEMA) return [`BUNDLE.json is not a ${BUNDLE_SCHEMA}`];
  for (const k of ['world', 'program', 'season']) if (String(about[k]) !== String(world[k])) bad.push(`the bundle is of ${k} ${about[k]}, this server is ${k} ${world[k]}`);
  const taken = Date.parse(about.takenAt ?? '');
  if (!Number.isFinite(taken) || taken > nowMs + 300_000) bad.push('BUNDLE.json does not say when it was taken, or says the future');
  else if (!restore) {
    if (about.writersStopped !== true) bad.push('it was taken while the old keeper, gateway, judges or residents still ran: two machines would then act for the same wallets. Stop them there, then take the last copy (state-backup.mjs pack --last)');
    if (nowMs - taken > COPY_HOURS * 3_600_000) bad.push(`it is ${Math.round((nowMs - taken) / 3_600_000)} hours old: take a new one, or say --restore if an old state is what you want`);
  }
  const listed = files.filter((f) => f !== 'SHA256SUMS');
  for (const f of listed) if (!sums.has(f)) bad.push(`${f} is in the bundle but not in its SHA256SUMS`);
  for (const [f, d] of sums) if (!listed.includes(f)) bad.push(`${f} is missing`); else if (digest(f) !== d) bad.push(`${f} is damaged (its sha256 differs)`);
  for (const s of STATE) if (s.need && !sums.has(s.from)) bad.push(`${s.from} is not in it: ${s.what}`);
  for (const f of listed) if (f !== 'BUNDLE.json' && !STATE.some((s) => f === s.from || (s.tree && f.startsWith(`${s.from}/`)))) bad.push(`${f} is not a file this tool knows`);
  return bad;
}

const SERVER_KEYS = ['program', 'season', 'rpc', 'cluster', 'feed', 'api', 'token_file', 'master_seed_file', 'journal'];
export const KEEPER_HEAD = '# made by world-move.mjs: the first lines are this server\'s, the others came with the keeper';
/** Lines that only fit the old machine, or an older keeper. `feed_shared_archive`: the herald's own files, which the keeper's user cannot read here. */
const SHARED = ['feed_shared_archive', 'feed_shared_check_every'], RESERVES = ['reveal_floor', 'send_spare_lamports'];
/**
 * The old machine's keeper.toml for this server: its program, addresses and paths replaced, everything else (roles, pools, limits)
 * kept as it is, but for SHARED and, when the server's keeper needs them no more, RESERVES. `rpc`: the server's own list. `knows`: what
 * its keeper knows (keeperKnows in ../release-files.mjs). → {text, problems, left: the lines left out that are not simply the server's own}
 */
export function keeperForServer(old, { program, season, apiPort, rpc, knows = {} }) {
  const problems = [], left = [], kept = [], lines = String(old).split('\n'), said = {};
  const plain = (v) => v?.replace(/\s+#.*$/, '').replace(/^"|"$/g, '');
  let top = true;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*\[/.test(lines[i])) top = false;
    const m = top && /^\s*([A-Za-z0-9_-]+)\s*=(.*)$/.exec(lines[i]);
    if (!m) { if (!lines[i].startsWith(KEEPER_HEAD)) kept.push(lines[i]); continue; }
    // a value may run over several lines: until its brackets close (brackets inside strings and comments do not count)
    const depth = (s) => { const b = s.replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, '').replace(/#.*$/, ''); return (b.match(/[[{]/g) ?? []).length - (b.match(/[\]}]/g) ?? []).length; };
    const from = i; let open = depth(m[2]);
    while (open > 0 && i + 1 < lines.length) open += depth(lines[++i]);
    if (open !== 0) problems.push(`${m[1]}: its brackets do not close`);
    said[m[1]] = m[2].trim();
    if (SHARED.includes(m[1])) left.push(m[1]);
    else if (knows.ownReserve && RESERVES.includes(m[1])) left.push(`${m[1]} = ${plain(said[m[1]])}`);
    else if (![...SERVER_KEYS, 'rpc_header_file', 'health_file'].includes(m[1])) kept.push(...lines.slice(from, i + 1));
  }
  if (said.program !== undefined && !/CHANGE-ME/.test(said.program) && plain(said.program) !== program) problems.push('it is the keeper of another program');
  if (said.season !== undefined && plain(said.season) !== String(season) && !/CHANGE-ME/.test(said.program ?? '')) problems.push('it is the keeper of another season');
  for (const l of kept) if (!/^\s*#/.test(l) && /["'](?:\/|~)/.test(l)) problems.push(`${/^\s*([A-Za-z0-9_-]+)/.exec(l)?.[1] ?? 'a line'} names a file of the old machine: move that file and give its new place by hand`);
  for (const u of rpc) if (/["\\\n]/.test(u)) problems.push('an RPC address holds a character that cannot be written');
  while (kept.length && !kept[0].trim()) kept.shift();
  const own = '/run/credentials/wylls-keeper.service';
  const text = [KEEPER_HEAD, `program = "${program}"`, `season = ${season}`, `rpc = [${rpc.map((u) => `"${u}"`).join(', ')}]`, 'cluster = "devnet"', 'feed = "rpc"', `api = "127.0.0.1:${apiPort}"`,
    `token_file = "${own}/keeper.token"`, `master_seed_file = "${own}/keeper.seed"`, `journal = "${LIB}/keeper/keeper.journal.sqlite"`, ...(knows.report ? [`health_file = "${KEEPER_REPORT}"`] : []), '', ...kept].join('\n');
  return { text: text.endsWith('\n') ? text : `${text}\n`, problems, left };
}

/** This server's own keeper.toml with another list of RPC addresses; every other line stays, also one that a person wrote here. */
export function rpcOnly(text, rpc) {
  const problems = rpc.some((u) => /["\\\n]/.test(u)) ? ['an RPC address holds a character that cannot be written'] : [];
  const top = text.split(/^\s*\[/m)[0], lines = top.match(/^[ \t]*rpc[ \t]*=.*$/gm) ?? [];
  if (lines.length !== 1 || !/^[ \t]*rpc[ \t]*=[ \t]*\[[^\]\n]*\][ \t]*(#.*)?$/.test(lines[0])) problems.push('its `rpc = [ … ]` is not one line: write the addresses of rpc.env there by hand');
  // (the line itself, not the first place where these words stand: a comment above may hold them too)
  return { text: problems.length ? text : text.replace(/^[ \t]*rpc[ \t]*=.*$/m, () => `rpc = [${rpc.map((u) => `"${u}"`).join(', ')}]`), problems };
}

/** The residents' settings for this server: who they are stays; where they live and whom they ask is the server's. */
export function residentsForServer(old, { heraldPort, gatewayPort, program, seasonAddress }) {
  const c = JSON.parse(old);
  for (const k of ['healthSummaryPath', 'stopFile']) delete c[k];
  return { ...c, gateway: `http://127.0.0.1:${gatewayPort}`, herald: `http://127.0.0.1:${heraldPort}`, expectProgram: program, expectSeason: seasonAddress, stateRoot: `${LIB}/ai-supervisor` };
}

/** A host name. Its last part holds a letter: 203.0.113.7 is an address, and no certificate or tunnel is made for one. */
const HOST = /^(?=.{4,200}$)([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+(?=[0-9-]*[a-z])[a-z0-9]([a-z0-9-]*[a-z0-9])?$/;
/**
 * '' or why the world must not open under this name. A village without a wallet is kept by the visitor's browser under the address of the page:
 * after the first visitor no other name will do, and the next world needs one of its own. So the name says which world it is.
 */
export const nameProblem = (host, world) => (new RegExp(`(^|\\D)${world}(\\D|$)`).test(host.split('.')[0]) ? ''
  : `${host} does not say which world it is. A village without a wallet is tied to the address of the page: a world keeps the name that it opens with, and the next one needs another. Use world${world}.<your domain> (world.<your domain> only sends people on to the world that is open: bootstrap/README.md, step 2)`);
/** The settings a person gives, checked → problems. */
export function answersProblems({ worldHost, mcpHost, tunnelId, rulesetHash }, world) {
  const bad = [];
  for (const [k, v] of [['--world-host', worldHost], ['--mcp-host', mcpHost]]) if (v !== undefined && (!HOST.test(v) || /change-me/i.test(v))) bad.push(`${k}: a host name in small letters (not an address in numbers), without https:// and without a path`);
  if (worldHost && worldHost === mcpHost) bad.push('--world-host and --mcp-host must be two names');
  if (worldHost && !bad.length && nameProblem(worldHost, world)) bad.push(`--world-host: ${nameProblem(worldHost, world)}`);
  if (tunnelId !== undefined && !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(tunnelId)) bad.push('--tunnel-id: the id `cloudflared tunnel create` printed');
  if (rulesetHash !== undefined && !/^[0-9a-f]{64}$/.test(rulesetHash)) bad.push('--ruleset-hash: 64 hex characters');
  return bad;
}
/** What each settings file needs filled: [file, template (made from it when missing), [[placeholder, which answer], …]]. */
export const FILL = Object.freeze([
  ['/etc/wylls/world.env', null, [['CHANGE-ME-64-hex-ruleset-hash', 'rulesetHash']]],
  ['/etc/wylls/herald.env', null, [['world4.CHANGE-ME.example', 'worldHost']]],
  ['/etc/wylls/mcp-public.env', null, [['mcp.CHANGE-ME.example', 'mcpHost'], ['world4.CHANGE-ME.example', 'worldHost', 'behind #']]],
  ['/etc/wylls/status.env', null, [['world4.CHANGE-ME.example', 'worldHost']]],
  ['/etc/wylls/cloudflared.yml', 'edge/cloudflared.yml.example', [['CHANGE-ME-TUNNEL-UUID', 'tunnelId'], ['world4.CHANGE-ME.example', 'worldHost'], ['mcp.CHANGE-ME.example', 'mcpHost']]],
  ['/etc/nginx/conf.d/wylls.conf', 'edge/nginx-wylls.conf.example', [['world4.CHANGE-ME.example', 'worldHost'], ['mcp.CHANGE-ME.example', 'mcpHost']]],
]);
/** One file filled → {text, missing: answers still needed, other: answers the file contradicts}. A pair marked `behind #` stands only in lines that wait for a decision: filled, never asked for. */
export function fillText(text, pairs, answers) {
  const missing = [], other = [];
  let t = text;
  const live = () => t.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
  for (const [mark, key, behind] of pairs) {
    if (behind) { if (answers[key] !== undefined) t = t.replaceAll(mark, answers[key]); continue; }
    if (live().includes(mark)) { if (answers[key] === undefined) missing.push(key); else t = t.replaceAll(mark, answers[key]); }
    else if (answers[key] !== undefined && !live().includes(answers[key])) other.push(key);
  }
  return { text: t, missing, other };
}

/** Where a program is looked for that a unit names without its place (systemd.exec(5): the PATH of a system service). */
const UNIT_PATH = ['/usr/local/sbin', '/usr/local/bin', '/usr/sbin', '/usr/bin'];
/**
 * Can a backup leave this server as backup.env says (WYLLS_BACKUP_SEND: a program and its arguments)? → a line for each thing that is not here: the
 * program itself, and what it needs of its own beside the backups (rclone's settings, a key, known_hosts). Where the file goes is not looked at.
 * `isProgram`, `isThere` (there, and not empty: step 8 of the guide makes rclone's before it is filled in): asked with a path on the server.
 */
export function sendProblems(line, { isProgram, isThere }) {
  const [program, ...args] = String(line ?? '').trim().split(/\s+/), out = [];
  if (!program || program === 'none') return out;
  if (!(program.includes('/') ? [program] : UNIT_PATH.map((d) => `${d}/${program}`)).some(isProgram)) out.push(`${program} is not on this server, so no backup would leave it${/(^|\/)rclone$/.test(program) ? ': apt-get install -y rclone' : ''}`);
  for (const a of args) { const own = /(?:^|=)(\/var\/lib\/wylls\/backup\/[^{}]+)$/.exec(a)?.[1]; if (own && !isThere(own)) out.push(`${own} is not there, or it is empty (bootstrap/README.md, step 8: how it is made)`); }
  return out;
}
