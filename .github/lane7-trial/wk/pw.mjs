import { createRequire } from 'node:module';
import { appendFileSync } from 'node:fs';
const pw = createRequire(process.env.WK_PW)('playwright-core');
const PHONE = pw.devices['iPhone 14'].userAgent;
/** WebKit has no --mute-audio: nothing may reach the loudspeaker. No node is ever joined to the destination, and every media element is mute. */
function silent() {
  const N = globalThis.AudioNode?.prototype, D = globalThis.AudioDestinationNode;
  if (N && D) { const c = N.connect; N.connect = function (to, ...a) { if (to instanceof D) { window.__silenced = (window.__silenced ?? 0) + 1; return to; } return c.call(this, to, ...a); }; }
  const M = globalThis.HTMLMediaElement?.prototype;
  if (M) { const play = M.play, mute = Object.getOwnPropertyDescriptor(M, 'muted'); M.play = function () { mute.set.call(this, true); return play.call(this); }; Object.defineProperty(M, 'muted', { ...mute, set() { mute.set.call(this, true); } }); }
}
const old = () => { delete Element.prototype.checkVisibility; };
export const chromium = {
  name: () => 'webkit',
  async launch() {
    const b = await pw.webkit.launch({ headless: true }), open = b.newContext.bind(b);
    if (process.env.WK_LOG) appendFileSync(process.env.WK_LOG, `${process.argv[1] ?? ''} WebKit ${b.version()}\n`);
    b.newContext = async (o = {}) => {
      const c = await open({ ...(o.isMobile ? { userAgent: PHONE } : {}), ...o }); await c.addInitScript(silent); if (process.env.WK_OLD) await c.addInitScript(old);
      // (the page takes a .localhost name for a developer's machine and would offer its developer wallet: served without that one rule it is the page of a real address)
      await c.route(/\/frontier\/config\.mjs(\?.*)?$/, async r => {
        const u = new URL(r.request().url()); u.hostname = '127.0.0.1'; const a = await r.fetch({ url: u.href }), s = await a.text(), t = s.replace(" || h.endsWith('.localhost')", '');
        if (s === t) throw new Error('config.mjs changed: its loopback rule is not where it was');
        await r.fulfill({ response: a, body: t });
      });
      return c;
    };
    b.newPage = async o => (await b.newContext(o)).newPage();
    return b;
  },
};
export const webkit = chromium, firefox = undefined, devices = pw.devices, errors = pw.errors, selectors = pw.selectors, request = pw.request;
export default { ...pw, chromium, webkit: chromium };
