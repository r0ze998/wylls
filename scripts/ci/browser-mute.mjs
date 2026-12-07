// Every browser this repository starts is muted (r0ze 2026-12-01: workers' headless Chromium played the demo BGM out
// loud). A static scan of the tracked sources; fails (exit 1) naming each browser start it cannot see muted. Comments do
// not count (neither as a launch nor as `--mute-audio`); `--mute-audio` counts only as a whole string literal.
//   JS/TS (any receiver: `pw.chromium`, `bt`, `browserType`, `puppeteer`, a helper's parameter …):
//     - `.launch(` / `.launchPersistentContext(` / `.launchServer(` (also `x['launch'](`): its options argument must BE
//       a `muted(…)` call, or an object literal (no `...spread`) whose `args: [ … ]` holds the literal '--mute-audio'.
//       (`this.launch(` in a file that defines its own `launch(…) {` method is not a browser.)
//     - those methods (and connectOverCDP) taken as a value — `.launch.bind(…)`, `const L = chromium.launch`,
//       `const { launch } = chromium`, `bt['launch']` without a call, a string 'launch' in a browser file;
//     - connectOverCDP / `chromium|firefox|webkit|puppeteer|browserType.connect(`: that browser was started elsewhere,
//       so the file must check it at run time with `assertMuted(` (scripts/browser/muted.mjs);
//     - in that literal-object form, an `ignoreDefaultArgs` other than `true` / `false` / a literal list without
//       '--mute-audio' (muted() itself takes '--mute-audio' out of such a list);
//     - `audible:` whose reason is not a string literal (the opt-out list must show the reason);
//     - a raw browser started by hand (spawn/execFile/exec/…): the call (and the variables it names, one level) names
//       `--headless` / `--remote-debugging-port` or a Chrome binary, without `chromeArgs(` / '--mute-audio'; and any
//       file that has such a flag in a string literal and a spawn-like call but no `chromeArgs(` / MUTE_AUDIO /
//       '--mute-audio' anywhere (args built elsewhere in the file);
//     - `muted(` / `chromeArgs(` / `assertMuted(` must be the helper's: imported from scripts/browser/muted.mjs and not
//       redefined in the file;
//     - a string that runs a browser app (`open -a "Google Chrome"`, a Chrome binary path) or Playwright's headed CLI
//       (`playwright open|cr|ff|wk|codegen`) without --mute-audio.
//   Python: the same launch methods (snake_case) need '--mute-audio' in their arguments; connect_over_cdp is refused;
//     ignore_default_args likewise; a hand-started browser (Popen/run/…) as above.
//   Shell scripts and workflow files: a command line (with its `\` continuations) that names `--headless` /
//     `--remote-debugging-port`, runs a Chrome binary (`$CHROME`, chrome-headless-shell, google-chrome, chromium,
//     …/Google Chrome), `open -a <browser>` or `playwright open|cr|ff|wk|codegen`, without --mute-audio.
//   Also shell lines: Makefile / *.mk / Dockerfile / package.json (its scripts) / *.fish. In a literal options object a
//     computed key, an accessor, a method or a 2nd `args` / `ignoreDefaultArgs` is refused; muted/chromeArgs/assertMuted
//     must be imported from the helper's real path (resolved) and not shadowed (import from elsewhere, destructuring, a
//     parameter); spawn argv split into strings is joined before the `open -a` / headed Playwright check (verify-pr415).
// Not seen (a static scan): code built at run time (`eval`, `pw['laun'+'ch']`, `chromium[`${m}ch`]`), a browser started
// by a program outside the repository, a program from an env var with no browser flag (`spawn(process.env.X, [url])`),
// `.connect(` on a renamed receiver, a shell variable not named CHROME*, `open <url>` (the default browser), Playwright
// Test's config/fixtures (`launchOptions`, `use: { headless: false }`) and selenium/webdriverio — none in the repo today. The runtime belt (permutation-gateway/demo/smoke-muted.mjs, CI) checks real launches over CDP.
// The only way out is muted(options, { audible: '<why this check needs the sound>' }); each one is listed (not failed).
//   node scripts/ci/browser-mute.mjs            (scan the tree: git ls-files)
//   node scripts/ci/browser-mute.mjs FILE...    (scan these files, relative to the current directory)
// Not scanned: *.patch (archived patches), docs/, node_modules/, this checker, its test and the helper.
import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const METHODS = 'launch|launchPersistentContext|launchServer';
const PY_METHODS = 'launch|launch_persistent_context|launch_server';
const SPAWN = /\b(?:spawn|spawnSync|execFile|execFileSync|exec|execSync|execa|execaSync|fork|Popen|run|call|check_call|check_output|system)\s*\(/g;
const RAW_FLAG = /--headless\b|--remote-debugging-port\b/;
// a Chrome/Chromium/Edge/Brave binary (or the conventional $CHROME variable) named as a program
const BROWSER_BIN = /chrome-headless-shell|google-chrome|chromium-browser|chrome-linux\/chrome|Google Chrome\.app|Chromium\.app|Brave Browser|msedge|\bCHROME(?:_BIN|_PATH)?\b/;
const OPEN_APP = /\bopen\s+(?:-[a-zA-Z]+\s+)*-[a-zA-Z]*a\s+["']?(?:Google Chrome|Chromium|Brave Browser|Microsoft Edge|Firefox|Arc|Safari|Opera|Vivaldi)/;
const PW_HEADED = /\bplaywright(?:-core)?\s+(?:(?:open|cr|ff|wk|codegen)\b|test\b[^\n]*--(?:headed|debug|ui)\b)/;
const MUTE_WORD = /--mute-audio(?![\w-])/;
// (test-gaps-29: scripts/browser/mute-belt.mjs wraps BrowserType.launch by name to check every started browser at run time;
//  it starts none itself. Skipped by its path only: the same text anywhere else is refused, mute-belt.test.mjs)
const SKIP = [/\.patch$/, /^docs\//, /(^|\/)node_modules\//, /^scripts\/ci\/browser-mute(\.test)?\.mjs$/, /^scripts\/browser\/muted\.mjs$/, /^scripts\/browser\/mute-belt\.mjs$/];
const KINDS = [[/\.(?:m?js|cjs|jsx|ts|mts|cts|tsx)$/, 'js'], [/\.py$/, 'py'], [/\.(?:sh|bash|zsh|fish|ya?ml)$|(?:^|\/)(?:Makefile|GNUmakefile|[\w.-]+\.mk|package\.json|Dockerfile)$/, 'sh']];
const HELPER_PATH = /scripts\/browser\/muted\.mjs['"`]/;
const BROWSER_MODULE = /(['"`])(?:playwright(?:-core|-chromium|-firefox|-webkit|-extra)?|@playwright\/test|puppeteer(?:-core|-extra)?|selenium-webdriver|webdriverio)\1/;

const realOr = p => { try { return realpathSync(p); } catch { return resolve(p); } };
const HELPER_FILE = realOr(resolve(dirname(fileURLToPath(import.meta.url)), '../browser/muted.mjs'));
export const kindOf = file => KINDS.find(([re]) => re.test(file))?.[1] ?? null;
const lineAt = (src, i) => src.slice(0, i).split('\n').length;

/** The source with comments blanked (same length, newlines kept) and the string literals found ({at, end, q, text}). */
export function lex(src, kind) {
  const out = src.split(''), strings = [];
  const blank = (a, b) => { for (let k = a; k < b; k++) if (out[k] !== '\n') out[k] = ' '; };
  let i = 0, prev = '';   // prev: the last significant character outside strings/comments (for the regex rule)
  while (i < src.length) {
    const c = src[i], d = src[i + 1];
    if (kind === 'js' && c === '/' && d === '/') { const e = src.indexOf('\n', i); const end = e < 0 ? src.length : e; blank(i, end); i = end; continue; }
    if (kind === 'js' && c === '/' && d === '*') { const e = src.indexOf('*/', i + 2); const end = e < 0 ? src.length : e + 2; blank(i, end); i = end; continue; }
    if (kind === 'py' && c === '#') { const e = src.indexOf('\n', i); const end = e < 0 ? src.length : e; blank(i, end); i = end; continue; }
    if (kind === 'js' && c === '/' && (prev === '' || /[(,=:[!&|?{};+\-*%<>~^]/.test(prev))) {   // a regex literal
      let j = i + 1, cls = false;
      for (; j < src.length && src[j] !== '\n'; j++) { if (src[j] === '\\') { j++; continue; } if (src[j] === '[') cls = true; else if (src[j] === ']') cls = false; else if (src[j] === '/' && !cls) break; }
      i = j + 1; prev = '/'; continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      const triple = kind === 'py' && src.startsWith(c.repeat(3), i);
      const close = triple ? c.repeat(3) : c;
      let j = i + close.length, text = '';
      while (j < src.length) {
        if (src[j] === '\\') { text += src.slice(j, j + 2); j += 2; continue; }
        if (src.startsWith(close, j)) break;
        if (!triple && c !== '`' && src[j] === '\n') break;
        if (c === '`' && src[j] === '$' && src[j + 1] === '{') {   // keep ${…} expressions as code text in the string
          let depth = 1, k = j + 2; for (; k < src.length && depth; k++) { if (src[k] === '{') depth++; else if (src[k] === '}') depth--; }
          text += src.slice(j, k); j = k; continue;
        }
        text += src[j]; j++;
      }
      const end = Math.min(src.length, j + close.length);
      strings.push({ at: i, end, q: c, text });
      i = end; prev = c; continue;
    }
    if (!/\s/.test(c)) prev = c;
    i++;
  }
  return { code: out.join(''), strings };
}

/** The argument text of the call whose `(` ends at `open` (balanced brackets, quotes skipped) and where it ends. */
function callArgs(src, open) {
  let depth = 1, j = open, q = null;
  for (; j < src.length && depth; j++) {
    const c = src[j];
    if (q) { if (c === '\\') j++; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === '`') q = c; else if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) depth--;
  }
  return src.slice(open, depth ? src.length : j - 1);
}

/** Top-level comma-separated parts of an argument text. */
function splitTop(text) {
  const parts = []; let depth = 0, q = null, start = 0;
  for (let j = 0; j < text.length; j++) {
    const c = text[j];
    if (q) { if (c === '\\') j++; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === '`') q = c;
    else if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) depth--;
    else if (c === ',' && depth === 0) { parts.push(text.slice(start, j)); start = j + 1; }
  }
  parts.push(text.slice(start));
  return parts.map(p => p.trim()).filter(p => p !== '');
}

const isLiteral = s => /^(['"])(?:\\.|(?!\1).)*\1$/.test(s) || /^`[^`$]*`$/.test(s);
const hasMuteLiteral = s => /(['"`])--mute-audio\1/.test(s);

/** Is a launch's options argument muted: `muted(…)` itself, or `{ …, args: [ …'--mute-audio'… ] }` with no spread. */
function optionsMuted(arg) {
  if (arg === undefined) return false;
  const a = arg.replace(/^await\s+/, '');
  const m = /^muted\s*\(/.exec(a);
  if (m) return callArgs(a, m[0].length).length + m[0].length + 1 === a.length;   // the whole argument is the call
  if (!a.startsWith('{') || !a.endsWith('}')) return false;
  const props = splitTop(a.slice(1, -1));
  if (props.some(p => p.startsWith('...'))) return false;
  // a computed key (`[k]: …`), an accessor (`get ignoreDefaultArgs() {…}`) or a method can set args / ignoreDefaultArgs
  // where this text check cannot see it (verify-pr415)
  if (props.some(p => /^(?:\[|(?:get|set|async)\s|\*)/.test(p) || /^[A-Za-z_$][\w$]*\s*\(/.test(p))) return false;
  const argsProps = props.filter(p => /^['"]?args['"]?\s*(?::|$)/.test(p));
  if (argsProps.length !== 1 || !/^args\s*:/.test(argsProps[0])) return false;   // a 2nd `args:` would win (verify-pr415)
  const args = argsProps[0];
  // without muted() nothing strips '--mute-audio' from ignoreDefaultArgs (Playwright drops it from args too: verify-pr412)
  for (const ignore of props.filter(p => /^['"]?ignoreDefaultArgs\b/.test(p))) {   // every one: a later key wins
    if (/^['"]?ignoreDefaultArgs['"]?\s*:\s*(?:true|false)$/.test(ignore)) continue;
    const v = ignore.replace(/^['"]?ignoreDefaultArgs['"]?\s*:?\s*/, '');
    if (!(v.startsWith('[') && v.endsWith(']') && splitTop(v.slice(1, -1)).every(e => isLiteral(e) && !/^(['"`])--mute-audio\1$/.test(e)))) return false;
  }
  const v = args.replace(/^args\s*:\s*/, '');
  return v.startsWith('[') && v.endsWith(']') && splitTop(v.slice(1, -1)).some(e => /^(['"`])--mute-audio\1$/.test(e));
}

/** The declaration text of `name` (const/let/var NAME = … up to the statement's end), for one level of resolution. */
function declOf(code, name) {
  const re = new RegExp(`\\b(?:const|let|var)\\s+${name.replace(/\$/g, '\\$')}\\s*=`, 'g');
  let text = '';
  for (const m of code.matchAll(re)) {
    let j = m.index + m[0].length, depth = 0, q = null;
    for (; j < code.length; j++) {
      const c = code[j];
      if (q) { if (c === '\\') j++; else if (c === q) q = null; continue; }
      if (c === '"' || c === "'" || c === '`') q = c; else if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) depth--;
      else if ((c === ';' || c === '\n') && depth <= 0) break;
    }
    text += ' ' + code.slice(m.index, j);
  }
  return text;
}

function scanJs(src, bad, audible, file) {
  // the helper import: resolved against the file when the scan knows it; else (unit tests) by its path's end
  const isHelper = spec => file && spec.startsWith('.') ? realOr(resolve(dirname(file), spec)) === HELPER_FILE : /(?:^|\/)scripts\/browser\/muted\.mjs$|^\.\.?\/browser\/muted\.mjs$/.test(spec);
  const { code, strings } = lex(src, 'js');
  const flag = (i, what) => bad.push({ line: lineAt(src, i), what });
  const inString = i => strings.some(s => i > s.at && i < s.end - 1);
  const all = re => [...code.matchAll(re)].filter(m => !inString(m.index));
  const has = re => all(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g')).length > 0;
  const bare = (() => { const b = code.split(''); for (const s of strings) for (let k = s.at + 1; k < s.end - 1; k++) if (b[k] !== '\n') b[k] = ' '; return b.join(''); })();
  const browserFile = BROWSER_MODULE.test(code) || has(/\b(?:chromium|firefox|webkit|puppeteer)\s*[.[]/);
  const ownLaunch = has(/(?:^|[\s;{}])(?:async\s+)?launch\s*\([^()]*\)\s*\{/m) || has(/\blaunch\s*[:=]\s*(?:async\s*)?(?:function|\()/);

  // 1. launches, by name (dot or bracket form), any receiver
  const call = new RegExp(`(?:\\.\\s*(${METHODS})|\\[\\s*(['"\`])(${METHODS})\\2\\s*\\])\\s*\\(`, 'g');
  for (const m of all(call)) {
    const method = m[1] ?? m[3];
    const before = code.slice(Math.max(0, m.index - 12), m.index);
    if (method === 'launch' && /\bthis\s*$/.test(before) && ownLaunch) continue;
    const parts = splitTop(callArgs(code, m.index + m[0].length));
    const opts = parts[method === 'launchPersistentContext' ? 1 : 0];
    if (!optionsMuted(opts)) flag(m.index, `.${method}(…) whose options are not muted(…) (or { args: ['--mute-audio'] })`);
  }
  // 2. the methods taken as a value
  for (const m of all(new RegExp(`\\.\\s*(${METHODS}|connectOverCDP)\\b(?!\\s*\\()`, 'g'))) {
    const before = code.slice(Math.max(0, m.index - 12), m.index);
    if (m[1] === 'launch' && /\bthis\s*$/.test(before) && ownLaunch) continue;
    if (m[1] === 'launch' && !browserFile && !/^\s*\.\s*(?:bind|call|apply)\b/.test(code.slice(m.index + m[0].length))) continue;
    flag(m.index, `.${m[1]} taken as a value (alias/bind): call it with muted(…) instead`);
  }
  for (const m of all(new RegExp(`\\{[^{}]*\\b(${METHODS}|connectOverCDP)\\b[^{}]*\\}\\s*=(?!=)`, 'g'))) {
    if (m[1] === 'launch' && !browserFile) continue;
    flag(m.index, `${m[1]} destructured from a browser type (an alias)`);
  }
  if (browserFile) {
    const name = new RegExp(`^(?:${METHODS}|connectOverCDP)$`);
    for (const s of strings) {   // x['launch'](…) is a call (rule 1); any other use is a computed launch
      if (name.test(s.text) && !/^\s*\]\s*\(/.test(code.slice(s.end, s.end + 8))) flag(s.at, `the browser method '${s.text}' named in a string (a computed launch)`);
    }
  }
  // 2b. launch/connect imported bare from a browser module (puppeteer's `import { launch, connect } from 'puppeteer'`)
  for (const m of all(/\b(?:import\s*\{([^}]*)\}\s*from|(?:const|let|var)\s*\{([^}]*)\}\s*=\s*(?:await\s+import|require)\s*\()\s*(['"`])([^'"`]+)\3/g)) {
    if (BROWSER_MODULE.test(`'${m[4]}'`) && /(?:^|[\s,])(?:launch|connect|launchPersistentContext|launchServer|connectOverCDP)\b(?!\s*:)/.test(m[1] ?? m[2])) flag(m.index, `launch/connect imported bare from '${m[4]}' (call it on the module, muted)`);
  }
  // 3. a browser started elsewhere
  for (const m of all(/\bconnectOverCDP\s*\(|\b(?:chromium|firefox|webkit|puppeteer|browserType)\s*\.\s*connect\s*\(/g)) {
    if (!has(/\bassertMuted\s*\(/)) flag(m.index, 'connects to a browser started elsewhere without assertMuted(browser)');
  }
  // 5. audible reasons are literal
  for (const m of all(/\baudible\s*:\s*/g)) {
    const rest = code.slice(m.index + m[0].length);
    const lit = /^(['"])((?:\\.|(?!\1).)*)\1\s*[,})]/.exec(rest) ?? /^(`)([^`$]*)`\s*[,})]/.exec(rest);
    if (lit) audible.push({ line: lineAt(src, m.index), why: lit[2] });
    else flag(m.index, 'audible: needs a literal reason (it is listed by this scan)');
  }
  // 6. a raw browser started by hand
  const muteRaw = t => /\bchromeArgs\s*\(/.test(t) || hasMuteLiteral(t);
  for (const m of all(SPAWN)) {
    const args = callArgs(code, m.index + m[0].length);
    const names = [...new Set(args.match(/[A-Za-z_$][\w$]*/g) ?? [])];
    const resolved = args + names.map(n => declOf(code, n)).join(' ');
    const program = splitTop(args)[0] ?? '';
    const programDecl = /^[A-Za-z_$][\w$]*$/.test(program) ? declOf(code, program) : '';
    const browser = RAW_FLAG.test(resolved) || BROWSER_BIN.test(program) || BROWSER_BIN.test(programDecl);
    if (browser && !muteRaw(resolved)) flag(m.index, `a browser started by hand (${m[0].replace(/\s+/g, '')}…) without chromeArgs(…) / --mute-audio`);
    // verify-pr415: `spawn('open', ['-a', 'Google Chrome', url])` / `spawn('npx', ['playwright', 'test', '--headed'])`
    const words = [...resolved.matchAll(/(['"`])((?:\\.|(?!\1).)*)\1/g)].map(w => w[2]).join(' ');
    if (!browser && (OPEN_APP.test(words) || PW_HEADED.test(words)) && !MUTE_WORD.test(words)) flag(m.index, `a browser app / headed Playwright started by hand (${m[0].replace(/\s+/g, '')}…) without --mute-audio`);
  }
  const fileMuted = has(/\bchromeArgs\s*\(|\bMUTE_AUDIO\b/) || strings.some(s => /^--mute-audio$/.test(s.text));
  if (!fileMuted && !bad.some(b => /started by hand/.test(b.what)) && has(/\b(?:spawn|spawnSync|execFile|execFileSync|exec|execSync|execa)\s*\(/)) {
    const s = strings.find(s => RAW_FLAG.test(s.text));
    if (s) flag(s.at, 'a browser flag in a file that starts processes, with no chromeArgs(…) / --mute-audio anywhere');
  }
  // 7. the helper is the real one (wherever a launch, spawn or connect leans on it)
  const leans = browserFile || has(/\b(?:chromeArgs|assertMuted)\s*\(/) || has(new RegExp(`(?:\\.\\s*(?:${METHODS})|\\])\\s*\\(\\s*[^()]*?\\bmuted\\s*\\(`));
  const usesHelper = has(/\b(?:muted|chromeArgs|assertMuted)\s*\(/);
  if (leans && usesHelper) {
    const specs = [...code.matchAll(/\b(?:from|import\s*\(|require\s*\()\s*(['"`])([^'"`]+)\1/g)].map(m => m[2]);
    if (!specs.some(isHelper)) flag(bare.search(/\b(?:muted|chromeArgs|assertMuted)\s*\(/), 'muted()/chromeArgs()/assertMuted() not imported from scripts/browser/muted.mjs');
    for (const m of all(/\b(?:function\s*\*?\s*(muted|chromeArgs|assertMuted)\b|(?:const|let|var)\s+(muted|chromeArgs|assertMuted)\s*=)/g)) flag(m.index, `${m[1] ?? m[2]} redefined in this file (only scripts/browser/muted.mjs's counts)`);
    // verify-pr415: the same names bound any other way — imported from another module, destructured, or a parameter
    const NAMES = /(?:^|[\s,{])(muted|chromeArgs|assertMuted)\s*(?=[,}=]|$)|\bas\s+(muted|chromeArgs|assertMuted)\b/;
    for (const m of all(/\bimport\s*\{([^}]*)\}\s*from\s*(['"`])([^'"`]+)\2/g)) if (!isHelper(m[3]) && NAMES.test(m[1])) flag(m.index, `muted()/chromeArgs()/assertMuted() imported from '${m[3]}', not scripts/browser/muted.mjs`);
    for (const m of all(/\b(?:const|let|var)\s*\{([^}]*)\}\s*=(?!=)/g)) if (NAMES.test(m[1])) flag(m.index, 'muted/chromeArgs/assertMuted destructured from something else (a shadow)');
    for (const m of all(/\bfunction\b\s*\*?\s*[\w$]*\s*\(([^()]*)\)|\(([^()]*)\)\s*=>|\b(muted|chromeArgs|assertMuted)\s*=>/g)) {
      const ps = m[1] ?? m[2];
      if (m[3] || (ps && /(?:^|[\s,{[])(?:\.\.\.)?(?:muted|chromeArgs|assertMuted)\s*(?=[,=})\]]|$)/.test(ps))) flag(m.index, 'muted/chromeArgs/assertMuted shadowed by a parameter');
    }
  }
  // 8. strings that run a browser app / Playwright's headed CLI
  for (const s of strings) {
    if ((OPEN_APP.test(s.text) || PW_HEADED.test(s.text)) && !MUTE_WORD.test(s.text)) flag(s.at, 'a command that opens a browser without --mute-audio');
  }
}

function scanPy(src, bad) {
  const { code, strings } = lex(src, 'py');
  const flag = (i, what) => bad.push({ line: lineAt(src, i), what });
  const all = re => [...code.matchAll(re)].filter(m => !strings.some(s => m.index > s.at && m.index < s.end - 1));
  for (const m of all(new RegExp(`(?:\\.\\s*(${PY_METHODS})|\\bgetattr\\s*\\([^,]+,\\s*(['"])(${PY_METHODS})\\2\\s*\\))\\s*\\(`, 'g'))) {
    const args = callArgs(code, m.index + m[0].length);
    if (!hasMuteLiteral(args)) flag(m.index, `${m[1] ?? m[3]}(…) without '--mute-audio' in its args`);
  }
  for (const m of all(new RegExp(`\\.\\s*(${PY_METHODS}|connect_over_cdp)\\b(?!\\s*\\()`, 'g'))) flag(m.index, `.${m[1]} taken as a value (an alias)`);
  for (const m of all(/\bconnect_over_cdp\s*\(/g)) flag(m.index, 'connects to a browser started elsewhere (not checkable here: launch it muted instead)');
  for (const m of all(/\bignore_default_args\s*=\s*/g)) {
    const rest = code.slice(m.index + m[0].length);
    if (/^(?:True|False)\b/.test(rest)) continue;
    if (rest.startsWith('[')) { const items = splitTop(callArgs(rest, 1)); if (items.every(isLiteral) && !items.some(e => /^(['"])--mute-audio\1$/.test(e))) continue; }
    flag(m.index, 'ignore_default_args that may drop --mute-audio');
  }
  for (const m of all(SPAWN)) {
    const args = callArgs(code, m.index + m[0].length);
    const names = [...new Set(args.match(/\b[A-Za-z_]\w*\b/g) ?? [])];
    const resolved = args + names.map(n => { const d = new RegExp(`^\\s*${n}\\s*=.*$`, 'gm'); return (code.match(d) ?? []).join(' '); }).join(' ');
    if ((RAW_FLAG.test(resolved) || BROWSER_BIN.test(splitTop(args)[0] ?? '')) && !hasMuteLiteral(resolved)) flag(m.index, `a browser started by hand (${m[0].replace(/\s+/g, '')}…) without '--mute-audio'`);
  }
  for (const s of strings) if ((OPEN_APP.test(s.text) || PW_HEADED.test(s.text)) && !MUTE_WORD.test(s.text)) flag(s.at, 'a command that opens a browser without --mute-audio');
}

function scanSh(src, bad) {
  const lines = src.split('\n');
  // a command position: line start, after ; & | && || $( ` exec/then/do/else/nohup/env/sudo, or VAR=x prefixes
  const AT_CMD = String.raw`(?:^|[;&|(\x60]|\$\(|\b(?:exec|then|do|else|nohup|env|sudo|command|time)\s)\s*(?:[A-Za-z_][\w]*=\S*\s+)*`;
  const RUN_BIN = new RegExp(`${AT_CMD}(?:"?\\$\\{?CHROME(?:_BIN|_PATH)?\\}?"?|"?[^\\s"']*(?:chrome-headless-shell|google-chrome(?:-stable)?|chromium(?:-browser)?|chrome-linux/chrome)"?|"[^"]*(?:Google Chrome|Chromium)\\.app/Contents/MacOS/[^"]*"|\\S*Google\\\\ Chrome\\.app/Contents/MacOS/\\S*)(?=\\s|$)`, 'm');
  for (let i = 0; i < lines.length; i++) {
    let cmd = lines[i], k = i;
    while (/\\\s*$/.test(lines[k]) && k + 1 < lines.length) cmd += '\n' + lines[++k];
    const live = cmd.split('\n').filter(l => !/^\s*#/.test(l)).map(l => l.replace(/\s#.*$/, '')).join('\n');
    const quiet = /^\s*(?:echo|printf|say|log|warn|die|grep|rg|sed|awk|test|\[)\b/.test(live) || /^\s*-?\s*(?:name|description|#)\s*:/.test(live);
    const browser = RAW_FLAG.test(live) || RUN_BIN.test(live) || OPEN_APP.test(live) || PW_HEADED.test(live);
    if (live.trim() && !quiet && browser && !MUTE_WORD.test(live)) bad.push({ line: i + 1, what: 'a browser command line without --mute-audio' });
    i = k;
  }
}

/** Problems ({line, what}) and audible opt-outs ({line, why}) in one source text. */
export function scanSource(src, kind, file) {
  const bad = [], audible = [];
  if (kind === 'js') scanJs(src, bad, audible, file);
  else if (kind === 'py') scanPy(src, bad);
  else if (kind === 'sh') scanSh(src, bad);
  bad.sort((a, b) => a.line - b.line);
  return { bad, audible };
}

export function scanFiles(root, files) {
  const bad = [], audible = [];
  for (const f of files) {
    const kind = kindOf(f);
    if (!kind || SKIP.some(re => re.test(f))) continue;
    let src; try { src = readFileSync(resolve(root, f), 'utf8'); } catch { continue; }
    const r = scanSource(src, kind, realOr(resolve(root, f)));
    bad.push(...r.bad.map(x => ({ file: f, ...x }))); audible.push(...r.audible.map(x => ({ file: f, ...x })));
  }
  return { bad, audible };
}

// realpath on both sides: through a symlinked path (macOS /tmp → /private/tmp) a plain compare was false, and the scan
// then printed nothing and exited 0 (test-gaps-27)
if (process.argv[1] && realOr(process.argv[1]) === realOr(fileURLToPath(import.meta.url))) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
  const named = process.argv.slice(2);
  const files = named.length ? named : execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);
  const { bad, audible } = scanFiles(named.length ? process.cwd() : root, files);
  for (const a of audible) console.log(`audible (opted out): ${a.file}:${a.line}: ${a.why}`);
  if (bad.length) {
    console.error(`browser-mute: ${bad.length} browser start(s) not seen muted:`);
    for (const b of bad) console.error(`  ${b.file}:${b.line}: ${b.what}`);
    console.error('Wrap Playwright launch options in muted(...), hand-started Chrome arguments in chromeArgs(...), and check a browser you connect to with assertMuted(...), all from scripts/browser/muted.mjs.');
    process.exit(1);
  }
  console.log(`browser-mute: every browser start is muted (${files.length} files listed, ${audible.length} audible opt-out(s))`);
}
