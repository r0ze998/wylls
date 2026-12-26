// (loud-keeper) In a real browser on the keyless screens fixture (no chain, no key, no wallet; the dev wallet is off):
// the banner that says turn results are late or stopped, JA and EN, on the play page and the watch page, on a desktop
// and on a phone. The fixture's season record gets the herald's `settling` block (crates/herald/src/settling.rs) through
// the server's own `seasonWith`; the page asks for nothing new.
//   1 no block (an older herald) and 'ok': no banner
//   2 'stopped', 'behind', only a part of the provinces late, a server that cannot read the world: the sentence, whole,
//     inside the window, over nothing the person can press
//   3 'ok' again: the banner goes by itself, without a reload
// The one call in app.mjs is another change's. Until it is there this test serves app.mjs with that line added (withCall);
// once it is there the file is served as it is.
// Run from this folder: SETTLING_BANNER_PORT=<free port> node --test settling-banner.screen.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { startServer, WEB_ROOT } from './server.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const OUT = process.env.SETTLING_BANNER_OUT ?? path.join(tmpdir(), 'wylls-settling-banner');
mkdirSync(OUT, { recursive: true });

/** app.mjs with the call the banner needs; as it is when it has one. */
export function withCall(src) {
  if (src.includes('settlingBannerView')) return src;
  const names = "import { staleBannerView, endedBannerView, rereadLabel } from './stale-banner.mjs';";
  const last = /^ *if \(FS\.notOpen && !FS\.season\b.*notOpenBannerView\(FS\.notOpen\)\);$/m;
  assert.ok(src.includes(names) && last.test(src), 'app.mjs renderChip changed: look at where the banner is chosen');
  return src.replace(names, names.replace('endedBannerView,', 'endedBannerView, settlingBannerView,'))
    .replace(last, m => `${m}\n    Object.assign(v, settlingBannerView(FS.record, v));`);
}

const W = {
  ja: { stopped: 'ターンの決着が止まっています（いまはターン 1,796、決着はターン 108 まで）。再開するまで、戦いの結果は出ず、進軍と編成は通りません。',
    behind: 'ターンの決着が遅れています（いまはターン 1,796、決着はターン 1,780 まで）。追いつくまで、戦いの結果は遅れて出て、進軍と編成は通らないことがあります。',
    part: '一部の州で、ターンの決着が遅れています（67 州のうち 33 州）。その州では、戦いの結果は遅れて出て、進軍と編成は通らないことがあります。',
    unread: 'サーバーが 12 分以上、世界の最新の状態を読めていません。いま見えているのはそのときのもので、再読み込みしても変わりません。' },
  en: { stopped: 'Turns are not being resolved (it is turn 1,796; resolved through turn 108). Until this resumes there are no battle results, and marches and forming hosts are refused.',
    behind: 'Turn results are late (it is turn 1,796; resolved through turn 1,780). Until they catch up, battle results come late, and marches and forming hosts may be refused.',
    part: 'Turn results are late in some provinces (33 of 67). There, battle results come late, and marches and forming hosts may be refused.',
    unread: 'The server has not been able to read the latest state of the world for 12 minutes or more. What you see is from then, and reloading does not change it.' },
};
const SCREENS = { desktop: { viewport: { width: 1440, height: 900 } }, phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } };
const PAGES = { play: '/frontier/?devWallet=off', watch: '/frontier/spectate.html?devWallet=off' };

let srv, browser, app;
const settling = (state, through, late = 67, unreadSecs = 2) => r => ({ ...r, unreadSecs, settling: { state, turn: 1796, settledThrough: through, lagTurns: 1796 - through - 1, provinces: 67, lateProvinces: late,
  worst: { province: '(2,-7)', settledThrough: through }, turnsPerHour: 0, lastSettledAt: 1797786000 } });
/** What the server says, and the line it must give. */
const SAID = { stopped: settling('stopped', 108), behind: settling('behind', 1780), part: settling('ok', 1794, 33), unread: settling('ok', 1794, 0, 754) };
before(async () => {
  app = withCall(readFileSync(path.join(WEB_ROOT, 'frontier/app.mjs'), 'utf8'));
  srv = await startServer({ keyless: true, port: Number(process.env.SETTLING_BANNER_PORT ?? 0) });
  browser = await chromium.launch(muted());
});
after(async () => { await browser?.close(); await srv?.close(); });

/** The banner, and the buttons and fields whose middle it covers. */
const shown = page => page.evaluate(() => {
  const vis = el => !!el && !el.hidden && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden';
  const b = document.getElementById('stale-banner');
  if (!vis(b)) return { banner: null, dial: (document.getElementById('bell-chip')?.innerText ?? '').trim() };
  const r = b.getBoundingClientRect(), covered = [];
  for (const el of document.querySelectorAll('button, a[href], input, select, summary')) {
    if (b.contains(el) || !vis(el)) continue;
    const q = el.getBoundingClientRect(), x = q.x + q.width / 2, y = q.y + q.height / 2;
    if (q.width < 1 || x < r.x || x > r.right || y < r.y || y > r.bottom) continue;
    const top = document.elementFromPoint(x, y);
    if (top && b.contains(top)) covered.push(el.id || el.dataset.act || el.textContent.trim().slice(0, 30));
  }
  return { banner: b.innerText.replace(/\s+/g, ' ').trim(), covered, cut: b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1,
    box: [r.x, r.y, r.width, r.height].map(Math.round), wide: innerWidth, high: innerHeight };
});
/** The season poll asks again at once when the page is shown again (app.mjs seasonLoop): no 30 s wait in a test. */
const pollNow = page => page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
const until = async (page, f, what) => {
  let last = null;
  for (let i = 0; i < 75; i++) { last = await shown(page); if (f(last)) return last; await page.waitForTimeout(200); }
  assert.fail(`${what}: ${JSON.stringify(last)}`);
};

for (const lang of ['ja', 'en']) for (const [where, url] of Object.entries(PAGES)) for (const [size, screen] of Object.entries(SCREENS)) {
  test(`${where} page, ${lang}, ${size}: said while it lasts, whole, over no button`, async () => {
    const ctx = await browser.newContext({ locale: lang === 'en' ? 'en-US' : 'ja-JP', timezoneId: 'Asia/Tokyo', ...screen });
    await ctx.addInitScript(l => { try { localStorage.setItem('ps-lang', l); localStorage.setItem('ps-fintro:v1', '1'); localStorage.setItem('wylls-bgm:v1', '{"v":1,"on":false}'); localStorage.setItem('ps-ffx:v1', '{"muted":true}'); } catch { /* none */ } }, lang);
    const page = await ctx.newPage(), errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.route('**/frontier/app.mjs', route => route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: app }));
    srv.seasonWith(null);
    await page.goto(`${srv.url}${url}`, { waitUntil: 'domcontentloaded' });
    await until(page, s => s.banner === null && /\d/.test(s.dial), 'the world opens, no banner');
    for (const [state, says] of Object.entries(SAID)) {
      srv.seasonWith(says); await pollNow(page);
      const s = await until(page, x => x.banner === W[lang][state], `${state}: its own sentence`);
      await page.screenshot({ path: path.join(OUT, `${where}-${lang}-${size}-${state}.png`) });
      console.log(`${where} ${lang} ${size} ${state}: ${JSON.stringify({ box: s.box, covered: s.covered, cut: s.cut })}`);
      assert.equal(s.cut, false, 'the sentence is whole');
      assert.ok(s.box[0] >= 0 && s.box[1] >= 0 && s.box[0] + s.box[2] <= s.wide && s.box[1] + s.box[3] <= s.high, `inside the window: ${s.box}`);
      assert.deepEqual(s.covered, [], 'nothing the person can press is under it');
    }
    srv.seasonWith(settling('ok', 1794, 0)); await pollNow(page);
    await until(page, s => s.banner === null, 'gone by itself');
    assert.deepEqual(errors, []);
    await ctx.close();
  });
}
