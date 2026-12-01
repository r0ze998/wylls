#!/usr/bin/env node
// test-gaps-27, the runtime belt behind scripts/ci/browser-mute.mjs (a static scan): the demo smoke's browser, launched
// exactly as smoke-bgm.mjs launches it, really runs muted while the demo's music plays. Over CDP:
//   - Browser.getBrowserCommandLine of the browser process has `--mute-audio`;
//   - the page's music really plays (a gesture → __fxMusic title_menu, its element's time moving) plus a WebAudio
//     oscillator, so an audio output stream exists;
//   - SystemInfo.getProcessInfo lists the browser's processes; their command lines (ps) are read and every audio service
//     (`--utility-sub-type=audio.mojom.AudioService`, the process that writes to the sound device and zeroes it under
//     --mute-audio: Chromium services/audio/sync_reader.cc) has `--mute-audio`; the browser process too.
// Twice: (A) smoke-bgm's launch options; (B) the same with `ignoreDefaultArgs: ['--mute-audio']`, which strips
// Playwright's own headless --mute-audio AND (verify-pr412) the caller's — muted() must keep it (checked on the options
// first: if muted() lost it, B is not launched at all and fails, so no browser here ever starts unmuted).
// The dist is routed in the browser at the Pages host (as smoke-bgm.mjs: no socket, every other request refused).
//
//   node smoke-muted.mjs [--dir dist] [--origin https://r0ze998.github.io] [--prefix /wylls/] [--json FILE] [--pre-join]
import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { muted, assertMuted, MUTE_AUDIO } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' },
  prefix: { type: 'string', default: '/wylls/' }, json: { type: 'string' },
  // never joins (no start button, no session key; only the page's load-time Ed25519 test signs): the flag is accepted so
  // the key-free checker (scripts/ci/check-ci-keyfree.py: every demo smoke run in CI carries --pre-join) reads it as such
  'pre-join': { type: 'boolean', default: true },
} });
const say = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
const AUDIO_SERVICE = /--utility-sub-type=audio\.mojom\.AudioService/;

const o = new URL(opt.origin).origin, root = resolve(opt.dir) + sep, pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const file = async rel => { const full = normalize(join(root, rel)); return full.startsWith(root) && (await stat(full).catch(() => null))?.isFile() ? full : null; };
const route = async r => {
  const u = new URL(r.request().url());
  if (u.origin !== o) return r.abort('blockedbyclient');
  let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
  if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
  const full = rel === null ? null : await file(rel);
  if (full) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
  return r.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
};

/** pid → command line, for these pids (ps on Linux and macOS). */
const cmdlines = pids => {
  if (!pids.length) return new Map();
  let txt = '';
  try { txt = execFileSync('ps', ['-ww', '-o', 'pid=,command=', '-p', pids.join(',')], { encoding: 'utf8' }); } catch (e) { txt = e.stdout ?? ''; }
  return new Map(txt.split('\n').map(l => /^\s*(\d+)\s+(.*)$/.exec(l)).filter(Boolean).map(m => [Number(m[1]), m[2]]));
};
const hasMute = cmd => cmd.split(/\s+/).includes(MUTE_AUDIO);

const SMOKE_BGM = { headless: true, args: ['--autoplay-policy=user-gesture-required'] };   // smoke-bgm.mjs:61's options
const RUNS = [
  ['A smoke-bgm launch', muted(SMOKE_BGM)],
  ["B ignoreDefaultArgs: ['--mute-audio']", muted({ ...SMOKE_BGM, ignoreDefaultArgs: [MUTE_AUDIO] })],
];
const out = { runs: [] };

for (const [name, options] of RUNS) {
  say(`\n— ${name}`);
  const optsOk = options.args.includes(MUTE_AUDIO) && !(options.ignoreDefaultArgs ?? []).includes?.(MUTE_AUDIO);
  check(optsOk, `${name}: muted() options keep ${MUTE_AUDIO} (args ${JSON.stringify(options.args)}, ignoreDefaultArgs ${JSON.stringify(options.ignoreDefaultArgs ?? null)})`);
  if (!optsOk) continue;   // never start a browser that could sound
  const browser = await chromium.launch(muted(options));
  const run = { name };
  try {
    const cdp = await browser.newBrowserCDPSession();
    const argv = await assertMuted(cdp).catch(e => { check(false, `${name}: ${e.message}`); return null; });
    if (argv) check(true, `${name}: Browser.getBrowserCommandLine has ${MUTE_AUDIO} (${argv.length} args)`);
    run.argv = argv;

    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
    await context.route('**/*', route);
    const page = await context.newPage();
    await page.goto(`${o}${pre}frontier/index.html`);
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
    // a WebAudio tone started BY the gesture (the autoplay rule), so there is an output stream even if the bed is slow
    await page.evaluate(() => addEventListener('pointerdown', () => { const C = new AudioContext(); const g = C.createGain(); g.gain.value = 0.05; const s = C.createOscillator(); s.connect(g).connect(C.destination); s.start(); globalThis.__muteProbe = C; }, { once: true, capture: true }));
    await page.mouse.click(640, 6);   // the gesture smoke-bgm uses (the top bar background): the title bed starts
    let music = null;
    for (let i = 0; i < 60; i++) {
      music = await page.evaluate(() => { const m = globalThis.__fxMusic, e = m?.element; return { state: m?.state ?? null, t: e?.currentTime ?? 0, paused: e?.paused ?? true, ctx: globalThis.__muteProbe?.state, ctxT: globalThis.__muteProbe?.currentTime ?? 0 }; });
      if (music.state === 'title_menu' && music.t > 0.3 && !music.paused && music.ctx === 'running') break;
      await sleep(150);
    }
    check(music.state === 'title_menu' && music.t > 0.3 && !music.paused, `${name}: the demo's music plays (${JSON.stringify(music)})`);
    check(music.ctx === 'running' && music.ctxT > 0.2, `${name}: a WebAudio context renders (${music.ctx}, ${music.ctxT.toFixed(2)} s)`);

    // the browser's processes, sampled for ~3 s while the sound plays (an audio service may start late or be restarted)
    const seen = new Map();   // pid → {type, cmd}
    for (let i = 0; i < 15; i++) {
      const { processInfo } = await cdp.send('SystemInfo.getProcessInfo');
      const lines = cmdlines(processInfo.map(p => p.id));
      for (const p of processInfo) if (lines.has(p.id)) seen.set(p.id, { type: p.type, cmd: lines.get(p.id) });
      await sleep(200);
    }
    const procs = [...seen.entries()].map(([pid, p]) => ({ pid, type: p.type, mute: hasMute(p.cmd), audio: AUDIO_SERVICE.test(p.cmd) }));
    run.processes = procs;
    const browserProc = procs.filter(p => p.type === 'browser');
    const audio = procs.filter(p => p.audio);
    say(`     processes: ${procs.map(p => `${p.type}${p.audio ? '(audio)' : ''}:${p.pid}${p.mute ? '+mute' : ''}`).join(' ')}`);
    check(browserProc.length === 1 && browserProc[0].mute, `${name}: the browser process's own command line (ps) has ${MUTE_AUDIO}`);
    check(audio.every(p => p.mute), `${name}: every audio service has ${MUTE_AUDIO} (${audio.length} seen: ${audio.map(p => `${p.pid}${p.mute ? '+mute' : ' UNMUTED'}`).join(' ') || 'none'})`);
    run.audioServices = audio.length;
    // Linux (CI, run 46674165552): the audio service runs out of process and is seen every time, so it must be — a
    // check over zero services would pass on nothing. Elsewhere (macOS, where a host tool may kill it) a note only.
    if (process.platform === 'linux') check(audio.length >= 1, `${name}: the audio service was seen while the sound played (${audio.length})`);
    else if (!audio.length) say(`     note: no out-of-process audio service seen on ${process.platform}; the browser process's ${MUTE_AUDIO} is checked above`);
  } finally { await browser.close(); }
  out.runs.push(run);
}

out.fails = fails;
if (opt.json) writeFileSync(opt.json, JSON.stringify(out, null, 2));
say(fails.length ? `\n${fails.length} FAIL` : '\nall muted checks passed');
process.exit(fails.length ? 1 : 0);
