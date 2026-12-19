// test-gaps-62 (manager-1800, 12-10): what CI let through in the water rules' card (#630, #654) and the prop colour
// rule's tool (#647):
//   - goalhud waterModel: a record without a finite `fish` number has no water line (a half record says nothing);
//   - goalhud waterLines: "your village has N lake tiles" only once the village is posted;
//   - tools/prop-main-colours.mjs (which wrote docs/frontier/art/tileprops/main-colours.json) — no CI test imported it:
//     its CIELAB dE76 matches the reference values, PROP_MIN is the documented 20, every committed row's dE and nearest
//     nation is what the tool computes from the row's main colour (the rows under 20 waiting on Q-F647-1 are held by
//     web-frontier-prop-colour-rule.test.mjs), and its hand lists (white props, flame props) are the
//     table's exemptions. (The tool's sprite decoding needs dwebp and is not run here.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TEXT, waterModel, waterLines } from '../demo/src/goalhud.mjs';
import { de, nearest, PROP_MIN, WHITE_PROPS, FLAME, TABLE_JSON } from '../../tools/prop-main-colours.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const RULES = { farm: 2, mint: 1, fish: 1, fishMax: 3, fishReach: 2 };

test('waterModel: no line for a record without a finite fish number', () => {
  assert.equal(waterModel(null), null);
  assert.equal(waterModel({}), null);
  assert.equal(waterModel({ water: {} }), null, 'an empty water record');
  assert.equal(waterModel({ water: { ...RULES, fish: 'x' } }), null);
  assert.equal(waterModel({ water: { ...RULES, fish: undefined } }), null);
  assert.deepEqual(waterModel({ water: { ...RULES, own: { lakes: 2, food: 2 } } }), { ...RULES, own: { lakes: 2, food: 2 } });
  assert.deepEqual(waterModel({ water: { ...RULES, fish: '1' } })?.fish, '1', 'a numeric string is a number');
});

test('waterLines: the village\'s own lakes are told only once it is posted (EN and JA)', () => {
  for (const t of [TEXT.en, TEXT.ja]) {
    const water = { ...RULES, own: { lakes: 2, food: 2 } };
    const before = waterLines({ posted: false, water }, t), after = waterLines({ posted: true, water }, t);
    assert.match(before, /data-dg-water="1"/);
    assert.doesNotMatch(before, /data-dg-water-own/, 'no village yet: the rule only');
    assert.match(after, /data-dg-water-own="2"/);
    assert.equal(waterLines({ posted: true, water: null }, t), '');
    assert.doesNotMatch(waterLines({ posted: true, water: { ...RULES, own: null } }, t), /data-dg-water-own/);
  }
});

test('prop colour tool: CIELAB dE76 against reference values; PROP_MIN is the documented 20', () => {
  // (sRGB D65 → CIELAB: red (53.24, 80.09, 67.20), green (87.73, -86.18, 83.18), white (100, 0, 0), black (0, 0, 0))
  assert.ok(Math.abs(de('#ff0000', '#00ff00') - 170.57) < 0.05, `red-green ${de('#ff0000', '#00ff00')}`);
  assert.ok(Math.abs(de('#ffffff', '#000000') - 100) < 0.01);
  assert.ok(Math.abs(de('#ff0000', '#ffffff') - 114.56) < 0.05, `red-white ${de('#ff0000', '#ffffff')}`);
  assert.equal(de('#7a6a46', '#7a6a46'), 0);
  assert.equal(PROP_MIN, 20);
  assert.match(src('../../docs/frontier/TILE-PROPS.md'), /dE76 >= 20|dE76 ≥ 20|ΔE76 ≥ 20|dE ≥ 20|dE >= 20/);
});

test('prop colour tool: every committed row is what the tool computes from its main colour; its hand lists are the table\'s exemptions', () => {
  const table = JSON.parse(src(`../../${TABLE_JSON}`)).props;
  const rows = Object.entries(table);
  assert.ok(rows.length >= 20);
  for (const [id, row] of rows) {
    const n = nearest(row.main);
    assert.equal(n.nation, row.nearest, `${id}: nearest nation`);
    assert.ok(Math.abs(n.dE - row.dE) <= 0.051, `${id}: dE ${n.dE} vs the table's ${row.dE}`);
  }
  assert.deepEqual(rows.filter(([, r]) => r.exempt === 'white').map(([id]) => id).sort(), [...WHITE_PROPS].sort(), 'the white props');
  for (const [id, r] of rows) if (r.flame) assert.ok(FLAME.has(id), `${id}: flagged flame in the table, not in the tool's FLAME`);
  for (const id of FLAME) if (table[id]) assert.equal(table[id].flame, true, `${id}: in FLAME, not flagged in the table`);
});
