# Every browser starts muted

Owner rule (r0ze 2026-12-01): the demo's music must not play out loud while people work on the repository. Every
browser this repository starts — Playwright, a Chrome started by hand for CDP, a shell or workflow command line —
gets `--mute-audio`. Only a check whose purpose is the sound itself may play it, briefly, with its reason written down.
Since PR #412 (scan hardened and runtime check added in #415).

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
- `await assertMuted(browser)` (since #415) reads the command line of a browser this code only connects to
  (`connectOverCDP`, `puppeteer.connect`) over CDP and throws unless it has `--mute-audio`.
- `muted()` also takes `--mute-audio` out of an `ignoreDefaultArgs` array (since #415).
- CommonJS files that cannot import the module, Python scripts and shell scripts write `--mute-audio` themselves.

Why the flag is written out even though Playwright already mutes: Playwright adds `--mute-audio` in headless mode
only. A headed run (`--headed`), `ignoreDefaultArgs` or a raw Chrome started by hand gets no flag.

## The one way out

```js
chromium.launch(muted({ headless: false }, { audible: 'listen to the title music by ear (manual, short)' }));
```

`audible` must be a non-empty reason (else `muted()` throws). The launch then has no `--mute-audio`, and every launch
prints `[browser audio ON] <reason>` on stderr. No test in CI uses it: the music checks (`permutation-gateway/demo/smoke-bgm.mjs`) read the
player's state, gain and position, not the sound.

## The CI check

`node scripts/ci/browser-mute.mjs` runs in the `browser-smoke` job (step "Every browser start is muted (static scan and
its own tests; no browser)") together with its tests (`scripts/ci/browser-mute.test.mjs`, 17 tests, through
`scripts/ci/node-keyfree.sh`) and, since #419, the runtime belt's tests (`scripts/ci/mute-belt.test.mjs`, 5 tests; "The
runtime belt" below). It reads the tracked files (`git ls-files`) as code — comments and string contents
count neither as a launch nor as `--mute-audio`, and `--mute-audio` counts only as a whole string literal — and fails,
naming file and line, on (since #415; the full list is the comment at the top of `browser-mute.mjs`):

- JS/TS: a `.launch(` / `.launchPersistentContext(` / `.launchServer(` (also `x['launch'](`) on any receiver whose
  options argument is not a `muted(…)` call or an object literal (no `...spread`) whose `args` holds `'--mute-audio'`;
- those methods (and `connectOverCDP`) taken as a value: `.bind`, assignment, destructuring, a method name in a string;
- `connectOverCDP` / `.connect(` without `assertMuted(` in the file (a browser started elsewhere is checked at run time);
- an `audible:` reason that is not a string literal; a `muted(` / `chromeArgs(` / `assertMuted(` that is not imported
  from `scripts/browser/muted.mjs` or is redefined;
- a raw browser started by hand (`spawn` / `exec*` / `execa` / `fork` / `Popen` / `run` / …) whose call — or the
  variables it names, one level — names `--headless`, `--remote-debugging-port` or a Chrome binary without
  `chromeArgs(` / `'--mute-audio'`, and a file with such a flag in a string and a spawn-like call but no mute anywhere;
- Python: the same launch methods (snake_case) without `'--mute-audio'`; `connect_over_cdp` is refused;
- shell, workflow, Makefile, Dockerfile and `package.json` scripts (and strings in code): a command line (with its `\`
  continuations) that names `--headless` / `--remote-debugging-port`, runs a Chrome binary (`$CHROME`,
  `chrome-headless-shell`, …), `open -a "Google Chrome"` or `playwright open|cr|ff|wk|codegen` without `--mute-audio`;
- more forms since #412 / #415: `playwright test` with `--headed`, `--debug` or `--ui`; Python `ignore_default_args`
  that may drop `--mute-audio`; `*.zsh`, `*.fish` and `*.mk` files are read as shell lines too. Not a browser:
  `this.launch(` in a file that defines its own `launch(…) {` method.

Each `audible` opt-out passes but is printed with its reason. Not scanned: `*.patch`, `docs/`, `node_modules/`, the
checker, its test, `muted.mjs` itself and `mute-belt.mjs` (it wraps `launch` by name to check browsers and starts none;
skipped by its path only). Run it on chosen files with `node scripts/ci/browser-mute.mjs FILE…`.

What the scan does not see (review these by hand): code built at run time (`eval`, `pw['laun'+'ch']`), a browser
started by a program outside the repository, a program from an env var with no browser flag
(`spawn(process.env.X, [url])`), `.connect(` on a renamed receiver, a shell variable not named `CHROME*`, `open <url>`
(the default browser), Playwright Test's config/fixtures (`launchOptions`) and selenium/webdriverio — none in the
repository today.

## The runtime belt

Two runtime checks stand behind the scan.

**Every browser of a CI browser job (#419).** `scripts/browser/mute-belt.mjs` is loaded into every Node process of a
browser step through that step's env `NODE_OPTIONS: --import=${{ github.workspace }}/scripts/browser/mute-belt.mjs`.
Where `playwright-core` resolves, it wraps `launch` / `launchPersistentContext`: right after a browser starts it reads
the browser's command line over CDP and appends one JSON line (`script`, `method`, `muted`, `argv`) to the file named
by `WYLLS_MUTE_BELT_LOG`. A browser without `--mute-audio` is closed at once and the launch throws. It never starts a
browser itself. `WYLLS_MUTE_BELT_VERBOSE=1` prints `mute-belt: watching <script>` on stderr. The last step of the jobs
`walletless-demo` and `key-tests` runs `scripts/browser/mute-belt-report.mjs --log … --workflow … --job <job> --dir
permutation-gateway/demo`: it fails unless every script the job runs that launches a browser logged at least one
launch and every logged launch is muted (an empty log fails).

Adding a CI job that installs a Playwright browser: `scripts/ci/mute-belt.test.mjs` fails CI unless the job follows
this wiring — `NODE_OPTIONS` with the belt in the env of **each step** that runs a browser script (not at job level:
it would reach `actions/checkout` before the file exists; not through `$GITHUB_ENV`: GitHub refuses `NODE_OPTIONS`
there), `WYLLS_MUTE_BELT_LOG` in the job's or the step's env, and a last report step that names its own job.

**One launch, checked in depth (#415).** `permutation-gateway/demo/smoke-muted.mjs` (`walletless-demo` job, step "Walletless
demo, the smoke browser really runs muted") launches the demo smoke's browser as `smoke-bgm.mjs` does, and once more with
`ignoreDefaultArgs: ['--mute-audio']` (`muted()` takes `--mute-audio` out of such an array, because Playwright would
strip the caller's own flag too), plays the music and a WebAudio tone, and checks over CDP that the browser and every
process of it that writes sound run with `--mute-audio`.
