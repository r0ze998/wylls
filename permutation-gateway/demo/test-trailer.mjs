// The trailer script is pure and deterministic, and the page only loads the director when asked.
//   node test-trailer.mjs
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DURATION, EDIT, FPS, SHOTS, SCRIPT_ID, bannerOf, editDuration, frameAt, frameCount, frameTime, hexLine, holdOf, scriptId, shotAt, spreadOf, wantsDirector } from './src/trailer/script.mjs';

const world = {
  home: { x: 0, y: 0 },
  castle: { x: 900, y: 120 },
  path: [{ x: 0, y: 0 }, { x: 300, y: 40 }, { x: 600, y: 80 }, { x: 900, y: 120 }],
  relief: [{ x: 1300, y: 200 }, { x: 1100, y: 160 }, { x: 900, y: 120 }],
  attacker: 0,
  defender: 3,
  buildings: [
    { x: 70, y: 40, kind: 'farm', level: 3 },
    { x: -60, y: 50, kind: 'lumber', level: 2 },
    { x: 40, y: -70, kind: 'quarry', level: 1 },
  ],
};

test('the address opts in, and a normal load does not', () => {
  assert.equal(wantsDirector(''), false);
  assert.equal(wantsDirector('?lang=en'), false);
  assert.equal(wantsDirector('?trailer=1'), true);
  assert.equal(wantsDirector('?director=castle-storm'), true);
  assert.equal(scriptId('?trailer=1'), SCRIPT_ID);
  assert.equal(scriptId('?director=castle-storm'), SCRIPT_ID);
  assert.equal(scriptId('?director=other'), 'other');
});

test('the page and the world bundle gate the mode on the same address keys', () => {
  const page = readFileSync(new URL('./src/page-app.mjs', import.meta.url), 'utf8');
  const boot = readFileSync(new URL('./src/boot.mjs', import.meta.url), 'utf8');
  assert.match(page, /q\.has\('trailer'\) \|\| q\.has\('director'\)/);
  assert.match(page, /import\('\.\/trailer\/director\.mjs'\)/);
  assert.match(boot, /searchParams\.has\('trailer'\) \|\| page\.searchParams\.has\('director'\)/);
  assert.match(boot, /LS\.removeItem\(SAVE_KEY\)/);
});

const mean = (tokens, axis) => tokens.reduce((n, t) => n + t[axis], 0) / tokens.length;

test('the film is 15 to 25 seconds and opens on the border, before anyone has reached the castle', () => {
  const a = frameAt(1, world), b = frameAt(1, world);
  assert.deepEqual(a, b);
  assert.equal(a.shot, 'border');
  assert.ok(editDuration() >= 15 && editDuration() <= 25, `edit is ${editDuration()}s`);
  assert.equal(DURATION, 20);
  assert.equal(EDIT[0].id, 'border');
  assert.equal(EDIT.at(-1).id, 'payoff');
  assert.ok(SHOTS.every(s => s.t1 <= DURATION && s.t1 > s.t0));
  assert.equal(shotAt(0).id, 'border');
  assert.equal(shotAt(DURATION).id, 'payoff');
});

test('the red army marches onto the castle, the land follows, and the purple army marches it back', () => {
  const open = frameAt(1, world);
  const marching = frameAt(4, world);
  const standing = frameAt(9, world);
  const back = frameAt(19, world);
  const reds = f => f.tokens.filter(t => t.faction === 0);
  const purple = f => f.tokens.filter(t => t.faction === 3);
  assert.ok(reds(open).length >= 8);
  assert.ok(purple(open).length >= 8, 'the defenders and their relief are in the picture from the first frame');
  assert.equal(open.tokens.length, marching.tokens.length);
  assert.equal(open.tokens.length, standing.tokens.length);
  assert.equal(open.tokens.length, back.tokens.length);
  assert.ok(open.tokens.every(t => t.alpha >= 0.9 && t.pennon === true && t.own === false && t.s >= 100));
  assert.ok(mean(reds(open), 'x') < mean(reds(marching), 'x'), 'the attackers have moved toward the castle');
  assert.ok(Math.hypot(mean(reds(open), 'x') - world.castle.x, mean(reds(open), 'y') - world.castle.y) > 200);
  assert.equal(open.hold, 0);
  assert.equal(open.banner.nation, 3);
  assert.equal(bannerOf(4, 0, 3).nation, 3);
  assert.ok(standing.hold > 0.45);
  assert.equal(standing.banner.nation, 0);
  const dist = (frame) => Math.hypot(mean(reds(frame), 'x') - world.castle.x, mean(reds(frame), 'y') - world.castle.y);
  assert.ok(dist(standing) < dist(marching));
  assert.ok(dist(standing) < dist(open));
  assert.equal(spreadOf(6), 0);
  assert.ok(spreadOf(10) > 0.7);
  assert.equal(back.hold, 0);
  assert.equal(back.banner.nation, 3);
  assert.equal(spreadOf(19), 0);
  assert.ok(mean(reds(back), 'x') < mean(reds(standing), 'x'), 'the attackers have left the tile');
  assert.equal(back.buildings.length, 3);
});

test('a stepped capture is exactly 20 seconds at 60 fps', () => {
  assert.equal(FPS, 60);
  assert.equal(frameCount(), 20 * 60);
  assert.equal(frameTime(0), 0);
  assert.equal(frameTime(frameCount() - 1), (frameCount() - 1) / 60);
  assert.ok(frameTime(frameCount() - 1) < DURATION);
  assert.equal(frameCount() / FPS, DURATION);
  assert.equal(frameAt(frameTime(0), world).shot, 'border');
  assert.equal(frameAt(frameTime(3 * 60), world).banner.nation, 3);
  assert.equal(frameAt(frameTime(9 * 60), world).banner.nation, 0);
  assert.equal(frameAt(frameTime(19 * 60), world).banner.nation, 3);
});

test('the hex line stays on the grid and does not repeat a cell', () => {
  const line = hexLine({ q: 0, r: 0 }, { q: 4, r: -2 });
  assert.equal(line[0].q, 0);
  assert.equal(line.at(-1).q, 4);
  assert.equal(line.at(-1).r, -2);
  for (let i = 1; i < line.length; i++) {
    const d = Math.abs(line[i].q - line[i - 1].q) + Math.abs(line[i].r - line[i - 1].r);
    assert.ok(d === 1 || (line[i].q + line[i].r === line[i - 1].q + line[i - 1].r && d === 2));
    assert.ok(!(line[i].q === line[i - 1].q && line[i].r === line[i - 1].r));
  }
});
