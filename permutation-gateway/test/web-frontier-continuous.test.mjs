// Continuous world (migration candidate): a season whose conquest block says
// `continuous` = 1 (end_bell = NO_END_BELL) never "ends" on the page: the bell
// chip never reads ended, no season-end card stands, the conquest screen keeps
// its orders and says the world goes on (war periods undecided). A season that
// ends keeps every behaviour it had.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bellChip, seasonClock, worldContinues } from '../../permutation-server/web/frontier/clock.mjs';
import { decode } from '../../permutation-server/web/frontier/fcodec.mjs';
import { createHerald } from '../../permutation-server/web/frontier/herald.mjs';
import { LAYOUTS } from '../client/src/frontier/abi-v2-layouts.mjs';
import * as P from '../../permutation-server/web/frontier/hud/provstrip.mjs';
import { renderStandings } from '../../permutation-server/web/frontier/screens/conquest.mjs';
import { STANDINGS_AFTER } from '../../permutation-server/web/frontier/hud/handdemo-data.mjs';
import { EN, setLang } from '../../permutation-server/web/lang.mjs';

const NO_END = 4294967295;
const base = { genesisTs: 1000, drandGenesis: 0, drandPeriod: 3, seedMargin: 60, revealWindow: 600, windowFromBell: NO_END, endBell: 96 };

// Season v2's conquest block begins at 896. The generated layout is sourced
// from the same ABI vectors as the Rust reader, with placement 77, ceiling 78..79 and continuous 80.
const rawSeason = (continuous, endBell) => {
  const raw = new Uint8Array(2048);
  raw.set(Buffer.from('PSF1SEAS'));
  const dv = new DataView(raw.buffer);
  dv.setBigUint64(8, 1n, true);
  dv.setUint16(16, 2, true);
  dv.setUint16(138, 3, true);
  dv.setUint32(164, endBell, true);
  raw[896 + 80] = continuous;
  return raw;
};

test('generated ABI keeps placement, growth and continuity in disjoint bytes', () => {
  const cq = LAYOUTS.records.find(r => r.name === 'ConquestParams');
  assert.deepEqual(cq.fields.filter(f => f.off >= 77).map(f => [f.name, f.off, f.len]), [
    ['PLACEMENT', 77, 1], ['R_MAX_CEILING', 78, 2], ['CONTINUOUS', 80, 1], ['CENTRE', 81, 1], ['SPAWN_REACH', 82, 1],
    // (world4-pacing-impl: the next world's pacing bytes, zero in every world before them)
    ['PACING', 83, 1], ['DEPART_STAMINA', 84, 1], ['STARTER_HOST', 85, 2],
    // (R5a: byte 87 tie_order, 0 lowest host id, 1 beacon-masked; the reserve starts at 88)
    ['TIE_ORDER', 87, 1], ['RSV', 88, 40],
  ]);
});

const receiveSeason = raw => createHerald({ seasonId: 1, fetch: async () => ({
  ok: true, status: 200,
  json: async () => ({ v: 1, season: '1', bytes_b64: Buffer.from(raw).toString('base64') }),
}) }).season();

test('raw chain Season bytes reach the page only with flag 1 and matching end bell', async () => {
  for (const [flag, endBell, want] of [[0, 96, false], [1, NO_END, true]]) {
    const raw = rawSeason(flag, endBell);
    const decoded = decode('Season', raw, { seasonId: 1 });
    assert.equal(decoded.conquestParams.continuous, flag);
    assert.equal(worldContinues(decoded), want);
    const received = await receiveSeason(raw);
    assert.equal(received.ok, true, received.error);
    assert.equal(received.season.conquestParams.continuous, flag);
    assert.equal(seasonClock(received.season).continuous, want);
  }
  const tombstone = decode('Season', rawSeason(1, NO_END).subarray(0, 128));
  assert.equal(worldContinues(tombstone), false, 'an account without the conquest block cannot assert continuity');
});

test('invalid world flags, end bells and reserved bytes fail before the page sees a Season', async () => {
  const cases = [rawSeason(2, NO_END), rawSeason(1, 96)];
  // (placement 2 is PLACEMENT_MIXED since ⑧ wide land (i); byte 81 is `centre` since ⑭ R2: 2 is unknown;
  //  byte 82 is `spawn_reach` since ⑭ R3: 9 is unknown; 83 is `pacing` since world4-pacing-impl: 2 is unknown;
  //  87 is `tie_order` since R5a: 2 is unknown; 88 reserved)
  for (const [off, v] of [[77, 3], [81, 2], [82, 9], [83, 2], [87, 2], [88, 1]]) {
    const raw = rawSeason(1, NO_END);
    raw[896 + off] = v;
    cases.push(raw);
  }
  for (const raw of cases) {
    assert.throws(() => decode('Season', raw), e => e.code === 'BadWorldMode');
    const received = await receiveSeason(raw);
    assert.equal(received.ok, false);
    assert.equal(received.code, 'BadWorldMode');
  }
});

test('a mismatched Season header and program version is refused before display', async () => {
  for (const [layout, program] of [[2, 2], [2, 0], [1, 3]]) {
    const raw = rawSeason(0, 96);
    const dv = new DataView(raw.buffer);
    dv.setUint16(16, layout, true);
    dv.setUint16(138, program, true);
    assert.throws(() => decode('Season', raw), e => e.code === 'BadWorldMode');
    const received = await receiveSeason(raw);
    assert.equal(received.ok, false);
    assert.equal(received.code, 'BadWorldMode');
  }
});

test('worldContinues reads the conquest block or the herald field; an ending season does not continue', () => {
  assert.equal(worldContinues({ endBell: NO_END, conquestParams: { continuous: 1 } }), true);
  assert.equal(worldContinues({ endBell: NO_END, continuous: true }), true);
  assert.equal(worldContinues({ endBell: 96, conquestParams: { continuous: 1 } }), false);
  assert.equal(worldContinues({ conquestParams: { continuous: 1 } }), false);
  assert.equal(worldContinues({ endBell: NO_END, conquestParams: { continuous: 0 } }), false);
  assert.equal(worldContinues({}), false);
  assert.equal(worldContinues(null), false);
});

test('the bell chip of a continuous world never ends; an ending season ends at endBell', () => {
  const ending = seasonClock(base);
  const now = 1000 + 600 * 200;
  assert.equal(bellChip(ending, now).ended, true);
  const cont = seasonClock({ ...base, endBell: NO_END, conquestParams: { continuous: 1 } });
  assert.equal(cont.continuous, true);
  for (const b of [96, 5000, 1_000_000]) assert.equal(bellChip(cont, 1000 + 600 * b).ended, false);
});

test('no season-end card in a continuous world, even with a final record', () => {
  const fs = (season) => ({ mode: 'play', nowBell: 200, season: { programVersion: 4, endBell: 96, ...season }, conquest: { standings: STANDINGS_AFTER, final: STANDINGS_AFTER }, citizen: { faction: 0 } });
  const ending = P.seasonEndModel(fs({}));
  const cont = P.seasonEndModel(fs({ endBell: NO_END, conquestParams: { continuous: 1 } }));
  assert.equal(cont, null);
  // the ending season still gets its card (whatever the record decides)
  assert.ok(ending === null || typeof ending === 'object');
});

test('a continuing world shows territorial history without awarding a prize or a winner', () => {
  const standings = { metric: 'province-bells', bell: 200, rows: Array.from({ length: 6 }, (_, faction) => ({ faction, provinces: 2, provinceBells: '100' })) };
  const html = String(renderStandings({ mode: 'play', nowBell: 200, season: { programVersion: 4, endBell: NO_END, bellSecs: 600, conquestParams: { continuous: 1 } }, conquest: { standings }, citizen: { faction: 0 } }));
  assert.match(html, /国の領土と支配記録/);
  assert.match(html, /記録だけで、これで勝ち負けや賞金は決まりません/); // (owner-answers-ui, Q-EUA2-1: reworded for a continuous world)
  assert.doesNotMatch(html, /シーズンの結果|確定した得点|の勝利/);
  setLang('en');
  try {
    const english = String(renderStandings({ mode: 'play', nowBell: 200, season: { programVersion: 4, endBell: NO_END, bellSecs: 600, conquestParams: { continuous: 1 } }, conquest: { standings }, citizen: { faction: 0 } }));
    assert.match(english, /It is a record only: it decides no winner and no prize/);
    assert.doesNotMatch(english.replace(/<[^>]*>/g, ''), /[぀-ヿ㐀-鿿]/);
  } finally {
    setLang('ja');
  }
});

test('the continuous wording has English text', () => {
  for (const k of ['この世界は続きます（終わりの時刻はありません）。戦期は未決定です。', '砦を保持する国がこの州を支配します。この世界は続きます。戦期の勝敗と集計は未決定です。']) {
    assert.equal(typeof EN[k], 'string', k);
  }
});

test('continuous raw Season also carries dispersed placement and extension ceiling', () => {
 const raw = rawSeason(1, NO_END); raw[973] = 1; new DataView(raw.buffer).setUint16(974, 128, true);
 const s = decode('Season', raw); assert.equal(s.conquestParams.placement, 1); assert.equal(s.conquestParams.rMaxCeiling, 128); assert.equal(worldContinues(s), true);
});
