// test-gaps-29: the runtime belt for EVERY browser a CI job starts (#415's smoke-muted.mjs checks one launch only — a
// copy of smoke-bgm.mjs's options — and the other browser scripts of the job were held by the static scan alone).
//
// Loaded into every Node process of a job by `NODE_OPTIONS=--import=<repo>/scripts/browser/mute-belt.mjs` with
// `WYLLS_MUTE_BELT_LOG=<file>`. In a process whose working directory resolves `playwright-core`, it wraps
// BrowserType.launch / launchPersistentContext (the prototype the module's chromium/firefox/webkit share; ESM and CJS
// imports get the same instance): right after a browser starts, its command line is read over CDP
// (Browser.getBrowserCommandLine) and one JSON line is appended to the log — {script, method, muted, argv}. A browser
// without --mute-audio is closed at once and the launch throws (the script fails red). The log is then read by
// mute-belt-report.mjs, the job's last step: every script the job ran that launches a browser must have logged at least
// one launch, every one of them muted. A process that never loads a browser is untouched (one require, no output).
// Never makes a browser start; reads only its command line.
import { createRequire } from 'node:module';
import { appendFileSync } from 'node:fs';
import { basename } from 'node:path';

export const MUTE_AUDIO = '--mute-audio';
const LOG = process.env.WYLLS_MUTE_BELT_LOG ?? '';
const script = process.argv[1] ? basename(process.argv[1]) : '(none)';
const note = row => { if (LOG) { try { appendFileSync(LOG, `${JSON.stringify({ script, pid: process.pid, ...row })}\n`); } catch { /* no log: the launch check still throws */ } } };

/** The command line of the browser behind what launch / launchPersistentContext returned. */
export async function commandLineOf(started) {
  let session = null;
  if (typeof started?.newBrowserCDPSession === 'function') session = await started.newBrowserCDPSession();
  else if (typeof started?.browser === 'function' && typeof started.browser()?.newBrowserCDPSession === 'function') session = await started.browser().newBrowserCDPSession();
  else if (typeof started?.newCDPSession === 'function') session = await started.newCDPSession(started.pages()[0] ?? await started.newPage());
  if (!session) throw new Error('mute-belt: cannot open a CDP session to the started browser');
  try { return (await session.send('Browser.getBrowserCommandLine')).arguments; } finally { try { await session.detach(); } catch { /* closed */ } }
}

/** Wrap `proto`'s launch methods (a BrowserType prototype); returns the names wrapped. Exported for its own test. */
export function wrapBrowserType(proto, { read = commandLineOf } = {}) {
  const done = [];
  for (const method of ['launch', 'launchPersistentContext']) {
    const orig = proto?.[method];
    if (typeof orig !== 'function' || orig.__muteBelt) continue;
    const wrapped = async function (...a) {
      const started = await orig.apply(this, a);
      let argv = null, err = null;
      try { argv = await read(started); } catch (e) { err = e; }
      const ok = Array.isArray(argv) && argv.includes(MUTE_AUDIO);
      note({ method, muted: ok, argv: argv ?? null, error: err ? String(err.message ?? err) : null });
      if (!ok) {
        try { await started.close(); } catch { /* already gone */ }
        throw new Error(`mute-belt: ${script} started a browser ${err ? `whose command line could not be read (${err.message ?? err})` : `without ${MUTE_AUDIO}: ${argv.join(' ')}`}`);
      }
      return started;
    };
    wrapped.__muteBelt = true;
    proto[method] = wrapped;
    done.push(method);
  }
  return done;
}

let pw = null;
try { pw = createRequire(`${process.cwd()}/`)('playwright-core'); } catch { pw = null; }
if (pw?.chromium) {
  const proto = Object.getPrototypeOf(pw.chromium);
  if (wrapBrowserType(proto).length && process.env.WYLLS_MUTE_BELT_VERBOSE) console.error(`mute-belt: watching ${script}`);
}
