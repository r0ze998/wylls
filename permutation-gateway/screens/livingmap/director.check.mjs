// Living map (workstream 07): the showcase's script against the sample world, without a browser.
// Run from permutation-gateway/screens, under the key-refusing guard:
//   node --import ./codex/no-key-node.mjs --test livingmap/director.check.mjs
// (Not a CI test: the sample world's module graph names key APIs, though this path calls none — the guard proves it.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from '../server.mjs';
import { createDirector, openTiles } from './director.mjs';
import { loadBook } from '../../../permutation-server/web/frontier/marchbook.mjs';
import * as W from '../world.mjs';

test('the script orders a farm, Spearmen, a host and a sealed march, and the world records them in that order', async () => {
  const srv = await startServer({ keyless: true });
  try {
    srv.stage('holding');
    // (a wall clock of the test's own: a turn is 20 wall seconds, stepped by hand)
    let wall = 1_000_000;
    const world = srv.live(true, { turn: 20, wall: () => wall });
    const d = createDirector({ fixture: srv, every: 3_600_000 });
    d.stop();
    const step = (ms, n = 1) => { for (let i = 0; i < n; i++) { wall += ms; d.look(); } };
    d.look();                      // before the clock starts: nothing
    assert.equal(d.log.length, 0, 'nothing is ordered before the clock moves');
    world.seen();                  // the page's first read of the season starts the clock
    const lastSeq = world.records().at(-1)?.seq ?? -1;
    step(500, 2 * 40 * 6);         // six turns of 20 s, looked at twice a second
    const ok = d.log.filter(x => x.ok).map(x => x.step);
    assert.deepEqual(ok.slice(0, 3), ['build', 'train', 'muster'], `the first turn's three orders, in order (log: ${JSON.stringify(d.log.slice(0, 6))})`);
    const sent = d.log.find(x => x.step === 'depart' && x.ok);
    assert.ok(sent, `a host marched (log: ${JSON.stringify(d.log)})`);
    // the world's own records, written after the script began: BUILD (21), TRAIN (22), MUSTER (23) of the viewer's
    // village, then the DEPART (30) of the host the script sent (the neighbours' departures are theirs, not counted)
    const recs = world.records(lastSeq), kinds = recs.map(r => r.kind);
    const at = k => kinds.indexOf(k), own = recs.findIndex(r => r.kind === 30 && String(r.fields.host_id) === sent.detail.host);
    assert.ok(at(21) >= 0 && at(22) > at(21) && at(23) > at(22) && own > at(23), `BUILD, TRAIN, MUSTER, then the viewer's DEPART: ${kinds.join(' ')} (own depart at ${own})`);
    // the book the page is handed: the page's own loader takes every entry
    const book = d.book();
    assert.ok(book.entries.length >= 1, 'a book entry for the march the script sent');
    const mem = new Map([[book.key, JSON.stringify(book.entries)]]);
    assert.equal(loadBook({ get: k => mem.get(k) ?? null }, book.key).length, book.entries.length, 'frontier/marchbook.mjs loadBook keeps every entry');
    assert.ok(book.entries.every(e => e.state === 'landed' && e.route?.dirs?.length > 0), 'landed, with the road this browser walks');
    // the march the script sent is revealed (here by the script's keeper step: no page is open) and arrives
    const m = world.summary().me;
    assert.ok(d.log.some(x => x.step === 'reveal' && x.ok) || m.marches.every(x => x.revealed), `revealed at its arrival turn (log: ${JSON.stringify(d.log.filter(x => x.step === 'reveal'))})`);
    assert.ok(openTiles(world.province(W.HOME.p, W.HOME.q)).length > 0);
  } finally { await srv.close(); }
});

test('after the opening the script keeps a rhythm: a spent host is dissolved, a fresh one is formed, and it marches', async () => {
  const srv = await startServer({ keyless: true });
  try {
    srv.stage('holding');
    let wall = 1_000_000;
    const world = srv.live(true, { turn: 20, wall: () => wall });
    const d = createDirector({ fixture: srv, every: 3_600_000 });
    d.stop();
    const step = (ms, n = 1) => { for (let i = 0; i < n; i++) { wall += ms; d.look(); } };
    d.look();
    world.seen();
    step(500, 2 * 20 * 40);        // forty turns of 20 s, looked at twice a second
    const ok = d.log.filter(x => x.ok), steps = ok.map(x => `${x.turn}:${x.step}`);
    const departs = ok.filter(x => x.step === 'depart'), dissolved = ok.filter(x => x.step === 'dissolve'), formed = ok.filter(x => x.step === 'muster');
    assert.ok(dissolved.length >= 2, `spent hosts were dissolved (${steps.join(' ')})`);
    assert.ok(formed.length >= 2, `a fresh host was formed after the opening's (${steps.join(' ')})`);
    // a march every few turns, not one in thirty: at least four in forty turns, and one of them by a host formed after the opening
    assert.ok(departs.length >= 4, `the viewer's hosts kept marching (${steps.join(' ')})`);
    const later = formed.slice(1).map(x => x.turn);
    assert.ok(departs.some(x => later.some(t => x.turn > t)), 'a host formed after the opening marched');
    // never an error of the script itself, and what the world refused is in the log with the world's own code
    assert.equal(d.log.filter(x => x.step === 'error').length, 0, JSON.stringify(d.log.filter(x => x.step === 'error')));
    const st = d.state();
    assert.ok(st && Number.isInteger(st.turn) && Array.isArray(st.hosts) && Array.isArray(st.reserve), 'what the script looks at can be read back');
  } finally { await srv.close(); }
});

test('a foe whose seal has just been opened near the gates is met: the larger host marches onto its tile, and the world decides the clash', async () => {
  const srv = await startServer({ keyless: true });
  try {
    srv.stage('holding');
    let wall = 1_000_000;
    const world = srv.live(true, { turn: 20, wall: () => wall });
    const d = createDirector({ fixture: srv, every: 3_600_000 });
    d.stop();
    const step = (ms, n = 1) => { for (let i = 0; i < n; i++) { wall += ms; d.look(); } };
    d.look();
    world.seen();
    const lastSeq = world.records().at(-1)?.seq ?? -1;
    step(500, 2 * 20 * 8 + 20);    // eight turns and a half of 20 s
    const departs = d.log.filter(x => x.step === 'depart' && x.ok);
    const met = departs.find(x => x.detail?.meets);
    assert.ok(met, `a host was sent to meet a foe (log: ${JSON.stringify(d.log)})`);
    // what the script knew of the foe is what a player's page knows: its public REVEAL (31) on the home province,
    // read before the march was ordered, names the tile the host was sent to
    const recs = world.records(lastSeq);
    const reveal = recs.find(r => r.kind === 31 && String(r.fields.host_id) === met.detail.meets);
    assert.ok(reveal && reveal.fields.tile === met.detail.to && reveal.bell <= met.turn, `the foe's seal was open on that tile: ${JSON.stringify(reveal?.fields, (k, v) => (typeof v === 'bigint' ? String(v) : v))}`);
    // it was the first march of the script, by the larger host; the smaller went to open land the turn after
    assert.equal(departs[0], met, 'the foe is met before anything else marches');
    assert.ok(departs[1] && !departs[1].detail.meets && departs[1].turn > met.turn, 'the other host marched to open land afterwards');
    // the world decided the clash of that arrival turn with the rules kernel: the foe's host is broken in that
    // turn's fates (HOST_FATE, 32), and the viewer's stands on the tile with what it has left
    const fate = recs.find(r => r.kind === 32 && String(r.fields.host_id) === met.detail.meets && r.bell >= met.detail.arrive && Number(r.fields.destroyed) > 0);
    assert.ok(fate, `the foe's fate is in the record: ${recs.filter(r => r.kind === 32).map(r => `${r.bell}:${String(r.fields.host_id).slice(-4)}:${r.fields.destroyed}`).join(' ')}`);
    const mine = world.summary().me.hosts.find(h => String(h.id) === met.detail.host);
    assert.ok(mine && mine.tile === met.detail.to && mine.troops > 0, `the viewer's host holds the tile: ${JSON.stringify(mine)}`);
    assert.equal(d.log.filter(x => x.step === 'error').length, 0, JSON.stringify(d.log.filter(x => x.step === 'error')));
    assert.deepEqual(d.state().met, [met.detail.meets], 'once a foe');
  } finally { await srv.close(); }
});
