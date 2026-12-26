// (2026-12-25, launch) The smoke pass over a running public server (e2e/world4-smoke.mjs), itself put to the test: against
// a stand-in on this machine. KEY-FREE: test/play-fixture.mjs, no world, no chain.
//   S1 a healthy dry-run server: every check passes, and not one order reaches the gateway
//   S2 a server that plays for real: nothing is submitted; play off or --reads-only: the same
//   S3 a server that only claims to be in dry run: the pass fails at the first order and sends no second one
//   S4 what must fail does: no world tools, an answer without its age, no server, another world than expected
//   S5 a world behind its clock: a warning, a failure over --max-behind
//   S6 a limit is waited out; a key is never in the report
//   S7 a whole pass fits a stranger's limits (no key): both the code's defaults and World 4's, waiting only as told
//   S9 the server goes away half way: the pass ends with its report
//   S10 a used-up day, a pause, a key wanted: a warning, not a fault; another world than expected: no order at all
//   S11 the last line never says "nothing was sent" after an order that may have left
//   S12 a data server that stopped reading the chain: a failure whatever the turns say, and its age counts as turns
//   S13 what should be there and is not: standings, nations, sieges, a day, an answer with nothing in it, old standings
//   S14 it runs whatever path leads to it (a link, a linked folder), and only then
//   S15 a play tool that is missing: nothing is submitted, and the last line does not say that an order may have left
//   S16 this machine's clock and the server's differ: said as that, a failure with --max-behind, and no word of a stopped data server
//   S17 the last line: OK only when nothing failed and nothing was warned of
//   S18 marches: rehearsed too where they are open; a world that pays none is a warning; a server without them is asked nothing
//   S19 the world's own address, as the server names it: it answers by itself, and it is that world
//   S8 the command line: http only on this machine, one target, whole numbers
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { smoke, smokeUrl, standIn, main, playLine, lastLine, READS } from '../e2e/world4-smoke.mjs';

const real = (...a) => globalThis.fetch(...a);
const failed = r => r.rows.filter(x => x.result === 'FAIL').map(x => x.id);
const row = (r, id) => r.rows.find(x => x.id === id);
const nap = async () => {};
/** A `fetch` that notes every tool called and may change the answer of one (its text with it, unless the change returns the answer itself). */
function spy(change = {}) {
  const tools = [];
  return { tools, fetch: async (url, init) => {
    const m = JSON.parse(init.body), name = m.method === 'tools/call' ? m.params.name : m.method;
    tools.push(name);
    const res = await real(url, init);
    if (!change[name]) return res;
    const body = await res.json(), own = change[name](body);
    if (!own && body.result?.structuredContent) body.result.content = [{ type: 'text', text: JSON.stringify(body.result.structuredContent) }];
    return new Response(JSON.stringify(own ?? body), { status: res.status, headers: res.headers });
  } };
}
/** One pass over a stand-in of its own, by the STAND-IN's clock: its world stands on a fixed day, so by this machine's clock it is an old one from that day on. */
async function pass(o = {}, more = {}) {
  const s = await standIn(o);
  try { return { ...(await smoke({ url: s.url, visit: s.visit, wait: nap, now: s.now, ...more })), posts: s.gw.posts() }; } finally { await s.close(); }
}

test('S1 a healthy dry-run server: every check passes, and not one order reaches the gateway', async () => {
  const r = await pass();
  assert.deepEqual([r.ok, failed(r), r.play.tested, r.posts], [true, [], true, []]);
  assert.deepEqual(['C5', 'C6', 'C7', 'C8', 'T1'].map(id => row(r, id)?.result), Array(5).fill('PASS'));
  assert.equal(r.asOf.turnsBehind, 1);
});

test('S2 a server that plays for real, or not at all: nothing is submitted', async () => {
  for (const [o, more, why] of [[{ mode: 'on' }, {}, /mode is "on"/], [{ mode: 'off' }, {}, /lists no play tools/], [{}, { readsOnly: true }, /reads-only/]]) {
    const w = spy(), r = await pass(o, { ...more, fetch: w.fetch });
    assert.deepEqual([r.ok, r.play.tested, r.posts], [true, false, []]);
    assert.match(row(r, 'C0').detail, why);
    assert.ok(!w.tools.some(t => t.startsWith('submit_')), JSON.stringify(o));
  }
});

test('S3 a server that only claims to be in dry run: the pass fails at the first order and sends no second one', async () => {
  const w = spy({ get_play_info: b => { b.result.structuredContent.server.mode = 'dry-run'; } });
  const r = await pass({ mode: 'on' }, { fetch: w.fetch });
  assert.deepEqual([r.ok, failed(r)[0]], [false, 'C5']);
  // (the first submit is the one with bytes that are no transaction: refused by the server before any gateway request)
  assert.deepEqual([w.tools.filter(t => t.startsWith('submit_')).length, r.posts.length], [2, 1]);
});

test('S4 what must fail does', async () => {
  const noAge = await pass({}, { fetch: spy({ get_nations: b => { delete b.result.structuredContent.asOf; } }).fetch });
  assert.deepEqual(failed(noAge), ['B5']);
  const old = await pass({}, { fetch: spy({ 'tools/list': b => { b.result.tools = b.result.tools.filter(t => t.name !== 'get_world_guide'); }, initialize: b => { b.result.instructions = 'read-only'; } }).fetch });
  assert.deepEqual(failed(old), ['A2', 'A3']);
  // (the server as it was before 2026-12-25: codes instead of names. The pass goes on to its end and says so)
  const codes = await pass({}, { fetch: spy({ get_map_view: b => { const o = b.result?.structuredContent; if (!o) return; o.province = { keep: o.keep }; delete o.keep; } }).fetch });
  assert.deepEqual([failed(codes), codes.play.tested], [['B9b'], true]);
  const other = await pass({}, { expect: { cluster: 'mainnet-beta', world: '999' } });
  assert.deepEqual(failed(other), ['W-cluster', 'W-world']);
  const s = await standIn(); await s.close();
  assert.deepEqual(failed(await smoke({ url: s.url, visit: s.visit, wait: nap })), ['A1']);
});

test('S5 a world behind its clock: a warning, a failure over --max-behind', async () => {
  const r = await pass({ turn: 90 });
  assert.deepEqual([r.ok, row(r, 'T1').result], [true, 'WARN']);
  assert.match(row(r, 'T1').detail, /settled through turn 30, clock at 90: 60 behind/);
  assert.deepEqual(failed(await pass({ turn: 90 }, { maxBehind: 10 })), ['T1']);
  assert.equal((await pass({ turn: 90 }, { maxBehind: 60 })).ok, true);
});

test('S6 a limit is waited out; a key is never in the report', async () => {
  const s = await standIn(), waits = [];
  let first = true;
  const f = async (url, init) => {
    if (first && init.body.includes('get_standings')) { first = false; return new Response('{}', { status: 429, headers: { 'retry-after': '2' } }); }
    // (the stand-in keeps no keys: the key is looked at here and not passed on)
    const { authorization, ...headers } = init.headers;
    assert.equal(authorization, 'Bearer tok-123');
    const res = await real(url, { ...init, headers }), body = await res.text();
    return new Response(init.body.includes('"get_world_status"') ? body.replace('"cluster":"devnet"', '"cluster":"tok-123"') : body, { status: res.status, headers: res.headers });
  };
  try {
    const r = await smoke({ url: s.url, visit: s.visit, now: s.now, token: 'tok-123', fetch: f, wait: async ms => { waits.push(ms); }, expect: { cluster: 'x' } });
    assert.deepEqual([waits, row(r, 'B4').result, JSON.stringify(r).includes('tok-123')], [[2000], 'PASS', false]);
  } finally { await s.close(); }
});

test('S7 a whole pass fits a stranger\'s limits', async () => {
  for (const publicLimits of [{ anonRate: { burst: 10, everySecs: 3 }, anonPerDay: 500 }, { anonRate: { burst: 30, everySecs: 1 }, anonPerDay: 3_000 }]) {
    const s = await standIn({ publicLimits });
    let waited = 0;
    try {
      const r = await smoke({ url: s.url, visit: s.visit, now: s.now, wait: async ms => { waited += ms; s.server.clock.t += ms; } });
      assert.deepEqual([failed(r), r.play.tested, waited > 0], [[], true, true]);
      assert.ok(waited < 150_000, `${waited / 1000} s of waiting`);
    } finally { await s.close(); }
  }
});

test('S8 the command line: http only on this machine, one target, whole numbers', async () => {
  assert.equal(smokeUrl('http://127.0.0.1:9'), 'http://127.0.0.1:9/public/mcp');
  assert.equal(smokeUrl('https://mcp.example/public/mcp'), 'https://mcp.example/public/mcp');
  for (const bad of ['http://mcp.example', 'ftp://127.0.0.1', 'https://a:b@mcp.example', 'https://mcp.example/?k=1', 'nonsense']) assert.equal(smokeUrl(bad), null, bad);
  const quiet = { out() {}, err() {} };
  for (const argv of [[], ['--url', 'http://mcp.example'], ['--url', 'http://127.0.0.1:9', '--stand-in'], ['--stand-in', '--max-behind', '-1'], ['--stand-in', '--max-behind', ''], ['--nope']]) assert.equal(await main(argv, quiet), 64, argv.join(' '));
  assert.equal(await main(['--stand-in'], quiet), 0);
});

test('S9 the server goes away half way: the pass ends with its report', async () => {
  for (const from of ['tools/list', 'get_play_info', 'submit_signed_village']) {
    let gone = false;
    const r = await pass({}, { fetch: async (url, init) => { gone ||= init.body.includes(`"${from}"`); if (gone) throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }); return real(url, init); } });
    assert.equal(r.ok, false, from);
    assert.ok(r.rows.some(x => x.result === 'FAIL' && /ECONNREFUSED/.test(x.detail ?? '')), from);
  }
});

test('S10 a used-up day, a pause or a key wanted is a warning; another world than expected gets no order', async () => {
  const s = await standIn();
  try {
    const runs = [];
    for (let i = 0; i < 3; i++) runs.push(await smoke({ url: s.url, visit: s.visit, now: s.now, wait: async ms => { s.server.clock.t += ms; } }));
    assert.deepEqual(runs.map(r => [r.ok, row(r, 'C5').result]), [[true, 'PASS'], [true, 'PASS'], [true, 'WARN']], 'two entries a day from one address');
    assert.match(row(runs[2], 'C5').detail, /PlayDailyCap/);
  } finally { await s.close(); }
  const refuse = code => ({ submit_signed_entry: b => { if (b.result) b.result = { isError: true, structuredContent: { ok: false, error: { code, message: 'x', sent: false } } }; } });
  for (const code of ['WritesPaused', 'KeyRequired', 'TooManySessions']) assert.deepEqual([failed(await pass({}, { fetch: spy(refuse(code)).fetch })), code], [[], code]);
  assert.deepEqual(failed(await pass({}, { fetch: spy(refuse('InternalError')).fetch })), ['C5']);
  // a rehearsing server goes on when its day is used up: 0 before and 0 after; one that does not count at all is a fault
  const left = n => pass({}, { fetch: spy({ get_play_info: b => { b.result.structuredContent.server.today.writesLeft = n; } }).fetch });
  assert.deepEqual([failed(await left(0)), failed(await left(5))], [[], ['C8']]);
  const w = spy(), other = await pass({}, { expect: { world: '999' }, fetch: w.fetch });
  assert.deepEqual([failed(other), other.play.tested, w.tools.some(t => t.startsWith('submit_'))], [['W-world'], false, false]);
  const noId = await pass({}, { fetch: spy({ get_world_status: b => { delete b.result.structuredContent.world.programId; }, get_play_info: b => { delete b.result.structuredContent.world.program; } }).fetch });
  assert.deepEqual([failed(noId), noId.play.tested], [['B3', 'C2'], false]);
});

test('S11 the last line never says "nothing was sent" after an order that may have left', async () => {
  assert.match(playLine(await pass()), /nothing was sent/);
  const lied = await pass({ mode: 'on' }, { fetch: spy({ get_play_info: b => { b.result.structuredContent.server.mode = 'dry-run'; } }).fetch });
  assert.match(playLine(lied), /MAY HAVE LEFT/);
  assert.match(playLine(await pass({ mode: 'off' })), /not tested/);
});

test('S12 a data server that stopped reading the chain is a failure, and its age counts as turns', async () => {
  const later = async (secs, { back = 0, ...more } = {}) => { const s = await standIn(); s.server.clock.t += secs * 1000; try { return await smoke({ url: s.url, visit: s.visit, wait: nap, now: () => s.server.clock.t - back * 1000, ...more }); } finally { await s.close(); } };
  for (const more of [{}, { maxBehind: 3 }, { maxBehind: 500 }]) {
    const r = await later(3 * 3_600, more);
    assert.ok(failed(r).includes('T2'), JSON.stringify(more));
    assert.match(row(r, 'T2').detail, /180 minutes/);
    assert.equal(failed(r).includes('T1'), more.maxBehind === 3, 'one turn behind, and 18 more since the clock was read');
  }
  // (for half an hour the server itself still says "up to date": this pass looks at the clock it was given)
  const some = await later(25 * 60, { maxBehind: 2 });
  assert.match(some.asOf.says, /^Up to date/);
  assert.deepEqual(failed(some), ['T1']);
  // (and where the number allows it, a reading that is a turn old or more is still no OK)
  const near = await later(25 * 60, { maxBehind: 3 });
  assert.deepEqual([near.ok, row(near, 'T1').result, row(near, 'T2').result], [true, 'PASS', 'WARN']);
  assert.match(row(near, 'T2').detail, /25 minutes old$/);
  assert.equal(row(await later(9 * 60, { maxBehind: 3 }), 'T2').result, 'PASS');
  assert.equal(row(await later(25 * 60), 'T1').result, 'WARN');
  // (this machine's clock stands three hours back: the server's own number still says it)
  const slow = await later(3 * 3_600, { back: 3 * 3_600 });
  assert.deepEqual(failed(slow), ['T2']);
  // (a local test world's clock may be set apart from this machine's on purpose: it has no age)
  const local = spy({ get_world_status: b => { const o = b.result.structuredContent; o.world.cluster = 'localnet'; } });
  const own = await later(25 * 60, { maxBehind: 2, fetch: local.fetch });
  assert.deepEqual([own.ok, row(own, 'T2').result], [true, 'SKIP'], 'not measured, and said so');
  // (no clock in the answer: how old it is, is not known, and that is no PASS)
  const none = await pass({}, { fetch: spy({ get_world_status: b => { delete b.result.structuredContent.clock; } }).fetch });
  assert.deepEqual([failed(none), row(none, 'T2').result], [['B3'], 'WARN']);
});

test('S13 what should be there and is not is a failure, never an OK', async () => {
  const notThere = b => { b.result = { isError: true, structuredContent: { ok: false, error: { code: 'NotFound', message: 'not published', retryable: true } } }; };
  const written = { get_standings: 'B4', get_nations: 'B5', get_sieges: 'B6', get_chronicle: 'B13' };
  for (const [name, id] of Object.entries(written)) assert.deepEqual(failed(await pass({}, { fetch: spy({ [name]: notThere }).fetch })), [id], name);
  // (a world in its first two hours may have none of them yet)
  const all = Object.fromEntries(Object.keys(written).map(n => [n, notThere]));
  assert.deepEqual(failed(await pass({ turn: 2 }, { fetch: spy(all).fetch })), []);
  // (no village there, no keep on record, no goals posted, no final results: an answer, not a fault)
  for (const name of ['get_keep_history', 'get_world_goals']) assert.deepEqual(failed(await pass({}, { fetch: spy({ [name]: notThere }).fetch })), [], name);
  assert.deepEqual(failed(await pass({}, { fetch: spy({ get_war_report: b => { b.result.structuredContent.unavailable = ['sieges']; } }).fetch })), ['B12']);

  // an answer that holds nothing but its age, for every read that has one here
  const read = READS.filter(n => !['get_season_final', 'get_public_holding'].includes(n));
  for (const name of read) {
    const empty = spy({ [name]: b => { const o = b.result?.structuredContent; if (o) b.result.structuredContent = o.asOf ? { asOf: o.asOf } : {}; } });
    const r = await pass({}, { fetch: empty.fetch });
    assert.equal(row(r, `B${READS.indexOf(name) + 1}`).result, 'FAIL', name);
  }
  // (goals too long for one answer: the server says `cut` in their place, and that is an answer)
  for (const [goals, want] of [[{ cut: true }, []], [{ cut: false }, ['B15']]]) assert.deepEqual(failed(await pass({}, { fetch: spy({ get_world_goals: b => { b.result.structuredContent.goals = goals; } }).fetch })), want, JSON.stringify(goals));
  // lists that must not be empty
  const none = { get_standings: o => { o.standings.factions = []; }, get_nations: o => { o.nations.stances = []; }, get_map_ring: o => { o.provinces = []; }, get_events: o => { o.events = []; } };
  for (const [name, change] of Object.entries(none)) assert.deepEqual(failed(await pass({}, { fetch: spy({ [name]: b => change(b.result.structuredContent) }).fetch })), [`B${READS.indexOf(name) + 1}`], name);

  // an AI reads the text of an answer, not its data: an empty text, or one of another answer, is a fault
  for (const text of ['', '{"asOf":{}}']) {
    const r = await pass({}, { fetch: spy({ get_nations: b => { b.result.content = [{ type: 'text', text }]; return b; } }).fetch });
    assert.deepEqual(failed(r), ['B5']);
    assert.match(row(r, 'B5').detail, /text/);
  }

  // (six rows with nothing in them, or no turn on them: the server passes the file on as it is)
  for (const change of [o => { o.standings.factions = Array(6).fill({}); }, o => { delete o.standings.bell; }]) assert.deepEqual(failed(await pass({}, { fetch: spy({ get_standings: b => change(b.result.structuredContent) }).fetch })), ['B4'], String(change));

  // standings that stopped being counted while the world went on
  const old = await pass({}, { fetch: spy({ get_standings: b => { const o = b.result.structuredContent; o.standings.bell = 5; o.asOf = { turn: 5, clockTurn: 31, turnsBehind: 26, says: 'Behind' }; } }).fetch });
  assert.deepEqual(failed(old), ['B4']);
  assert.match(row(old, 'B4').detail, /25 turns older than the world/);
});

test('S14 it runs whatever path leads to it, and only then', async () => {
  const { startedAs } = await import('../e2e/world4-smoke.mjs');
  const file = fileURLToPath(new URL('../e2e/world4-smoke.mjs', import.meta.url)), dir = mkdtempSync(path.join(tmpdir(), 'w4-smoke-'));
  try {
    symlinkSync(path.dirname(path.dirname(file)), path.join(dir, 'current'));
    symlinkSync(file, path.join(dir, 'smoke.mjs'));
    for (const p of [file, path.relative(process.cwd(), file), path.join(dir, 'smoke.mjs'), path.join(dir, 'current', 'e2e', 'world4-smoke.mjs')]) assert.equal(startedAs(p), true, p);
    for (const p of [undefined, '', dir, path.join(dir, 'no-such.mjs'), fileURLToPath(import.meta.url)]) assert.equal(startedAs(p), false, String(p));
  } finally { rmSync(dir, { recursive: true }); }
  // (a test that starts it as a child process would need a key review of its own; the verifier runs it through a link)
  assert.match(readFileSync(file, 'utf8'), /\nif \(startedAs\(process\.argv\[1\]\)\) process\.exitCode = await main\(process\.argv\.slice\(2\)\);\n$/);
});

test('S15 a play tool that is missing: nothing is submitted, and the last line does not cry wolf', async () => {
  const hidden = spy({ 'tools/list': b => { b.result.tools = b.result.tools.filter(t => t.name !== 'submit_signed_village'); } });
  const r = await pass({}, { fetch: hidden.fetch });
  assert.deepEqual([failed(r), hidden.tools.some(t => t.startsWith('submit_')), r.play.tested], [['A6'], false, false]);
  assert.match(row(r, 'A6').detail, /submit_signed_village/);
  // listed, but refused before any tool runs: an error of the protocol, not an answer of a tool
  const gone = b => { delete b.result; b.error = { code: -32602, message: 'unknown tool' }; };
  const unknown = await pass({}, { fetch: spy({ submit_signed_village: gone }).fetch });
  assert.deepEqual([failed(unknown), unknown.play.sentNothing], [['C6'], true]);
  assert.match(playLine(unknown), /nothing was sent/);
  // (a server that broke, or did not answer: the order may have left)
  const broke = await pass({}, { fetch: spy({ submit_signed_village: b => { delete b.result; b.error = { code: -32603, message: 'internal error' }; } }).fetch });
  assert.match(playLine(broke), /MAY HAVE LEFT/);
});

test('S16 two clocks that differ are said as that, and not as a data server that stopped', async () => {
  // (a stand-in's answers carry this machine's time: its own is put in its place)
  const at = async (secs, { date = s => new Date(s.now()).toUTCString(), ...more } = {}) => {
    const s = await standIn();
    const f = async (url, init) => { const r = await real(url, init), h = new Headers(r.headers), d = date(s); if (d) h.set('date', d); else h.delete('date'); return new Response(await r.text(), { status: r.status, headers: h }); };
    try { return await smoke({ url: s.url, visit: s.visit, wait: nap, readsOnly: true, fetch: f, stamped: true, now: () => s.now() + secs * 1000, ...more }); } finally { await s.close(); }
  };
  const of = r => ['T0', 'T1', 'T2'].map(id => row(r, id).result);
  for (const secs of [0, 90, -90]) assert.deepEqual(of(await at(secs, { maxBehind: 3 })), ['PASS', 'PASS', 'PASS'], `${secs} s apart`);
  for (const [secs, how] of [[3_600, /60 minutes ahead of the time on the server's answers/], [-3_600, /60 minutes behind the time/]]) {
    const r = await at(secs);
    assert.deepEqual([r.ok, of(r)], [true, ['WARN', 'PASS', 'PASS']]);
    assert.match(row(r, 'T0').detail, how);
    assert.deepEqual(failed(await at(secs, { maxBehind: 3 })), ['T0']);
  }
  assert.deepEqual(of(await at(0, { date: () => null })), ['WARN', 'PASS', 'PASS']);
  assert.equal(row(await pass(), 'T0'), undefined, 'a stand-in with a clock of its own: nothing to compare');
});

test('S17 the last line says OK only when nothing failed and nothing was warned of', async () => {
  const r = await pass(), behind = await pass({ turn: 90 }), bad = await pass({ turn: 90 }, { maxBehind: 3 });
  assert.match(lastLine(r, { local: true }), /^OK: \d+ pass, 0 fail, 0 warn, 0 skipped\. Stand-in, not a world\. Play: dry run only, nothing was sent\.$/);
  assert.match(lastLine(behind), /^NO FAILURE, BUT READ THE WARNINGS: \d+ pass, 0 fail, 1 warn, 0 skipped\. World \d+ on devnet\. Play: dry run only/);
  assert.match(lastLine(bad), /^FAILED: \d+ pass, 1 fail, /);
});

test('S18 marches: rehearsed too where this server forwards them and the world pays them; a warning where it does not pay; nothing where none are listed', async () => {
  const w = spy(), r = await pass({ marches: 60 }, { fetch: w.fetch });
  assert.deepEqual([failed(r), row(r, 'C7b').result, r.play.operatorPays.marches, r.posts, w.tools.filter(t => t === 'submit_signed_march').length], [[], 'PASS', true, [], 1]);
  assert.match(playLine(r), /nothing was sent/);
  const unpaid = await pass({ marches: 60, paid: false });
  assert.deepEqual([failed(unpaid), row(unpaid, 'C7b').result, row(unpaid, 'C8').result, unpaid.posts], [[], 'WARN', 'PASS', []]);
  assert.match(row(unpaid, 'C7b').detail, /SponsorMarchOff/);
  const without = spy(), plain = await pass({}, { fetch: without.fetch });
  assert.deepEqual([plain.ok, row(plain, 'C7b'), without.tools.includes('submit_signed_march')], [true, undefined, false]);
});

test('S19 the world\'s own address, as the server names it: one that only sends its visitors on is a failure, one that does not answer from here a warning', async () => {
  const sends = where => async () => new Response(null, { status: 307, headers: { location: where } }), says = record => async () => new Response(JSON.stringify(record));
  const asked = [], good = await standIn(), visit = async (url, init) => { asked.push([url, init.redirect]); return good.visit(); };
  try { assert.equal(row(await pass({}, { visit }), 'C1b').result, 'PASS'); } finally { await good.close(); }
  assert.deepEqual(asked, [['https://world4.example/h/season', 'manual']]);
  const on = await pass({}, { visit: sends('https://world5.example/h/season') });
  assert.deepEqual([failed(on), on.play.tested, on.posts], [['C1b'], true, []]); assert.match(row(on, 'C1b').detail, /^https:\/\/world4\.example only sends its visitors on, to https:\/\/world5\.example: a bridge follows no redirect/);
  const nobody = async () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } }); }, page = async () => new Response('<html>', { status: 502 });
  for (const [who, detail] of [[nobody, /no answer: ENOTFOUND$/], [page, /HTTP 502, no record of a world$/], [sends('/login'), /HTTP 307, no record/]]) {
    const r = await pass({}, { visit: who }), strict = await pass({}, { visit: who, maxBehind: 3 });
    assert.deepEqual([row(r, 'C1b').result, r.ok, failed(strict)], ['WARN', true, ['C1b']]); assert.match(row(r, 'C1b').detail, detail);
  }
  assert.deepEqual(failed(await pass({}, { visit: says({ programId: 'another' }) })), ['C1b']);
  const none = await pass({}, { fetch: spy({ get_play_info: b => { delete b.result.structuredContent.worldUrl; } }).fetch });
  assert.deepEqual([row(none, 'C1b').result, /--herald/.test(row(none, 'C1b').detail)], ['WARN', true]);
  // (and the server itself at such an address)
  const gone = await smoke({ url: 'https://old.example/public/mcp', wait: nap, fetch: sends('https://mcp.example/public/mcp') });
  assert.deepEqual(failed(gone), ['A1']); assert.match(row(gone, 'A1').detail, /^it only sends its visitors on, to https:\/\/mcp\.example/);
});
