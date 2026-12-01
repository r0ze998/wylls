# Every browser starts muted

Owner rule (r0ze 2026-12-01): the demo's music must not play out loud while people work on the repository. Every
browser this repository starts — Playwright, a Chrome started by hand for CDP, a shell or workflow command line —
gets `--mute-audio`. Only a check whose purpose is the sound itself may play it, briefly, with its reason written down.
Since PR #412.

## How to start a browser

Use [`muted.mjs`](muted.mjs):

```js
import { muted, chromeArgs } from '<repo>/scripts/browser/muted.mjs';

const browser = await chromium.launch(muted({ headless: true }));                 // Playwright launch options
const ctx = await chromium.launchPersistentContext(dir, muted({ viewport }));     // the same for a persistent context
spawn(CHROME, chromeArgs(['--headless=new', `--remote-debugging-port=${port}`])); // a raw Chrome for CDP
```

- `muted(options)` returns the options with `--mute-audio` added to `args` once; every other option and argument is
  kept as given.
- `chromeArgs(args)` returns the argument list with `--mute-audio` added once.
- CommonJS files that cannot import the module, Python scripts and shell scripts write `--mute-audio` themselves.

Why the flag is written out even though Playwright already mutes: Playwright adds `--mute-audio` in headless mode
only. A headed run (`--headed`), `ignoreDefaultArgs` or a raw Chrome started by hand gets no flag.

## The one way out

```js
chromium.launch(muted({ headless: false }, { audible: 'listen to the title music by ear (manual, short)' }));
```

`audible` must be a non-empty reason (else `muted()` throws). The launch then has no `--mute-audio`, and every launch
prints `[browser audio ON] <reason>` on stderr. No test in CI uses it: the music checks (`demo/smoke-bgm.mjs`) read the
player's state, gain and position, not the sound.

## The CI check

`node scripts/ci/browser-mute.mjs` runs in the `browser-smoke` job (step "Every browser start is muted (static scan and
its own tests; no browser)") together with its tests (`scripts/ci/browser-mute.test.mjs`, 7 tests, through
`scripts/ci/node-keyfree.sh`). It reads the tracked files (`git ls-files`) and fails, naming file and line, on:

- JS/TS (`.js .mjs .cjs .ts .mts .cts`): a `chromium` / `firefox` / `webkit` / `browserType` `.launch(`,
  `.launchPersistentContext(` or `.launchServer(` call whose argument text contains neither `muted(` nor `--mute-audio`;
- Python: the same receivers (`browser_type` for `browserType`) with `.launch(`, `.launch_persistent_context(` or
  `.launch_server(`;
- JS/TS and Python: a `spawn` / `spawnSync` / `exec*` / `execFile*` / `execa` / `Popen` / `run` / `check_call` /
  `check_output` call whose argument text names `--headless` or `--remote-debugging-port` but not `chromeArgs(`,
  `MUTE_AUDIO` or `--mute-audio`;
- shell scripts and workflow files (`.sh .bash .yml .yaml`): a command line (with its `\` continuations; comment
  lines skipped) that names `--headless` or `--remote-debugging-port` without `--mute-audio`.

Each `audible` opt-out passes but is printed with its reason. Not scanned: `*.patch`, `docs/`, `node_modules/`, the
checker, its test and `muted.mjs` itself. Run it on chosen files with `node scripts/ci/browser-mute.mjs FILE…`.

What the scan does not see (review these by hand): it reads only the text inside the call's parentheses, so a raw
browser whose flags sit in a variable (`const a = ['--headless']; spawn(chrome, a)`) is not checked, and any argument
text containing `muted(` passes, whatever that call does; a launch through another receiver name
(`pw[name].launch(…)`) is not seen; a Playwright test-runner config (`use.launchOptions`) is not a launch call (the
repository has no `playwright.config` today).
