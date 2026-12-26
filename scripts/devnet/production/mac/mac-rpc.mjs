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
// starts no keeper that stop did not end, or that has run since then: during the repair that has its own moment. What stop has told to end
// is not called running: start ends it first. The keeper does not need the herald, so a herald that does not come up keeps it off no longer.
//
// Whenever one of these ends and the keeper is off, the last line on the screen says so, with the one line that brings it back: without a
// keeper the world stands still.
// Exit 0 = done; 1 = not done, and why; 2 = wrong use.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { commandLine, hostOf, write } from '../ask-secrets.mjs';
import { keeperKnows } from '../release-files.mjs';
import { addressIn, filesOf, isPublic, preparedIn, said, saying, wordsFor } from './own-rpc.mjs';

const WORDS = {
  ja: {
    keeper: 'ターンを進める係（キーパー）', herald: '画面用サーバー（ヘラルド）', and: '、',
    old: 'ターンを進める係（キーパー）は、直す前の古い物なので、触りません。World を直す手順の中で入れかわります。', moved: '引っ越しの印（MOVED-TO-SERVER）があります。この World はサーバーで動いているはずなので、ここでは何もしません。',
    isOff: (line) => `ターンを進める係（キーパー）は、いま止まっています。「3 始める」が最後まで通ると、また動きます： ${line}`, soon: (line) => `ターンを進める係（キーパー）は、終わるところで、このあと止まります。「3 始める」が最後まで通ると、また動きます： ${line}`, oldOff: 'ターンを進める係（キーパー）は、直す前の古い物なので、ここでは始めません。いま止まっています。World を直す手順の中で、新しい物に入れかわって始まります。',
    patience: 'お待ちください。1分ほどかかることがあります。途中で切れたら、ターンを進める係（キーパー）が止まったままかもしれないので、「3 始める」を打ってください。', off: (n) => `${n}は、動いていませんでした。`, ended: (n) => `${n}を止めました。`, returns: (n, p) => `${n}を止めましたが、また始まりました（番号 ${p}）。この道具の知らない物が起こしています。それを止めてから、もう一度「1 止める」を打ってください。`, still: (n, p) => `${n}が、まだ動いています（番号 ${p}）。1分待って、もう一度「1 止める」を打ってください。`,
    ending: (n) => `${n}は、終わるところです。1分待って、もう一度「3 始める」を打ってください。`, broken: (f) => `用意したファイルが使えません（${f}）。もう一度 ask-secrets.mjs rpc を動かしてください。何も変えていません。`,
    apart: 'ターンを進める係（キーパー）と画面用サーバー（ヘラルド）が、別々の RPC に聞くことになっています（「2 切りかえる」か「公開の RPC に戻す」が途中で切れると、そうなります）。このまま始めますが、ページが遅れます。あとで「1 止める」からやり直してください。',
    half: 'どちらも公開の RPC に聞きますが、契約した会社のアドレスか鍵が、この World のフォルダーにまだ残っているかもしれません（「公開の RPC に戻す」が途中で切れると、そうなります）。このまま始めます。あとで「1 止める」、「公開の RPC に戻す」、「3 始める」の順に打ってください。',
    busy: (l) => `まだ動いています：${l}。先に「1 止める」を打ってください。何も変えていません。`, nothing: '切りかえる先の用意がありません。先に ask-secrets.mjs rpc を動かしてください。何も変えていません。', already: (host) => `もう切りかわっています（${host}）。`,
    switched: (host) => `切りかえました。次に始めるときから、${host} に聞きます。`, backed: '公開の RPC に戻しました。契約した会社のアドレスと鍵は、この World のフォルダーから消しました。', files: (f) => `変えたファイル：${f}`,
    public: 'いまも公開の RPC です。用意していたアドレスは消しました。', lost: '前の設定の控えがないので、戻せません。何も変えていません。',
    runs: (n) => `${n}は、もう動いています。`, unused: '「2 切りかえる」がまだなので、いまの RPC のまま始めます。', notMine: (line) => `ターンを進める係（キーパー）は、「1 止める」で止めた物ではないので、ここでは始めません。いま止まっています。始めるときが来たら、手順のとおりに、この1行で始めてください： ${line}`, started: (n) => `${n}を始めました。動いています。`,
    job: (n) => `${n}は、まだ動いていません。自動の起こし直し（launchd）が、画面用サーバーが答えたら始めます（長くて5分）。`, refused: (n, why) => `${n}の自動の起こし直し（launchd）は、始まりませんでした（${why}）。`,
    dies: (n, f) => `${n}が、始めてすぐに止まりました。わけは、ログにあります（場所は ${f} の LOG= の行）。\n公開の RPC に戻すには、「1 止める」、「公開の RPC に戻す」、「3 始める」の順に打ってください。`,
    next: { stop: '次は「2 切りかえる」です。', switch: '次は「3 始める」です。', back: '次は「3 始める」です。' },
  },
  en: {
    keeper: 'the keeper', herald: 'the herald', and: ', ',
    old: 'the keeper is the one from before the repair: it is left alone. The repair puts another in its place.', moved: 'The mark of the move is there (MOVED-TO-SERVER): this world runs on the server. Nothing is done here.',
    isOff: (line) => `The keeper is off now. It runs again once "3 start" has gone through: ${line}`, soon: (line) => `The keeper is about to end, and is off then. It runs again once "3 start" has gone through: ${line}`, oldOff: 'The keeper is off now. It is the one from before the repair, so it is not started here: the repair puts another in its place and starts that one.',
    patience: 'This can take a minute. If it is cut off, the keeper may be off: then "3 start".', off: (n) => `${n} was not running.`, ended: (n) => `${n} has ended.`, returns: (n, p) => `${n} ended and was started again (${p}), by something that this program does not know. End that first, then "1 stop" once more.`, still: (n, p) => `${n} still runs (${p}). Wait a minute, then "1 stop" once more.`,
    ending: (n) => `${n} is about to end. Wait a minute, then "3 start" once more.`, broken: (f) => `What was prepared cannot be used (${f}). Start ask-secrets.mjs rpc once more. Nothing has changed.`,
    apart: 'The keeper and the herald ask different RPCs now (that is so when "2 switch" or "back" was cut off). They start all the same, but the page falls behind: later, begin again with "1 stop".',
    half: 'Both ask the public RPC, but the address or the key of the other one may still lie in the run directory (that is so when "back" was cut off). They start all the same: later, "1 stop", "back", "3 start".',
    busy: (l) => `still running: ${l}. First "1 stop". Nothing has changed.`, nothing: 'No RPC is prepared. First: ask-secrets.mjs rpc. Nothing has changed.', already: (host) => `Done already: they ask ${host}.`,
    switched: (host) => `Done. From their next start they ask ${host}.`, backed: 'Both ask the public RPC again. The address and the key of the other one are deleted from the run directory.', files: (f) => `changed: ${f}`,
    public: 'They ask the public RPC as it is. The address that was prepared is deleted.', lost: 'The settings from before are not there, so there is no way back from here. Nothing has changed.',
    runs: (n) => `${n} runs already.`, unused: '"2 switch" was not done: they start with the RPC they had.', notMine: (line) => `The keeper is off now. It was not ended by "1 stop", so it is not started here. When its moment has come, start it as the guide says, with this line: ${line}`, started: (n) => `${n} has started, and runs.`,
    job: (n) => `${n} does not run yet: launchd starts it once the herald answers (5 minutes at most).`, refused: (n, why) => `launchd did not take ${n} (${why}).`,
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
  let latest = ''; const W = WORDS[o.en ? 'en' : 'ja'], say = (t) => { latest = t; console.log(t); }, home = os.homedir(), run = o.run ?? path.join(home, 'wylls-devnet-run', `world${o.world}`), F = filesOf(run, o.world);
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

  /** The programs that stop has begun to end, by number, until it has seen them end. One of them that is still there is ending, or has lost its loop: it is none that runs on. */
  const list = path.join(run, 'rpc/ending'), begun = ({ programs }) => { let l = ''; try { l = fs.readFileSync(list, 'utf8'); } catch { /* none */ } return programs.some((p) => l.split(' ').includes(`${p}`)); };
  /** Ends `n`, and what would start it again. → has it ended? */
  const take = async (n) => {
    if (n === 'keeper') mark(120); // (now too: this may be cut off while it waits)
    write(list, running(n).programs.join(' '), 0o600); if (loaded(n)) launchctl('bootout', `${domain}/${label(n)}`);
    const gone = await end(n); if (n === 'keeper') mark(gone ? 0 : 120);
    // (what its loop started in the meantime was told to end too)
    if (gone) fs.rmSync(list, { force: true }); else write(list, running(n).programs.join(' '), 0o600);
    return gone;
  };
  /** What stands last on the screen when the keeper is off: that it is, and what brings it back. null: it runs, or nobody can say. */
  let dying = false; // it ends again and again, although its loop starts it: that it is there just now means nothing
  const keeperOff = () => {
    const third = commandLine('start', o); if (dying) return W.isOff(third);
    let now; try { now = running('keeper'); } catch { return repaired() && marked() ? W.isOff(third) : null; }
    if (now.programs.length) return !repaired() || !begun(now) ? null : o.verb === 'start' ? W.ending(W.keeper) : W.soon(third);
    if (!repaired()) return W.oldOff;
    if (loaded('keeper')) return W.job(W.keeper);
    return now.loops.length || marked() ? W.isOff(third) : W.notMine(fs.existsSync(plist('keeper')) ? `launchctl bootstrap ${domain} '${plist('keeper')}'` : `nohup /bin/zsh '${loopOf.keeper}' >/dev/null 2>&1 &`);
  };

  const verbs = {
    async stop() {
      const ended = [];
      for (const n of ['keeper', 'herald']) {
        if (n === 'keeper' && !repaired()) { if (all(n).length) say(W.old); continue; }
        if (!loaded(n) && !all(n).length) { say(W.off(W[n])); continue; }
        if (!ended.length) say(W.patience);
        if (!await take(n)) { say(W.still(W[n], all(n).join(W.and))); return 1; }
        ended.push(n);
      }
      // a loop that was not recognised as one starts its program anew after 5 seconds, with the settings that it had
      if (ended.length) await wait(7);
      const returned = ended.filter((n) => all(n).length);
      for (const n of ended) say(returned.includes(n) ? W.returns(W[n], all(n).join(W.and)) : W.ended(W[n]));
      return returned.length ? 1 : 0;
    },
    async start() {
      const [mine, hers] = asks(); if (mine !== hers) say(W.apart); else if (fs.existsSync(F.next)) say(W.unused); else if (mine && isPublic(mine) && fs.existsSync(F.before)) say(W.half);
      say(W.patience); const failed = [];
      for (const n of ['herald', 'keeper']) {
        if (n === 'keeper' && !repaired()) { if (all(n).length) say(W.old); continue; }
        if (begun(running(n)) && !await take(n)) { say(W.ending(W[n])); failed.push(n); continue; }
        const was = running(n), there = was.loops.length + was.programs.length > 0;
        if (!there) {
          if (n === 'keeper' && !marked()) { if (loaded(n)) say(W.job(W[n])); continue; } // (without a job: why not, and what starts it, is the last line)
          const job = loaded(n) ? launchctl('kickstart', `${domain}/${label(n)}`) : fs.existsSync(plist(n)) ? launchctl('bootstrap', domain, plist(n)) : null;
          if (job && job.status !== 0) say(W.refused(W[n], (job.stderr || job.stdout || `${job.status}`).trim()));
          if (!loaded(n)) spawn('/bin/zsh', [loopOf[n]], { cwd: run, detached: true, stdio: 'ignore' }).unref();
          else if (n === 'keeper') { say(W.job(W[n])); continue; } // (it waits until the herald answers)
        }
        // a setting that a program refuses ends it at once, and its loop starts it anew every 5 seconds: a loop alone is no program that runs
        let first; await until(() => { first = running(n).programs[0]; return first; }, 20); await wait(7);
        if (!first || !running(n).programs.includes(first)) { if (n === 'keeper') { dying = true; if (!there) { await end(n); mark(); } } say(W.dies(W[n], loopOf[n])); failed.push(n); continue; }
        say((was.programs.length ? W.runs : W.started)(W[n]));
      }
      if (!failed.includes('keeper')) fs.rmSync(F.stopped, { force: true });
      if (!failed.length) fs.rmSync(list, { force: true });
      return failed.length ? 1 : 0;
    },
    async switch() {
      let next; try { next = preparedIn(F); } catch { say(W.broken(F.next)); return 1; }
      const now = live(), before = publicWords(now), asks = addressIn('keeper', now.keeper);
      if (!next) { if (isPublic(asks) || asks !== addressIn('herald', now.herald)) { say(W.nothing); return 1; } say(W.already(hostOf(asks))); return 0; }
      if (!still()) return 1;
      const texts = changed(wordsFor(next, F.header));
      if (before.keeper && before.herald) write(F.before, `${JSON.stringify(before, null, 1)}\n`, 0o600);
      if (next.header) write(F.header, `${next.header}\n`, 0o600);
      put(texts); if (!next.header) fs.rmSync(F.header, { force: true }); fs.rmSync(F.next);
      say(W.switched(hostOf(next.url))); say(W.files(texts.map(([f]) => path.relative(run, f)).join(W.and)));
      return 0;
    },
    async back() {
      const before = publicWords(live());
      // (the copies of the repair too: this may have been cut off before it came to them)
      if (allFiles().every(([k, f]) => isPublic(addressIn(k, of(f, (t) => said(k, t)))))) { for (const f of [F.next, F.header, F.before]) fs.rmSync(f, { force: true }); say(W.public); return 0; }
      if (!before.keeper || !before.herald) { say(W.lost); return 1; }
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
  /** What the two say about the public RPC: as they say it now, and where one names another, as it was kept. */
  const publicWords = (now) => ({ ...json(F.before), ...Object.fromEntries(Object.entries(now).filter(([k, words]) => isPublic(addressIn(k, words)))) });
  /** The RPC that each of the two asks, the keeper first. (Files that do not say it: that is no reason to start nothing.) */
  const asks = () => { try { const now = live(); return ['keeper', 'herald'].map((k) => addressIn(k, now[k])); } catch { return []; } };
  /** Has everything ended that would go on with the old lines? */
  const still = () => { const l = ['herald', 'keeper'].filter((n) => (n === 'herald' || repaired()) && (all(n).length || loaded(n))); if (l.length) say(W.busy(l.map((n) => W[n]).join(W.and))); return !l.length; };
  /** Every file that names the RPC: [whose words, the file]. */
  const allFiles = () => ['keeper', 'herald'].flatMap((k) => ['', ...F.copies].map((c) => [k, F[k] + c]).filter(([, f]) => fs.existsSync(f)));
  /** [file, its new text], for all that are there: worked out before the first one is written. */
  const changed = (words) => allFiles().map(([k, f]) => [f, of(f, (t) => saying(k, t, words[k]))]);
  /** (A key may stand in them now, and a copy that `sed` made is open to everybody: for their owner alone, all of them.) */
  const put = (texts) => { for (const [f, text] of texts) write(f, text, fs.statSync(f).mode & 0o700); };

  /** The last line. (Not a second time, when it was the last thing said.) */
  const close = (code, tell = say) => { let t = null; try { t = keeperOff(); } catch { /* nobody can say */ } if (t && t !== latest) tell(t); return code; };
  // (`on`, not `once`: a second Ctrl-C, while the last line is worked out, would end this before it is said)
  process.on('SIGINT', () => { console.log(); process.exit(close(130)); });
  try { const code = await verbs[o.verb](); if (code === 0 && W.next[o.verb]) say(W.next[o.verb]); return close(code); } catch (e) { console.error(`mac-rpc: ${e.message}`); return close(1, console.error); }
}
process.exit(await main(process.argv.slice(2)));
