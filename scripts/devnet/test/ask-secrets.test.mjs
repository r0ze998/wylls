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
import { readEnvFile } from '../alert.mjs';
import { addressProblem, main, parseArgs, withValues } from '../production/ask-secrets.mjs';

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
  const fetch = async (url, init) => { r.sent.push({ url, method: init.method ?? 'GET', headers: init.headers ?? {}, body: init.body ?? null }); onFetch?.(input); const a = replies[new URL(url).hostname] ?? 200; if (a instanceof Error) throw a; return { status: a, text: async () => '' }; };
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
  for (const [args, why] of [[[], /say what to ask for/], [['alert'], /one of the two/], [['alert', '--world', '4', '--file', '/x'], /one of the two/], [['alert', '--world', '../4'], /the number of a world/], [['alert', '--world'], /needs a value/], [['alert', '--file', '/x', HOOK], /never stand on the command line/], [['rpc', '--file', '/x'], /unknown argument/]]) { assert.throws(() => parseArgs(args), why); const r = await ask([], { args }); assert.equal(r.code, 2); }
  // on a server, as root, into the file that systemd reads
  const cred = path.join(HOME, 'alert.env'); fs.writeFileSync(cred, TEMPLATE, { mode: 0o400 });
  const r = await ask(['1', HOOK, 'none'], { args: ['alert', '--file', cred], uid: 0 }); assert.equal(r.code, 0, r.errors); assert.match(r.screen, /このマシンが止まった/); assert.deepEqual([fs.statSync(cred).mode & 0o777, readEnvFile(cred).WYLLS_ALERT_URL], [0o400, HOOK]);
  // a folder where it cannot write: said, with no value in it
  const shut = path.join(HOME, 'shut'); fs.mkdirSync(shut, { mode: 0o500 }); if (process.getuid() !== 0) { const no = await ask(['1', HOOK, 'none'], { args: ['alert', '--file', path.join(shut, 'a.env')] }); assert.equal(no.code, 2); assert.match(no.errors, /EACCES/); assert.deepEqual(no.raw, [true, false]); }
});

test('the lines of the file: a key that stands there twice, a value with a dollar sign, a file without its last line break', () => {
  assert.equal(withValues('A=1\n# A=2\n A=3\nB=x', { A: '$&$1', C: 'z' }), 'A=$&$1\n# A=2\nA=$&$1\nB=x\nC=z\n');
});
