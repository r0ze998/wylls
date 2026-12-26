// fix-sweep5-code (docs-sweep-5 code finding 3): `--goals` without `--goals-url` read the judge under the resident's OWN
// proxy port, where the launcher serves none for an external resident, and said nothing. Now one `warn` line at the
// start (and one stderr line) names the URL and the option; the run itself is unchanged. No process, no port, no key:
// the launcher is a fake fetch that serves the judge under the WORLD's proxy port only, as local-play-world-goals.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { goalsUrlProblem } from '../resident/local/client.mjs';
import { goalsUrlFor } from '../../../permutation-gateway/src/frontier/local-play-goals-digest.mjs';
import { readGoals } from '../../../permutation-gateway/src/frontier/local-play-operator-goals.mjs';

const LAUNCHER = 'http://localhost:41700', WORLD = 41706, OWN = 41712;
const asked = [];
const launcherFetch = async url => {
  asked.push(String(url));
  const m = /^http:\/\/localhost:41700\/goals-world\/(\d{5})\/goals\/state$/.exec(String(url));
  return m && Number(m[1]) === WORLD ? { ok: true, status: 200, json: async () => ({ ok: true, kind: 'world-goals' }) } : { ok: false, status: 404, json: async () => ({ ok: false, error: { code: 'NotFound' } }) };
};
const read = u => readGoals(u, { fetch: launcherFetch });

test('GU1 an external resident with --goals alone: the default URL is its own proxy port, the judge is not there → a problem that names the URL and --goals-url', async () => {
  const own = goalsUrlFor(LAUNCHER, `http://localhost:${OWN}`);
  assert.equal(own, `${LAUNCHER}/goals-world/${OWN}/goals/state`);
  const bad = await goalsUrlProblem({ goalsUrl: own, explicit: false, launcher: LAUNCHER, read });
  assert.ok(bad, 'not silent any more');
  assert.equal(bad.url, own);
  assert.equal(bad.explicit, false);
  assert.match(bad.why, /did not answer under this resident's own proxy port/);
  assert.match(bad.fix, /add --goals-url http:\/\/localhost:41700\/goals-world\/<world proxy port>\/goals\/state/);
  assert.ok(!/season/i.test(bad.why + bad.fix));
  assert.deepEqual(asked, [own], 'one read, of the judge URL only');
});

test('GU2 the judge answers (the world\'s proxy port, by --goals-url or because the proxy IS the world\'s): no problem, nothing printed', async () => {
  const world = `${LAUNCHER}/goals-world/${WORLD}/goals/state`;
  assert.equal(await goalsUrlProblem({ goalsUrl: world, explicit: true, launcher: LAUNCHER, read }), null);
  assert.equal(await goalsUrlProblem({ goalsUrl: goalsUrlFor(LAUNCHER, `http://localhost:${WORLD}`), explicit: false, launcher: LAUNCHER, read }), null);
});

test('GU3 --goals-url given but wrong, a URL that cannot be made, a judge that is down: each a problem, never a throw', async () => {
  const wrong = await goalsUrlProblem({ goalsUrl: `${LAUNCHER}/goals-world/41799/goals/state`, explicit: true, launcher: LAUNCHER, read });
  assert.equal(wrong.explicit, true);
  assert.match(wrong.why, /did not answer at --goals-url/);
  assert.match(wrong.fix, /check the port in --goals-url/);
  const none = await goalsUrlProblem({ goalsUrl: goalsUrlFor('http://example.com:41700', `http://localhost:${OWN}`), explicit: false, launcher: 'http://example.com:41700', read: async () => assert.fail('nothing to read') });
  assert.equal(none.url, null);
  const down = await goalsUrlProblem({ goalsUrl: `${LAUNCHER}/goals-world/${WORLD}/goals/state`, explicit: true, launcher: LAUNCHER, read: u => readGoals(u, { fetch: async () => { throw new Error('ECONNREFUSED'); } }) });
  assert.ok(down);
});

test('GU4 main asks once, only with --goals, logs a `warn` line and a stderr line, and goes on (no return, no throw)', () => {
  const src = readFileSync(new URL('../resident/local/client.mjs', import.meta.url), 'utf8');
  const m = /if \(goals\) \{\n\s+const bad = await goalsUrlProblem\(\{ goalsUrl, explicit: o\.goalsUrl !== undefined, launcher: o\.launcher \}\);\n\s+if \(bad\) \{ out\('warn', \{ what: 'goals-url', \.\.\.bad \}\); process\.stderr\.write\(`ws13 local resident: WARNING --goals: [^\n]*\n\s+\}/.exec(src);
  assert.ok(m, 'the check is wired at the start of main, under --goals only');
  assert.ok(!/return|throw/.test(m[0]), 'a warning: the run goes on as before');
  assert.equal(src.split('goalsUrlProblem(').length - 1, 2, 'defined once, called once');
});
