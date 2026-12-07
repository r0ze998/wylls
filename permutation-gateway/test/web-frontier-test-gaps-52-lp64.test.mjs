// test-gaps-52 (2026-12-06): breaks of #517 (fix-lp64; owner Q-LP64-1 (a), Q-LP64-2 (a)) that left every suite green.
// Each test names the deliberate break(s) it catches (evidence/test-gaps-52/scripts/muts.mjs). Pure exports only: no
// key, no world, no server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { goalAlerts, alertNotice } from '../demo/src/goalhud.mjs';
import { deadlineLine, setTermsPace } from '../../permutation-server/web/frontier/seasonterms.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';

const ME = 5, RIVAL = 3;
/** A page's goal record at `turn` with the exploration part `x` (the fields goalAlerts reads). */
const page = (turn, x) => ({ posted: 10, player: ME, turn, need: 3, castles: [], progress: [], exploration: { rules: { holdBells: 65 }, inbound: [], ...x } });
const lostOf = (a, b) => goalAlerts(a, b).filter(n => n.kind === 'expLost').map(n => [n.bell, n.key, n.nation]);

test('Q-LP64-1 (a): the marker-lost notice takes the PLAYER\'s own `lost` entry of THIS hold — not a rival\'s, not another kind of entry, not an older hold\'s [G5 G6 G7]', () => {
  const held = page(118, { holder: ME, since: 55, held: 63, recent: [{ bell: 55, kind: 'planted', nation: ME }] });
  // the player lost it at 117; a rival planted at 118 and lost it again at 119 before the page looked (turn 120)
  const busy = page(120, { holder: null, since: null, held: 0, recent: [{ bell: 55, kind: 'planted', nation: ME }, { bell: 117, kind: 'lost', nation: ME, by: null, held: 62 }, { bell: 118, kind: 'planted', nation: RIVAL }, { bell: 119, kind: 'lost', nation: RIVAL, by: null, held: 1 }] });
  assert.deepEqual(lostOf(held, busy), [[117, 'expL:117', null]], 'the player\'s own entry (117), not the rival\'s later one (119)');
  assert.match(alertNotice(goalAlerts(held, busy).find(n => n.kind === 'expLost')).words.en, /\(turn 117\)/);
  // the record has no `lost` entry for this hold, only the player's own plant at 55: the page's turn, never 55
  const bare = page(73, { holder: RIVAL, since: 71, held: 2, recent: [{ bell: 55, kind: 'planted', nation: ME }, { bell: 71, kind: 'planted', nation: RIVAL }] });
  const early = page(72, { holder: ME, since: 55, held: 17, recent: [{ bell: 55, kind: 'planted', nation: ME }] });
  assert.deepEqual(lostOf(early, bare), [[73, 'expL:73', RIVAL]], 'a `planted` entry is no loss: the turn the page saw it');
  // an older hold of the player's ended at 40; it planted again at 55. That old entry is not this loss
  const old = [{ bell: 30, kind: 'planted', nation: ME }, { bell: 40, kind: 'lost', nation: ME, by: null, held: 10 }, { bell: 55, kind: 'planted', nation: ME }];
  const again = page(118, { holder: ME, since: 55, held: 63, recent: old });
  assert.deepEqual(lostOf(page(72, { holder: ME, since: 55, held: 17, recent: old }), page(73, { holder: RIVAL, since: 71, held: 2, recent: [...old, { bell: 71, kind: 'planted', nation: RIVAL }] })), [[73, 'expL:73', RIVAL]], 'the lost entry of an older hold (40 < since 55) is not reused');
  assert.deepEqual(lostOf(again, page(120, { holder: null, since: null, held: 0, recent: [...old, { bell: 117, kind: 'lost', nation: ME, by: null, held: 62 }] })), [[117, 'expL:117', null]], 'this hold\'s own entry is');
});

test('Q-LP64-1 (a): with two entries to choose from the newest is the one — a record that does not say when the hold began [G4]', () => {
  const held = page(118, { holder: ME, held: 63, recent: [] });   // (no `since`)
  const now = page(120, { holder: null, held: 0, recent: [{ bell: 40, kind: 'lost', nation: ME, by: null, held: 10 }, { bell: 55, kind: 'planted', nation: ME }, { bell: 117, kind: 'lost', nation: ME, by: null, held: 62 }] });
  assert.deepEqual(lostOf(held, now), [[117, 'expL:117', null]]);
});

test('Q-LP64-2 (a): only the walletless DEMO\'s open join says the game\'s length — a sample world that is no demo keeps its join line, EN and JA [T2]', () => {
  const FS = { season: { genesisTs: 0, endBell: 1008, joinCloseBell: 756 }, clock: { genesisTs: 0 }, chain: { now: () => 150 * 600 } };
  setTermsPace(() => 60);
  try {
    setLang('en');
    for (const sample of [{}, { world: 'sample' }, { world: 'sample', plots: true, demo: null }, { demo: false }]) {
      const s = deadlineLine({ ...FS, sample });
      assert.match(s, /^Joining is open until turn 756 \(about 1 h 40 min left\)/, JSON.stringify(sample));
      assert.doesNotMatch(s, /15–25 minutes/);
    }
    assert.equal(deadlineLine({ ...FS, sample: { world: 'sample', demo: { live: '' } } }), 'A game takes about 15–25 minutes.');
    setLang('ja');
    assert.match(deadlineLine({ ...FS, sample: { world: 'sample' } }), /^参加の受付は第756ターンまで/);
    assert.equal(deadlineLine({ ...FS, sample: { world: 'sample', demo: {} } }), '1 ゲームは約 15〜25 分です。');
  } finally { setLang('ja'); setTermsPace(() => 1); }
});
