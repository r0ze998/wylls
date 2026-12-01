// Every browser this repository starts is MUTED (r0ze 2026-12-01 20:30/20:36: "開発してる時bgmなってしまうからミュートで
// やってほしい。必要な時だけ鳴らして" — workers' headless Chromium played the demo BGM out loud).
//
//   import { muted } from '<repo>/scripts/browser/muted.mjs';
//   const browser = await chromium.launch(muted({ headless: true }));          // Playwright launch options
//   const ctx = await chromium.launchPersistentContext(dir, muted({ ... }));
//   spawn(CHROME, chromeArgs(['--headless=new', `--remote-debugging-port=${p}`, ...]));   // a raw Chrome for CDP
//
// `muted` adds `--mute-audio` to `args` (once; other options and args kept as given). Playwright itself adds the flag in
// headless mode only, so a headed run (`--headed`), `ignoreDefaultArgs`, a raw Chrome spawn or a future Playwright
// change would play sound; the explicit flag holds for all of them.
//
// The ONLY way out is the named option `audible`, for a check whose purpose is the sound itself, with the reason:
//   chromium.launch(muted({ headless: false }, { audible: 'listen to the title bed by ear (manual, short)' }))
// It prints that reason on stderr each launch. No test in CI uses it (the BGM checks read state and gain, not sound).
// scripts/ci/browser-mute.mjs fails CI on any browser launch that does not go through `muted(` / `chromeArgs(` or name
// `--mute-audio` itself.
export const MUTE_AUDIO = '--mute-audio';

/** Playwright launch options with `--mute-audio` in `args` (unless `audible` names why this launch must sound). */
export function muted(options = {}, { audible } = {}) {
  const args = [...(options.args ?? [])];
  if (audible !== undefined) {
    if (typeof audible !== 'string' || !audible.trim()) throw new Error('muted(): `audible` needs the reason this browser must play sound');
    console.error(`[browser audio ON] ${audible}`);
    return { ...options, args: args.filter(a => a !== MUTE_AUDIO) };
  }
  if (!args.includes(MUTE_AUDIO)) args.push(MUTE_AUDIO);
  return { ...options, args };
}

/** Command-line arguments for a Chrome/Chromium started by hand (CDP): `--mute-audio` added once. */
export const chromeArgs = (args = []) => (args.includes(MUTE_AUDIO) ? [...args] : [...args, MUTE_AUDIO]);
