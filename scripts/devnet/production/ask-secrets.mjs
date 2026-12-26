#!/usr/bin/env node
// ask-secrets: asks a person for values that nobody else may see, one by one, and writes them where the programs read them.
//
//   node scripts/devnet/production/ask-secrets.mjs alert --world 4      whom the watch on this Mac tells: ~/.wylls-watch/world-4/alert.env
//   node scripts/devnet/production/ask-secrets.mjs alert --file FILE    the same values into FILE (on a server, as root: /etc/wylls/credentials/alert.env)
//   node scripts/devnet/production/ask-secrets.mjs rpc --world 4        which RPC the keeper and the herald on this Mac ask (mac/own-rpc.mjs)
//        --run DIR                                                      where the world runs (~/wylls-devnet-run/world4)
//        --en                                                           English questions (Japanese without it)
//
// What is typed or pasted is shown nowhere: on the screen stands only how long it is and whose address (discord.com), it is on no
// command line and in no log. It reads from a terminal and from nothing else. The test message goes out BEFORE anything is written;
// Ctrl-C, at any time, leaves everything as it was. The file can be read by its owner alone (a mode that is stricter stays), its
// comments stay, and Enter keeps a value that is there already. `rpc` changes nothing that runs: it writes rpc/next.json in the run
// directory, once the RPC has said that it serves devnet, and prints the lines that put it in place (mac/mac-rpc.mjs).
// Exit 0 = written, and the test was taken; 1 = written, the test was not; 2 = wrong use; 130 = stopped by the person, nothing written.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { FORMATS, channelOf, envOf, readEnvFile, tryOut } from '../alert.mjs';
import { askRpc, filesOf, unfit } from './mac/own-rpc.mjs';

const TEMPLATE = fileURLToPath(new URL('./env/alert.env.example', import.meta.url));
const NAMES = { discord: 'Discord', slack: 'Slack', ntfy: 'ntfy' };
/** The channels that may ask for a token. Any other never gets one: an old one must not go to a new service. */
const WITH_TOKEN = new Set(['ntfy', 'json']);
class Stopped extends Error {}

const WORDS = {
  ja: {
    head: (world) => `${world ? `World ${world} の` : ''}見張りが、何かあったときに知らせる先を決めます。\n打った文字も貼りつけた文字も、画面には出ません。入れたら Enter を押してください。\nやめるときは Ctrl と C を一緒に押します。そのときは何も変わりません。`,
    keep: (what) => `\n    （${what ? `今は ${what}。` : '前に入れた値があります。'}そのままなら Enter だけ）`, got: (n, host) => `    受け取りました（${n}文字${host ? `、${host}` : ''}）`, kept: '    前の値のままにします',
    json: '自分で用意した受け口', format: (n) => `1/${n} どこに知らせますか。番号と Enter。\n    1 Discord    2 Slack    3 ntfy    4 自分で用意した受け口（JSON）`,
    url: { discord: 'Discord の「ウェブフックURL」を貼って、Enter。', slack: 'Slack の「Incoming Webhook」のURLを貼って、Enter。', ntfy: 'ntfy のアドレスを貼って、Enter。（https://ntfy.sh/長くてでたらめな名前）', json: '受け口のアドレスを貼って、Enter。' },
    token: '受け口に合言葉（トークン）が要るなら、貼って Enter。要らなければ none',
    beat: (here) => `${here}が止まったことに気づく、外のサービスのアドレスを貼って、Enter。\n    （${here}は、自分が止まったことを自分では知らせられません。使わないなら none）`, mac: 'このMac', machine: 'このマシン',
    why: { number: '番号で答えてください。', empty: '何も入っていません。もう一度、貼ってください。', letters: '使えない文字が入っています（全角文字や空白など）。コピーし直してください。', url: 'アドレスの形ではありません。https:// から最後まで、コピーし直してください。', https: 'https:// で始まるアドレスではありません。',
      discord: 'Discord のウェブフックURLではありません。https://discord.com/api/webhooks/ で始まり、番号と長い文字が続くものです。', slack: 'Slack の Incoming Webhook ではありません。https://hooks.slack.com/services/ で始まるものです。', ntfy: 'ntfy のアドレスではありません。https://ntfy.sh/ のあとに、決めた名前が1つ続くものです。', channel: 'それは知らせる先のアドレスです。ここに要るのは、合図が来なくなったら気づくサービスのアドレスです。' },
    trying: '書く前に、試しの知らせを送ります…', took: (who) => `    ${who}は受け取りました。届いたか、見てください。`, refused: (who, why) => `    ${who}は受け取りませんでした（${why}）。アドレスが違うか、もう使えないものです。`, lost: (who) => `    ${who}につながりませんでした。アドレスの間違いか、ネットにつながっていません。`,
    outside: '外のサービス', beaten: '    外のサービスに合図が届きました。そのサービスの画面にも出ているか、見てください。',
    then: 'どうしますか。番号と Enter。\n    1 入れ直す    2 このまま書く    3 やめる（何も書かない）', wrote: (f, here) => `書きました: ${f}\n読めるのは${here}のあなただけです。見張りが動いていれば、5分以内にこの設定に変わります。`, stopped: 'やめました。何も書いていません。',
  },
  en: {
    head: (world) => `Whom does the watch${world ? ` of World ${world}` : ''} tell when something is wrong?\nWhat you type or paste is not shown. Press Enter after each answer.\nCtrl-C stops, and then nothing has changed.`,
    keep: (what) => `\n    (${what ? `now: ${what}. ` : 'there is a value already. '}Enter alone keeps it)`, got: (n, host) => `    got it (${n} characters${host ? `, ${host}` : ''})`, kept: '    the old value stays',
    json: 'your own relay', format: (n) => `1/${n} Where? The number, then Enter.\n    1 Discord    2 Slack    3 ntfy    4 your own relay (JSON)`,
    url: { discord: 'Paste the Discord webhook URL, then Enter.', slack: 'Paste the URL of the Slack "Incoming Webhook", then Enter.', ntfy: 'Paste the ntfy address, then Enter. (https://ntfy.sh/ and a long random name)', json: 'Paste the address of the relay, then Enter.' },
    token: 'Does it want a token? Paste it, then Enter. If not: none',
    beat: (here) => `Paste the address of an outside service that notices when ${here} is gone, then Enter.\n    (${here} cannot tell that itself. You do without it? none)`, mac: 'this Mac', machine: 'this machine',
    why: { number: 'Answer with a number.', empty: 'Nothing there. Paste it again.', letters: 'It has characters that no address has (a blank, a quote, a wide letter). Copy it again.', url: 'That is no address. Copy it again, from https:// to its end.', https: 'It does not begin with https://.',
      discord: 'That is no Discord webhook URL: it begins with https://discord.com/api/webhooks/, then a number and a long text.', slack: 'That is no Slack Incoming Webhook: it begins with https://hooks.slack.com/services/.', ntfy: 'That is no ntfy address: https://ntfy.sh/ and one name of your choice.', channel: 'That is where the messages go. Here belongs a service that notices when the pings stop.' },
    trying: 'Before anything is written: a test message…', took: (who) => `    ${who} took it. Look whether it arrived.`, refused: (who, why) => `    ${who} did NOT take it (${why}): a wrong address, or one that is no longer used.`, lost: (who) => `    ${who}: no connection. A wrong address, or this machine has no network.`,
    outside: 'the outside service', beaten: '    the outside service took a ping. Look whether it shows it.',
    then: 'What now? The number, then Enter.\n    1 once more    2 write it as it is    3 stop (nothing is written)', wrote: (f, here) => `written: ${f}\nNobody but you can read it on ${here}. A watch that runs uses it within 5 minutes.`, stopped: 'Stopped. Nothing was written.',
  },
};

/** What is wrong with `v` as the address of this service ('beat' = the outside one)? → a word of WORDS.why, or null. The value itself is never repeated. */
export function addressProblem(service, v, channelUrl = null) {
  if (!v) return 'empty';
  // (no quote, no backslash: systemd and alert.mjs would read the line differently)
  if (!/^[A-Za-z0-9\-._~:/?#[\]@!$&()*+,;=%]+$/.test(v)) return 'letters';
  let u; try { u = new URL(v); } catch { return 'url'; }
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && u.hostname === '127.0.0.1')) return 'https';
  const discord = /^((ptb|canary)\.)?discord(app)?\.com$/.test(u.hostname), slack = u.hostname === 'hooks.slack.com';
  if (service === 'discord') return discord && /^\/api\/(v\d+\/)?webhooks\/\d+\/[\w-]+$/.test(u.pathname) ? null : 'discord';
  if (service === 'slack') return slack && /^\/services\/\w+\/\w+\/\w+$/.test(u.pathname) ? null : 'slack';
  if (service === 'ntfy') return /^\/[\w-]{1,64}$/.test(u.pathname) && !discord && !slack ? null : 'ntfy';
  // (Discord answers a GET of a webhook with 200: as a heartbeat it would look well for ever, and nobody would notice anything)
  if (service === 'beat') return discord || slack || v === channelUrl ? 'channel' : null;
  return null;
}

/** The text of a settings file with these values in it: every other line stays as it is; a key that is not there comes at the end. */
export function withValues(text, values) {
  for (const [k, v] of Object.entries(values)) {
    const line = new RegExp(`^[ \\t]*${k}=.*$`, 'gm');
    text = line.test(text) ? text.replace(line, () => `${k}=${v}`) : `${text.replace(/\n*$/, '\n')}${k}=${v}\n`;
  }
  return text;
}

/** What a person types, never shown. Enter ends an answer; what comes in the next moment is the rest of a paste, and belongs to no question. */
export function quietKeys(input, stop, restMs = 150) {
  let typed = '', waiting = null;
  const on = (data) => {
    const text = String(data);
    if (/[\x03\x04]/.test(text)) return stop();
    // (arrow keys, and the marks that some terminals put around a paste)
    if (waiting) for (const c of text.replace(/\x1b\[[0-9;]*[@-~]/g, '')) {
      if (c === '\r' || c === '\n') { const [answer, line] = [waiting, typed]; waiting = null; typed = ''; setTimeout(() => answer(line.trim()), restMs); return undefined; }
      if (c === '\x7f' || c === '\b') typed = typed.slice(0, -1); else if (c === '\x15') typed = ''; else if (c >= ' ') typed += c;
    }
    return undefined;
  };
  input.setRawMode(true); input.setEncoding('utf8'); input.on('data', on); input.on('end', stop); input.resume();
  return { line: () => new Promise((r) => { waiting = r; }), close: () => { input.off('data', on); input.off('end', stop); input.setRawMode(false); input.pause(); } };
}

/** The questions about the alerts. `old` = what the file says now. → the new values */
async function askAlert({ old, ask, say, W, here }) {
  const before = FORMATS.includes((old.WYLLS_ALERT_FORMAT ?? '').trim().toLowerCase()) && old.WYLLS_ALERT_URL ? old.WYLLS_ALERT_FORMAT.trim().toLowerCase() : null, who = (f) => NAMES[f] ?? W.json;
  const format = await ask(W.format(before && WITH_TOKEN.has(before) ? 4 : 3) + (before ? W.keep(who(before)) : ''), (v) => (v === '' && before ? { is: before } : /^[1-4]$/.test(v) ? { is: FORMATS[v - 1] } : { why: 'number' }), (f) => `    ${who(f)}`);
  const n = WITH_TOKEN.has(format) ? 4 : 3, same = format === before;
  /** One secret value: Enter keeps the old one, if there is one and it fits here. */
  const value = (head, was, problem) => ask(head + (was ? W.keep() : ''), (v) => { const is = v || was || ''; const why = problem(is); return why ? { why } : { is, kept: !v }; }, (v, kept) => (kept && v === was ? W.kept : v === '' || v === 'none' ? '    none' : W.got(v.length, hostOf(v))));
  const url = await value(`2/${n} ${W.url[format]}`, same ? old.WYLLS_ALERT_URL : null, (v) => addressProblem(format, v));
  const token = n === 3 ? '' : await value(`3/${n} ${W.token}`, same ? old.WYLLS_ALERT_TOKEN : null, (v) => (v === '' || /^[\x21-\x7e]+$/.test(v) && !/["'\\]/.test(v) ? null : 'letters'));
  const beat = await value(`${n}/${n} ${W.beat(here)}`, old.WYLLS_HEARTBEAT_URL, (v) => (v.toLowerCase() === 'none' ? null : addressProblem('beat', v, url)));
  return { WYLLS_ALERT_FORMAT: format, WYLLS_ALERT_URL: url, WYLLS_ALERT_TOKEN: token.toLowerCase() === 'none' ? '' : token, WYLLS_HEARTBEAT_URL: beat.toLowerCase() === 'none' ? 'none' : beat };
}
/** Whose address: the last two parts of its name, no more (the first may be secret). */
export const hostOf = (v) => { try { const h = new URL(v).hostname; return /^[\d.]+$/.test(h) ? h : h.split('.').slice(-2).join('.'); } catch { return ''; } };

export function parseArgs(argv) {
  const o = { what: null, world: null, file: null, run: null, en: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], v = () => { const x = argv[++i]; if (x === undefined || x.startsWith('--')) throw new Error(`${a} needs a value`); return x; };
    if (a === '--world') o.world = v(); else if (a === '--file') o.file = path.resolve(v()); else if (a === '--run') o.run = path.resolve(v()); else if (a === '--en') o.en = true;
    else if ((a === 'alert' || a === 'rpc') && !o.what) o.what = a; else throw new Error(`unknown argument ${a.startsWith('-') ? a : '(secret values are asked for, they never stand on the command line)'}`);
  }
  if (!o.what) throw new Error('say what to ask for: alert or rpc');
  if (o.what === 'rpc' ? o.file !== null || o.world === null : o.run !== null) throw new Error('rpc takes --world N and --run DIR, alert takes --world N or --file FILE');
  if ((o.world === null) === (o.file === null)) throw new Error('--world N (this Mac) or --file FILE, one of the two');
  if (o.world !== null && !/^\d{1,3}$/.test(o.world)) throw new Error('--world takes the number of a world');
  return o;
}

/** → the exit code. `io` = {input, output, home, uid, fetch, restMs}: the terminal, and what a test puts in its place. */
export async function main(argv, io = {}) {
  const x = { input: process.stdin, output: process.stdout, error: (t) => console.error(t), home: os.homedir(), uid: process.getuid?.(), fetch: globalThis.fetch, restMs: 150, ...io };
  let o; try { o = parseArgs(argv); } catch (e) { x.error(`ask-secrets: ${e.message}`); return 2; }
  const bad = !x.input.isTTY || !x.output.isTTY ? 'it asks a person: start it in a terminal window, without a pipe' : o.world !== null && x.uid === 0 ? 'without sudo: what reads the file runs as you, and could not read one of root' : null;
  if (bad) { x.error(`ask-secrets: ${bad}`); return 2; }
  const W = WORDS[o.en ? 'en' : 'ja'], here = o.world === null ? W.machine : W.mac, file = o.file ?? path.join(x.home, '.wylls-watch', `world-${o.world}`, 'alert.env');
  const say = (t) => x.output.write(`${t}\n`), F = o.what === 'rpc' ? filesOf(o.run ?? path.join(x.home, 'wylls-devnet-run', `world${o.world}`), o.world) : null;
  const no = F && unfit(F); if (no) { x.error(`ask-secrets: ${no}`); return 2; }
  let text, mode = 0o600; // what stands there now
  if (!F) try { text = fs.readFileSync(file, 'utf8'); mode &= fs.statSync(file).mode; } catch (e) { if (e.code !== 'ENOENT') { x.error(`ask-secrets: cannot read ${file} (${e.code})`); return 2; } text = fs.readFileSync(TEMPLATE, 'utf8'); }
  let stop; const stopped = new Promise((_, no) => { stop = () => no(new Stopped()); }); stopped.catch(() => {});
  const keys = quietKeys(x.input, stop, x.restMs), or = (p) => Promise.race([p, stopped]);
  /** One question until its answer is right. `read` = the answer → {is, kept?} or {why}; `shown` = what the screen says about it. */
  const ask = async (question, read, shown) => { for (;;) { x.output.write(`\n${question}\n  > `); const r = read(await or(keys.line())); if (!('why' in r)) { say(shown(r.is, r.kept)); return r.is; } say(`\n    ${W.why[r.why] ?? r.why}`); } };
  try {
    if (F) { const code = await askRpc({ F, world: o.world, en: o.en, line: (verb) => commandLine(verb, o), t: { say, ask, or, fetch: x.fetch, write, hostOf, words: W } }); if (code === 'stop') throw new Stopped(); return code; }
    say(W.head(o.world));
    for (let old = envOf(text); ;) {
      const values = await askAlert({ old, ask, say, W, here }), next = withValues(text, values), env = envOf(next), who = NAMES[values.WYLLS_ALERT_FORMAT] ?? W.json;
      channelOf(env); // (what alert.mjs would refuse, it refuses here)
      say(`\n${W.trying}`);
      const t = await or(tryOut(env, { fetch: x.fetch })), told = (name, why) => say(/^HTTP \d/.test(why) ? W.refused(name, why) : W.lost(name));
      if (t.refused) told(who, t.refused); else say(W.took(who));
      if (t.beat === 'ok') say(W.beaten); else if (t.beat) told(W.outside, t.beat);
      const then = t.code === 0 ? 2 : await ask(W.then, (v) => (/^[1-3]$/.test(v) ? { is: Number(v) } : { why: 'number' }), () => '');
      if (then === 3) throw new Stopped();
      if (then === 1) { old = { ...old, ...values }; continue; }
      write(file, next, mode);
      const read = readEnvFile(file); for (const [k, v] of Object.entries(values)) if (read[k] !== v) throw new Error(`${file} does not say what was typed (${k})`);
      say(`\n${W.wrote(file.startsWith(`${x.home}/`) ? `~${file.slice(x.home.length)}` : file, here)}`);
      return t.code === 0 ? 0 : 1;
    }
  } catch (e) {
    if (e instanceof Stopped) { say(`\n\n${W.stopped}`); return 130; }
    x.error(`ask-secrets: ${e.code ? `${e.code} (${e.syscall ?? '?'})` : e.message}`); return 2;
  } finally { keys.close(); }
}

/** What a person types to put the RPC in place, for the folder this was started in. */
export function commandLine(verb, o) {
  const file = fileURLToPath(new URL('./mac/mac-rpc.mjs', import.meta.url)), near = path.relative(process.cwd(), file), q = (p) => (/^[\w./-]+$/.test(p) ? p : `'${p}'`);
  return `node ${q(near.startsWith('..') ? file : near)} ${verb} --world ${o.world}${o.run ? ` --run ${q(o.run)}` : ''}${o.en ? ' --en' : ''}`;
}

/** The whole file or none of it, and at no moment readable by anybody else. */
export function write(file, text, mode) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.new`;
  try { fs.writeFileSync(tmp, text, { mode: 0o600, flag: 'wx' }); fs.chmodSync(tmp, mode); fs.renameSync(tmp, file); } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
}

const real = (p) => { try { return fs.realpathSync(p); } catch { return p; } };
if (process.argv[1] && [process.argv[1], real(process.argv[1])].some((p) => import.meta.url === pathToFileURL(p).href)) process.exit(await main(process.argv.slice(2)));
