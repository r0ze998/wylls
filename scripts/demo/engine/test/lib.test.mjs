// The quotable-moment engine's pure part, and one free mock run through commit.mjs. No world, no network, no key.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseArgs, playLocalArgs, assignNations, turnsInWindow, detect, draftsMarkdown, goalsSnapshot, clipFilter, ffmpegArgs, SKIPPED, SEASON_WEEK_TURNS, weeklyLine } from '../lib.mjs';
import { simulateResident } from '../simulate.mjs';

const out = ['--out', '/tmp/engine-out'];

test('a free plan refuses a paid provider and stays inside the launcher caps', () => {
  const o = parseArgs([...out, '--free', '--no-world', '--week', '2', '--speed', '15', '--minutes', '240']);
  assert.equal(o.provider, 'mock');
  assert.equal(o.free, true);
  assert.equal(o.allowPaidModel, false);
  assert.deepEqual(assignNations(2, 2), [1, 2]);
  assert.equal(turnsInWindow({ speed: 15, minutes: 240 }), 360);
  assert.ok(o.windowTurns < SEASON_WEEK_TURNS);
  assert.throws(() => parseArgs([...out, '--free', '--provider', 'claude', '--model', 'claude-haiku', '--allow-paid-model']), e => e.code === 'PaidRefused');
  assert.throws(() => parseArgs([...out, '--provider', 'openai-compat', '--base-url', 'https://api.openai.com/v1', '--model', 'gpt-4o']), e => e.code === 'PaidRefused');
  const paid = parseArgs([...out, '--provider', 'openai-compat', '--base-url', 'https://api.openai.com/v1', '--model', 'gpt-4o', '--allow-paid-model', '--print-plan']);
  assert.equal(paid.allowPaidModel, true);
  assert.equal(paid.free, false);
  assert.deepEqual(playLocalArgs({ port: 41920, speed: 15, minutes: 240, ai: 4, external: ['A', 'B'] }).slice(0, 7), ['scripts/play-local.sh', '--demo', '--no-open', '--lang', 'en', '--cluster', 'localnet']);
  assert.throws(() => playLocalArgs({ port: 1, speed: 15, minutes: 15, ai: 1, external: ['A', 'B', 'C'] }), /2/);
});

test('a mock resident breaks a promise and the detector quotes the reason', async () => {
  const sim = await simulateResident({ model: 'mock', nation: 0, turns: 12 });
  const missed = sim.lines.filter(l => l.step === 'commit' && l.what === 'missed');
  assert.equal(missed.length, 1);
  const report = detect({ residents: [sim], goals: [], week: 1 });
  const e1 = report.events.find(e => e.code === 'E1');
  assert.ok(e1, report.events.map(e => e.code).join(','));
  assert.match(e1.line, /Turn \d+\. mock said "save Ore for walls"\. The Harvest it promised by turn \d+ did not land\./);
  assert.ok(e1.evidence.some(row => row.why === 'save Ore for walls'));
  assert.equal(e1.confidence, 'high');
  assert.ok(e1.legibility >= 4);
  assert.equal(report.top[0].code, 'E1');
  assert.ok(report.events.some(e => e.code === 'E2' && e.confidence === 'low'));
  assert.ok(report.events.some(e => e.code === 'E8'));
  assert.deepEqual(report.skipped.map(s => s.code), ['E5', 'E6']);
  const md = draftsMarkdown(report, { source: 'free dry-run' });
  assert.match(md, /local test world/i);
  assert.match(md, /ordinary draft/);
  assert.doesNotMatch(md, /Q-CB-4/);
  assert.match(md, /save Ore for walls/);
  assert.match(md, /mock said/);
  assert.doesNotMatch(md, /on chain live|onchain live/i);
  assert.match(weeklyLine(report), /^Week 1: 0 keeps changed hands\./);
});

test('keep flips, holds and a comeback come only from the goals snapshots', () => {
  const answer = (bell, holder, progress, required, holdTurnsLeft, capturedLong) => goalsSnapshot({
    bell,
    flagKeeps: {
      need: 1, holdBells: 144,
      flags: [{ p: 3, q: 1, nation: 1, holder, contender: holder === 1 ? 0 : null, progress, required, captured: holder !== 1, longAt: bell + (holdTurnsLeft ?? 0), holdTurnsLeft }],
      progress: [{ nation: 0, captured: holder === 0 ? 1 : 0, capturedLong }, { nation: 1, captured: holder === 1 ? 1 : 0, capturedLong: 0 }],
    },
  });
  const early = { bell: 1, flags: [{ p: 3, q: 1, holder: 1, progress: 0, required: 72, holdTurnsLeft: 10 }], progress: [{ nation: 0, captured: 0, capturedLong: 0 }, { nation: 1, captured: 2, capturedLong: 1 }] };
  const late = { bell: 80, flags: [{ p: 3, q: 1, holder: 0, progress: 0, required: 72, holdTurnsLeft: 144 }], progress: [{ nation: 0, captured: 3, capturedLong: 1 }, { nation: 1, captured: 0, capturedLong: 0 }] };
  const flip = detect({
    residents: [{ model: 'mock', nation: 0, lines: [] }],
    goals: [answer(10, 1, 71, 72, 20, 0), answer(11, 0, 0, 72, 144, 0)],
    week: 3,
  });
  const e3 = flip.events.find(e => e.code === 'E3');
  assert.ok(e3);
  assert.match(e3.line, /mock's nation took the keep at 3,1 from nation 1/);
  assert.equal(e3.visible, true);
  const hold = detect({
    residents: [{ model: 'mock', nation: 0, lines: [] }],
    goals: [answer(10, 0, 0, 72, 2, 0), answer(12, 0, 0, 72, 0, 1)],
    week: 3,
  });
  assert.ok(hold.events.some(e => e.code === 'E4'));
  const back = detect({ residents: [{ model: 'mock', nation: 0, lines: [] }], goals: [early, late], week: 1 });
  assert.ok(back.events.some(e => e.code === 'E7'));
  assert.match(weeklyLine(back), /Nobody won\./);
  const vf = clipFilter({ srcSeconds: 8 });
  assert.match(vf, /setpts=/);
  assert.match(vf, /1920:1080/);
  const ff = ffmpegArgs({ frames: 'f%04d.jpg', out: '/tmp/a.mp4', srcSeconds: 8 });
  assert.ok(ff.includes('-an') && ff.includes('/tmp/a.mp4'));
  assert.equal(SKIPPED.length, 2);
});
