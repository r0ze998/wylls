// production/ask-secrets.mjs: a person types addresses that nobody else may see. What stands on the screen, what is in the file, what is
// asked again, and that nothing at all is left behind when the person stops. Made-up addresses, a made-up terminal, a channel that
// is a function: no socket, no port, no key. (In a real terminal, by the guide's own command: mac-scripts.test.mjs.)
import './fixtures/no-network.mjs';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readEnvFile } from '../alert.mjs';
import { addressProblem, main, parseArgs, withValues } from '../production/ask-secrets.mjs';
import { DEVNET_GENESIS, PUBLIC_RPC, addressIn, rpcProblem, said, saying, waysOf, wordsFor } from '../production/mac/own-rpc.mjs';

const HOME = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ask-'))); after(() => fs.rmSync(HOME, { recursive: true, force: true }));
const FILE = path.join(HOME, '.wylls-watch/world-4/alert.env'), TEMPLATE = fs.readFileSync(new URL('../production/env/alert.env.example', import.meta.url), 'utf8');
const HOOK = 'https://discord.com/api/webhooks/123456789/SECRET-a_b', SLACK = 'https://hooks.slack.com/services/T0SECRET/B0SECRET/xSECRETx', TOPIC = 'https://ntfy.sh/SECRET-long-name', BEAT = 'https://hc-ping.example/SECRET-uuid';
const DONE = Symbol('nothing more is typed');

/**
 * Run it with a person at a made-up terminal who gives these answers, one at each question. An answer is what the keys send ('\r' = Enter; it is added when
 * the text has no control character), or a function that does something else. → {code, screen, errors, sent, raw}
 */
async function ask(answers, { args = ['alert', '--world', '4'], replies = {}, tty = true, uid = 501, onFetch = null } = {}) {
  const input = Object.assign(new EventEmitter(), { isTTY: tty, raw: [], setRawMode(on) { this.raw.push(on); }, setEncoding() {}, resume() {}, pause() {} }), list = [...answers];
  const r = { screen: '', errors: '', sent: [], raw: input.raw, input };
  const output = { isTTY: tty, write: (t) => { r.screen += t; if (t.endsWith('  > ')) setImmediate(() => { const a = list.length ? list.shift() : DONE; if (a === DONE) throw new Error(`it asks once more: ${t}`); if (typeof a === 'function') a(input); else input.emit('data', /[\x00-\x1f\x7f]/.test(a) ? a : `${a}\r`); }); } };
  const fetch = async (url, init) => { r.sent.push({ url, method: init.method ?? 'GET', redirect: init.redirect ?? 'follow', headers: init.headers ?? {}, body: init.body ?? null }); onFetch?.(input); let a = replies[new URL(url).hostname] ?? 200; if (typeof a === 'function') a = a(url, init); if (a instanceof Error) throw a; return { status: a.status ?? a, text: async () => a.body ?? '' }; };
  r.code = await main(args, { input, output, error: (t) => { r.errors += `${t}\n`; }, home: HOME, uid, fetch, restMs: 5 });
  assert.deepEqual(list, [], 'every answer was asked for'); assert.doesNotMatch(r.screen + r.errors, /SECRET/, 'nothing of what was typed is shown');
  return r;
}
const fresh = (text = null, mode = 0o600) => { fs.rmSync(path.join(HOME, '.wylls-watch'), { recursive: true, force: true }); if (text !== null) { fs.mkdirSync(path.dirname(FILE), { recursive: true, mode: 0o700 }); fs.writeFileSync(FILE, text, { mode }); } };
const left = () => { try { return fs.readdirSync(path.dirname(FILE)); } catch { return []; } };

test('the first time: three questions, a test message and a ping, then the file: for its owner alone, the comments of the template stay', async () => {
  fresh();
  const r = await ask(['1', HOOK, BEAT]);
  assert.equal(r.code, 0, r.errors);
  assert.deepEqual(r.sent.map((s) => `${s.method} ${s.url}`), [`POST ${HOOK}`, `GET ${BEAT}`]); assert.match(JSON.parse(r.sent[0].body).content, /これは試しの知らせです/); assert.equal(r.sent[0].headers.authorization, undefined);
  assert.deepEqual(readEnvFile(FILE), { WYLLS_ALERT_FORMAT: 'discord', WYLLS_ALERT_URL: HOOK, WYLLS_ALERT_TOKEN: '', WYLLS_ALERT_LANG: 'ja', WYLLS_HEARTBEAT_URL: BEAT });
  assert.deepEqual(fs.readFileSync(FILE, 'utf8').split('\n').filter((l) => l.startsWith('#')), TEMPLATE.split('\n').filter((l) => l.startsWith('#')));
  assert.deepEqual([fs.statSync(FILE).mode & 0o777, fs.statSync(path.dirname(FILE)).mode & 0o777, left()], [0o600, 0o700, ['alert.env']]);
  // what a person sees: how long it was and whose, and where it stands now
  assert.match(r.screen, /1\/3[^]*Discord[^]*2\/3[^]*受け取りました（53文字、discord\.com）[^]*3\/3 このMacが止まった[^]*（\d+文字、hc-ping\.example）[^]*Discordは受け取りました[^]*合図が届きました[^]*書きました: ~\/\.wylls-watch\/world-4\/alert\.env/);
  assert.deepEqual(r.raw, [true, false], 'the terminal shows no key while it asks, and all of them afterwards');
});

test('again: Enter keeps what is there, and one value can be changed alone; what else stands in the file stays', async () => {
  fresh(`# mine\nWYLLS_ALERT_LANG=en\nWYLLS_ALERT_FORMAT=slack\nWYLLS_ALERT_URL=${SLACK}\n`, 0o400);
  const r = await ask(['', '', 'none'], { args: ['alert', '--world', '4', '--en'] });
  assert.equal(r.code, 0, r.errors); assert.match(r.screen, /now: Slack\. Enter alone keeps it[^]*there is a value already[^]*the old value stays/); assert.deepEqual(r.sent.map((s) => s.url), [SLACK]);
  assert.equal(fs.readFileSync(FILE, 'utf8'), `# mine\nWYLLS_ALERT_LANG=en\nWYLLS_ALERT_FORMAT=slack\nWYLLS_ALERT_URL=${SLACK}\nWYLLS_ALERT_TOKEN=\nWYLLS_HEARTBEAT_URL=none\n`);
  assert.equal(fs.statSync(FILE).mode & 0o777, 0o400, 'a stricter mode stays');
  // everything kept
  assert.equal((await ask(['', '', ''])).code, 0); assert.equal(readEnvFile(FILE).WYLLS_ALERT_URL, SLACK);
  // a file that others could read is closed on this occasion
  fresh(TEMPLATE, 0o644); assert.equal((await ask(['1', HOOK, 'NONE'])).code, 0); assert.equal(fs.statSync(FILE).mode & 0o777, 0o600); assert.equal(readEnvFile(FILE).WYLLS_HEARTBEAT_URL, 'none');
});

test('another service: neither the old address nor the old token goes there', async () => {
  fresh(`WYLLS_ALERT_FORMAT=ntfy\nWYLLS_ALERT_URL=${TOPIC}\nWYLLS_ALERT_TOKEN=tk_SECRET\nWYLLS_HEARTBEAT_URL=${BEAT}\n`);
  // (Enter at the address: there is none for this service yet, so it asks again)
  const r = await ask(['1', '', HOOK, '']); assert.equal(r.code, 0); assert.match(r.screen, /何も入っていません/);
  assert.deepEqual(r.sent.map((s) => [s.url, s.headers.authorization]), [[HOOK, undefined], [BEAT, undefined]]); assert.equal(readEnvFile(FILE).WYLLS_ALERT_TOKEN, '');
  // a protected topic: four questions, the token goes along; "none" takes it away
  const n = await ask(['3', TOPIC, 'tk_SECRET', '']); assert.match(n.screen, /3\/4[^]*4\/4/); assert.equal(n.sent[0].headers.authorization, 'Bearer tk_SECRET'); assert.equal(readEnvFile(FILE).WYLLS_ALERT_TOKEN, 'tk_SECRET');
  assert.equal((await ask(['', '', '', ''])).sent[0].headers.authorization, 'Bearer tk_SECRET', 'kept'); assert.equal((await ask(['', '', 'none', ''])).sent[0].headers.authorization, undefined); assert.equal(readEnvFile(FILE).WYLLS_ALERT_TOKEN, '');
});

test('a wrong paste is refused with its reason, and asked for again', async () => {
  const why = (service, ...list) => list.map((v) => addressProblem(service, v, HOOK));
  assert.deepEqual(why('discord', HOOK, 'https://ptb.discord.com/api/v10/webhooks/1/a', 'https://discord.com/channels/1/2', 'https://discord.gg/abc', 'https://discord.com/api/webhooks/123', SLACK, 'https://discord.com.evil.example/api/webhooks/1/a'), [null, null, 'discord', 'discord', 'discord', 'discord', 'discord']);
  assert.deepEqual(why('slack', SLACK, 'https://hooks.slack.com/workflows/a/b/c', 'https://wylls.slack.com/archives/C1', HOOK), [null, 'slack', 'slack', 'slack']);
  assert.deepEqual(why('ntfy', TOPIC, 'https://ntfy.example/x', 'https://ntfy.sh/', 'https://ntfy.sh/a/b', HOOK), [null, null, 'ntfy', 'ntfy', 'ntfy']);
  assert.deepEqual(why('json', 'https://relay.example/x', 'http://127.0.0.1:9/x', 'http://relay.example/x', 'relay.example', ''), [null, null, 'https', 'url', 'empty']);
  // (a webhook of Discord answers a GET with 200: as a heartbeat it would look well for ever)
  assert.deepEqual(why('beat', BEAT, HOOK, SLACK, 'https://discordapp.com/x', 'https://ｈｃ.example/', 'https://a.example/a b', "https://a.example/'x'", 'https://a.example/\\x'), [null, 'channel', 'channel', 'channel', 'letters', 'letters', 'letters', 'letters']);
  assert.equal(addressProblem('beat', TOPIC, TOPIC), 'channel');
  fresh();
  const r = await ask(['5', 'Discord', '1', 'https://discord.com/channels/1/SECRET', `${HOOK} SECRET`, HOOK, HOOK, 'none']);
  assert.equal(r.code, 0); assert.match(r.screen, /番号で答えてください[^]*番号で答えてください[^]*ウェブフックURLではありません[^]*使えない文字[^]*それは知らせる先のアドレスです/); assert.equal(r.sent.length, 1);
});

test('what keys and terminals send besides: a paste of several lines, its marks, a correction, an arrow key', async () => {
  fresh();
  // the paste ends with two more lines: they answer no question. (In one piece, and in pieces.)
  const late = (input) => { input.emit('data', `${HOOK}\n`); input.emit('data', 'SECRET second line\n'); setTimeout(() => input.emit('data', 'SECRET third\n'), 1); };
  const r = await ask(['2\x7f1\r', `\x1b[200~${HOOK}\x1b[201~\r\nSECRET second line\r\n`, `wrong\x15\x1b[D${BEAT.slice(0, 9)}x\b${BEAT.slice(9)}\r`]);
  assert.equal(r.code, 0, r.errors); assert.deepEqual([readEnvFile(FILE).WYLLS_ALERT_URL, readEnvFile(FILE).WYLLS_HEARTBEAT_URL], [HOOK, BEAT]);
  fresh(); assert.equal((await ask(['1', late, 'none'])).code, 0); assert.equal(readEnvFile(FILE).WYLLS_ALERT_URL, HOOK);
});

test('stopped at any question, or while the test message is on its way: nothing is written, nothing is left, the terminal is as before', async () => {
  const old = `WYLLS_ALERT_FORMAT=slack\nWYLLS_ALERT_URL=${SLACK}\n`;
  for (const before of [null, old]) for (const answers of [['\x03'], ['1', '\x03'], ['1', HOOK, '\x03'], ['1', HOOK, 'none\x04'], ['1', (input) => input.emit('end')]]) {
    fresh(before); const r = await ask(answers);
    assert.deepEqual([r.code, r.sent, r.raw, r.input.listenerCount('data')], [130, [], [true, false], 0]); assert.match(r.screen, /やめました。何も書いていません。\n$/);
    assert.deepEqual([left(), before && fs.readFileSync(FILE, 'utf8')], [before ? ['alert.env'] : [], before]);
  }
  fresh(old); const mid = await ask(['1', HOOK, BEAT], { onFetch: (input) => input.emit('data', '\x03') }); assert.equal(mid.code, 130); assert.equal(fs.readFileSync(FILE, 'utf8'), old);
});

test('the test message is not taken: once more (Enter keeps what was right), write it all the same, or stop', async () => {
  const replies = { 'discord.com': 404 };
  fresh(); const stop = await ask(['1', HOOK, BEAT, '3'], { replies }); assert.equal(stop.code, 130); assert.match(stop.screen, /Discordは受け取りませんでした（HTTP 404）/); assert.deepEqual(left(), []);
  const keep = await ask(['1', HOOK, BEAT, 'x', '2'], { replies }); assert.equal(keep.code, 1); assert.equal(readEnvFile(FILE).WYLLS_ALERT_URL, HOOK);
  fresh(); const again = await ask(['1', HOOK, BEAT, '1', '2', SLACK, ''], { replies }); assert.equal(again.code, 0); assert.deepEqual([readEnvFile(FILE).WYLLS_ALERT_URL, readEnvFile(FILE).WYLLS_HEARTBEAT_URL], [SLACK, BEAT]);
  // the outside service alone refuses; no network at all. (An error's own text may hold the address: it is not shown)
  fresh(); const beat = await ask(['1', HOOK, BEAT, '1', '', '', 'none'], { replies: { 'hc-ping.example': 410 } }); assert.match(beat.screen, /Discordは受け取りました[^]*外のサービスは受け取りませんでした（HTTP 410）/); assert.equal(beat.code, 0);
  fresh(); const lost = await ask(['1', HOOK, 'none', '3'], { replies: { 'discord.com': new TypeError(`fetch failed for ${HOOK}`) } }); assert.match(lost.screen, /Discordにつながりませんでした/);
});

test('who may start it, and how: a terminal, no sudo for a file of one\'s own, no value on the command line', async () => {
  fresh();
  assert.deepEqual([(await ask([], { tty: false })).code, (await ask([], { uid: 0 })).code, left()], [2, 2, []]);
  for (const [args, why] of [[[], /say what to ask for/], [['alert'], /one of the two/], [['alert', '--world', '4', '--file', '/x'], /one of the two/], [['alert', '--world', '../4'], /the number of a world/], [['alert', '--world'], /needs a value/], [['alert', '--file', '/x', HOOK], /never stand on the command line/], [['mail', '--world', '4'], /unknown argument/], [['rpc', '--file', '/x'], /rpc takes --world N/], [['rpc', '--world', '4', '--file', '/x'], /rpc takes --world N/], [['rpc'], /rpc takes --world N/], [['rpc', 'alert', '--world', '4'], /unknown argument/], [['alert', '--world', '4', '--run', '/x'], /alert takes/]]) { assert.throws(() => parseArgs(args), why); const r = await ask([], { args }); assert.equal(r.code, 2); }
  // on a server, as root, into the file that systemd reads
  const cred = path.join(HOME, 'alert.env'); fs.writeFileSync(cred, TEMPLATE, { mode: 0o400 });
  const r = await ask(['1', HOOK, 'none'], { args: ['alert', '--file', cred], uid: 0 }); assert.equal(r.code, 0, r.errors); assert.match(r.screen, /このマシンが止まった/); assert.deepEqual([fs.statSync(cred).mode & 0o777, readEnvFile(cred).WYLLS_ALERT_URL], [0o400, HOOK]);
  // a folder where it cannot write: said, with no value in it
  const shut = path.join(HOME, 'shut'); fs.mkdirSync(shut, { mode: 0o500 }); if (process.getuid() !== 0) { const no = await ask(['1', HOOK, 'none'], { args: ['alert', '--file', path.join(shut, 'a.env')] }); assert.equal(no.code, 2); assert.match(no.errors, /EACCES/); assert.deepEqual(no.raw, [true, false]); }
});

// ---- rpc: which RPC the keeper and the herald on a Mac ask (production/mac/own-rpc.mjs) ----
const RUN = path.join(HOME, 'wylls-devnet-run/world4'), NEXT = path.join(RUN, 'rpc/next.json'), RPC = ['rpc', '--world', '4'], HELIUS = 'https://devnet.helius-rpc.com/?api-key=SECRET-1a2b', NODE = 'https://some-name.solana-devnet.quiknode.example/SECRETtoken/';
const TOML = `# keeper A; rpc = ["https://old.example"] was the first one\nprogram = "P4"\nseason = 4\nfeed = "rpc"\nrpc = ["${PUBLIC_RPC}"]   # the public one\nroles = ["genesis", "settle"]\nrpc_min_gap_ms = 400\nsend_spare_lamports = 1000\n`;
const LOOP = `#!/bin/zsh\n# Herald supervisor. (--rpc https://old.example --rpc-min-gap-ms 1: only a remark)\nset -u\nR=$HOME/w4\nwhile true; do\n  $R/bin/frontier-herald --data $R/herald-4 --season 4     --rpc ${PUBLIC_RPC} --source rpc --cluster devnet --rpc-min-gap-ms 250 --poll-ms 2000     --public-host $HOST >> $LOG 2>&1\n  sleep 5\ndone\n`;
const world = (toml = TOML, loop = LOOP) => { fs.rmSync(RUN, { recursive: true, force: true }); fs.mkdirSync(path.join(RUN, 'keeper-a'), { recursive: true }); fs.writeFileSync(path.join(RUN, 'keeper-a/keeper.toml'), toml, { mode: 0o600 }); fs.writeFileSync(path.join(RUN, 'run-herald-w4.sh'), loop, { mode: 0o700 }); };
/** Everything in the run directory: {file: its text}. */
const inRun = () => Object.fromEntries(fs.readdirSync(RUN, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.join(e.parentPath ?? e.path, e.name)).map((f) => [path.relative(RUN, f), fs.readFileSync(f, 'utf8')]));
const chain = (result) => ({ status: 200, body: JSON.stringify({ jsonrpc: '2.0', id: 1, result }) }), DEVNET = chain(DEVNET_GENESIS), MAINNET = chain('5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d');
const next = () => JSON.parse(fs.readFileSync(NEXT, 'utf8'));

test('rpc, the first time: the key leaves the address, the RPC is asked once which chain it serves, and nothing that runs is changed; then the three lines and the way back', async () => {
  world(); const r = await ask([HELIUS, '1', '50'], { args: RPC, replies: { 'devnet.helius-rpc.com': DEVNET } });
  assert.equal(r.code, 0, r.errors); assert.deepEqual(r.sent, [{ url: 'https://devnet.helius-rpc.com/', method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/json', 'X-Api-Key': 'SECRET-1a2b' }, body: '{"jsonrpc":"2.0","id":1,"method":"getGenesisHash"}' }]);
  assert.deepEqual(next(), { url: 'https://devnet.helius-rpc.com/', header: 'X-Api-Key: SECRET-1a2b', gap: 20, heraldGap: 100 });
  const { 'rpc/next.json': _, ...rest } = inRun(); assert.deepEqual(rest, { 'keeper-a/keeper.toml': TOML, 'run-herald-w4.sh': LOOP }); assert.deepEqual([fs.statSync(NEXT).mode & 0o777, fs.statSync(path.dirname(NEXT)).mode & 0o777], [0o600, 0o700]);
  const tool = fileURLToPath(new URL('../production/mac/mac-rpc.mjs', import.meta.url)), near = path.relative(process.cwd(), tool), line = (verb) => `\nnode ${near.startsWith('..') ? tool : near} ${verb} --world 4\n`, at = ['stop', 'switch', 'start', 'back'].map((v) => r.screen.indexOf(line(v)));
  assert.ok(at.every((n, i) => n > (at[i - 1] ?? 0)), `${at}: all four, in this order\n${r.screen}`);
  assert.match(r.screen, /受け取りました（\d+文字、helius-rpc\.com）[^]*helius-rpc\.com が、devnet だと答えました[^]*動いている物は、まだ何も変わっていません[^]*追いついたら、もう一度/); assert.doesNotMatch(r.screen, /（ps）/, 'the key stands in no address'); assert.deepEqual(r.raw, [true, false]);
});

test('rpc: a key that has to stay in the address is tried a second time as it was pasted, and it is said who can see it; the pace follows the answers', async () => {
  // (this RPC refuses the header)
  const old = (url, init) => (init.headers['X-Api-Key'] ? 401 : DEVNET); world();
  const r = await ask([HELIUS, '1', '10'], { args: [...RPC, '--en'], replies: { 'devnet.helius-rpc.com': old } });
  assert.equal(r.code, 0, r.errors); assert.deepEqual(r.sent.map((s) => [s.url, Object.keys(s.headers)]), [['https://devnet.helius-rpc.com/', ['content-type', 'X-Api-Key']], [HELIUS, ['content-type']]]); assert.deepEqual(next(), { url: HELIUS, header: null, gap: 100, heraldGap: 100 });
  assert.match(r.screen, /the list of running programs \(ps\) shows it[^]*mac-rpc\.mjs stop --world 4 --en\n[^]*When the world has caught up, start this once more/);
  // (a second setting in the address is no key)
  world(); assert.doesNotMatch((await ask([`${HELIUS}&a=b`, '2'], { args: RPC, replies: { 'devnet.helius-rpc.com': DEVNET } })).screen, /（ps）/); assert.deepEqual([next().url, next().header], ['https://devnet.helius-rpc.com/?a=b', 'X-Api-Key: SECRET-1a2b']);
  // another provider; it has caught up: no question about the contract, no word about the month
  world(); const q = await ask([NODE, '2'], { args: RPC, replies: { 'some-name.solana-devnet.quiknode.example': DEVNET } });
  assert.equal(q.code, 0, q.errors); assert.deepEqual(next(), { url: NODE, header: null, gap: 600, heraldGap: 100 }); assert.match(q.screen, /（ps）/); assert.doesNotMatch(q.screen, /1秒に何回|追いついたら、もう一度/);
  // a contract of few calls: the herald asks no faster than the keeper
  world(); assert.equal((await ask([NODE, '1', '0', '501', 'x', '3'], { args: RPC, replies: { 'some-name.solana-devnet.quiknode.example': DEVNET } })).code, 0); assert.deepEqual([next().gap, next().heraldGap], [334, 334]);
});

test('rpc: a wrong paste is refused with its reason, before anything is asked of anybody', async () => {
  for (const [v, why] of [[HELIUS, null], [NODE, null], ['https://solana-devnet.g.alchemy.example/v2/a-b_c', null], ['http://127.0.0.1:8899/', null], ['', 'empty'], ['https://ｒｐｃ.example/', 'letters'], ['https://a.example/ x', 'letters'], ["https://a.example/'x", 'letters'], ['https://a.example/$x', 'letters'], ['https://a:b@a.example/', 'letters'], ['https://a.example/%41', 'letters'], ['https://a.example/#x', 'letters'], ['a.example/x', 'url'], ['https://a.example/a:b', 'url'], [`https://a.example/${'x'.repeat(1000)}`, 'url'], ['https://a.example/?a=/b', 'url'], ['http://a.example/', 'https'], ['wss://a.example/', 'https'], ['https://mainnet.helius-rpc.com/?api-key=x', 'chain'], ['https://x.solana-mainnet.quiknode.example/t/', 'chain'], ['https://api.testnet.solana.com', 'chain'], [PUBLIC_RPC, 'public'], [`${PUBLIC_RPC}:443/`, 'public'], ['https://devnet.helius-rpc.com/', 'nokey'], ['https://made-up-fast-devnet.helius-rpc.com', 'nokey'], ['https://devnet.helius-rpc.com/?api-key=', 'nokey']]) assert.equal(rpcProblem(v), why, v);
  world(); const r = await ask(['https://mainnet.helius-rpc.com/?api-key=SECRET', '', PUBLIC_RPC, HELIUS, 'x', '2'], { args: RPC, replies: { 'devnet.helius-rpc.com': DEVNET } });
  assert.equal(r.code, 0, r.errors); assert.equal(r.sent.length, 1); assert.match(r.screen, /Devnet に切りかえて、コピーし直して[^]*何も入っていません[^]*それは公開の RPC です[^]*番号で答えてください/);
  // what is asked is written as the programs want it (small letters, no port that goes without saying), and a second setting in the address stays
  assert.deepEqual(waysOf('https://DEVNET.Helius-RPC.com:443/?a=b&api-key=K'), [{ url: 'https://devnet.helius-rpc.com/?a=b', header: 'X-Api-Key: K' }, { url: 'https://devnet.helius-rpc.com/?a=b&api-key=K', header: null }]); assert.deepEqual(waysOf('https://not-helius-rpc.com/?api-key=K'), [{ url: 'https://not-helius-rpc.com/?api-key=K', header: null }]);
});

test('rpc: the try fails: each reason in words, once more (Enter asks the same one again), or stop; nothing is written until one says devnet', async () => {
  for (const [reply, says, asked] of [[401, /断られました（HTTP 401）/, 2], [403, /断られました（HTTP 403）/, 2], [429, /上限に当たりました（HTTP 429）/, 1], [301, /使えない答えでした（HTTP 301）/, 2], [MAINNET, /devnet のアドレスではありません/, 1], [{ status: 200, body: '<html>SECRET' }, /RPC の答えではありません/, 1], [{ status: 200, body: '{"error":{"message":"SECRET"}}' }, /RPC の答えではありません/, 1], [{ status: 200, body: 'null' }, /RPC の答えではありません/, 1], [new TypeError(`fetch failed for ${HELIUS}`), /つながりませんでした/, 1]]) {
    world(); const r = await ask([HELIUS, '2'], { args: RPC, replies: { 'devnet.helius-rpc.com': reply } }); assert.equal(r.code, 130); assert.match(r.screen, says); assert.equal(r.sent.length, asked, `${says}`); assert.match(r.screen, /やめました。何も書いていません。\n$/); assert.deepEqual(Object.keys(inRun()).sort(), ['keeper-a/keeper.toml', 'run-herald-w4.sh']);
  }
  // too many calls just now: a moment later the same one is right
  let n = 0; world(); const r = await ask([HELIUS, '1', '', '2'], { args: RPC, replies: { 'devnet.helius-rpc.com': () => (n++ ? DEVNET : 429) } }); assert.equal(r.code, 0, r.errors); assert.deepEqual(next(), { url: 'https://devnet.helius-rpc.com/', header: 'X-Api-Key: SECRET-1a2b', gap: 600, heraldGap: 100 });
});

test('rpc: stopped at any question, or while the RPC is asked: nothing is written, nothing is left', async () => {
  for (const [answers, more] of [[['\x03']], [[HELIUS, '\x03']], [[HELIUS, '1', '\x03']], [[HELIUS], { onFetch: (input) => input.emit('data', '\x03') }]]) {
    world(); const r = await ask(answers, { args: RPC, replies: { 'devnet.helius-rpc.com': DEVNET }, ...more }); assert.deepEqual([r.code, r.raw, r.input.listenerCount('data')], [130, [true, false], 0]); assert.deepEqual(inRun(), { 'keeper-a/keeper.toml': TOML, 'run-herald-w4.sh': LOOP }); assert.ok(!fs.existsSync(path.dirname(NEXT)));
  }
});

test('rpc, once more after the world has caught up: Enter keeps the address that is prepared or in use, with its key, and the pace is the slow one', async () => {
  const replies = { 'devnet.helius-rpc.com': (url, init) => (init.headers['X-Api-Key'] === 'SECRET-1a2b' ? DEVNET : 401) }, slow = { url: 'https://devnet.helius-rpc.com/', header: 'X-Api-Key: SECRET-1a2b', gap: 600, heraldGap: 100 };
  world(); await ask([HELIUS, '1', '50'], { args: RPC, replies }); const prepared = await ask(['', '2'], { args: RPC, replies }); assert.equal(prepared.code, 0, prepared.errors); assert.match(prepared.screen, /前に入れた値があります/); assert.deepEqual(next(), slow);
  // in use, and nothing is prepared
  const head = path.join(RUN, 'rpc/header'), inUse = saying('keeper', TOML, wordsFor({ url: slow.url, header: slow.header, gap: 20, heraldGap: 100 }, head).keeper);
  world(inUse); fs.mkdirSync(path.dirname(head)); fs.writeFileSync(head, `${slow.header}\n`); assert.equal((await ask(['', '2'], { args: RPC, replies })).code, 0); assert.deepEqual(next(), slow);
  // the file with the key is gone: then there is nothing to keep
  world(inUse); const gone = await ask(['', HELIUS, '2'], { args: RPC, replies }); assert.equal(gone.code, 0); assert.match(gone.screen, /何も入っていません/); assert.doesNotMatch(gone.screen, /前に入れた値があります/);
});

test('rpc: what was prepared cannot be read any more: the questions begin as if there were nothing, and none of it is shown', async () => {
  for (const text of ['{"url":"https://devnet.helius-rpc.com/","header":"X-Api-Key: SECRET', '{"url":"https://devnet.helius-rpc.com/","header":SECRET-1a2b}', '{}', '']) {
    world(); fs.mkdirSync(path.dirname(NEXT)); fs.writeFileSync(NEXT, text, { mode: 0o600 }); const r = await ask(['', HELIUS, '2'], { args: RPC, replies: { 'devnet.helius-rpc.com': DEVNET } });
    assert.equal(r.code, 0, r.errors); assert.match(r.screen, /何も入っていません/); assert.doesNotMatch(r.screen, /前に入れた値があります/); assert.deepEqual(next(), { url: 'https://devnet.helius-rpc.com/', header: 'X-Api-Key: SECRET-1a2b', gap: 600, heraldGap: 100 });
  }
});

test('rpc: files that it could not change safely, or a world that has moved, are said before the first question', async () => {
  for (const [toml, loop, why] of [[TOML.replace(/^rpc = /m, 'rcp = '), LOOP, /keeper\.toml: it has no line rpc = /], [`${TOML}rpc = ["https://b.example"]\n`, LOOP, /keeper\.toml: rpc stands there 2 times/], [TOML, LOOP.replace(`--rpc ${PUBLIC_RPC}`, '--rpc $RPC'), /run-herald-w4\.sh: it has no --rpc https/], [TOML, LOOP.replace('  sleep 5', `  $R/bin/frontier-herald --rpc ${PUBLIC_RPC}\n  sleep 5`), /run-herald-w4\.sh: --rpc stands there 2 times/]]) {
    world(toml, loop); const r = await ask([], { args: RPC }); assert.deepEqual([r.code, r.screen, r.raw], [2, '', []]); assert.match(r.errors, why);
  }
  world(); fs.rmSync(path.join(RUN, 'run-herald-w4.sh')); assert.match((await ask([], { args: RPC })).errors, /cannot read .*run-herald-w4\.sh \(ENOENT\)/); assert.match((await ask([], { args: ['rpc', '--world', '4', '--run', path.join(HOME, 'nowhere')] })).errors, /cannot read .*nowhere\/keeper-a\/keeper\.toml/);
  world(); fs.writeFileSync(path.join(RUN, 'MOVED-TO-SERVER'), ''); assert.match((await ask([], { args: RPC })).errors, /has moved to the server/); assert.equal((await ask([], { args: RPC, uid: 0 })).code, 2);
});

test('the lines about the RPC in the two files: they change and nothing else does, and the words from before give the same bytes again', () => {
  const own = (header) => wordsFor({ url: 'https://own.example/?k=a&b=c', header, gap: 20, heraldGap: 100 }, '/r/rpc/header');
  const toml = saying('keeper', TOML, own('H: v').keeper), loop = saying('herald', LOOP, own('H: v').herald);
  assert.equal(toml, TOML.replace(/^rpc = .*$/m, `rpc = ["https://own.example/?k=a&b=c", "${PUBLIC_RPC}"]\nrpc_feed_gap_ms = 20\nrpc_header_file = "/r/rpc/header"`).replace('rpc_min_gap_ms = 400', 'rpc_min_gap_ms = 20'));
  assert.equal(loop, LOOP.replace(`--rpc ${PUBLIC_RPC}`, `--rpc 'https://own.example/?k=a&b=c' --rpc-fallback ${PUBLIC_RPC} --rpc-header-file '/r/rpc/header'`).replace('--rpc-min-gap-ms 250', '--rpc-min-gap-ms 100'));
  assert.deepEqual([addressIn('keeper', said('keeper', toml)), addressIn('herald', said('herald', loop))], ['https://own.example/?k=a&b=c', 'https://own.example/?k=a&b=c']);
  const words = (s) => s.split(/\s+/).filter(Boolean).sort();
  // the other ways in which a person may have written them; each: put in, put in again (without a key file), taken back
  const forms = { keeper: [TOML, `rpc=["${PUBLIC_RPC}"]`, `  rpc = [ "${PUBLIC_RPC}", "https://b.example" ]\n\tseason = 4`, `rpc_header_file = "x"\nrpc = ["https://a.example"]\nrpc_feed_gap_ms=7 # slow\n`], herald: [LOOP, `bin/frontier-herald --rpc=${PUBLIC_RPC}`, `bin/frontier-herald \\\n--rpc "${PUBLIC_RPC}" \\\n--rpc-header-file x \\\n\t--rpc-min-gap-ms=9 \\\n\t--source rpc`, `h --source rpc --rpc-fallback https://b.example,https://c.example --rpc '${PUBLIC_RPC}'\n`] };
  for (const [kind, texts] of Object.entries(forms)) for (const t of texts) {
    const once = saying(kind, t, own('H: v')[kind]), twice = saying(kind, once, own(null)[kind]); assert.equal(addressIn(kind, said(kind, twice)), 'https://own.example/?k=a&b=c'); assert.doesNotMatch(twice, /header/); assert.match(once, /header/); assert.equal(saying(kind, twice, own(null)[kind]), twice, 'a second time changes nothing');
    const back = saying(kind, twice, said(kind, t)); if (/header/.test(t)) assert.deepEqual(words(back), words(t)); else assert.equal(back, t);
  }
  assert.match(saying('keeper', forms.keeper[3], own(null).keeper), /^\nrpc = /, 'the first line of a file is taken out whole'); assert.match(saying('herald', forms.herald[2], own(null).herald), /'.* \\\n \\\n\t--rpc-min-gap-ms 100 \\\n/, 'the lines still belong together');
  assert.throws(() => wordsFor({ url: 'https://a.example', header: 'H: v', gap: 1, heraldGap: 1 }, "/r/it's/header"), /quote/);
});

test('the lines of the file: a key that stands there twice, a value with a dollar sign, a file without its last line break', () => {
  assert.equal(withValues('A=1\n# A=2\n A=3\nB=x', { A: '$&$1', C: 'z' }), 'A=$&$1\n# A=2\nA=$&$1\nB=x\nC=z\n');
});
