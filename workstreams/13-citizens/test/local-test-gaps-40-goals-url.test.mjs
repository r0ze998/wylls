// test-gaps-40 (#454 fix-sweep5-code, item 3): the `--goals` warning's FIX line, which no test pinned
// (reports/test-gaps-40.md: breaks K1, K2, K5 left every test green).
//   - The hint "with its defaults http://localhost:41920/goals-world/41926/goals/state" must be the URL the launcher
//     really serves the judge at for a play-local.sh world with its defaults: the page port (play-local.sh PORT), the
//     world's first port PORT + 4 (play-local.sh WORLD_PORT), and the world's public proxy = its herald port
//     (local-play-launcher.mjs worldPorts(...).herald, read from its source line: importing the launcher would pull its
//     whole closure into this test), as goalsUrlFor builds it. Read from the sources, not retyped.
//   - A launcher URL given with a trailing slash must not give "…//goals-world/…" in the hint.
// No process, no port, no key: a stand-in `read` that never answers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { goalsUrlProblem } from '../resident/local/client.mjs';
import { goalsUrlFor } from '../../../permutation-gateway/src/frontier/local-play-goals-digest.mjs';

const silent = async () => null;
const sh = readFileSync(new URL('../../../scripts/play-local.sh', import.meta.url), 'utf8');
const launcherSrc = readFileSync(new URL('../../../permutation-gateway/src/frontier/local-play-launcher.mjs', import.meta.url), 'utf8');

test('TG40-G1 the default-world hint names the judge URL a play-local.sh world with its defaults really has', async () => {
  const port = Number(/^AI=\S+ .*\bPORT=(\d{5})\b/m.exec(sh)?.[1]);
  const plus = Number(/\bWORLD_PORT=\$\(\(PORT \+ (\d+)\)\)/.exec(sh)?.[1]);
  assert.ok(port > 41000 && plus > 0, `play-local.sh defaults read: PORT=${port}, WORLD_PORT = PORT + ${plus}`);
  const wp = /export const worldPorts = \(worldPort, slot\) => \{ const b = worldPort \+ slot \* (\d+); return \{[^}]*\bherald: b \+ (\d+),/.exec(launcherSrc);
  assert.ok(wp, 'local-play-launcher.mjs worldPorts: the herald (public proxy) offset is read');
  const world = port + plus, proxy = world + Number(wp[2]);   // slot 0: the world itself
  const real = goalsUrlFor(`http://localhost:${port}`, `http://localhost:${proxy}`);
  assert.equal(real, `http://localhost:${port}/goals-world/${proxy}/goals/state`);
  const bad = await goalsUrlProblem({ goalsUrl: goalsUrlFor(`http://localhost:${port}`, `http://localhost:${proxy + 6}`), explicit: false, launcher: `http://localhost:${port}`, read: silent });
  assert.ok(bad.fix.includes(`with its defaults ${real}`), bad.fix);
  // and the words around it: the world port + (proxy − world port)
  assert.ok(bad.fix.includes(`the world port + ${proxy - world}`), bad.fix);
});

test('TG40-G2 a launcher URL with a trailing slash: the hint has one slash before goals-world, for both kinds of problem', async () => {
  for (const explicit of [false, true]) {
    const bad = await goalsUrlProblem({ goalsUrl: 'http://localhost:41700/goals-world/41799/goals/state', explicit, launcher: 'http://localhost:41700/', read: silent });
    assert.ok(bad.fix.includes('http://localhost:41700/goals-world/<world proxy port>/goals/state'), bad.fix);
    assert.ok(!bad.fix.includes('//goals-world'), bad.fix);
  }
});
