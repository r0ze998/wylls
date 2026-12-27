// ⑦ the first village's confirm (confirmHome) is its own viewer's and world's (Lane C, 2026-11-17). Before: after each
// of its waits it wrote pending / error on whatever choice stood then, its end took the busy mark off a newer choice,
// it went on to Join / key / PlaceHome for whoever the page had become, and the note of a sent Join or PlaceHome — the
// only record that a transaction left this browser — was written in the record of the page AS IT WAS WHEN THE SEND
// ANSWERED (another wallet's or world's), or not at all (a Join's note was written only if a choice stood busy then).
// WRITTEN, NOT RUN. KEY-FREE and import-free beyond node:test / node:assert / node:fs: controller.mjs is read as TEXT,
// not imported (it loads fi18n.mjs and lang.mjs, the subjects of refused tests). A text check of the order the cases
// rely on; it runs no page, herald, world, wallet or send.
//   Expected, case by case:
//   K1 the record of a moment: homeNoteNow takes the existing key and the existing place once; the key, the place and
//      the record's shape are what they were
//   K2 the run: the context number is taken at the press, BEFORE the first wait (the candidates reading a press with
//      no selection asks for); a change of viewer, herald or world during that wait ends the press there. Then the
//      choice object and the record; `mine` = that choice still stands and the context is the same
//   K3 what the confirm shows is written on its own choice and only while it is its own; its end takes off its own busy
//      mark only, and lets a choice kept across a change of world go
//   K4 after every wait that a later step follows, a confirm that is no longer its own stops: no Join, no key, no
//      PlaceHome, no selection saved, no note cleared
//   K5 SENT IS KEPT: inside the confirm, a note with a signature is saved in the run's record whether or not the
//      confirm is still its own; anything else is saved only while it is
//   K6 the chain's "failed / expired" lets a note go only in the record it was written in and only if the note is
//      still of a signature this send wrote
//   K7 the ordinary Join: the record is taken in the same stretch, without a wait, as the wallet it is signed with;
//      written there; a confirm that is no longer its own after the key was derived remembers nothing and sends nothing
//   K8 (corrected, fail closed) a press made with no wallet ends after the connect it asks for, whatever the connect
//      did: nothing the connect hands back says which wallet it connected, so the press never goes on to a Join or a
//      PlaceHome; the wallet stays connected and the person presses again on the page as it then is. A press made
//      with a wallet is unchanged
//   K9 unchanged, word for word: local play's Join note and re-check, the PlaceHome note's line, the ordinary re-check,
//      the key step, what is sent and when
//   K10 an unknown outcome is never a leave to send again: the note is cleared in the same three places as before
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ctl = readFileSync(new URL('../../permutation-server/web/frontier/controller.mjs', import.meta.url), 'utf8');
const fnOf = head => { const at = ctl.indexOf(head); assert.ok(at >= 0, head); return ctl.slice(at, ctl.indexOf('\n}\n', at) + 2); };
const order = (body, ...parts) => { let at = -1; for (const p of parts) { const i = body.indexOf(p, at + 1); assert.ok(i > at, `in order: ${p}`); at = i; } };
const code = body => body.split('\n').filter(l => !l.trim().startsWith('//')).join('\n');
const ch = fnOf('export async function confirmHome() {'), chc = code(ch);
const joinAt = ctl.indexOf('  join: async () => {'), join = ctl.slice(joinAt, ctl.indexOf('\n  },\n', joinAt)), joinOrdinary = join.slice(join.indexOf('    const pin = io.pinned();'));

test('K1 the record of a moment is the existing key and place', () => {
  assert.ok(ctl.includes('const homeKeyNow = () => scope() ? homeKey(scope(), viewerKey()) : null;'));
  assert.ok(ctl.includes('const homeStorage = () => (localPlay ? localHomeMemory : uiStorage);'));
  assert.ok(ctl.includes('const saveHomePatch = patch => homeKeyNow() ? saveHome(homeStorage(), homeKeyNow(), patch) : null;'));
  assert.ok(ctl.includes('const homeNoteNow = () => { const key = homeKeyNow(); return key ? { key, storage: homeStorage() } : null; };'));
  assert.ok(ctl.includes('const saveHomeAt = (at, patch) => (at ? saveHome(at.storage, at.key, patch) : null);'));
  assert.equal(ctl.split('saveHome(uiStorage').length - 1 + ctl.split('loadHome(uiStorage').length - 1, 0);
});

test('K2 the run and its question', () => {
  order(chc, 'if (!instantHomeEnabled(FS.season) || FS.homeChoice?.busy) return;', 'const pressed = contextSeq;', 'await refreshHomes({ force: true });',
    // (fix-loop8, LP8-2: neither end is silent now — made again by itself under the same viewer, world and nation, or said)
    "if (contextSeq !== pressed) return pressAgain('context');", 'else if (FS.homeChoice?.busy) return;', "else if (!FS.homeChoice?.selected) return FS.homeChoice?.error ? undefined : pressAgain('unread');",
    'const run = { choice: FS.homeChoice, ctx: pressed, note: homeNoteNow(), sent: new Set() };',
    'run.choice.busy = true; run.choice.error = null;', 'const mine = () => FS.homeChoice === run.choice && contextSeq === run.ctx;', 'try {');
  assert.equal(chc.slice(0, chc.indexOf('const pressed = contextSeq;')).split('await ').length - 1, 0, 'nothing is awaited before the press\'s context is taken');
  // (the context number moves with the viewer, the herald and the world)
  assert.ok(ctl.includes('const nextContext = () => { contextSeq += 1; FS.contextSeq = contextSeq; FS.orderFloor = orderSeq; };'));
});

test('K3 what it shows is its own; its end is its own', () => {
  assert.ok(chc.includes("const pending = p => { if (!mine()) return; run.choice.pending = p; invalidate('panel'); };"));
  // (fix-devnet-join-wait: the error may carry `retry` / `waited` — the record of a landed send not shown yet; still only on ITS choice)
  assert.ok(chc.includes("const error = (code, text, more = null) => { if (!mine()) return; run.choice.error = { code, text, ...(more ?? {}) }; invalidate('panel'); };"));
  const afterRun = chc.slice(chc.indexOf('const run = {'));
  assert.doesNotMatch(afterRun, /FS\.homeChoice\.(busy|pending|error|selected) ?=/, 'nothing is written on "whatever choice stands now"');
  order(chc, 'finally {', 'run.choice.busy = false; run.choice.pending = null;', 'if (FS.homeChoice === run.choice && contextSeq !== run.ctx) FS.homeChoice = null;', "invalidate('panel', 'tabs', 'map');");
  assert.doesNotMatch(chc, /finally \{ if \(FS\.homeChoice\) \{ FS\.homeChoice\.busy = false;/);
});

test('K4 a confirm that is no longer its own stops before every later step', () => {
  order(chc, "if (FS.meStatus !== 'ready') { await refresh(); if (FS.meStatus !== 'ready') return; }", 'if (!mine()) return;', 'const saved = readHome();');
  // (local play's re-check keeps its own pinned lines; the confirm's question follows them, before anything is cleared)
  order(chc, 'await refresh();', 'if (!still()) return;', 'if (FS.homeGrant) return;', 'if (!mine()) return;', "if (saved.pending.kind === 'Join' && FS.citizen) saveHomePatch({ pending: null });");
  // (after either re-check, before the place is read)
  order(chc, "else if (!tracked.ok && ['failed', 'expired'].includes(tracked.state)) saveHomePatch({ pending: null });", 'if (!mine()) return;', 'let site = run.choice.selected;',
    'const env = await loadEnvelope(site.p, site.q);', 'if (!mine()) return;', 'saveHomePatch({ selected: site });',
    "pending('joining');", "if (!await waitForOwn(() => !!FS.citizen, { what: 'join', still: mine })) return notShown(", 'if (!mine()) return;',
    'homeJoinStill = mine;', 'const joined = await ACTIONS.join();', 'if (!joined?.ok || !mine()) return;', "if (!await waitForOwn(() => !!FS.citizen, { what: 'join', still: mine })) return notShown(", 'if (!mine()) return;', 'saveHomePatch({ pending: null });',
    'await ACTIONS.session(); await refresh();', 'if (!mine() || !FS.session || FS.sessionProblem) return;', "pending('placing');", "const placed = await act('PlaceHome',",
    'if (!mine()) return;', "if (!placed?.ok) { await refresh(); if (mine() && !FS.homeGrant) error(");
});

test('K5 sent is kept; the rest only while it is its own', () => {
  order(chc, 'const saveHomePatch = patch => {',
    "if (typeof patch?.pending?.signature === 'string') { run.sent.add(patch.pending.signature); return saveHomeAt(run.note, patch); }",
    'return mine() ? saveHomeAt(run.note, patch) : null;', '};');
  // (the PlaceHome note is written through it — the line itself is what it was)
  // (item25-1-village: a first village the operator paid for is noted as relay-sent instead of with a local scope)
  assert.ok(chc.includes("onSent: (r, sentUnder) => saveHomePatch({ pending: { kind: 'PlaceHome', signature: r.signature, ...(fv ? { via: 'relay' } : typeof sentUnder?.scope === 'string' ? { scope: sentUnder.scope } : {}) } }),"));
  // (and the Join's, in the ordinary path, with no condition read when the send answers)
  assert.ok(joinOrdinary.includes("const lifecycle = { onSent: r => { if (noteAt) { noteSent.add(r.signature); saveHomeAt(noteAt, { pending: { kind: 'Join', signature: r.signature } }); } },"));
  assert.doesNotMatch(joinOrdinary, /FS\.homeChoice\?\.busy\) saveHomePatch/, 'no longer decided by the page as it is when the send answers');
});

test('K6 "failed / expired" lets go only of this send\'s own note, where it was written', () => {
  assert.ok(ctl.includes('const dropHomeNote = (at, sigs) => { if (!at) return; const n = loadHome(at.storage, at.key).pending; if (n && sigs.has(n.signature)) saveHome(at.storage, at.key, { pending: null }); };'));
  assert.ok(chc.includes('onLost: () => dropHomeNote(run.note, run.sent) });'));
  assert.ok(joinOrdinary.includes('onLost: () => dropHomeNote(noteAt, noteSent) };'));
  assert.doesNotMatch(chc, /onLost: \(\) => saveHomePatch\(\{ pending: null \}\)/);
});

test('K7 the ordinary Join: the record of the wallet it is signed with', () => {
  order(join, '  join: async () => {', 'const still = homeJoinStill; homeJoinStill = null;', 'if (localPlay || devnetPlay) {', 'const pin = io.pinned();', 's = await fsession.derive({',
    "if (still && !still()) return { ok: false, code: 'ContextChanged' };", 'fsession.remember(s);', 'FS.session = s;',
    'const noteAt = FS.homeChoice?.busy ? homeNoteNow() : null, noteSent = new Set();', 'const lifecycle = {', 'if (FS.prize) return paidJoin(s, lifecycle);',
    "return act('Join', {", 'onSent: lifecycle.onSent, onLost: lifecycle.onLost });');
  const tail = code(joinOrdinary.slice(joinOrdinary.indexOf('const noteAt =')));
  assert.equal(tail.split('await ').length - 1, 0, 'no wait between the record taken and the Join handed to act / paidJoin');
  // (act → actOnce reads the wallet before its first wait for a Join; paidJoin reads it at its first lines)
  const once = fnOf('async function actOnce(');
  order(once, "if (name === 'Join' || name === 'JoinResident' || name === 'SetSession' || signer === 'wallet' || resident) {", 'const w = wallet.connected();', 'sign = { wallet: w };');
  order(fnOf('async function paidJoin('), 'const w = wallet.connected();', 'await refreshPrize({ force: true });', 'prizeIo.payAndJoin({ wallet: w,');
  assert.ok(ctl.includes('let homeJoinStill = null;'));
});

test('K8 a press made with no wallet ends after its connect', () => {
  order(chc, 'try {', 'if (!FS.wallet) {', 'const i = (FS.walletList ?? []).findIndex(w => !w.why);', "if (i < 0) return error('NoWallet',",
    "pending('connecting'); await ACTIONS.connect({ i: String(i) });", 'return;', '}',
    "if (FS.meStatus !== 'ready') { await refresh(); if (FS.meStatus !== 'ready') return; }", 'if (!mine()) return;', 'const saved = readHome();');
  // (nothing stands between the connect and the end of the press: no condition under which it would go on)
  const branch = chc.slice(chc.indexOf('if (!FS.wallet) {'), chc.indexOf("if (FS.meStatus !== 'ready') {"));
  assert.match(branch, /await ACTIONS\.connect\(\{ i: String\(i\) \}\);\n\s+return;\n\s+\}\n\s*$/);
  assert.equal(branch.split('await ').length - 1, 1);
  assert.doesNotMatch(chc, /takeOver|connectStands|connectedAs|fromConnect|run\.choice = /, 'the run never moves to another choice');
  // (so every Join and PlaceHome of a confirm is of a press made with a wallet, on the choice it was pressed on)
  assert.ok(chc.indexOf('await ACTIONS.join()') > chc.indexOf("if (FS.meStatus !== 'ready') {"));
  assert.ok(chc.indexOf("await act('PlaceHome'") > chc.indexOf("if (FS.meStatus !== 'ready') {"));
  // (the connect itself is what it was: it is not undone, and it hands back nothing about the wallet)
  const conAt = ctl.indexOf('  connect: async d => {'), con = ctl.slice(conAt, ctl.indexOf('\n  },\n', conAt));
  order(con, 'await wallet.connect(entry,', "} catch (e) { return failed({ code: e.code ?? 'WalletError', text: e.message }); }", 'await syncConnectedWallet({ refreshUnchanged: true });');
  assert.doesNotMatch(con, /disconnect|return \{|return wallet|return w\b/);
});

test('K9 unchanged, word for word', () => {
  const local = join.slice(0, join.indexOf('    const pin = io.pinned();'));
  assert.ok(local.includes("onSent: (r, sentUnder) => { if (FS.homeChoice?.busy) saveHomePatch({ pending: { kind: 'Join', signature: r.signature, ...(typeof sentUnder?.scope === 'string' ? { scope: sentUnder.scope } : {}) } }); },"));
  assert.ok(local.includes('onLost: () => { if (FS.homeChoice?.busy) saveHomePatch({ pending: null }); } });'));
  assert.doesNotMatch(local, /fsession|FS\.session|SetSession|publicKeyBytes|faucet|payAndJoin|remember\(/);
  assert.match(ch, /const s = await localAct\.recheckLocalPending\(localActLedger, lscope, saved\.pending, \{ origin: g\.relay, still, lane: pl\.lane \}\);\n\s+if \(s\.state === 'left' \|\| !still\(\)\) return;\n\s+if \(s\.state === 'other-scope'\) return error\('PendingHome',/);
  // (fix-devnet-join-wait: between the read and the note's clearing, the wait for a landed Join / PlaceHome not shown yet)
  assert.match(ch, /\} else if \(saved\.pending\) \{\n\s+pending\('confirming'\);\n\s+const tracked = await tx\.track\(saved\.pending\.signature\);\n\s+await refresh\(\);\n\s+if \(FS\.homeGrant\) return;\n[\s\S]{0,1500}?\n\s+if \(saved\.pending\.kind === 'Join' && FS\.citizen\) saveHomePatch\(\{ pending: null \}\);\n\s+else if \(!tracked\.ok && \['failed', 'expired'\]\.includes\(tracked\.state\)\) saveHomePatch\(\{ pending: null \}\);/);
  assert.match(ch, /if \(!localPlay && !devnetPlay && !FS\.resident && \(!FS\.session \|\| FS\.sessionProblem\)\) \{\n\s+await ACTIONS\.session\(\);/);
  // (item25-1-village: the wallet is the actor of a first village the operator pays for)
  assert.ok(ch.includes("const placed = await act('PlaceHome', { v: { holding: site, faction: FS.citizen.faction, ...(fv ? { actor: fv.actor } : {}) }, fields: { p: site.p, q: site.q, site: site.site },"));
  assert.ok(joinOrdinary.includes("fields: { faction: FS.joinDraft.faction, session: s.publicKeyBytes, session_expiry: BigInt(Math.floor(now()) + SESSION_DAYS - 600) },"));
});

test('K10 an unknown outcome is never a leave to send again', () => {
  // (fix-devnet-join-wait adds two, both on what the page SEES: a rim village request's ticket or village shown — on the
  //  re-check of its note, and after this confirm's own request; a landed send not shown yet is waited for, never cleared)
  // (item25-1-village: + the ordinary re-check of a relay-sent rim request whose ticket is seen)
  // (launch-lane3, 2026-12-27: + the ordinary re-check of a send the relay PAID for, asked about for a minute with nothing known. It is still no leave to send
  //  again: the relay's book says "wait" until the first is lost for certain, frontier-test-gaps-61-sponsor-off.test.mjs. No other note goes that way)
  assert.equal(chc.split('saveHomePatch({ pending: null })').length - 1, 9, 'local: landed-and-seen, request-seen, failed; ordinary: the same two + a relay-sent request seen + a relay-paid send that is the relay\'s to answer for; after this confirm\'s own Join is seen; after its own request is seen');
  assert.equal(chc.split("'unknown'").length - 1, 1); assert.ok(chc.includes("else if (saved.pending.via === 'relay' && tracked.state === 'unknown') saveHomePatch({ pending: null });"));
  assert.equal(chc.split("return error('PendingHome', L`参加の結果を確認しています。土地を重ねて申請せず、しばらくしてから再確認してください。`);").length - 1, 4);
  assert.doesNotMatch(chc.slice(chc.indexOf('const run = {')), /saveHomeAt\(run\.note, \{ pending: null \}\)|storage\.set|localHomeMemory/);
  // (one Join and one PlaceHome asked for per confirm, as before)
  assert.equal(chc.split('await ACTIONS.join()').length - 1, 1);
  assert.equal(chc.split("await act('PlaceHome'").length - 1, 1);
});
