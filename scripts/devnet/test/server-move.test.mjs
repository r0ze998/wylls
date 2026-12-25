// The whole move of World 4 onto a server, rehearsed (production/bootstrap/rehearse.mjs): harden.sh, install.sh and world-move.mjs
// really run, each step twice, and every service is started from its shipped unit file, on a made-up machine in a temporary directory.
// Needs the dependencies of the gateway and of the MCP package (npm ci --ignore-scripts in each).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rehearsal } from '../production/bootstrap/rehearse.mjs';
import { NPM_DIRS } from '../production/vps-release.mjs';

const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const missing = NPM_DIRS.filter((d) => !fs.existsSync(path.join(REPO, d, 'node_modules')));
// (one to two minutes on a quiet Mac; 293 s were measured on a busy one)
const opt = { skip: missing.length ? `npm ci --ignore-scripts first in ${missing.join(', ')}` : false, timeout: 900_000, concurrency: 2 };
const passes = async (o, least) => {
  const lines = [], r = await rehearsal({ ...o, log: (l) => lines.push(l) });
  assert.ok(r.ok, lines.join('\n').slice(-6000)); assert.ok(r.steps.length >= least, `${r.steps.length} checks`);
  assert.ok(!fs.existsSync(r.dir), 'nothing is left behind');
};
test('both rehearsals, at the same time', opt, async (t) => {
  await Promise.all([
    t.test('the move: every step, twice, every service, and back', () => passes({}, 50)),
    t.test('a server is lost and an empty one is rebuilt from its encrypted backup alone', () => passes({ restore: true }, 20)),
  ]);
});
