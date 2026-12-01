// Every browser this repository starts is muted (r0ze 2026-12-01: workers' headless Chromium played the demo BGM out
// loud). A static scan of the tracked sources; fails (exit 1) naming each browser start without `--mute-audio`:
//   - JS/TS: chromium|firefox|webkit|browserType .launch( / .launchPersistentContext( / .launchServer( whose argument
//     text has neither `muted(` (scripts/browser/muted.mjs) nor the literal `--mute-audio`;
//   - Python: the same receivers' .launch( / .launch_persistent_context( / .launch_server( ;
//   - a raw browser started by hand (spawn/execFile/... whose arguments name `--headless` or `--remote-debugging-port`)
//     without `chromeArgs(` / `MUTE_AUDIO` / `--mute-audio`; in shell scripts and workflow files, a command line (with its
//     `\` continuations) naming either flag without `--mute-audio`.
// The only way out is muted(options, { audible: '<why this check needs the sound>' }); each one is listed (not failed).
//   node scripts/ci/browser-mute.mjs            (scan the tree: git ls-files)
//   node scripts/ci/browser-mute.mjs FILE...    (scan these files, relative to the current directory)
// Not scanned: *.patch (archived patches), docs/, node_modules/, this checker, its test and the helper.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const LAUNCH_JS = /\b(?:chromium|firefox|webkit|browserType)\s*\.\s*(?:launch|launchPersistentContext|launchServer)\s*\(/g;
const LAUNCH_PY = /\b(?:chromium|firefox|webkit|browser_type)\s*\.\s*(?:launch|launch_persistent_context|launch_server)\s*\(/g;
const SPAWN = /\b(?:spawn|spawnSync|execFile|execFileSync|exec|execSync|execa|Popen|run|check_call|check_output)\s*\(/g;
const RAW_FLAG = /--headless\b|--remote-debugging-port\b/;
const MUTE_JS = /muted\s*\(|--mute-audio/;
const MUTE_RAW = /chromeArgs\s*\(|MUTE_AUDIO|--mute-audio/;
const SKIP = [/\.patch$/, /^docs\//, /(^|\/)node_modules\//, /^scripts\/ci\/browser-mute(\.test)?\.mjs$/, /^scripts\/browser\/muted\.mjs$/];
const KINDS = [[/\.(?:m?js|cjs|ts|mts|cts)$/, 'js'], [/\.py$/, 'py'], [/\.(?:sh|bash|ya?ml)$/, 'sh']];

export const kindOf = file => KINDS.find(([re]) => re.test(file))?.[1] ?? null;
const lineAt = (src, i) => src.slice(0, i).split('\n').length;

/** The argument text of the call whose `(` ends at `open` (balanced parentheses, quotes skipped). */
function callArgs(src, open) {
  let depth = 1, j = open, q = null;
  for (; j < src.length && depth; j++) {
    const c = src[j];
    if (q) { if (c === '\\') j++; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === '`') q = c; else if (c === '(') depth++; else if (c === ')') depth--;
  }
  return src.slice(open, depth ? src.length : j - 1);
}

/** Problems ({line, what}) and audible opt-outs ({line, why}) in one source text. */
export function scanSource(src, kind) {
  const bad = [], audible = [];
  if (kind === 'js' || kind === 'py') {
    for (const m of src.matchAll(kind === 'js' ? LAUNCH_JS : LAUNCH_PY)) {
      const args = callArgs(src, m.index + m[0].length);
      if (!MUTE_JS.test(args)) bad.push({ line: lineAt(src, m.index), what: `${m[0].replace(/\s+/g, '')}…) without --mute-audio` });
      const a = /audible\s*:\s*(['"`])(.*?)\1/.exec(args);
      if (a) audible.push({ line: lineAt(src, m.index), why: a[2] });
    }
    for (const m of src.matchAll(SPAWN)) {
      const args = callArgs(src, m.index + m[0].length);
      if (RAW_FLAG.test(args) && !MUTE_RAW.test(args)) bad.push({ line: lineAt(src, m.index), what: `a browser started by hand (${m[0].replace(/\s+/g, '')}…) without --mute-audio` });
    }
  } else if (kind === 'sh') {
    const lines = src.split('\n');
    for (let i = 0; i < lines.length; i++) {
      let cmd = lines[i], k = i;
      while (/\\\s*$/.test(lines[k]) && k + 1 < lines.length) cmd += '\n' + lines[++k];
      if (!/^\s*#/.test(lines[i]) && RAW_FLAG.test(cmd) && !/--mute-audio/.test(cmd)) bad.push({ line: i + 1, what: 'a browser command line without --mute-audio' });
      i = k;
    }
  }
  return { bad, audible };
}

export function scanFiles(root, files) {
  const bad = [], audible = [];
  for (const f of files) {
    const kind = kindOf(f);
    if (!kind || SKIP.some(re => re.test(f))) continue;
    let src; try { src = readFileSync(resolve(root, f), 'utf8'); } catch { continue; }
    const r = scanSource(src, kind);
    bad.push(...r.bad.map(x => ({ file: f, ...x }))); audible.push(...r.audible.map(x => ({ file: f, ...x })));
  }
  return { bad, audible };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
  const named = process.argv.slice(2);
  const files = named.length ? named : execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);
  const { bad, audible } = scanFiles(named.length ? process.cwd() : root, files);
  for (const a of audible) console.log(`audible (opted out): ${a.file}:${a.line}: ${a.why}`);
  if (bad.length) {
    console.error(`browser-mute: ${bad.length} browser start(s) without --mute-audio:`);
    for (const b of bad) console.error(`  ${b.file}:${b.line}: ${b.what}`);
    console.error('Wrap Playwright launch options in muted(...) and hand-started Chrome arguments in chromeArgs(...) from scripts/browser/muted.mjs.');
    process.exit(1);
  }
  console.log(`browser-mute: every browser start is muted (${files.length} files listed, ${audible.length} audible opt-out(s))`);
}
