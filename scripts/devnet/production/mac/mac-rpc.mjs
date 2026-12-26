#!/usr/bin/env node
// mac-rpc: puts the RPC that ask-secrets.mjs asked for in place, on a Mac. A person types these, one after the other; nothing calls them.
//
//   node scripts/devnet/production/mac/mac-rpc.mjs stop --world 4      1  the keeper and the herald end
//   node scripts/devnet/production/mac/mac-rpc.mjs switch --world 4    2  from now on both ask the RPC of their own
//   node scripts/devnet/production/mac/mac-rpc.mjs start --world 4     3  they start again
//   node scripts/devnet/production/mac/mac-rpc.mjs back --world 4      in place of 2: both ask the public RPC again, at the pace they had
//        --run DIR   where the world runs (~/wylls-devnet-run/world4)      --en   English (Japanese without it)
//
// switch and back change the lines about the RPC and no other, in the files as they are at that moment: what the repair of World 4 has
// changed in them stays, and its own copies of the two get the same lines. A program reads them when it starts, so neither does anything
// while one of the two runs. The keeper from before the repair is left alone: the repair stops it and puts another in its place. And start
// starts no keeper that stop did not end, or that has run since then: during the repair that has its own moment.
// Exit 0 = done; 1 = not done, and why; 2 = wrong use.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { hostOf, write } from '../ask-secrets.mjs';
import { keeperKnows } from '../release-files.mjs';
import { addressIn, filesOf, isPublic, said, saying, wordsFor } from './own-rpc.mjs';

const WORDS = {
  ja: {
    keeper: 'ターンを進める係（キーパー）', herald: '画面用サーバー（ヘラルド）', and: '、',
    old: 'ターンを進める係（キーパー）は、直す前の古い物なので、触りません。World を直す手順の中で入れかわります。', moved: '引っ越しの印（MOVED-TO-SERVER）があります。この World はサーバーで動いているはずなので、ここでは何もしません。',
    patience: 'お待ちください。1分ほどかかることがあります…', off: (n) => `${n}は、動いていませんでした。`, ended: (n) => `${n}を止めました。`, returns: (n, p) => `${n}を止めましたが、また始まりました（番号 ${p}）。この道具の知らない物が起こしています。それを止めてから、もう一度「1 止める」を打ってください。`, still: (n, p) => `${n}が、まだ動いています（番号 ${p}）。1分待って、もう一度「1 止める」を打ってください。`,
    busy: (l) => `まだ動いています：${l}。先に「1 止める」を打ってください。何も変えていません。`, nothing: '切りかえる先の用意がありません。先に ask-secrets.mjs rpc を動かしてください。何も変えていません。', already: (host) => `もう切りかわっています（${host}）。`,
    switched: (host) => `切りかえました。次に始めるときから、${host} に聞きます。`, backed: '公開の RPC に戻しました。契約した会社のアドレスと鍵は、この World のフォルダーから消しました。', files: (f) => `変えたファイル：${f}`,
    public: 'いまも公開の RPC です。用意していたアドレスは消しました。', lost: '前の設定の控えがないので、戻せません。何も変えていません。',
    runs: (n) => `${n}は、もう動いています。`, unused: '「2 切りかえる」がまだなので、いまの RPC のまま始めます。', notMine: 'ターンを進める係（キーパー）は、「1 止める」で止めた物ではないので、ここでは始めません。始めるときが来たら、手順のとおりに始めてください。', started: (n) => `${n}を始めました。動いています。`,
    job: (n) => `${n}を、自動の起こし直し（launchd）に渡しました。画面用サーバーが答えたら始まります（長くて5分）。`, refused: (n, why) => `${n}の自動の起こし直し（launchd）は、始まりませんでした（${why}）。`,
    dies: (n, f) => `${n}が、始めてすぐに止まりました。わけは、ログにあります（場所は ${f} の LOG= の行）。\n公開の RPC に戻すには、「1 止める」、「公開の RPC に戻す」、「3 始める」の順に打ってください。`,
    next: { stop: '次は「2 切りかえる」です。', switch: '次は「3 始める」です。', back: '次は「3 始める」です。' },
  },
  en: {
    keeper: 'the keeper', herald: 'the herald', and: ', ',
    old: 'the keeper is the one from before the repair: it is left alone. The repair puts another in its place.', moved: 'The mark of the move is there (MOVED-TO-SERVER): this world runs on the server. Nothing is done here.',
    patience: 'This can take a minute…', off: (n) => `${n} was not running.`, ended: (n) => `${n} has ended.`, returns: (n, p) => `${n} ended and was started again (${p}), by something that this program does not know. End that first, then "1 stop" once more.`, still: (n, p) => `${n} still runs (${p}). Wait a minute, then "1 stop" once more.`,
    busy: (l) => `still running: ${l}. First "1 stop". Nothing has changed.`, nothing: 'No RPC is prepared. First: ask-secrets.mjs rpc. Nothing has changed.', already: (host) => `Done already: they ask ${host}.`,
    switched: (host) => `Done. From their next start they ask ${host}.`, backed: 'Both ask the public RPC again. The address and the key of the other one are deleted from the run directory.', files: (f) => `changed: ${f}`,
    public: 'They ask the public RPC as it is. The address that was prepared is deleted.', lost: 'The settings from before are not there, so there is no way back from here. Nothing has changed.',
    runs: (n) => `${n} runs already.`, unused: '"2 switch" was not done: they start with the RPC they had.', notMine: 'the keeper was not ended by "1 stop", so it is not started here. When its moment has come, start it as the guide says.', started: (n) => `${n} has started, and runs.`,
    job: (n) => `${n} is with launchd again: it starts once the herald answers (5 minutes at most).`, refused: (n, why) => `launchd did not take ${n} (${why}).`,
    dies: (n, f) => `${n} ended right after its start. Its log says why (LOG= in ${f}).\nBack to the public RPC: "1 stop", "back", "3 start".`,
    next: { stop: 'Next: "2 switch".', switch: 'Next: "3 start".', back: 'Next: "3 start".' },
  },
};

function parseArgs(argv) {
  const o = { verb: null, world: null, run: null, en: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], v = () => { const x = argv[++i]; if (x === undefined || x.startsWith('--')) throw new Error(`${a} needs a value`); return x; };
    if (a === '--world') o.world = v(); else if (a === '--run') o.run = path.resolve(v()); else if (a === '--en') o.en = true;
    else if (['stop', 'switch', 'start', 'back'].includes(a) && !o.verb) o.verb = a; else throw new Error(`unknown argument ${a}`);
  }
  if (!o.verb) throw new Error('stop, switch, start or back');
  if (!/^\d{1,3}$/.test(o.world ?? '')) throw new Error('--world takes the number of a world');
  return o;
}

async function main(argv) {
  let o; try { o = parseArgs(argv); if (process.getuid() === 0) throw new Error('without sudo: the world runs as you'); } catch (e) { console.error(`mac-rpc: ${e.message}`); return 2; }
  const W = WORDS[o.en ? 'en' : 'ja'], say = (t) => console.log(t), home = os.homedir(), run = o.run ?? path.join(home, 'wylls-devnet-run', `world${o.world}`), F = filesOf(run, o.world);
  if (!fs.existsSync(run)) { console.error(`mac-rpc: not there: ${run}`); return 2; }
  if (fs.existsSync(F.moved)) { say(W.moved); return 1; }
  const second = Number(process.env.MAC_RPC_SECOND ?? 1000), wait = (s) => new Promise((r) => { setTimeout(r, s * second); });
  /** Looks again and again until it is so, for `s` seconds; on a busy machine, where one look takes long, 20 times at least. */
  const until = async (ok, s) => { for (let i = 0, end = Date.now() + s * second; ; i++) { if (ok()) return true; if (i >= 20 && Date.now() > end) return false; await wait(0.25); } };
  const loopOf = { keeper: path.join(run, `run-keeper-w${o.world}.sh`), herald: F.herald };
  /** Is the keeper that lies there the one of the repair? */
  const repaired = () => keeperKnows(path.join(run, 'bin/frontier-keeper')).ownReserve;

  // launchd: a job of ours (mac-jobs.mjs) starts its program again when it ends
  const domain = `gui/${process.getuid()}`, label = (n) => `local.wylls.w${o.world}.${n}`, plist = (n) => path.join(home, 'Library/LaunchAgents', `${label(n)}.plist`);
  const launchctl = (...a) => spawnSync(process.env.WYLLS_LAUNCHCTL ?? '/bin/launchctl', a, { encoding: 'utf8' }), loaded = (n) => launchctl('print', `${domain}/${label(n)}`).status === 0;

  /** The numbers of what runs of `n` from this run directory: {loops: the shells that would start it again, programs}. By its full path: other worlds, editors and a job's own mac-job.sh do not count. */
  const dirs = [...new Set([run, fs.realpathSync(run)])];
  const running = (n) => {
    const r = spawnSync(process.env.WYLLS_PS ?? '/bin/ps', ['-axwwo', 'pid=,ppid=,command='], { encoding: 'utf8', maxBuffer: 64 << 20 });
    if (r.status !== 0 || !r.stdout) throw new Error('the running programs could not be listed');
    const list = r.stdout.split('\n').map((l) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l)).filter(Boolean).map((m) => ({ pid: Number(m[1]), parent: Number(m[2]), line: m[3] }));
    const is = (text, file) => dirs.some((d) => text === `${d}/${file}` || text.startsWith(`${d}/${file} `)), file = path.basename(loopOf[n]);
    const programs = list.filter((p) => is(p.line, `bin/frontier-${n}`)), parents = new Set(programs.map((p) => p.parent));
    // (a loop that was started inside its folder does not say its full path: then it is the shell that started the program)
    const loops = list.filter((p) => { const what = /^-?(?:\S*\/)?(?:zsh|bash|sh|dash) (.*)$/.exec(p.line)?.[1]; return what && (is(what, file) || (parents.has(p.pid) && what.includes(file))); });
    return { loops: loops.map((p) => p.pid), programs: programs.map((p) => p.pid) };
  };
  const all = (n) => { const r = running(n); return [...r.loops, ...r.programs]; };

  /** Ends what runs of `n`: each is told once, the loops first. → is nothing left? */
  const end = (n) => { const told = new Set(); return until(() => { const left = all(n); for (const pid of left) if (!told.has(pid)) { told.add(pid); try { process.kill(pid, 'SIGTERM'); } catch (e) { if (e.code !== 'ESRCH') throw e; } } return !left.length && !loaded(n); }, 30); };
  /**
   * The mark that stop has ended the keeper. It holds until a keeper writes into its journal again: then it has run since, and whoever ended that
   * one had a reason. `s`: this one has not ended yet, and what it writes in the next so many seconds are its last words.
   */
  const mark = (s = 0) => { write(F.stopped, '', 0o600); if (s) { const at = Date.now() / 1000 + s; fs.utimesSync(F.stopped, at, at); } }, time = (f) => fs.statSync(f, { throwIfNoEntry: false })?.mtimeMs ?? 0, dir = path.dirname(F.keeper);
  const marked = () => fs.existsSync(F.stopped) && fs.readdirSync(dir).every((f) => !f.startsWith('keeper.journal.sqlite') || time(path.join(dir, f)) <= time(F.stopped));

  const verbs = {
    async stop() {
      const ended = [];
      for (const n of ['keeper', 'herald']) {
        if (n === 'keeper' && !repaired()) { say(W.old); continue; }
        const job = loaded(n);
        if (!job && !all(n).length) { say(W.off(W[n])); continue; }
        if (!ended.length) say(W.patience);
        if (n === 'keeper') mark(120); // (now too: this may be cut off while it waits)
        if (job) launchctl('bootout', `${domain}/${label(n)}`);
        const gone = await end(n); if (n === 'keeper') mark(gone ? 0 : 120);
        if (!gone) { say(W.still(W[n], all(n).join(W.and))); return 1; }
        ended.push(n);
      }
      // a loop that was not recognised as one starts its program anew after 5 seconds, with the settings that it had
      if (ended.length) await wait(7);
      const returned = ended.filter((n) => all(n).length);
      for (const n of ended) say(returned.includes(n) ? W.returns(W[n], all(n).join(W.and)) : W.ended(W[n]));
      return returned.length ? 1 : 0;
    },
    async start() {
      if (fs.existsSync(F.next)) say(W.unused);
      say(W.patience);
      for (const n of ['herald', 'keeper']) {
        if (n === 'keeper' && !repaired()) { say(W.old); continue; }
        if (all(n).length) say(W.runs(W[n]));
        else if (n === 'keeper' && !marked()) say(loaded(n) ? W.job(W[n]) : W.notMine);
        else {
          const job = loaded(n) ? launchctl('kickstart', `${domain}/${label(n)}`) : fs.existsSync(plist(n)) ? launchctl('bootstrap', domain, plist(n)) : null;
          if (job && job.status !== 0) say(W.refused(W[n], (job.stderr || job.stdout || `${job.status}`).trim()));
          if (!loaded(n)) spawn('/bin/zsh', [loopOf[n]], { cwd: run, detached: true, stdio: 'ignore' }).unref();
          else if (n === 'keeper') { say(W.job(W[n])); continue; } // (it waits until the herald answers)
          // a setting that a program refuses ends it at once, and its loop starts it anew every 5 seconds
          let first; await until(() => { first = running(n).programs[0]; return first; }, 20); await wait(7);
          if (!first || !running(n).programs.includes(first)) { if (n === 'keeper') { await end(n); mark(); } say(W.dies(W[n], loopOf[n])); return 1; }
          say(W.started(W[n]));
        }
      }
      fs.rmSync(F.stopped, { force: true });
      return 0;
    },
    async switch() {
      const next = json(F.next), now = live(), before = json(F.before) ?? {}, asks = addressIn('keeper', now.keeper);
      if (!next) { if (isPublic(asks) || asks !== addressIn('herald', now.herald)) { say(W.nothing); return 1; } say(W.already(hostOf(asks))); return 0; }
      if (!still()) return 1;
      for (const k of ['keeper', 'herald']) if (isPublic(addressIn(k, now[k]))) before[k] = now[k];
      const texts = changed(wordsFor(next, F.header));
      if (before.keeper && before.herald) write(F.before, `${JSON.stringify(before, null, 1)}\n`, 0o600);
      if (next.header) write(F.header, `${next.header}\n`, 0o600);
      put(texts); if (!next.header) fs.rmSync(F.header, { force: true }); fs.rmSync(F.next);
      say(W.switched(hostOf(next.url))); say(W.files(texts.map(([f]) => path.relative(run, f)).join(W.and)));
      return 0;
    },
    async back() {
      const now = live(), before = json(F.before);
      if (['keeper', 'herald'].every((k) => isPublic(addressIn(k, now[k])))) { for (const f of [F.next, F.header, F.before]) fs.rmSync(f, { force: true }); say(W.public); return 0; }
      if (!before?.keeper || !before.herald) { say(W.lost); return 1; }
      if (!still()) return 1;
      const texts = changed(before); put(texts); for (const f of [F.next, F.header, F.before]) fs.rmSync(f, { force: true });
      say(W.backed); say(W.files(texts.map(([f]) => path.relative(run, f)).join(W.and)));
      return 0;
    },
  };
  const json = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
  /** `how` on the text of a file; what is wrong with it is said with its name. */
  const of = (f, how) => { try { return how(fs.readFileSync(f, 'utf8')); } catch (e) { throw new Error(`${f}: ${e.message}. Nothing has changed`); } };
  const live = () => Object.fromEntries(['keeper', 'herald'].map((k) => [k, of(F[k], (t) => said(k, t))]));
  /** Has everything ended that would go on with the old lines? */
  const still = () => { const l = ['herald', 'keeper'].filter((n) => (n === 'herald' || repaired()) && (all(n).length || loaded(n))); if (l.length) say(W.busy(l.map((n) => W[n]).join(W.and))); return !l.length; };
  /** [file, its new text], for all that are there: worked out before the first one is written. */
  const changed = (words) => ['keeper', 'herald'].flatMap((k) => ['', ...F.copies].map((c) => F[k] + c).filter((f) => fs.existsSync(f)).map((f) => [f, of(f, (t) => saying(k, t, words[k]))]));
  /** (A key may stand in them now, and a copy that `sed` made is open to everybody: for their owner alone, all of them.) */
  const put = (texts) => { for (const [f, text] of texts) write(f, text, fs.statSync(f).mode & 0o700); };

  try { const code = await verbs[o.verb](); if (code === 0 && W.next[o.verb]) say(W.next[o.verb]); return code; } catch (e) { console.error(`mac-rpc: ${e.message}`); return 1; }
}
process.exit(await main(process.argv.slice(2)));
