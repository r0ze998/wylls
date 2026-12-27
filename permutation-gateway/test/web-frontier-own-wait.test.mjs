// fix-devnet-join-wait (herald-load-50 F3/F5): the page's wait for its OWN record after a landed send. The herald reads
// finalized transactions only, so on a real cluster a Join shows there ≈13 s (plus poll and ingest) after it landed;
// the old wait gave up after 5 × 1 s and the first village's request was never filed. Pure: fake clock and sleep, the
// join card rendered from a state object, and the controller's source where the wait and the polls are wired.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { waitForOwnRecord, ownWaitDelay, OWN_WAIT_MS, OWN_WAIT_EVERY_MS } from '../../permutation-server/web/frontier/fown-wait.mjs';
import { renderNations, render } from '../../permutation-server/web/frontier/screens/join.mjs';
import { againTexts } from '../../permutation-server/web/frontier/fagain.mjs';
import { loadAgainTexts } from '../../permutation-server/web/frontier/fagain-load.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';

const ctl = readFileSync(new URL('../../permutation-server/web/frontier/controller.mjs', import.meta.url), 'utf8');
const fakeClock = () => { let t = 1_000_000; const slept = []; return { now: () => t, sleep: async ms => { slept.push(ms); t += ms; }, slept, advance: ms => { t += ms; } }; };

test('the record that shows after 30 s (finalized lag) is waited for; reads grow apart, never past the cap', async () => {
  const c = fakeClock(); let reads = 0; const seen = [];
  const t0 = c.now();
  const r = await waitForOwnRecord({ predicate: () => c.now() - t0 >= 30_000, read: async () => { reads++; }, progress: s => seen.push(s), now: c.now, sleep: c.sleep });
  assert.equal(r.ok, true); assert.ok(r.secs >= 30 && r.secs < 40, `waited ${r.secs}`);
  assert.deepEqual(c.slept.slice(0, 6), [1000, 1000, 2000, 2000, 3000, 3000]);
  assert.ok(c.slept.slice(6).every(ms => ms === OWN_WAIT_EVERY_MS));
  assert.equal(reads, c.slept.length + 1, 'one read at once, then one after every gap');
  assert.ok(seen.length >= 5 && seen.every((s, i) => i === 0 || s >= seen[i - 1]), 'progress in whole seconds, growing');
  assert.equal(ownWaitDelay(0), 0); assert.equal(ownWaitDelay(100), OWN_WAIT_EVERY_MS);
});

test('a read that throws or a record that cannot be read for a moment is not an answer: the wait goes on', async () => {
  const c = fakeClock(); let n = 0;
  const r = await waitForOwnRecord({ predicate: () => n >= 4, read: async () => { n++; if (n < 4) throw new Error('herald 503'); }, now: c.now, sleep: c.sleep });
  assert.equal(r.ok, true); assert.equal(n, 4);
  const p = await waitForOwnRecord({ predicate: () => { throw new Error('bad'); }, read: async () => {}, now: c.now, sleep: c.sleep, maxMs: 10_000 });
  assert.deepEqual(p.ok, false); assert.equal(p.why, 'timeout');
});

test('never shown: it stops at the deadline (wall time), says so, and never sleeps past it', async () => {
  const c = fakeClock(); const t0 = c.now(); let reads = 0;
  const r = await waitForOwnRecord({ predicate: () => false, read: async () => { reads++; }, now: c.now, sleep: c.sleep });
  assert.equal(r.ok, false); assert.equal(r.why, 'timeout');
  assert.ok(c.now() - t0 <= OWN_WAIT_MS, `${c.now() - t0} ms`); assert.ok(c.now() - t0 > OWN_WAIT_MS - OWN_WAIT_EVERY_MS - 1);
  assert.ok(OWN_WAIT_MS >= 120_000, 'longer than finality + an ingest burst (herald-load-50: max 90 s at gap 250)');
  assert.ok(reads >= 30 && reads <= 45, `${reads} reads in three minutes, not a flood`);
  // (slow reads count: the deadline is wall time, not a number of reads)
  const s = fakeClock(); const s0 = s.now();
  const slow = await waitForOwnRecord({ predicate: () => false, read: async () => { s.advance(20_000); }, now: s.now, sleep: s.sleep, maxMs: 60_000 });
  assert.equal(slow.why, 'timeout'); assert.ok(s.now() - s0 <= 60_000 + 20_000);
});

test('the page moved (another wallet, world or confirm): the wait ends as `left` and reads nothing more', async () => {
  const c = fakeClock(); let reads = 0, here = true;
  const r = await waitForOwnRecord({ predicate: () => false, read: async () => { reads++; if (reads === 3) here = false; }, still: () => here, now: c.now, sleep: c.sleep });
  assert.equal(r.ok, false); assert.equal(r.why, 'left'); assert.equal(reads, 3);
});

// ---------------------------------------------------------------- the join card
const season = { programVersion: 2, conquestParams: { heartlandMaxRing: 3 } };
const base = { mode: 'play', season, wallet: { address: 'W', name: 'Test Wallet' }, walletList: [], joinDraft: { faction: 2 }, inFlight: 0, devnetPlay: { relay: 'x' } };
test('while it waits the card says what it waits for and how long (JA and EN), on the nations screen and the placing screen', () => {
  for (const lang of ['ja', 'en']) {
    setLang(lang);
    const waiting = { ...base, homeChoice: { faction: 2, busy: true, pending: 'joining', ownWait: { what: 'join', secs: 17 }, candidates: [] } };
    const nat = String(renderNations(waiting));
    assert.match(nat, /data-own-wait="join"/);
    assert.match(nat, lang === 'ja' ? /記録を待っています…（参加、17 秒）/ : /Waiting for the record… \(Join, 17 s\)/);
    const placing = String(render({ ...waiting, land: { stage: 'joined' }, citizen: { faction: 2, flags: 0 }, session: {}, homeChoice: { ...waiting.homeChoice, pending: 'ticket', ownWait: { what: 'ticket', secs: 42 } } }));
    assert.match(placing, /data-own-wait="ticket"/);
    assert.match(placing, lang === 'ja' ? /村の申し込み、42 秒/ : /Village request, 42 s/);
    if (lang === 'en') assert.doesNotMatch(placing.match(/data-own-wait[^<]*/)[0], /[぀-ヿ]/, 'no Japanese left in the English line');
  }
  setLang('ja');
});

test('a wait that ended without the record says why and offers 「もう一度確かめる」 (home-confirm), not the candidates reread', () => {
  for (const lang of ['ja', 'en']) {
    setLang(lang);
    const err = { code: 'PendingHome', text: 'x', retry: true, waited: 'join' };
    const nat = String(renderNations({ ...base, homeChoice: { faction: 2, error: err, candidates: [] } }));
    assert.match(nat, /data-act="home-confirm" data-own-retry="join"/);
    assert.match(nat, lang === 'ja' ? /もう一度確かめる/ : /Check again/);
    assert.doesNotMatch(nat, /data-act="home-reread"/);
    const placing = String(render({ ...base, land: { stage: 'joined' }, citizen: { faction: 2, flags: 0 }, session: {}, homeChoice: { faction: 2, error: { ...err, waited: 'ticket' }, candidates: [] } }));
    assert.match(placing, /data-own-retry="ticket"/);
    assert.doesNotMatch(placing, /村を築いて始める|Build your village and begin/, 'no "build" button that reads like sending the request again');
    // (any other error keeps the reread, as before)
    assert.match(String(renderNations({ ...base, homeChoice: { faction: 2, error: { code: 'Unavailable', text: 'y' }, candidates: [] } })), /data-act="home-reread"/);
  }
  setLang('ja');
});

// verify-pr172: on devnet the page makes no in-game key (the wallet signs every command), so the card the player sees
// while the rim request is waited for — and through the whole ticket turn — is the request's own view, never the key
// card 「ゲーム内の鍵…鍵を作り直す」 (seen live in P7 behind a 60 s ingest delay: it hid the wait line and the retry).
test('devnet play, no in-game key: the rim request\'s wait, its retry and the ticket view are shown, not the key card', () => {
  for (const lang of ['ja', 'en']) {
    setLang(lang);
    const keyCard = lang === 'ja' ? /ゲーム内の鍵|鍵を作り直す/ : /in-game key|Make the key again/i;
    const joined = { ...base, land: { stage: 'joined' }, citizen: { faction: 2, flags: 0 }, session: null };
    const waiting = String(render({ ...joined, homeChoice: { faction: 2, busy: true, pending: 'ticket', ownWait: { what: 'ticket', secs: 42 }, candidates: [] } }));
    assert.match(waiting, /data-own-wait="ticket"/); assert.doesNotMatch(waiting, keyCard);
    const retry = String(render({ ...joined, homeChoice: { faction: 2, error: { code: 'PendingHome', text: 'x', retry: true, waited: 'ticket' }, candidates: [] } }));
    assert.match(retry, /data-own-retry="ticket"/); assert.doesNotMatch(retry, keyCard);
    const ticket = String(render({ ...joined, land: { stage: 'ticket', ticket: { sites: [{ p: -128, q: 66, site: 10 }], next: 0, bell: 6 } }, nowBell: 6 }));
    assert.match(ticket, lang === 'ja' ? /村の申し込みは済んでいます/ : /request/i);
    assert.doesNotMatch(ticket, keyCard);
    // (outside devnet and local play a wallet Citizen without its key still gets the key card)
    const { devnetPlay, ...plain } = joined;
    assert.match(String(render({ ...plain, homeChoice: { faction: 2, candidates: [] } })), keyCard);
  }
  setLang('ja');
});

// ---------------------------------------------------------------- the controller's wiring
const fn = head => { const i = ctl.indexOf(head); assert.ok(i >= 0, head); return ctl.slice(i, ctl.indexOf('\n}\n', i)); };
test('confirmHome: every wait for the own record is the lag-tolerant one, scoped to its confirm; a timeout is said with a retry', () => {
  assert.doesNotMatch(ctl, /for \(let i = 0; i < 5; i\+\+\) \{\n\s+await refresh\(\);/, 'the 5 × 1 s loop is gone');
  const w = fn('async function waitForOwn(');
  assert.match(w, /waitForOwnRecord\(\{ predicate, read: \(\) => refresh\(\), still, progress: mark \}\)/);
  const ch = fn('export async function confirmHome() {');
  const waits = [...ch.matchAll(/await waitForOwn\(([^\n]*)/g)].map(m => m[1]);
  assert.ok(waits.length >= 6, `${waits.length} waits`);
  for (const x of waits) assert.match(x, /\{ what: '?(join|ticket|home)?'?[^}]*still: /, `scoped: ${x}`);
  // (item25-1-village: and once more on the re-check of a rim request the operator paid for, sent through the relay)
  assert.equal((ch.match(/return notShown\('ticket'\)/g) ?? []).length, 2);
  // (the rim village request: waited for until its TICKET shows — not until the turn's end — and noted, so a retry asks, never files again)
  assert.match(ch, /if \(!await waitForOwn\(ticketShown, \{ what: 'ticket', still: mine \}\)\) return notShown\('ticket'\);/);
  assert.match(ch, /const ticketShown = \(\) => FS\.land\?\.stage === 'ticket' \|\| \(FS\.holdings \?\? \[\]\)\.length > 0;/);
  // (item25-1-village: widened 400 → 700 for the relay route options of a first village the operator pays for)
  assert.match(ch, /act\('FileTicket', \{[\s\S]{0,700}onSent: \(r, sentUnder\) => saveHomePatch\(\{ pending: \{ kind: 'FileTicket'/);
  assert.match(readFileSync(new URL('../../permutation-server/web/frontier/home.mjs', import.meta.url), 'utf8'), /\['Join', 'PlaceHome', 'FileTicket'\]\.includes\(v\.pending\.kind\)/);
});

test('F5: no prize pool → asked again every 10 min (same relay, world, wallet); control/standings 404 → once per bell', () => {
  const pr = fn('export async function refreshPrize(');
  assert.match(pr, /\(absent \? PRIZE_ABSENT_MS : PRIZE_REFRESH_MS\)/);
  assert.match(pr, /prizeAbsent = r\.pool === null \? \{ relay, world, wallet: address \} : null;/);
  assert.match(ctl, /export const PRIZE_ABSENT_MS = 600_000;/);
  const cq = fn('export async function refreshConquest() {');
  assert.match(cq, /skipControl \? null : herald\.control\(\), skipStandings \? null : herald\.standings\(\)/);
  assert.match(cq, /conquestMiss\.control = control\?\.code === 'NotFound' \? \{ world, bell: bellNow, at: Date\.now\(\) \} : null;/);
  // (fix-loop12, LP12-2: only in a fresh world's first turns, before its first snapshot, a 404 is asked again after 30 s)
  assert.match(cq, /const freshWorld = !cq\.control && bellNow <= 1 \+ Math\.ceil\(/);
  assert.match(cq, /conquestMiss\[k\]\.bell === bellNow && !\(freshWorld && Date\.now\(\) - conquestMiss\[k\]\.at >= FRESH_MISS_RETRY_MS\);/);
  assert.match(ctl, /const FRESH_MISS_RETRY_MS = 30_000;/);
  assert.match(cq, /if \(skipControl\) \{ \/\* the status of the last answer stands \*\/ \}\n\s+else if \(control\?\.ok\) \{/);
});

test('the devnet Depart and the wide village acts do not stop waiting after one read / one minute', () => {
  assert.match(ctl, /export const sendDevnetPlayDeparture = async \(\) => \{[\s\S]{0,300}followDevnetDeparture\(\);/);
  const f = fn('function followDevnetDeparture(');
  assert.match(f, /\['submitted', 'unknown'\]\.includes\(d\?\.status\)/);
  assert.match(f, /await reconcileDevnetPlayDeparture\(\)/);
  assert.doesNotMatch(f, /sendDevnetDepart|SUBMIT_PATH|post\(/, 'asks by signature only, never sends again');
  assert.match(ctl, /export const DEVNET_DEPART_RECHECK_MS = 3000, DEVNET_DEPART_RECHECK_TRIES = 40;/);
  assert.match(ctl, /async function wideActReadBack\(sent, \{ tries = 60, every = 3000 \} = \{\}\) \{/);
});

// ---------------------------------------------------------------- (launch-lane3, 2026-12-27) the card after a lost draw
test('after a lost draw the card says what happened and how it goes on, and its one large button is the next press: ask again for free, or, with no request left, a practice battle', async t => {
  const none = { p: 0, q: 0, site: 0 }, SITES = [{ p: -128, q: 64, site: 3 }, { p: -128, q: 64, site: 8 }, none];
  const lost = { ...base, devnetPlay: { relay: 'x', sponsoredVillage: true, villageTries: 3 }, guest: true, land: { stage: 'joined', escrow: 7n }, citizen: { faction: 2, flags: 1, ticketSites: SITES }, session: null, homeChoice: { faction: 2, candidates: [], selected: null, error: null } };
  const never = { ...lost, citizen: { faction: 2, flags: 1, ticketSites: [none, none, none] } }, card = (FS, more = {}) => String(render({ ...FS, homeChoice: { ...FS.homeChoice, ...more } }));
  const head = m => /<h\d[^>]*id="join-sites"[^>]*>([^]*?)<\/h\d>/.exec(m)?.[1].replace(/<[^>]*>/g, '').trim(), text = m => m.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(), press = m => /<div class="actions"><button type="button" class="btn primary" data-act="([^"]*)">[^]*?<\/button><\/div>\s*<\/section>$/.exec(m)?.[1] ?? null;
  // until the words are here the card is the one it always was, and so is everybody else's afterwards
  const before = card(never); assert.equal(card(lost), before); assert.equal(press(before), 'home-confirm'); assert.equal(head(before), '最初の村を置いています'); assert.match(text(before), /村を築いて始める$/);
  await loadAgainTexts(); const pays = againTexts.pays; t.after(() => { againTexts.pays = pays; setLang('ja'); });
  againTexts.pays = () => ({ via: 'relay' });
  const W = {
    ja: { title: '今回は村をもらえませんでした', line: '同じ場所の申し込みが重なると、くじで決まります。無料で申し込めるのは、全部で3回までです。', again: 'もう一度、無料で申し込む', wait: '前に送った分を確かめています。終わるまで、押し直さなくて大丈夫です。', used: '無料で申し込める3回を使い切りました。', sent: '何も送っていません。', practice: '練習で戦う', one: '無料で置ける最初の村は、一人に一つです。この鍵ではもう使いました。何も送っていません。' },
    en: { title: 'No village this time', line: 'When several people ask for the same place, a draw decides. You can ask 3 times in all, for free.', again: 'Ask again for free', wait: 'Checking what became of the one sent before. There is no need to press again meanwhile.', used: 'You have used all 3 of your free village requests.', sent: ' Nothing was sent.', practice: 'Fight a practice clash', one: 'Each player gets one free first village, and you have had yours. Nothing was sent.' } };
  for (const l of ['ja', 'en']) {
    setLang(l); const w = W[l], m = card(lost);
    assert.equal(head(m), w.title); assert.ok(text(m).endsWith(` ${w.line} ${w.again}`), text(m)); assert.equal(press(m), 'home-confirm'); assert.equal((m.match(/<button/g) ?? []).length, 1, 'nothing else to press');
    // a press under way: what is waited for, and no button
    const b = card(lost, { busy: true, pending: 'checking' }); assert.match(b, /aria-busy="true"/); assert.ok(b.includes(`<p class="home-status" role="status">${w.wait}</p>`)); assert.equal(press(b), null); assert.doesNotMatch(b, /data-act="home-/); assert.equal(head(b), head(card(never, { busy: true, pending: 'placing' }))); assert.notEqual(head(b), w.title);
    // refused: that is what the card says now, with the time; the general line stands back
    const r = card(lost, { error: { code: 'RelayPending', guest: true } }); assert.ok(r.includes('role="alert"')); assert.ok(!text(r).includes(w.line)); assert.equal(head(r), w.title); assert.equal(press(r), 'home-confirm');
    // where the gateway names no number (World 4 before that), or the next press is not the operator's to pay: the card as it was
    for (const [what, FS] of [['no number', { ...lost, devnetPlay: { relay: 'x', sponsoredVillage: true } }], ['one request', { ...lost, devnetPlay: { relay: 'x', villageTries: 1 } }], ['no number at all', { ...lost, devnetPlay: { relay: 'x', villageTries: '3' } }], ['nothing asked for yet', never]]) assert.equal(card(FS), card(never), `${l}: ${what}`);
    againTexts.pays = () => null; assert.equal(card(lost), card(never), 'a wallet pays the next one'); againTexts.pays = () => ({ via: 'relay' });
  }
  // (a request that named places of the row or the Province in the middle: known all the same)
  setLang('ja'); for (const s of [{ p: 0, q: 65, site: 0 }, { p: 0, q: 0, site: 3 }]) assert.equal(head(card({ ...lost, citizen: { ...lost.citizen, ticketSites: [s, none, none] } })), W.ja.title);
  // the number is used up: the gateway's own word, for this player alone (goOn hears it), and it stands when the refusal is gone
  const run = {}, no = { code: 'SponsorVillageUsed', guest: true }, spent = { ...lost, wallet: { address: 'W3' }, notice: { ok: false, code: 'SponsorVillageUsed', guest: true, tries: 3 } };
  assert.equal(await againTexts.goOn(no, spent, run, () => true, () => assert.fail('no wait'), () => assert.fail('no reading')), false); assert.equal(no.tries, 3);
  // (a device that had its free village with another key: no number, and nothing more to press for either)
  const other = { ...lost, wallet: { address: 'W4' }, notice: { ok: false, code: 'SponsorVillageGuestUsed', guest: true } }, no4 = { code: 'SponsorVillageGuestUsed', guest: true };
  assert.equal(await againTexts.goOn(no4, other, {}, () => true, () => {}, () => {}), false); assert.equal('tries' in no4, false);
  for (const l of ['ja', 'en']) {
    setLang(l); const w = W[l], m = card(spent, { error: no }); assert.equal(head(m), w.title); assert.ok(text(m).endsWith(` ${w.used}${w.sent} ${w.practice}`), text(m)); assert.equal(press(m), 'practice-open'); assert.equal((m.match(/<button/g) ?? []).length, 1, 'no "read the places again" either');
    const later = card(spent); assert.equal(head(later), w.title); assert.ok(text(later).endsWith(` ${w.used} ${w.practice}`), text(later)); assert.equal(press(later), 'practice-open');
    assert.equal(press(card(lost)), 'home-confirm', 'another player still asks');
    const g = card(other, { error: no4 }); assert.ok(text(g).includes(w.one), text(g)); assert.equal(press(g), 'practice-open');
  }
  setLang('ja');
});

// (launch-lane3, 2026-12-27) A page asks by itself only with a key of its own (controller.mjs autoTicket). On devnet it has none: there every request is a press.
test('what the view of a waiting request says of "no place": asked again by itself only where the page can do that; else at a press, for free or not; and nothing to somebody who has no further request', async t => {
  await loadAgainTexts(); const { pays, ifNone } = againTexts; t.after(() => { Object.assign(againTexts, { pays, ifNone }); setLang('ja'); });
  const at = (who, landRec) => String(render({ ...base, land: { stage: 'ticket', ticket: { sites: [{ p: -128, q: 66, site: 10 }], next: 0, bell: 6 } }, citizen: { faction: 2, flags: 1 }, session: null, nowBell: 6, landRec, ...who }));
  const how = (who, landRec) => /<div class="fold-body"[^>]*>\s*<p class="muted">([^]*?)<\/p>/.exec(at(who, landRec))[1], lane = (villageTries, more) => ({ devnetPlay: { relay: 'x', sponsoredVillage: true, villageTries }, ...more });
  const key = { devnetPlay: null, session: {} }, nft = { devnetPlay: null, resident: { asset: 'A' } }, guest = { guest: true };
  const W = {
    ja: { free: '候補地は自分の国の土地から自動で選びました。場所を得られなかった時は、もう一度、無料で申し込めます（全部で3回まで）。', again: '候補地は自分の国の土地です。場所を得られなかった時は、もう一度申し込めます。', no: '候補地は自分の国の土地です。',
      itself: '候補地は自分の国の土地から自動で選びました。場所を得られなければ、自動でもう一度申し込みます。', next: '自分の国の土地に空きがなかったため、候補地は隣の国の土地のいちばん外の輪から自動で選びました。場所を得られなければ、自動でもう一度申し込みます。',
      ended: 'ターン 5：前の申し込みは場所を得られずに終わりました。', will: '空いた場所に、村の申し込みを自動でもう一度出します。', sent: '新しい村の申し込みを自動で出しました。' },
    en: { free: 'The places were chosen automatically in your own nation&#39;s land. If you get none of them, you can ask again for free (3 times in all).', again: 'The places are in your own nation&#39;s land. If you get none of them, you can ask again.', no: 'The places are in your own nation&#39;s land.',
      itself: 'The candidate sites were chosen for you on your nation&#39;s land. If none of them becomes yours, a new request is sent automatically.', next: 'Your nation&#39;s land had no free site, so the candidate sites were chosen on the outermost ring of a neighbouring nation&#39;s land. If none of them becomes yours, a new request is sent automatically.',
      ended: 'Turn 5: your last request did not win a site.', will: 'A new village request for a free site is sent automatically.', sent: 'A new village request was sent automatically.' } };
  for (const l of ['ja', 'en']) {
    setLang(l); const w = W[l]; againTexts.pays = () => ({ via: 'relay' });
    assert.equal(how(lane(3, guest)), w.free); assert.equal(how(lane(3)), w.free, 'with a wallet, while the operator pays');
    assert.equal(how(lane(undefined, guest)), w.no, 'a gateway that pays for one request only: nothing is promised');
    againTexts.pays = () => null;
    for (const who of [lane(3), lane(undefined), { devnetPlay: { relay: 'x' } }]) assert.equal(how(who), w.again, 'the wallet pays the next one');
    for (const who of [key, nft]) { assert.equal(how(who), w.itself); assert.equal(how(who, { ticketSource: 'overflow' }), w.next); }
    assert.equal(how({ devnetPlay: null, localPlay: { any: 1 } }), w.no, 'a local test world: its page asks at a press too');
    // (until the words are here: nothing of it, and all the rest stands)
    againTexts.ifNone = undefined; for (const who of [key, lane(3, guest)]) { assert.equal(how(who), ''); assert.match(at(who), l === 'ja' ? /同じターンの申し込みは、そのターンのくじでまとめて公平に決まります/ : /draw/); } againTexts.ifNone = ifNone;
    // the page saw the request before this one end without a place: the line says how that ended, and what goes out by itself only where something does
    const line = (who, refiled = false) => /<p class="callout">([^]*?)<\/p>/.exec(at(who, { landEnd: { why: 'ended', bell: 5, refiled } }))[1].trim();
    for (const who of [lane(3, guest), lane(undefined, guest), lane(undefined), { devnetPlay: { relay: 'x' } }]) { assert.equal(line(who), w.ended); assert.doesNotMatch(at(who, { landEnd: { why: 'ended', bell: 5, refiled: false } }), /自動で(もう一度|出)|sent automatically/); }
    for (const who of [key, nft]) assert.deepEqual([line(who), line(who, true)], [`${w.ended} ${w.will}`, `${w.ended} ${w.sent}`]);
  }
});

test('after a lost draw a player with a wallet of their own reads what happened too, and which button asks again, whoever pays the next request', async t => {
  await loadAgainTexts(); const { pays } = againTexts; t.after(() => { againTexts.pays = pays; setLang('ja'); });
  const none = { p: 0, q: 0, site: 0 }, own = { ...base, wallet: { address: 'own wallet' }, land: { stage: 'joined', escrow: 7n }, citizen: { faction: 2, flags: 1, ticketSites: [{ p: -128, q: 64, site: 3 }, none, none] }, session: null, homeChoice: { faction: 2, candidates: [], selected: null, error: null } };
  const card = (FS, more = {}) => String(render({ ...FS, homeChoice: { ...FS.homeChoice, ...more } })).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(), never = FS => card({ ...FS, citizen: { ...FS.citizen, ticketSites: [none, none, none] } });
  const W = { ja: { title: '今回は村をもらえませんでした', line: '同じ場所の申し込みが重なると、くじで決まります。下のボタンで、もう一度申し込めます。手数料と家賃は、自分のウォレットから払います。', go: '村を築いて始める', free: 'もう一度、無料で申し込む', plain: '最初の村を置いています' },
    en: { title: 'No village this time', line: 'When several people ask for the same place, a draw decides. The button below asks again. Your own wallet pays the fee and rent.', go: 'Found a village and begin', free: 'Ask again for free', plain: 'Placing your first village' } };
  for (const l of ['ja', 'en']) {
    setLang(l); const w = W[l]; againTexts.pays = () => null;
    for (const FS of [own, { ...own, devnetPlay: { relay: 'x', sponsoredVillage: true } }, { ...own, devnetPlay: { relay: 'x', sponsoredVillage: true, villageTries: 3 } }]) {
      assert.ok(card(FS).includes(` ${w.title} `)); assert.ok(card(FS).endsWith(` ${w.line} ${w.go}`), card(FS)); assert.ok(never(FS).includes(` ${w.plain} `) && !never(FS).includes(w.title));
      assert.match(String(render(FS)), /<div class="actions"><button type="button" class="btn primary" data-act="home-confirm">/);
    }
    // the operator's number is used up: the refusal says that the next press is the wallet's to pay, and it is that press, no practice battle
    const spent = { ...own, devnetPlay: { relay: 'x', sponsoredVillage: true, villageTries: 3 }, wallet: { address: `spent ${l}` }, notice: { ok: false, code: 'SponsorVillageUsed', tries: 3 } }, no = { code: 'SponsorVillageUsed' };
    assert.equal(await againTexts.goOn(no, spent, {}, () => true, () => {}, () => {}), false);
    const m = card(spent, { error: no }); assert.ok(m.includes(` ${w.title} `)); assert.ok(m.endsWith(` ${w.go}`), m); assert.ok(!m.includes(w.line)); assert.match(m, l === 'ja' ? /もう一度押すと、自分の鍵から手数料と家賃を払って村を置きます。/ : /Press again and your own key pays the fee and rent/);
    // while the operator pays: for free, as for everybody
    againTexts.pays = () => ({ via: 'relay' }); assert.ok(card({ ...own, wallet: { address: 'another' }, devnetPlay: { relay: 'x', sponsoredVillage: true, villageTries: 3 } }).endsWith(` ${w.free}`));
    // elsewhere the card is the one it was: a page with a key of its own, a local test world, an NFT's resident
    for (const more of [{ session: {}, devnetPlay: null }, { localPlay: { any: 1 }, devnetPlay: null }, { resident: { asset: 'A' }, devnetPlay: null }]) assert.equal(card({ ...own, ...more }), never({ ...own, ...more }));
  }
});

// (launch-lane3, 2026-12-28) The refusal says that the next press is the wallet's to pay. It is gone with the next turn, and the button is still there.
test('whose press costs their own wallet reads that on the card for as long as it is so, also when the refusal is gone with its turn, and from when it is free again; nobody else reads it', async t => {
  await loadAgainTexts(); const { pays } = againTexts; t.after(() => { againTexts.pays = pays; setLang('ja'); });
  const none = { p: 0, q: 0, site: 0 }, first = { faction: 2, flags: 1, ticketSites: [none, none, none] }, asked = { ...first, ticketSites: [{ p: -128, q: 64, site: 3 }, none, none] };
  const at = (address, citizen, more) => ({ ...base, wallet: { address }, devnetPlay: { relay: 'x', sponsoredVillage: true, villageTries: 3 }, land: { stage: 'joined', escrow: 0n }, citizen, session: null, homeChoice: { faction: 2, candidates: [], selected: null, error: null }, ...more });
  const card = (FS, error = null) => String(render({ ...FS, homeChoice: { ...FS.homeChoice, error } })), text = m => m.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(), times = (m, x) => m.split(x).length - 1;
  const refused = (FS, r) => againTexts.goOn({ ...r }, { ...FS, notice: { ok: false, ...r } }, {}, () => true, () => assert.fail('no wait'), () => assert.fail('no reading'));
  const W = { ja: { own: '手数料と家賃は、自分のウォレットから払います。', from: x => `${x} を過ぎると、また運営が払えます。`, key: '自分の鍵から手数料と家賃を払って', go: '村を築いて始める', look: '見つかれば、村を申し込めます。', gap: '' },
    en: { own: 'Your own wallet pays the fee and rent.', from: x => `After ${x} the operator can pay again.`, key: 'your own key pays the fee and rent', go: 'Found a village and begin', look: 'you can ask for a village.', gap: ' ' } };
  const noon = Math.floor(Date.now() / 1000) + 5_400;
  for (const l of ['ja', 'en']) {
    setLang(l); const w = W[l]; againTexts.pays = () => null;
    for (const [who, FS] of [['after a lost draw', at(`lost ${l}`, asked)], ['at the first village of all', at(`first ${l}`, first)]]) {
      // the number is used up: the refusal names the payer, and so does the card when it is gone; there is no time to wait for
      assert.equal(await refused(FS, { code: 'SponsorVillageUsed', tries: 3 }), false); const told = text(card(FS, { code: 'SponsorVillageUsed', tries: 3 }));
      assert.equal(times(told, w.key), 1, who); assert.equal(times(told, w.own), 0, `${who}: said once`); assert.ok(text(card(FS)).endsWith(`${w.own} ${w.go}`), `${who}: ${text(card(FS))}`);
      // the day's places are gone: the time that was named stands there too
      for (const code of ['SponsorVillageDailyCount', 'SponsorVillageDailySol', 'SponsorVillageIpLimit']) {
        const r = { code, retryAt: noon }; assert.equal(await refused(FS, r), false); assert.equal(times(text(card(FS, r)), w.own), 0); assert.ok(text(card(FS)).endsWith(`${w.own}${w.gap}${w.from(againTexts.clockText(noon))} ${w.go}`), text(card(FS)));
      }
      // (that time is this wallet's own; and where no wallet is, there is nobody whose money it could be)
      assert.ok(text(card({ ...FS, wallet: { address: `another ${l}` } })).endsWith(`${w.own} ${w.go}`)); assert.ok(!String(againTexts.drawLost({ ...FS, wallet: null })).includes(w.own));
      // another refusal says nothing of the money, so the card does; where there is no start to press, or the order has left already, it is silent
      assert.equal(times(text(card(FS, { code: 'SiteUnavailable', text: 'X1' })), w.own), 1); assert.equal(times(text(card(FS, { code: 'PendingHome', text: 'X1', retry: true, waited: 'home' })), w.own), 0);
      // no free land now: the button looks for some, and asks at once when it finds it
      const full = text(card(FS, { code: 'NoFreeHome', text: 'X1' })); assert.ok(full.includes(`${w.look}${w.gap}${w.own}`), full);
      // (asked again on another day, and refused for good: no time is left over from the day before)
      await refused(FS, { code: 'SponsorVillageUsed', tries: 3 }); assert.ok(text(card(FS)).endsWith(`${w.own} ${w.go}`));
      // the operator pays again, or it is not known who does: not a word of it; nor to a player without a wallet, an NFT's resident, a page with a key of its own, or in a local test world
      const silent = x => assert.equal(times(text(card(x)), w.own), 0, `${who}: ${text(card(x))}`);
      againTexts.pays = () => ({ via: 'relay' }); silent(FS); againTexts.pays = undefined; silent(FS); againTexts.pays = () => null;
      for (const more of [{ guest: true }, { resident: { asset: 'A' } }, { session: {}, devnetPlay: null }, { localPlay: { any: 1 }, devnetPlay: null }]) silent({ ...FS, ...more });
    }
  }
});

test('when the card of a lost draw has something new to say it stands with its button in sight: no further down than that takes, not past the heading for the button\'s edge alone, never past the words', async t => {
  await loadAgainTexts(); const pays = againTexts.pays, own = [globalThis.document, globalThis.setTimeout]; t.after(() => { againTexts.pays = pays; [globalThis.document, globalThis.setTimeout] = own; }); againTexts.pays = () => ({ via: 'relay' });
  // (px from the window's top with nothing scrolled, as the page was measured in a browser: `top` the lower edge of the sheet's own head, `low` where the sheet ends)
  const page = ({ top, low, name, words, button, wide = false }) => {
    const still = y => ({ getBoundingClientRect: () => ({ top: y, bottom: y }) }), of = (kids, more = {}) => ({ scrollTop: 33, querySelector: x => kids[x] ?? null, getBoundingClientRect: () => ({ top, bottom: low }), ...more });
    const moves = y => ({ getBoundingClientRect: () => ({ top: y - (wide ? body : panel).scrollTop, bottom: y - (wide ? body : panel).scrollTop }) });
    const card = of({ '.actions > .btn.primary': moves(button), h3: moves(name), ...(words === null ? {} : { ':scope > p': moves(words) }) }), body = of({ '.wait-card': card }, wide ? { scrollHeight: 900, clientHeight: 273 } : { scrollHeight: 300, clientHeight: 300 }), panel = of({ '.panel-head': still(top) });
    globalThis.document = { getElementById: id => ({ panel, 'panel-body': body })[id] }; return () => (wide ? body : panel).scrollTop;
  };
  const timers = []; globalThis.setTimeout = f => { timers.push(f); }; const drawn = () => timers.splice(0).map(f => f()).length;
  const FS = { ...base, devnetPlay: { relay: 'x', sponsoredVillage: true, villageTries: 3 }, guest: true, wallet: { address: 'W5' }, land: { stage: 'joined', escrow: 7n }, citizen: { faction: 2, flags: 1, ticketSites: [{ p: -128, q: 64, site: 3 }] }, session: null, homeChoice: { faction: 2, candidates: [], selected: null, error: null } };
  const refused = () => againTexts.goOn({ code: 'SponsorVillageIpLimit' }, { ...FS, notice: { ok: false, code: 'SponsorVillageIpLimit', guest: true } }, {}, () => true, () => {}, () => {}), draw = () => { render(FS); return drawn(); };
  for (const [what, at, want] of [['a phone: all of it is there', { top: 213, low: 495, name: 270, words: 380, button: 475 }, 0], ['a small one: 69 for the whole button, 56 for the heading', { top: 259, low: 495, name: 315, words: 426, button: 560 }, 56],
    ['held sideways: the heading is far', { top: 199, low: 317, name: 261, words: 357, button: 428 }, 115], ['and a long refusal: its words stay', { top: 199, low: 317, name: 261, words: 357, button: 517 }, 154], ['a wide page: the paper', { top: 112, low: 378, name: 170, words: 299, button: 401, wide: true }, 27]]) {
    await refused(); const now = page(at); assert.equal(draw(), 1, what); assert.equal(now(), want, what);
  }
  // once: what the player scrolls to afterwards is theirs, until the next answer; and nothing while a press is under way
  assert.equal(draw(), 0); await refused(); const busy = { ...FS, homeChoice: { ...FS.homeChoice, busy: true, pending: 'checking' } }; render(busy); assert.equal(drawn(), 0); assert.equal(draw(), 1); assert.equal(draw(), 0);
  againTexts.meRead(FS, { citizen: FS.citizen, record: {} }, 'ticket'); assert.equal(draw(), 1, 'the draw is seen to be lost');
  // another card stands there by then, with nothing on it but its button: it stays where it is
  await refused(); const bare = page({ top: 213, low: 300, name: 270, words: null, button: 475 }); assert.equal(draw(), 1); assert.equal(bare(), 33);
  // the card has gone meanwhile, or there is no page (a test like the others here): nothing
  await refused(); globalThis.document = { getElementById: () => ({ querySelector: () => null }) }; assert.equal(draw(), 1); await refused(); globalThis.document = undefined; assert.equal(draw(), 1);
});
