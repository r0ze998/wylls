// The council page is readable (p3-council-phone-readability, 2026-12-25): the real council.html with its own modules and
// stylesheet, over made-up public files (test/fixtures/ai-page-kit.mjs: no run, no chain, no model). No server and no port:
// the browser's requests are answered from the working tree, with the CSP of citizens/serve.mjs. No key: the signer's module
// (/frontier/session.mjs) is not served and a write is refused and counted; what a signed-in reader sees is drawn by the
// page's own render functions with a name that has no key behind it. Muted.
// Measured at 390 x 844 and 1440 x 900 in both languages: nothing is cut, runs out of its box or lies over other words, no
// Japanese word is broken over two lines, the words stand out from what is behind them (4.5 : 1), every key is large enough,
// and every line and key can be scrolled into sight.
//   SHOTS=<directory>   CSS_FILE=<council.css to try instead>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';
import { roster, card, councilState, episodesFile, T, W } from '../test/fixtures/ai-page-kit.mjs';

const WEB = fileURLToPath(new URL('../../permutation-server/web/', import.meta.url)), SHOTS = process.env.SHOTS ?? null, BASE = 'http://council.test';
const CSP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
let browser;
before(async () => { browser = await chromium.launch(muted()); if (SHOTS) await mkdir(SHOTS, { recursive: true }); });
after(async () => { await browser?.close(); });

// ------------------------------------------------------------------ the public files
const BELL = 50, hex = (c, n = 64) => c.repeat(n), SIG = '4nvnNVFGAUyNWL3hZEpmkh3wBodwKiqFQiRPuaw6Sj6DHU6wzMdmVo5dGKA2jEKhPVrDrCAS6fScXXdrWBJxpWVm';
const HOST_P = '134144713555968', HOST_AI = '183622736805888', AI = T.ai1;
const LONG = { en: 'We hold the ford tonight. Whoever reads this: the camp at (-2,3) is lightly held, the road is open until turn 54, and I would rather march together than alone. https://example.invalid/a-very-long-address-without-any-space-in-it-0123456789', ja: '今夜は渡し場を守ります。これを読んだ人へ。(-2,3)の野営地の守りは手薄で、道はターン54まで開いています。ひとりで行くより、みんなで進軍したいと思っています。遺恨のある国を狙う選択肢にも賛成です。' };
const rec = (over = {}) => ({ v: 2, sealed: true, release_bell: 16, commit: hex('12', 32), tx: [{ intent: 'harvest', sig: SIG, status: 'sent', code: null }, { intent: 'depart', sig: SIG, status: 'sent', code: null }], ai: AI, index: 1001, bell: 12, kind: 'session', mode: 'model', reason: 'ok', wake: ['W-THREAT', 'W-QUEUE'], gate_score: 4, id: hex('7'), ...over });
const opened = {
  id: hex('7'), ai: AI, index: 1001, bell: 12, mode: 'model', kind: 'session', by: 'model', wake: ['W-THREAT', 'W-QUEUE'], release_bell: 16, opened_bell: 16,
  choice: { ids: ['c3'], params: { c3: { retreat: 0, stance: 'assault', timing: 'earliest' } }, council: null, goal_id: 'G2', mem: ['61367590dbdaa439'] }, retrieved: ['61367590dbdaa439', '8d26a605fdc1acdd'],
  public: { say: ['The camp is ours to take.'], why: 'The camp is close, my army has been idle for twelve bells and the last camp fight went well.', why_withheld: null },
  candidates: [
    { id: 'c1', kind: 'autopilot', label: 'Routine: economy and duties only, no march', facts: { routine: 'economy and duties only, no march' }, entities: [], refs: [] },
    { id: 'c3', kind: 'march', label: 'March H1 (100 troops) to a barbarian camp, 2 hexes away; earliest arrival at bell 15', facts: { enemy_troops: 101, target_kind: 'camp', troops: 100, reward: '10 Works (points, no use yet)' }, entities: ['pq:-1,2'], refs: ['M1'], troops: 100 },
  ],
  remembered: [{ id: '61367590dbdaa439', bell: 3, text: { en: 'At bell 3 your sawmill was finished.', ja: 'ターン3で、あなたの製材所が完成した。' } }],
  destinations: [{ host_id: HOST_AI, planned_arrive_bell: 15, via: 'model', state: 'revealed', p: -1, q: 2, tile: 29, arrive_bell: 15, depart_bell: 12 }],
};
const eps = { v: 1, tag: AI, episodes: [
  { v: 1, id: '61367590dbdaa439', bell: 3, created_bell: 3, kind: 'build_done', entities: ['pq:-1,2'], text: opened.remembered[0].text, importance: 2, src: ['event:507'] },
  { v: 1, id: '8d26a605fdc1acdd', bell: 11, created_bell: 11, kind: 'threat', entities: ['nation:0', 'pq:2,0'], text: { en: 'At bell 11 nation Aster sent an army of 500 troops from (2,0); it arrives at bell 14; its destination is not known.', ja: 'ターン11で、アステルが(2,0)から兵500の軍を出した。到着はターン14。行き先は不明。' }, importance: 5, src: ['event:1572'], facts: { p: 2, q: 0, nation: 0, mass: 500, arrive_bell: 14 } },
  { v: 1, id: '9337f9463da25114', bell: 15, created_bell: 17, kind: 'clash_own_win', entities: ['pq:-1,2'], text: { en: 'At bell 15 your army at (-1,2) beat the camp: you lost 12, they lost 101.', ja: 'ターン15で、あなたの軍は(-1,2)で野営地に勝った。あなたは兵12、相手は兵101を失った。' }, importance: 6, src: ['event:2394', 'event:2395', `host:${HOST_AI}`], facts: { p: -1, q: 2 } },
] };
const row = (seq, bell, name, key, payload) => ({ bell, decoded: { bell, key, kind: 0, links: [], name, payload }, kind: 0, seq: String(seq), sig: SIG, slot: 1, tx: 1 });
const HERALD = [row(1572, 11, 'DEPART', { host_id: HOST_P }, { arrive_bell: 14, dep_mass: 500000, depart_bell: 11, origin_p: 2, origin_q: 0, origin_tile: 36 }), row(2395, 17, 'CLASH', { bell: 15, p: -1, q: 2 }, { engagements: 1 })];
const depart = (bell, tag, faction, troops, over = {}) => ({ kind: 'depart', bell, actor: { tag, faction }, faction, mass: troops, origin: { p: 2, q: 0 }, arrive_bell: bell + 3, ...over });
const talk = lang => [
  [T.ai2, W.ai2, 1, 0, 1, String((2n << 8n) | 1n), 1, { en: 'The camp is close; let us take it.', ja: '野営地は近い。みんなで取りに行こう。' }], [T.ai1, W.ai1, 0, null, 0, '0', 1, LONG], [T.ai1, W.ai1, 3, W.ai0, 0, '0', 1, { en: 'We do not seek a fight.', ja: '争うつもりはありません。' }],
  [T.seat, W.seat, 1, 0, 0, '0', 0, { en: 'Presenter here: reading the motions before I vote.', ja: '発表者です。投票の前に動議を読んでいます。' }], [T.human, W.human, 0, null, 0, '0', 1, LONG], [T.ai0, W.ai0, 0, null, 0, '0', 1, null],
].map(([tag, wallet, channel, target, kind, ref, origin, text], i) => ({ id: i + 1, bell: 44 + i, wallet, tag, origin, channel, target, kind, ref, text: text?.[lang] ?? '', redacted: !text }));
const files = lang => ({
  '/h/ai/roster.json': roster(), '/h/ai/commitments.json': { created_unix: 1_790_000_000, run_id: 'phone-readability-run-0123456789abcdef' }, '/h/ai/redactions.json': [], '/h/ai/open/index.json': { bells: [16] }, '/h/ai/open/16.json': { records: [opened] },
  [`/h/ai/cards/${T.ai0}.json`]: card(), [`/h/ai/cards/${T.ai1}.json`]: card(T.ai1, { wallet: W.ai1, faction: 1, index: 1001, name: roster().ai[1].name, budget: { messages_left: 0, reactions_left: 0, resting: true } }), [`/h/ai/cards/${T.ai2}.json`]: card(T.ai2, { wallet: W.ai2, index: 1002, name: roster().ai[2].name }),
  [`/h/ai/memory/${T.ai0}/episodes.json`]: episodesFile(), [`/h/ai/memory/${T.ai1}/episodes.json`]: eps, [`/h/ai/memory/${T.ai2}/episodes.json`]: { v: 1, tag: T.ai2, episodes: [] },
  '/h/ai/minds/12.json': { records: [rec()] }, '/h/ai/minds/49.json': { records: [rec({ id: hex('a'), bell: 49, release_bell: 55, ai: T.ai2, index: 1002, wake: ['W-PULSE'] })] },
  '/h/ai/minds/40.json': { records: [{ v: 2, id: hex('b'), ai: T.ai0, index: 1000, bell: 40, kind: 'session', mode: 'autopilot', reason: 'ok', wake: ['W-PULSE'], tx: [{ intent: 'harvest', sig: SIG, status: 'sent', code: null }], choice: { ids: ['c1'], params: {}, mem: [] }, public: { say: [], why: null } }] },
  '/h/ai/events/latest.json': { v: 1, events: [depart(47, T.ai1, 1, 300), depart(45, T.stranger, 3, 180), depart(11, T.human, 0, 500, { host_id: HOST_P }), { kind: 'clash', bell: 15, p: -1, q: 2, engagements: 1, actors: [{ tag: AI, faction: 1, arrived: true, engaged: true, fate: 'Stays', troops_after: 487 }, { tag: T.stranger, faction: 3, arrived: true, engaged: true, fate: 'BouncedUnranked', troops_after: 20 }] }, { kind: 'clash', bell: 42, p: 1, q: 2, engagements: 2, lost: { 1: 36, 4: 1240 }, actors: [T.ai1, T.ai0] }] },
  '/h/ai/chronicle/latest.json': { lines: [{ kind: 'ai_march_opened', bell: 16, actors: [T.ai1], by: 'model', text: { en: 'Elrin Somere marched at (-1,2); its reason is published.', ja: 'エルリン・ソメアが(-1,2)へ進軍した。理由は公開されている。' } }, { kind: 'motion', bell: 49, actors: [T.ai2], by: 'model', text: { en: 'Vanasha Soridge moved option 1 in nation Aster\'s council.', ja: 'ヴァナシャ・ソリッジが国アステルの評議会で選択肢1を動議した。' } }, { kind: 'ai_joined', bell: 2, actors: [T.ai0], text: { en: 'Toa Festead joined (AI citizen).', ja: 'トア・フェステッドが参加した（AI市民）。' } }] },
  '/f/ai/council': { ...councilState(), motions: councilState().motions.concat({ ...councilState().motions[0], id: 6, tag: T.seat, wallet: W.seat, name: null, origin: 0, option: 2, text: LONG[lang] }) },
});

/** Answers every request of the page from the tree and the files above; `world`: 'full' | 'empty' (nothing published yet) | 'foreign' (another cluster). */
async function serve(ctx, lang, world) {
  const pub = world === 'empty' ? {} : files(lang), sent = [];
  await ctx.route('**/*', async r => {
    const u = new URL(r.request().url()), json = (v, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(v) });
    if (u.origin !== BASE || r.request().method() !== 'GET') { sent.push(`${r.request().method()} ${u}`); return r.abort(); }
    if (u.pathname === '/h/season') return world === 'empty' ? json({}, 404) : json({ v: 1, programId: roster().program_id, cluster: world === 'foreign' ? 'devnet' : 'localnet', season: '41', seasonAddress: W.human, genesisTs: 1_790_000_000, bellSecs: 600, latestUnix: 1_790_000_000 + BELL * 600 + 60 });
    if (u.pathname === '/h/events' && world !== 'empty') return json({ v: 1, events: HERALD.filter(e => Number(e.seq) > Number(u.searchParams.get('after'))) });
    if (u.pathname === '/f/ai/talk' && world !== 'empty') { const after = Number(u.searchParams.get('after')), m = talk(lang).filter(x => x.id > after); return json({ messages: m, next: m.at(-1)?.id ?? after }); }
    if (pub[u.pathname]) return json(pub[u.pathname]);
    const file = u.pathname.startsWith('/frontier/') ? u.pathname.slice(10) : /^\/council(\.html$|\/)/.test(u.pathname) ? `frontier${u.pathname}` : null;
    if (!file || file === 'session.mjs' || file.includes('..')) return json({ ok: false }, 404);
    const body = await readFile(process.env.CSS_FILE && file === 'frontier/council/council.css' ? process.env.CSS_FILE : WEB + file).catch(() => null);
    return body ? r.fulfill({ contentType: { html: 'text/html; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json' }[file.split('.').pop()] ?? 'application/octet-stream', headers: { 'content-security-policy': CSP }, body }) : json({ ok: false }, 404);
  });
  return sent;
}

// ------------------------------------------------------------------ the council panel of a reader who holds a citizen's place, and the page's notes
const COUNCIL = ['motions', 'ballots', 'other-nation', 'closed', 'refused', 'read', 'opened', 'not-adopted', 'none'];
async function drawCouncil([state, base, wallet]) {
  const [{ makeH }, { makeRosterIndex }, { normalizeCouncil, renderCouncil }, { renderCallPanel }, { t, getLang }] = await Promise.all(['dom', 'badges', 'ballot', 'call', 'lang'].map(m => import(`/council/${m}.mjs`)));
  const h = makeH(document), index = makeRosterIndex(base.roster), ctx = { h, t, lang: getLang(), index, resolve: null }, ballots = { option: 1, adopted: true, kind: 'camp', p: -2, q: 3, tile: 5, tally: { 0: 1, 1: 3, 2: 0, 3: 0 }, ballots: [] };
  const late = { state: 'closed', adopted: true, strike_bell: 60, follow_from: 54, tally_split: { ai: 2, human: 1, scripted: 0 }, call_commit: 'ab'.repeat(32) };
  const over = { motions: { state: 'motions' }, closed: late, refused: late, read: late, opened: { ...late, open: ballots, result: { present: 2, bounced: 1, clash: { engagements: 2, lost: { 0: 100, 4: 340 } } } }, 'not-adopted': { state: 'closed', reason: 'human_present', tally_split: { ai: 2, human: 0, scripted: 0 } }, none: { state: 'none', options: [], motions: [] } }[state] ?? {};
  const c = normalizeCouncil({ ...base.council, ...over }), me = { wallet, faction: state === 'other-nation' ? 3 : 0 }, no = () => {};
  const call = state === 'read' ? { period: 2, option: 1, kind: 'camp', p: -2, q: 3, tile: 5, strikeBell: 60, followFrom: 54, invited: 3, commit: 'abababababab' } : null;
  const slot = renderCallPanel(ctx, { me: state === 'other-nation' ? null : me, faction: 0, period: 2, state: state === 'opened' ? 'opened' : c.state, call, error: state === 'refused' ? 'NotEligible' : null, onRead: no });
  h.fill(document.getElementById('council-body'), renderCouncil(ctx, { council: c, bell: 50, faction: 0, me, mine: state === 'closed' ? { option: 1, origin: 0 } : null, note: state === 'ballots' ? t('council.vote_failed', { why: t('err.NotEligible') }) : '', slots: { call: slot }, draft: { option: 1, text: '' }, onDraft: no, onNation: no, onVote: no, onMotion: no }));
}

// ------------------------------------------------------------------ what is wrong with everything in `sel`
function measure([sel, min]) {
  const root = document.querySelector(sel), out = [], broken = [], say = s => String(s).replace(/\s+/g, ' ').trim().slice(0, 60), doc = document.documentElement;
  for (const d of root.querySelectorAll('details')) d.open = true;
  const hid = e => !!e.closest('.visually-hidden, option') || !e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  const nodes = [], w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && !hid(n.parentElement)) nodes.push(n);
  const rects = (n, a, b) => { const g = document.createRange(); if (a === undefined) g.selectNodeContents(n); else { g.setStart(n, a); g.setEnd(n, b); } return [...g.getClientRects()].filter(r => r.width > 1); };
  if (doc.scrollWidth > innerWidth) out.push(`the page is wider than the screen: ${doc.scrollWidth}`);
  if (innerWidth >= 1100 && doc.scrollHeight > innerHeight) out.push(`the page can be scrolled off the screen: ${doc.scrollHeight} > ${innerHeight}`);
  for (const e of [root, ...root.querySelectorAll('*')]) if (/auto|scroll|hidden/.test(getComputedStyle(e).overflowX) && !e.matches('select, textarea, .visually-hidden') && !hid(e) && e.scrollWidth > e.clientWidth + 1) out.push(`wider than its box: ${e.className || e.id} ${e.scrollWidth} > ${e.clientWidth}`);
  // (what a list or a column scrolls out of sight is compared within that list or column only)
  const roll = new Map(), scroller = e => { if (!e || e === root) return root; if (!roll.has(e)) roll.set(e, /auto|scroll/.test(getComputedStyle(e).overflowY) ? e : scroller(e.parentElement)); return roll.get(e); };
  const words = nodes.flatMap(n => rects(n).map(r => [r, n, scroller(n.parentElement)])).sort((a, b) => a[0].top - b[0].top);
  for (const [r, n, s] of words) {
    if (r.left < -.5 || r.right > innerWidth + .5) out.push(`off the screen: ${say(n.data)}`);
    const own = n.parentElement.closest('.chip, .badge, .note-chip, .btn, .tab, .roster-item, .option, .decision, .panel, .notice, .topbar, .banner, .jump'), box = own?.getBoundingClientRect();
    if (box && (s === root || s.contains(own)) && (r.left < box.left - .5 || r.right > box.right + .5 || r.top < box.top - 3 || r.bottom > box.bottom + 3)) out.push(`out of its box: ${say(n.data)}`);
  }
  words.forEach(([a, n, s], i) => { for (let j = i + 1; j < words.length && words[j][0].top < a.bottom - 6; j++) { const [b, m, z] = words[j]; if (n !== m && s === z && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 6) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`); } });
  const rgba = s => { const [r, g, b, a = 1] = s.match(/[\d.]+/g).map(Number); return [r, g, b, a]; }, lum = c => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); }, over = (t, u) => [0, 1, 2].map(i => t[i] * t[3] + u[i] * (1 - t[3])).concat(1);
  const behind = e => { const on = []; for (; e; e = e.parentElement) { const b = rgba(getComputedStyle(e).backgroundColor); if (b[3] > .99) return on.reduceRight((x, l) => over(l, x), b); if (b[3] > 0) on.push(b); } return [255, 255, 255, 1]; };
  for (const n of nodes) { const u = behind(n.parentElement), f = over(rgba(getComputedStyle(n.parentElement).color), u), [x, y] = [lum(f), lum(u)].sort((p, q) => q - p), k = (x + .05) / (y + .05); if (k < 4.5) out.push(`faint ${k.toFixed(1)}: ${say(n.data)}`); }
  // a key by what a finger may press: a box to tick by its label
  const keys = [...root.querySelectorAll('button, a, select, textarea, summary, input')].filter(e => !hid(e)).map(e => (e.matches('input') ? e.closest('label') ?? e : e));
  for (const k of keys) { const r = k.getBoundingClientRect(); if (r.height < min - .5 || r.width < min - .5) out.push(`small key: ${k.tagName.toLowerCase()} ${say(k.id || k.textContent)} ${Math.round(r.width)}x${Math.round(r.height)}`); }
  keys.forEach((a, i) => { for (const b of keys.slice(i + 1)) if (scroller(a) === scroller(b) && !a.contains(b) && !b.contains(a)) { const p = a.getBoundingClientRect(), q = b.getBoundingClientRect(); if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 1 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 1) out.push(`key over key: ${say(a.textContent)} / ${say(b.textContent)}`); } });
  if (doc.lang === 'ja') for (const n of nodes) for (const s of new Intl.Segmenter('ja', { granularity: 'word' }).segment(n.data)) if (s.isWordLike && s.segment.length > 1 && !/[\w%]/.test(s.segment) && new Set(rects(n, s.index, s.index + s.segment.length).map(r => Math.round(r.top / 6))).size > 1) broken.push(`${s.segment} in ${say(n.data)}`);
  // every line and key can be brought into sight, with nothing over it
  for (const e of [...root.querySelectorAll('p, li, button, a, summary, h2, h3, h4, h5, select, textarea')].filter(x => !hid(x))) {
    e.scrollIntoView({ block: 'center' }); const q = e.getClientRects()[0]; if (!q || q.height > innerHeight / 2) continue;
    for (const y of [q.top + 3, q.bottom - 3]) { const at = document.elementFromPoint((q.left + q.right) / 2, y); if (!at || (!e.contains(at) && !at.contains(e))) out.push(`under ${at?.className || at?.tagName}: ${say(e.textContent)}`); }
  }
  scrollTo(0, 0); for (const c of document.querySelectorAll('.col')) c.scrollTop = 0;
  return { found: [...new Set(out)], broken: [...new Set(broken)] };
}

describe('the council page', { concurrency: 6 }, () => { for (const [name, width, height, min] of [['phone', 390, 844, 44], ['desktop', 1440, 900, 18]]) for (const lang of ['ja', 'en']) for (const world of ['full', 'empty', 'foreign']) {
  test(`${name}, ${lang}, ${world}: every word can be read and every key pressed`, async () => {
    const ctx = await browser.newContext({ viewport: { width, height }, ...(min === 44 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', reducedMotion: 'reduce' });
    try {
      const sent = await serve(ctx, lang, world), page = await (await ctx.addInitScript(l => { try { localStorage.setItem('ps-lang', l); } catch { /* none */ } }, lang), ctx.newPage()), errors = [], found = [], broken = []; page.on('pageerror', e => errors.push(String(e)));
      const look = async (state, sel) => {
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${world}-${state}.png`, fullPage: true });
        const m = await page.evaluate(measure, [sel, min]); found.push(...m.found.map(x => `${state}: ${x}`)); broken.push(...m.broken.map(x => `${state}: ${x}`));
        if (SHOTS && sel !== 'body') await page.locator(sel).screenshot({ path: `${SHOTS}/${name}-${lang}-${world}-${state}-open.png` });
      };
      await page.goto(`${BASE}/council.html`);
      await page.waitForFunction(l => document.documentElement.lang === l && document.title.includes(l === 'ja' ? '評議会' : 'council'), lang);
      if (world === 'empty') { await page.waitForTimeout(800); await look('page', 'body'); }
      else {
        // (the whole page, with a decision followed and the scripted steps shown)
        await page.locator('.decision .btn-trace').first().waitFor(); await page.check('#dec-autopilot');
        await page.locator('.card .goals').waitFor(); await page.locator('.msg').first().waitFor(); await page.locator('.motion').first().waitFor();
        await page.locator('.decision-released .btn-trace').click(); await page.locator('.trace-step-4').waitFor(); await page.waitForTimeout(500);
        // (on a wide screen only the column moves to the followed decision: the bar and the banner stay)
        if (min !== 44) { const y = await page.evaluate(() => scrollY); if (y) found.push(`page: the whole page moved up by ${y}`); }
        await look('page', 'body');
      }
      if (world === 'full') {
        await page.evaluate(id => { location.hash = `trace=${id}`; }, hex('a')); await page.locator('.trace .sealed-body').first().waitFor(); await look('sealed', '#decisions');
        await page.selectOption('#compose-channel', 'direct'); await page.selectOption('#compose-recipient', W.ai1); await page.fill('#compose-text', LONG[lang]); await page.click('#compose-send'); await look('compose', '#feed');
        await page.click('#keys-use'); await look('keys-empty', '#keys'); await page.click('#keys-saved'); await look('keys-none', '#keys');
        for (const state of COUNCIL) { await page.evaluate(drawCouncil, [state, { roster: roster(), council: files(lang)['/f/ai/council'] }, W.human]); await look(`council-${state}`, '#council'); }
      }
      if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}-${world}.json`, JSON.stringify({ found, broken, errors, sent }, null, 1));
      assert.deepEqual({ found, broken, errors, sent }, { found: [], broken: [], errors: [], sent: [] });
    } finally { await ctx.close(); }
  });
} });
