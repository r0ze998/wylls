// A MARCH IS TOLD AS A BATTLE ONLY WHERE SOMEBODY FOUGHT IT (lane 6, 2026-12-26).
//
// The page told every march whose turn was resolved as 「…の衝突が決着しました」, with a battle to watch and a report, unless
// the chronicle's CLASH record had been read already and said 0. The chronicle is read after the marches, and a march that
// was not let in (a shielded village, two own hosts due on one turn) has no record of its own at all: both were battles that
// never were. Now the destination's own record, read together with the march, says it (hud/feed.mjs arrivalRead).
// The first test walks a War with the page's own reader (frontier/herald.mjs) over the world's answers and compares every
// line with what the world did. Keyless: the keyless viewer, no server, no browser.
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHeadlessMatch } from '../mcp/headless-match.mjs';
import { createHerald } from '../../permutation-server/web/frontier/herald.mjs';
import { decodePage } from '../../permutation-server/web/frontier/flog.mjs';
import { snapshot, diffFeed, ownClashesFrom, renderToast, AWAIT_RECORD_READS } from '../../permutation-server/web/frontier/hud/feed.mjs';
import { firstBattleStillAhead } from '../../permutation-server/web/frontier/hud/firstbattle.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';

afterEach(() => setLang('ja'));
const plain = m => String(m).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const rs = lines => lines.filter(x => x.id.startsWith('rs:'));

/** The page's own herald client over the world's answers (demo/src/boot.mjs does the same in the browser). */
function reader(live) {
  const fetch = async u => {
    const url = new URL(u, 'http://demo.test'), r = live.herald(url.pathname, url), bytes = r?.body instanceof Uint8Array ? r.body : new TextEncoder().encode(JSON.stringify(r?.body ?? null));
    return new Response(r ? bytes : null, { status: r ? r.status ?? 200 : 404 });
  };
  return createHerald({ base: 'http://demo.test', fetch });
}

test('a War with the page\'s own reader: each of the player\'s marches is told once, as what the world did with it', async () => {
  setLang('en');
  const { live, port } = await createHeadlessMatch({ seed: 1, nation: 0 }), herald = reader(live);
  let seq = 0;
  const step = async (orders = []) => { const r = await port.submit({ requestId: `lane6-arrival-${String(++seq).padStart(6, '0')}`, turn: port.state().match.turn, orders, commit: true }); assert.deepEqual(r.refused ?? [], [], JSON.stringify(r.refused)); };
  const v = port.state().you.village;
  await step([{ kind: 'train', unit: 0, n: 500 }, ...[100, 100, 100, 200].map(troops => ({ kind: 'muster', unit: 0, troops, tile: v.tile }))]);
  await step();
  const home = live.province(v.p, v.q), j = home.siteMirror.findIndex(m => m.state === 1 && m.faction !== 0), castle = live.goal().castles.find(x => x.nation !== 0);
  const hosts = live.summary().me.hosts, dests = [castle, castle, { p: v.p, q: v.q, tile: home.sites[j] }, { p: v.p, q: v.q, tile: home.camp.tile }];
  const sent = dests.map((d, i) => ({ ...live.testPlay.march(hosts[i].id, { p: d.p, q: d.q, tile: d.tile }), id: hosts[i].id, dest: { p: d.p, q: d.q, tile: d.tile } }));
  assert.ok(sent.every(x => x.ok), JSON.stringify(sent));

  // the page's looks: a few a turn; the marches are read first, and a look may come before the chronicle has been read again
  const FS = { holdings: [{ p: v.p, q: v.q, site: v.site ?? 0, tile: v.tile, state: 2, queue: [] }], citizen: { faction: 0 }, provinces: new Map(), chronicle: [], chronicleRead: { ok: true }, marches: [], incoming: [] };
  const told = []; let prev = null, list = [];
  const look = () => { const snap = snapshot(FS, 0, prev); told.push(...rs(diffFeed(prev, snap))); if (prev) list = ownClashesFrom(list, prev, snap); prev = snap; };
  for (let k = 0; k < 14; k++) {
    FS.nowBell = live.summary().turn;
    FS.marches = [];
    for (const s of sent) {
      if (live.records(-1).some(x => x.kind === 34 && String(x.fields.host_id) === String(s.id))) continue;   // settled: its row has left the list
      const env = FS.nowBell >= s.arrive ? await herald.province(s.dest.p, s.dest.q, s.arrive) : null, read = env?.ok && env.bell === s.arrive ? env : null;
      const slot = read?.slots.find(x => BigInt(x.account.hostId) === BigInt(s.id)) ?? null;
      FS.marches.push({ entry: null, transit: { slot: 0, state: 2, hostId: s.id, arriveBell: s.arrive }, dest: s.dest, env: read, slot, facts: { pipeline: read && read.province.resolvedNext > s.arrive ? 'resolved' : 'open', slotPresent: !!slot, settleReady: false } });
    }
    look();
    const page = await herald.events(0);
    FS.chronicle = decodePage(page.events).records; FS.chronicleRead = { ok: true };
    look();
    await step();
  }
  const truth = s => { const c = live.records(-1).find(x => x.kind === 41 && x.fields.p === s.dest.p && x.fields.q === s.dest.q && x.fields.bell === s.arrive)?.fields ?? null, out = live.records(-1).find(x => x.kind === 34 && String(x.fields.host_id) === String(s.id))?.fields.outcome; return out === 6 ? 'out' : c?.engagements > 0 ? 'fought' : 'quiet'; };
  const want = sent.map(truth);
  assert.deepEqual([want[1], want[2]], ['out', 'out'], 'the second host of one turn and the march at the shielded village are not let in');
  assert.ok(want.includes('fought'), `somebody fought one of them: ${want}`);
  assert.equal(told.length, sent.length, `each once: ${told.map(x => x.text).join(' | ')}`);
  sent.forEach((s, i) => {
    const x = told.find(y => y.id === `rs:${s.id}@${s.arrive}`);
    assert.ok(x, `march ${i} is told`);
    assert.deepEqual([x.kind, !!x.battle], want[i] === 'fought' ? ['battle', true] : ['march', false], `march ${i} (${want[i]}): ${x.text}`);
    assert.match(x.text, want[i] === 'out' ? /^Your host could not enter .+ and is going home \(arrivals of turn \d+\)$/ : want[i] === 'fought' ? /is resolved/ : /Nobody fought/);
  });
  // the page's list of the viewer's own battles counts only what the viewer had part in
  for (const [i, s] of sent.entries()) { const c = list.find(y => y.p === s.dest.p && y.q === s.dest.q && y.bell === s.arrive); const any = sent.some((y, n) => want[n] === 'fought' && y.arrive === s.arrive && y.dest.p === s.dest.p && y.dest.q === s.dest.q); assert.equal(c?.engagements > 0, any, `march ${i}`); }
});

// ------------------------------------------------------------------ the page's looks, one by one
const HOST = '77', D = { p: 1, q: 0, tile: 5 };
const province = (bell, engagements, next = 41) => ({ resolvedNext: next, resolveSummary: { bell, engagements } });
const row = (x = {}) => ({ entry: null, transit: { slot: 0, state: 2, hostId: HOST, arriveBell: 40 }, dest: D, env: null, facts: { pipeline: 'revealing', slotPresent: true }, ...x });
const page = (marches, x = {}) => ({ nowBell: 41, holdings: [], provinces: new Map(), chronicle: [], chronicleRead: { ok: true }, marches, incoming: [], ...x });
const resolved = (env, x = {}) => row({ env: env && { province: env }, facts: { pipeline: 'resolved', slotPresent: true }, ...x });
const CLASH = engagements => ({ record: { name: 'CLASH', p: 1, q: 0, bell: 40, engagements } });
const from = snapshot(page([row()]), 0, null);
const line = (FS, prev = from) => rs(diffFeed(prev, snapshot(FS, 0, prev)));

test('the destination\'s own record says it at once, before the chronicle is read', () => {
  const [fought] = line(page([resolved(province(40, 2))])), [quiet] = line(page([resolved(province(40, 0))])), [passed] = line(page([resolved(province(37, 3))]));
  assert.deepEqual([fought.kind, fought.battle, fought.text], ['battle', { p: 1, q: 0, bell: 40 }, '州 1,0の衝突が決着しました（ターン 40 の到着）']);
  for (const x of [quiet, passed]) assert.deepEqual([x.kind, x.battle, x.text], ['march', undefined, '州 1,0に着きました。戦いはありませんでした（ターン 40 の到着）']);
  const [out] = line(page([resolved(province(40, 2), { facts: { pipeline: 'resolved', slotPresent: false } })]), snapshot(page([row({ facts: { pipeline: 'revealing', slotPresent: false } })]), 0, null));
  assert.deepEqual([out.kind, out.battle, out.text], ['march', undefined, '州 1,0に入れませんでした。軍勢は村へ戻ります（ターン 40 の到着）'], 'others fought there that turn: not the viewer\'s battle');
  const [lost] = line(page([resolved(province(40, 1), { transit: { slot: 0, state: 3, hostId: HOST, arriveBell: 40 } })]));
  assert.deepEqual([lost.kind, lost.battle, lost.text], ['march', undefined, '州 1,0へ向かった軍勢は、着く前に壊滅しました（ターン 40 に着く予定でした）']);
});

test('with no record read yet it waits for the chronicle, and is never claimed to be a battle', () => {
  const bare = resolved(null);
  // the same reading of the chronicle, however often the page looks: nothing is told
  const read = { ok: true };
  let prev = from;
  for (let i = 0; i < 5; i++) { const FS = page([bare], { chronicleRead: read }); assert.deepEqual(line(FS, prev), []); prev = snapshot(FS, 0, prev); }
  // the next reading has the record: told by it
  for (const [n, kind] of [[1, 'battle'], [0, 'march']]) assert.deepEqual(line(page([bare], { chronicle: [CLASH(n)], chronicleRead: { ok: true } }), prev).map(x => x.kind), [kind]);
  // …or never has: after AWAIT_RECORD_READS readings that came (one that failed does not count) it says only that the march arrived, with its report
  const told = [];
  for (const ok of [false, ...Array(AWAIT_RECORD_READS).fill(true), true]) { const FS = page([bare], { chronicleRead: { ok } }); told.push(line(FS, prev)); prev = snapshot(FS, 0, prev); }
  assert.deepEqual(told.map(x => x.length), [0, ...Array(AWAIT_RECORD_READS - 1).fill(0), 1, 0], 'once');
  const [x] = told.flat();
  assert.deepEqual([x.kind, x.battle, x.text], ['march', undefined, '州 1,0への進軍が着きました。どうなったかは報告で見られます（ターン 40 の到着）']);
  assert.match(String(renderToast({ ...x, at: 0 })), /data-act="report-open" data-p="1" data-q="0" data-bell="40"/);
});

test('a march whose row left the list before it was seen resolved: its own settle\'s record, then the clash\'s, says how it went', () => {
  const SETTLED = outcome => ({ record: { name: 'TRANSIT_SETTLED', host_id: HOST, outcome, bell: 42 } });
  const gone = chronicle => line(page([], { nowBell: 42, chronicle })).map(x => [x.kind, x.text]);
  assert.deepEqual(gone([CLASH(2), SETTLED(1)]), [['battle', '州 1,0の衝突が決着しました（ターン 40 の到着）']]);
  assert.deepEqual(gone([CLASH(0), SETTLED(1)]), [['march', '州 1,0に着きました。戦いはありませんでした（ターン 40 の到着）']]);
  for (const o of [6, 7]) assert.deepEqual(gone([CLASH(2), SETTLED(o)]), [['march', '州 1,0に入れませんでした。軍勢は村へ戻ります（ターン 40 の到着）']], `outcome ${o}`);
  assert.deepEqual(gone([]), [['march', '州 1,0への進軍が着きました。どうなったかは報告で見られます（ターン 40 の到着）']]);
});

test('one battle is one line: the chronicle\'s record of it, read a look later in the viewer\'s own province, tells nothing again', () => {
  const holdings = [{ p: 1, q: 0, site: 2, tile: 9, state: 2, queue: [] }];
  for (const n of [2, 0]) {
    const a = page([resolved(province(40, n))], { holdings }), first = snapshot(a, 0, from), b = page([resolved(province(40, n))], { holdings, chronicle: [CLASH(n)] });
    assert.deepEqual(diffFeed(from, first).filter(x => /^(rs|cl):/.test(x.id)).length, 1);
    assert.deepEqual(diffFeed(first, snapshot(b, 0, first)), [], `${n} engagements`);
  }
  // a march that was not let in tells nothing of the battle others fought there: that one keeps its own line
  const shut = { facts: { pipeline: 'resolved', slotPresent: false } }, before = snapshot(page([row({ facts: { pipeline: 'revealing', slotPresent: false } })], { holdings }), 0, null);
  const first = snapshot(page([resolved(province(40, 2), shut)], { holdings }), 0, before), b = page([resolved(province(40, 2), shut)], { holdings, chronicle: [CLASH(2)] });
  assert.deepEqual(diffFeed(first, snapshot(b, 0, first)).map(x => x.id), ['cl:1,0,40']);
});

test('the first battle is still ahead after a march that was not let in, whoever fought there', () => {
  const shut = { facts: { pipeline: 'resolved', slotPresent: false } }, before = snapshot(page([row({ facts: { pipeline: 'revealing', slotPresent: false } })]), 0, null);
  const FS = page([], { nowBell: 42, chronicle: [], citizen: { arrivals: 0 } }), next = snapshot(page([resolved(province(40, 2), shut)]), 0, before);
  FS.ownClashes = ownClashesFrom([], before, next);
  assert.deepEqual(FS.ownClashes, [{ p: 1, q: 0, tile: 5, bell: 40, engagements: 0 }]);
  assert.equal(firstBattleStillAhead(FS)?.bell, 40);
  // two of the viewer's hosts due there on one turn: the one that fought counts
  const two = snapshot(page([resolved(province(40, 2), shut), resolved(province(40, 2), { transit: { slot: 1, state: 2, hostId: '78', arriveBell: 40 } })]), 0, null);
  assert.deepEqual(ownClashesFrom([], null, two).map(c => c.engagements), [2]);
});

test('the words, in English', () => {
  setLang('en');
  const en = FS => plain(line(FS)[0].text), shut = snapshot(page([row({ facts: { pipeline: 'revealing', slotPresent: false } })]), 0, null);
  assert.equal(plain(line(page([resolved(province(40, 2), { facts: { pipeline: 'resolved', slotPresent: false } })]), shut)[0].text), 'Your host could not enter Province 1,0 and is going home (arrivals of turn 40)');
  assert.equal(en(page([resolved(province(40, 1), { transit: { slot: 0, state: 3, hostId: HOST, arriveBell: 40 } })])), 'The host you sent to Province 1,0 was destroyed before it could arrive (it was due on turn 40)');
  assert.equal(plain(line(page([], { nowBell: 42 }))[0].text), 'Your march to Province 1,0 has arrived. Its report says what happened (arrivals of turn 40)');
});
