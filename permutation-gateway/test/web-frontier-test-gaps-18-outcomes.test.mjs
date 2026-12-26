// test-gaps-18 (#360 fix-loop36 BREAK-2: the chronicle said 「進軍の結果：0」): the walletless demo's world writes a
// TRANSIT_SETTLED outcome from 0 (screens/rules.mjs OUTCOME, liveworld.mjs settleTransit `rec.fate - 1`), the program
// from 1 (frontier-abi log.rs `transit_outcome`), and the page reads the program's codes (flog.TRANSIT_OUTCOMES[code - 1])
// — on the demo page flog shifts the world's code by one.
// What #360's own test does not hold (a change there kept every PR-CI check green, verify-pr360 / test-gaps-18):
//   1. the three tables against each other NAME BY NAME, all 8: the ABI's codes (read from frontier-abi/src/log.rs), the
//      page's names (flog), the world's 0-based table (rules.mjs OUTCOME) and its fates (rules.mjs FATE, outcome = fate − 1).
//      #360's test pins STAYS 0 and BAD_SEAL 7 only: swapping two middle names in any table gave the wrong words, green.
//   2. every one of the 8 codes, as the real demo world writes it (a real TRANSIT_SETTLED body, its outcome byte set to
//      0..7), read through the page's decoder on the demo page: the chronicle line (JA + EN) is the ABI name's own words,
//      and the return summary (hud/returnsum.mjs itemOf, the other consumer) names the same outcome with the same tone.
//      The demo world only writes 0 and 2 in its first turns, so #360's test never read codes 1, 3..7.
//   3. every name has its own text in both languages (no two outcomes read the same; no Japanese left in English).
// Keyless: the sample world is keyless (W.viewer({keyless: true})), no page, no request; nothing is signed.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import * as R from '../screens/rules.mjs';
import { decodeRecord, decodePage, TRANSIT_OUTCOMES } from '../../permutation-server/web/frontier/flog.mjs';
import { lineOf } from '../../permutation-server/web/frontier/screens/chronicle.mjs';
import { itemOf } from '../../permutation-server/web/frontier/hud/returnsum.mjs';
import { TRANSIT_OUTCOME_TEXT } from '../../permutation-server/web/frontier/fi18n.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';

afterEach(() => { setLang('ja'); delete globalThis.__wyllsDemo; });
const read = rel => readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8');
const camel = s => s.toLowerCase().replace(/(^|_)([a-z])/g, (_, a, c) => c.toUpperCase());
const JA = /[぀-ヿ一-鿿]/;

/** frontier-abi/src/log.rs `pub mod transit_outcome { pub const NAME: u8 = n; … }` → [[name, code]] in file order. */
function abiOutcomes() {
  const m = read('frontier-abi/src/log.rs').match(/pub mod transit_outcome \{([\s\S]*?)\n\}/);
  assert.ok(m, 'frontier-abi log.rs has `pub mod transit_outcome`');
  return [...m[1].matchAll(/pub const ([A-Z_]+): u8 = (\d+);/g)].map(x => [x[1], Number(x[2])]);
}

/** A real TRANSIT_SETTLED body the demo world wrote (base64) and the offset of its outcome byte. */
async function demoSettledBody() {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: 12, delay: 3, landMs: 400, wall: () => real, goal: true, camps: true, travelers: true });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4000);
  assert.equal(live.testPlay.join(2).ok, true);
  for (let k = 0; k < 20; k++) step(12_000);
  const r = live.herald('/h/events', new URL('http://demo/h/events?after=0'));
  const events = (typeof r.body === 'string' ? JSON.parse(r.body) : r.body ?? r).events;
  const ev = events.find(e => decodeRecord(e.body_b64)?.name === 'TRANSIT_SETTLED');
  assert.ok(ev, 'the demo world settles a march in 20 turns');
  const bytes = Buffer.from(ev.body_b64, 'base64'), raw = decodeRecord(bytes);
  // the outcome byte: the one byte whose change changes `outcome` and nothing else
  const at = [...bytes.keys()].slice(6).find(i => { const b = Uint8Array.from(bytes); b[i] = (b[i] + 1) & 0xff; const x = decodeRecord(b); return x.outcome !== raw.outcome && x.host_id === raw.host_id && x.troops === raw.troops; });
  assert.ok(at !== undefined && bytes[at] === raw.outcome, 'the outcome byte is found');
  return { bytes, at, raw };
}

test('1: the ABI codes, the page\'s names and the demo world\'s 0-based table name the same 8 outcomes in the same order', () => {
  const abi = abiOutcomes();
  assert.equal(abi.length, 8, 'eight TRANSIT_SETTLED outcomes in the ABI');
  assert.deepEqual(abi.map(([, c]) => c), [1, 2, 3, 4, 5, 6, 7, 8], 'the ABI codes are 1..8 in file order');
  // the page reads code c as TRANSIT_OUTCOMES[c - 1]: name by name the ABI's
  assert.deepEqual([...TRANSIT_OUTCOMES], abi.map(([n]) => camel(n)));
  // the demo world writes ABI code − 1: its table has the ABI's names at code − 1
  assert.deepEqual(Object.entries(R.OUTCOME).sort((a, b) => a[1] - b[1]), abi.map(([n, c]) => [n, c - 1]));
  // … and its fates (a clash's arrival, liveworld `outcome = rec.fate - 1`) are the ABI's first five codes
  assert.deepEqual(Object.entries(R.FATE).filter(([n]) => n !== 'NONE').sort((a, b) => a[1] - b[1]), abi.slice(0, 5));
  assert.equal(R.FATE.NONE, 0);
  assert.match(read('permutation-gateway/screens/liveworld.mjs'), /outcome = rec\.fate - 1;/);
});

test('2: every code the demo world can write (0..7), read on the demo page: the chronicle and the return summary name the ABI\'s outcome (JA + EN)', async () => {
  const { bytes, at, raw } = await demoSettledBody();
  const abi = abiOutcomes(), lines = { ja: new Set(), en: new Set() };
  const me = { tag: 1n, faction: 2, holdings: [], hostOf: id => (id === raw.host_id ? { id } : null) };
  for (let v = 0; v < 8; v++) {
    const b = Uint8Array.from(bytes); b[at] = v;
    const body = Buffer.from(b).toString('base64');
    // off the demo page: the code as it is (a program's chain writes from 1)
    delete globalThis.__wyllsDemo;
    assert.equal(decodeRecord(body).outcome, v);
    // the demo page (boot.mjs puts its world on globalThis.__wyllsDemo): the program's code
    globalThis.__wyllsDemo = { config: {} };
    const rec = decodePage([{ seq: '7', body_b64: body }]).records[0].record;
    const [abiName, abiCode] = abi[v];
    assert.equal(rec.outcome, abiCode, `world ${v} → ABI ${abiName} ${abiCode}`);
    const name = camel(abiName);
    for (const l of ['ja', 'en']) {
      setLang(l);
      const line = String(lineOf(rec));
      assert.equal(line, String(lineOf({ ...rec, outcome: abiCode })));
      assert.ok(line.endsWith(String(TRANSIT_OUTCOME_TEXT[name])), `${l} ${v}: "${line}" is ${name}'s words`);
      assert.doesNotMatch(line, /(：|: )\d+$/, `${l} ${v}: no bare number`);
      if (l === 'en') assert.doesNotMatch(line, JA, `en ${v}: "${line}"`);
      lines[l].add(line);
    }
    const it = itemOf({ seq: '7', record: rec }, me);
    assert.equal(it.facts.outcome, name, `returnsum ${v}`);
    assert.equal(it.tone, ['Destroyed', 'BadSeal', 'Routed'].includes(name) ? 'loss' : 'result', `returnsum tone ${v}`);
  }
  assert.equal(lines.ja.size, 8, 'eight different JA lines'); assert.equal(lines.en.size, 8, 'eight different EN lines');
});

test('3: every outcome name has its own words in both languages', () => {
  for (const l of ['ja', 'en']) {
    setLang(l);
    const words = TRANSIT_OUTCOMES.map(n => String(TRANSIT_OUTCOME_TEXT[n] ?? ''));
    assert.ok(words.every(w => w.length > 0), `${l}: ${words}`);
    assert.equal(new Set(words).size, 8, `${l}: no two outcomes read the same`);
    if (l === 'en') for (const w of words) assert.doesNotMatch(w, JA, `en: "${w}"`);
  }
});
