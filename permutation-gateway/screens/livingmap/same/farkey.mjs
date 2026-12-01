// Living map (workstream 07): the key of the pictures the tile painter keeps of a province from afar
// (map/sprites.mjs SpriteArt.farKey) as it stands in the tree and at a main-line commit (./setup.mjs): the same for
// every kind of survey. (The tree's adds the name of what stands on the land, where one is set: `standSig` — unset
// here, as on the main line.)
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs permutation-gateway/screens/livingmap/same/farkey.mjs [<commit>]
import assert from 'node:assert/strict';
import { BASE, here, there } from './setup.mjs';

const mine = await here('map/sprites.mjs'), base = await there('map/sprites.mjs');
assert.notEqual(String(mine.SpriteArt.prototype.farKey), String(base.SpriteArt.prototype.farKey), 'the module at the commit is another text');
let n = 0;
for (const e of [{ p: 2, q: 0, fog: 'sight' }, { p: -3, q: 5, fog: 'unopened' }]) for (const res of [0.25, 1]) for (const stateKey of ['', 'a|b', 'v0m0'])
  for (const sv of [null, { kind: 'chart', sig: 's', sig2: 't' }, { kind: 'mixed', sig: 's1', sig2: 's2' }, { kind: 'sight', sig: 'x' }]) {
    assert.deepEqual(new mine.SpriteArt().farKey(e, res, stateKey, sv), new base.SpriteArt().farKey(e, res, stateKey, sv), `${e.p},${e.q} ${e.fog} at ${res}, state "${stateKey}", survey ${sv?.kind ?? 'none'}`);
    n++;
  }
console.log(`the far pictures' key against ${BASE.slice(0, 9)}: ${n} keys asked of both, the same`);
