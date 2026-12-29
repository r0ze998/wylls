// path-science (WYL-16 path effects, r0ze 2026-12-07 23:41 「それぞれさらに演出などほしいね」「タイルのデザインも含めて」):
// more presentation for the walletless demo's SCIENCE win path. VISUAL ONLY: this file reads the goal record the card
// reads (`__wyllsDemo.world().goal()`) and the map's own board record (`map.source().survey.board.work.plots`), and
// plays effects through the page's fx engine (fx/engine.mjs). It never sends an order, never writes the record, the
// save or FS, and changes no rule or number.
//
//   Library tiles   tile art state over each Library of the player's village (an fx 'over' painter, drawn with the
//                   tile): lamplight pooled in the yard while research is active, the nation's known techs as brass
//                   pips on a small plaque (k of need), motes of lamplight rising from the windows (full motion only)
//   Contribute      science flows: book tokens leave the village and its Libraries and fall into the tech's bar on the
//                   goal card; the bar's row flashes and "+N" rises from it
//   Tech learned    a banner (the tech, "techs k/need"), the map pulses from the home village, every Library flares
//   World first     the same, larger and in brass: "First in the world — <tech>", a wide ring and a shower of coins
//   Cap note        a tech another nation learned first: a moment note at its row, and a lasting badge on the row
//                   ("world first taken · now −20%") — the discount the record already prices in (cost < rules.cost)
//   Path complete   the nation knows `need` techs: the chronicle moment — a wax seal on the home, every Library lit,
//                   a banner "An age of learning"
//
// Respects the player's Effects setting and prefers-reduced-motion through the engine (fx/motion.mjs): reduced → no
// travel, particles or shake, states shown with a short fade; off → only the information effects (banner, number).
// Sound goes through fx.sound (fx/audio.mjs: muted until the player turns it on). Research notes and choices:
// reports/path-science.md (Hicks et al. 2018; Nijman 2013 screenshake; Civ VI/VII tech/eureka moments; Unciv MPL-2.0
// TechManager: notification + popup + era broadcast — the idea only, no code taken).
import { lang } from '../../../permutation-server/web/lang.mjs';
import { CIV_NAMES } from '../../../permutation-server/web/i18n.mjs';
import { tileHex } from '../../../permutation-server/web/frontier/fgeo.mjs';
import { project, RADIUS } from '../../../permutation-server/web/map.mjs';
import { PATH_CHRON_TEXT } from './pathchron.mjs';

const KEYS = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'];
const nationName = n => (Number.isInteger(n) && n >= 0 && n < 6 ? CIV_NAMES[KEYS[n]] : '—');
/** The Library's item index (screens/rules.mjs BUILDINGS[5], map/tilebuild.mjs BUILDING_KINDS[5]). */
export const LIBRARY_ITEM = 5;
/** The science path's colours: the Library's own lit windows (map/tilebuild.mjs '#ffd98a'), a pale lamp core, brass. */
export const SCI_TONE = Object.freeze({ lamp: '#ffd98a', core: '#fff3cf', sky: '#9fd3ea', brass: '#f0d48a', brassLo: '#7d6428', ink: '#2e1e0e' });

/** The words (EN / JA). */
export const SCI_FX_TEXT = {
  en: {
    learned: tech => `${tech} learned`,
    learnedSub: (k, need) => `Your nation knows ${k} of the ${need} techs`,
    first: tech => `First in the world — ${tech}`,
    firstSub: (k, need) => `No nation knew it before yours · techs ${k}/${need}`,
    give: n => `+${n} science`,
    cap: pct => `World first taken · now −${pct}%`,
    capNote: (who, pct) => `${who} learned it first: no world first here, but it is ${pct}% cheaper for you`,
    rival: (who, tech) => `${who} learned ${tech}`,
    complete: 'An age of learning',
    completeSub: need => `Your nation knows ${need} techs — the science path is complete`,
    // (r0ze 2026-12-29: in the War the last tech announces the win; the own flag castle is then held for `hold` turns)
    announced: 'Science announced', announcedSub: hold => `Hold your own flag castle for ${hold} turns and you win`, announcedLate: hold => `The war ends before the ${hold} turns are up`,
  },
  ja: {
    learned: tech => `「${tech}」を覚えた`,
    learnedSub: (k, need) => `あなたの国の技術 ${k} / ${need}`,
    first: tech => `世界初 — ${tech}`,
    firstSub: (k, need) => `どの国より先に覚えた・技術 ${k} / ${need}`,
    give: n => `科学 +${n}`,
    cap: pct => `世界初は他国に・今は −${pct}%`,
    capNote: (who, pct) => `${who}が先に覚えた：世界初にはならないが、あなたは ${pct}% 安く覚えられる`,
    rival: (who, tech) => `${who}が「${tech}」を覚えた`,
    complete: '学びの時代',
    completeSub: need => `あなたの国が技術を ${need} つ覚えた — 科学の道が完成`,
    announced: '科学を発表', announcedSub: hold => `自分の旗の城を${hold}ターン守ると勝ち`, announcedLate: hold => `${hold}ターン守る前に戦争が終わります`,
  },
};
const W = () => SCI_FX_TEXT[lang() === 'en' ? 'en' : 'ja'];
const techName = (id, key) => PATH_CHRON_TEXT[lang() === 'en' ? 'en' : 'ja'].tech[id] ?? key ?? String(id);

/** The discount (whole %) the record prices into tech `x` for the player (rules.cost vs its cost), 0 when none. Pure. */
export function capPct(x, rules) {
  const full = Number(rules?.cost), c = Number(x?.cost);
  if (!(full > 0) || !Number.isFinite(c) || c >= full) return 0;
  return Math.round((100 * (full - c)) / full);
}

/**
 * The science beats between two goal records (oldest first). Nothing for the page's first record (`prev` null: a reload
 * replays nothing) nor across a change of player or a world without science. Pure: reads, never writes.
 * → [{kind: 'give', tech, amount} | {kind: 'learned', tech, first, k, need} | {kind: 'rival', tech, nation, first, cap}
 *    | {kind: 'complete', k, need, hold?, late?, castle?}]  (`hold`: the War — the last tech announces the win, and the nation's own flag castle is to be held that long; `late`: the war ends before that)
 */
export function scienceBeats(prev, g) {
  const out = [];
  const s = g?.science, ps = prev?.science;
  if (!s || !ps || !Array.isArray(s.techs) || !Array.isArray(ps.techs)) return out;
  if (g.posted === null || g.posted === undefined || g.player !== prev.player || !Number.isInteger(g.player)) return out;
  const me = g.player, need = Number(s.rules?.need ?? 3);
  for (const x of s.techs) {
    const was = ps.techs.find(y => y.id === x.id);
    if (!was) continue;
    const gave = Number(x.pledged ?? 0) - Number(was.pledged ?? 0);
    if (gave > 0) out.push({ kind: 'give', tech: x.id, amount: gave });
    if (x.known && !was.known) out.push({ kind: 'learned', tech: x.id, first: !!x.first?.nations?.includes(me) && !(was.first?.nations?.length), k: Number(s.known?.[me] ?? 0), need });
    const before = new Set(was.knownBy ?? []);
    for (const n of x.knownBy ?? []) {
      if (n === me || before.has(n)) continue;
      const first = !!x.first?.nations?.includes(n) && !(was.first?.nations?.length);
      out.push({ kind: 'rival', tech: x.id, nation: n, first, cap: first && !x.known });
    }
  }
  const k0 = Number(ps.known?.[me] ?? 0), k1 = Number(s.known?.[me] ?? 0);
  const hold = Number(s.rules?.holdBells) || 0, c = hold ? (g.castles ?? []).find(x => x.nation === me) : null;
  const late = hold > 0 && (s.announced?.find(a => a.nation === me)?.winAt ?? g.turn + hold) > g.posted + (g.war?.rules?.matchBells ?? Infinity);
  if (k0 < need && k1 >= need) out.push({ kind: 'complete', k: k1, need, ...(hold ? { hold } : {}), ...(late ? { late } : {}), ...(c ? { castle: { p: c.p, q: c.q, tile: c.tile } } : {}) });
  return out;
}

/** The player's finished Libraries on the board record (`survey.board.work`): `[{p, q, tile, level}]`. Pure. */
export function librariesOf(work, chainNow) {
  const out = [];
  for (const x of work?.plots ?? []) {
    if (x?.item !== LIBRARY_ITEM) continue;
    const done = (x.copies ?? []).filter(d => Number(d) <= chainNow).length;
    if (done > 0 && [x.p, x.q, x.tile].every(Number.isInteger)) out.push({ p: x.p, q: x.q, tile: x.tile, level: Math.min(3, done) });
  }
  return out;
}

/** The Library tile state the painter draws: `{active, k, need}` from the goal record (null: no science path). Pure. */
export function libraryState(g) {
  const s = g?.science;
  if (!s || !Array.isArray(s.techs)) return null;
  const me = g.player, need = Number(s.rules?.need ?? 3), k = Number.isInteger(me) ? Number(s.known?.[me] ?? 0) : 0;
  const over = g.result?.state === 'won' || g.result?.state === 'lost' || !!g.frozen;
  const started = s.start !== null && s.start !== undefined;
  return { active: started && !over && k < need && s.techs.some(x => !x.known), k: Math.min(k, need), need };
}

// ------------------------------------------------------------------ the Library tile painter (pooled, no per-frame allocs)
const TAU = Math.PI * 2;
const MOTES = 4;
let lampSprite = null;
/** One soft lamplight disc, made once (64 px), drawn scaled and flattened under every Library. */
function lamp(doc) {
  if (lampSprite !== null) return lampSprite || null;
  try {
    const c = doc?.createElement?.('canvas');
    const g = c?.getContext?.('2d');
    if (!g?.createRadialGradient) { lampSprite = false; return null; }
    c.width = c.height = 64;
    const gr = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,226,150,0.85)'); gr.addColorStop(0.45, 'rgba(255,214,128,0.38)'); gr.addColorStop(1, 'rgba(255,206,110,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    lampSprite = c;
  } catch { lampSprite = false; }
  return lampSprite || null;
}
const frac = v => v - Math.floor(v);
const h01 = (a, b) => frac(Math.sin(a * 127.1 + b * 311.7) * 43758.5453);

/**
 * Paint the Library tile state into `ctx` (world space, inside the tile painter's 'over' pass). `libs`: cached
 * `[{x, y, level, seed}]`; `st`: the painter state (fx/engine.mjs runPainters). → how many Libraries it drew.
 */
export function paintLibraries(ctx, st, libs, state, doc = globalThis.document) {
  if (!libs?.length || !state || !ctx) return 0;
  const R = RADIUS, u = R, zoomR = st.zoom * R;
  if (zoomR < 18) return 0;   // the far view: the Library is a speck, its state is on the card
  // (Effects off: the pips stay — they are the tech count on the land, information — the lamplight and motes go)
  const full = st.mode === 'full', sprite = state.active && st.mode !== 'off' ? lamp(doc) : null;
  const hw = st.size.width / 2 / st.zoom + R, hh = st.size.height / 2 / st.zoom + R;
  let n = 0;
  for (const L of libs) {
    if (Math.abs(L.x - st.view.x) > hw || Math.abs(L.y - st.view.y) > hh) continue;
    n++;
    // 1. lamplight pooled on the yard in front of the hall (research active): breathes slowly in full motion
    if (sprite && ctx.drawImage) {
      const breathe = full ? 0.86 + 0.14 * Math.sin(st.t * 1.7 + L.seed * TAU) : 0.92;
      const rw = u * 0.7 * (1 + 0.08 * (L.level - 1));
      ctx.globalAlpha = 0.8 * breathe;
      ctx.drawImage(sprite, L.x - rw + u * 0.04, L.y + u * 0.02 - rw * 0.42, rw * 2, rw * 0.84);
      ctx.globalAlpha = 1;
    }
    // 2. the nation's techs on a small bell-metal plaque at the yard's lower right: an open book, then k lit brass pips of
    //    `need` (the card's "Techs k/need" on the land: never colour alone — lit pips are filled, open ones are rings)
    if (zoomR >= 26 && state.need > 0) {
      const pr = Math.max(2, u * 0.062), gap = pr * 2.6, bw = pr * 3.2, w = bw + gap * (state.need - 1) + pr * 4.2;
      const px = L.x + u * 0.46 - w / 2, py = L.y + u * 0.4, hh2 = pr * 1.9;
      ctx.globalAlpha = 0.94;
      ctx.fillStyle = 'rgba(20,32,30,0.86)';
      ctx.beginPath(); ctx.moveTo(px + hh2, py - hh2); ctx.lineTo(px + w - hh2, py - hh2); ctx.lineTo(px + w, py); ctx.lineTo(px + w - hh2, py + hh2); ctx.lineTo(px + hh2, py + hh2); ctx.lineTo(px, py); ctx.closePath(); ctx.fill();
      ctx.lineWidth = Math.max(0.7, u * 0.016); ctx.strokeStyle = SCI_TONE.brass; ctx.stroke();
      // the open book: two pages from a spine, in lamplight
      const bx = px + hh2 * 0.8 + bw / 2, by = py + pr * 0.15, bh = pr * 0.95;
      ctx.fillStyle = SCI_TONE.core;
      ctx.beginPath(); ctx.moveTo(bx, by - bh * 0.55); ctx.lineTo(bx - bw / 2, by - bh); ctx.lineTo(bx - bw / 2, by + bh * 0.55); ctx.lineTo(bx, by + bh * 0.95); ctx.lineTo(bx + bw / 2, by + bh * 0.55); ctx.lineTo(bx + bw / 2, by - bh); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = SCI_TONE.brassLo; ctx.lineWidth = Math.max(0.5, u * 0.01);
      ctx.beginPath(); ctx.moveTo(bx, by - bh * 0.55); ctx.lineTo(bx, by + bh * 0.95); ctx.stroke();
      ctx.lineWidth = Math.max(0.7, u * 0.016);
      for (let i = 0; i < state.need; i++) {
        const cx = px + hh2 * 0.8 + bw + pr * 1.6 + gap * i;
        ctx.beginPath(); ctx.arc(cx, py, pr, 0, TAU);
        if (i < state.k) { ctx.fillStyle = SCI_TONE.lamp; ctx.fill(); ctx.strokeStyle = SCI_TONE.brass; ctx.stroke(); } else { ctx.strokeStyle = 'rgba(240,212,138,0.75)'; ctx.stroke(); }
      }
      ctx.globalAlpha = 1;
    }
    // 3. motes of lamplight rising from the windows and the reading tower (full motion, near view, research active)
    if (full && state.active && zoomR >= 30) {
      ctx.fillStyle = SCI_TONE.core;
      for (let i = 0; i < MOTES; i++) {
        const hA = h01(L.seed + i, i * 3.1), hB = h01(i * 7.7, L.seed + 1.3);
        const period = 2.8 + hA * 1.6, k = frac((st.t + hB * period) / period);
        const a = Math.sin(k * Math.PI);
        if (a < 0.05) continue;
        const x = L.x + u * (-0.42 + 0.5 * hA) + Math.sin(st.t * 1.3 + i) * u * 0.03, y = L.y - u * (0.28 + 0.62 * k);
        ctx.globalAlpha = 0.75 * a;
        ctx.beginPath(); ctx.arc(x, y, Math.max(0.8, u * (0.022 + 0.012 * hB)), 0, TAU); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }
  return n;
}

// ------------------------------------------------------------------ the moments
const BOOK = 'M4 6.5c2.6-1.3 5.3-1.3 8 .4 2.7-1.7 5.4-1.7 8-.4V18c-2.6-1.3-5.3-1.3-8 .4-2.7-1.7-5.4-1.7-8-.4zM12 6.9V18.4';
/**
 * `sciFly`: book tokens leave a tile and fall into a HUD element (the tech's bar). The page's `fly` (fx/pieces.mjs) with
 * the science icon and the lamplight rim; full motion only (reduced / off: nothing travels — the number says it).
 */
export function sciFly(a, env) {
  if (env.mode !== 'full') return null;
  const doc = globalThis.document;
  const target = typeof a.to === 'string' ? doc?.querySelector?.(a.to) : a.to;
  const rect = target?.getBoundingClientRect?.();
  if (!rect || !(rect.width || rect.height)) return null;
  const n = Math.max(1, Math.min(6, a.n ?? 3)), FLIGHT = 0.8, GAP = 0.11, dur = FLIGHT + GAP * (n - 1) + 0.2;
  const h = tileHex(a.p, a.q, a.tile), w = project(h.q, h.r);
  return { layer: 'hud', dur, dom: {
    make(d) {
      const el = d.createElement('span'); el.className = 'fx-fly psci-fly';
      for (let i = 0; i < n; i++) {
        const tok = d.createElement('span'); tok.className = 'fx-fly-token psci-token';
        const svg = d.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
        const path = d.createElementNS('http://www.w3.org/2000/svg', 'path'); path.setAttribute('d', BOOK);
        svg.append(path); tok.append(svg); el.append(tok);
      }
      return el;
    },
    update(el, s) {
      const from = s.anchor(w.x, w.y - RADIUS * 0.45), r = target.getBoundingClientRect();
      const tx = r.left + Math.min(r.width, 60) / 2, ty = r.top + r.height / 2;
      for (let i = 0; i < el.children.length; i++) {
        const tok = el.children[i], u = (s.t - i * GAP) / FLIGHT;
        if (u <= 0 || u >= 1.2) { tok.style.setProperty('--fx-o', '0'); continue; }
        const k = Math.min(1, u), e = k < 0.5 ? 2 * k * k : 1 - ((-2 * k + 2) ** 2) / 2, bow = Math.sin(k * Math.PI);
        const x = from.x + (tx - from.x) * e + (i % 2 ? 1 : -1) * 26 * bow * (1 - k), y = from.y + (ty - from.y) * e - 80 * bow * (1 - k * 0.5);
        const sc = u < 1 ? 0.55 + 0.45 * Math.min(1, k * 5) - 0.3 * Math.max(0, (k - 0.7) / 0.3) : 0.7 + (u - 1) * 4;
        tok.style.setProperty('--fx-x', `${x.toFixed(1)}px`); tok.style.setProperty('--fx-y', `${y.toFixed(1)}px`);
        tok.style.setProperty('--fx-s', sc.toFixed(3)); tok.style.setProperty('--fx-o', (u < 1 ? Math.min(1, k * 12) : 1 - (u - 1) / 0.2).toFixed(3));
        tok.style.setProperty('--fx-r', `${((i % 2 ? 1 : -1) * 18 * bow).toFixed(0)}deg`);
      }
    },
  } };
}

/** Where the science of a tech row lands on the card: its bar, else its row, else the card's pill (folded card). */
function rowTarget(doc, tech) {
  const card = doc?.getElementById?.('demo-goal');
  if (!card || card.hidden) return null;
  const vis = el => { const r = el?.getBoundingClientRect?.(); return r && r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < (globalThis.innerHeight ?? 1e9) ? el : null; };
  const li = card.querySelector(`li[data-dg-tech="${tech}"]`);
  return vis(li?.querySelector('.dg-bar')) ?? vis(li) ?? vis(card.querySelector('header .dg-pill')) ?? null;
}

/**
 * Play one beat on engine `fx` (the page's). `ctx`: `{home: {p, q, tile} | null, libs: [{p, q, tile}], doc, rules, techs}`.
 * Effects only: nothing here touches the record. → the names of what it asked for (tests read them).
 */
export function playBeat(fx, b, ctx = {}) {
  const asked = [];
  const play = (name, args) => { asked.push(name); try { fx.play(name, args); } catch { /* an effect never breaks the page */ } };
  const doc = ctx.doc ?? globalThis.document, t = W(), home = ctx.home, libs = ctx.libs ?? [];
  const seed = `psci|${b.kind}|${b.tech ?? ''}|${b.nation ?? ''}|${b.k ?? ''}`;
  const tech = b.tech !== undefined ? techName(b.tech, ctx.techs?.find(x => x.id === b.tech)?.key) : '';
  switch (b.kind) {
    case 'give': {
      const to = rowTarget(doc, b.tech);
      const n = Math.max(2, Math.min(6, Math.round(b.amount / 4)));
      for (const at of [home, ...libs].filter(Boolean).slice(0, 4)) {
        play('ripple', { ...at, color: SCI_TONE.lamp, radius: 0.9, seed: `${seed}|${at.p},${at.q},${at.tile}` });
        if (to) play('sciFly', { ...at, to, n, seed: `${seed}|fly|${at.tile}` });
      }
      if (to) {
        play('chip', { el: to, color: SCI_TONE.lamp, delay: 0.78, seed });
        play('number', { el: to, text: t.give(b.amount), color: SCI_TONE.core, delay: to ? 0.8 : 0, dur: 1.3, seed });
      }
      try { fx.sound?.('tick', { delay: 0.8, seed, level: 0.5 }); } catch { /* muted */ }
      break;
    }
    case 'learned': {
      const first = !!b.first;
      play('banner', { title: first ? t.first(tech) : t.learned(tech), sub: first ? t.firstSub(b.k, b.need) : t.learnedSub(b.k, b.need), tone: 'win', color: first ? SCI_TONE.brass : SCI_TONE.lamp, y: 0.12, dur: first ? 3.4 : 2.8, seed: `${seed}|band` });
      if (home) {
        play('flash', { ...home, color: SCI_TONE.lamp, seed });
        play('ripple', { ...home, color: first ? SCI_TONE.brass : SCI_TONE.lamp, radius: first ? 4.6 : 3.2, delay: 0.1, seed });
        if (first) play('ripple', { ...home, color: SCI_TONE.sky, radius: 3.0, delay: 0.42, seed: `${seed}|2` });
        play('burst', { ...home, kind: 'spark', n: first ? 26 : 14, height: 0.9, power: 0.9, delay: 0.12, seed, colors: [SCI_TONE.core, SCI_TONE.lamp, SCI_TONE.brass] });
        if (first) play('burst', { ...home, kind: 'coin', n: 22, height: 1.1, radius: 0.4, power: 1.15, delay: 0.16, seed: `${seed}|c` });
      }
      libs.forEach((at, i) => {
        play('glow', { ...at, radius: 0, color: SCI_TONE.lamp, hold: 1.1, gain: 0.7, delay: 0.25 + 0.12 * i, seed: `${seed}|l${i}` });
        play('pillar', { ...at, color: SCI_TONE.lamp, delay: 0.3 + 0.12 * i, seed: `${seed}|p${i}` });
      });
      const to = rowTarget(doc, b.tech);
      if (to) play('chip', { el: to, color: first ? SCI_TONE.brass : SCI_TONE.lamp, delay: 0.2, seed: `${seed}|row` });
      // (shake ON by default, owner Q-W16R-8: a small thump as the banner lands — Nijman 2013; never more than 4 px here)
      try { fx.shake?.(first ? 4 : 2.5, first ? 200 : 140, { seed, delay: 0.1 }); asked.push('shake'); } catch { /* reduced */ }
      try { fx.sound?.('shimmer', { delay: 0.1, seed }); } catch { /* muted */ }
      break;
    }
    case 'rival': {
      const race = doc?.querySelector?.('#demo-goal .dg-race');
      if (race && !race.hidden) play('chip', { el: race, color: '#e2553d', seed });
      if (b.cap) {
        const x = ctx.techs?.find(y => y.id === b.tech), pct = capPct(x, ctx.rules);
        const to = rowTarget(doc, b.tech);
        if (to && pct > 0) play('number', { el: to, text: t.cap(pct), color: SCI_TONE.sky, dur: 2.6, dy: 22, seed: `${seed}|cap` });
      }
      break;
    }
    case 'complete': {
      play('banner', { title: b.hold ? t.announced : t.complete, sub: b.late ? t.announcedLate(b.hold) : b.hold ? t.announcedSub(b.hold) : t.completeSub(b.need), tone: 'win', color: SCI_TONE.brass, y: 0.3, dur: 3.6, delay: 3.0, seed: `${seed}|band` });
      if (home) {
        play('stamp', { ...home, size: 64, lift: 1.2, hold: 1.8, delay: 3.1, seed });
        play('ripple', { ...home, color: SCI_TONE.brass, radius: 6, delay: 3.15, seed: `${seed}|r` });
        play('burst', { ...home, kind: 'spark', n: 30, height: 1.4, power: 1.1, delay: 3.2, seed: `${seed}|s`, colors: [SCI_TONE.core, SCI_TONE.lamp, SCI_TONE.brass] });
      }
      // (announced: the same light on the castle that must now be held)
      if (b.castle) { play('ripple', { ...b.castle, color: SCI_TONE.brass, radius: 4.6, delay: 3.15, seed: `${seed}|castle` }); play('flash', { ...b.castle, color: SCI_TONE.lamp, delay: 3.15, seed: `${seed}|castle` }); }
      libs.forEach((at, i) => play('pillar', { ...at, color: SCI_TONE.core, delay: 3.25 + 0.1 * i, seed: `${seed}|p${i}` }));
      try { fx.sound?.('bell', { delay: 3.1, seed }); } catch { /* muted */ }
      break;
    }
    default: break;
  }
  return asked;
}

// ------------------------------------------------------------------ the card's lasting marks (cap badge, tech lamps)
const CSS = `
#demo-goal li[data-dg-tech] .dg-name::before { content: ''; display: inline-block; width: 11px; height: 11px; margin: 0 5px -1px 0; border-radius: 50%; border: 1.5px solid rgba(240,212,138,.6); box-sizing: border-box; vertical-align: baseline; }
#demo-goal li[data-dg-tech][data-known="1"] .dg-name::before { background: radial-gradient(circle at 40% 38%, #fff3cf, #ffd98a 55%, #c9a24a); border-color: #f0d48a; box-shadow: 0 0 6px 1px rgba(255,217,138,.55); }
#demo-goal .psci-cap { display: block; margin-top: 1px; font-size: .86em; color: #9fd3ea; }
.psci-token { border-color: #ffd98a; box-shadow: 0 0 12px 3px rgba(255,217,138,.6), 0 2px 6px rgba(0,0,0,.45); }
.psci-token svg { stroke: #fff3cf; }
@media (prefers-reduced-motion: reduce) { #demo-goal li[data-dg-tech][data-known="1"] .dg-name::before { box-shadow: none; } }
`;
/** Put the cap badge on each open tech row another nation learned first (`techs`: the record's science rows). DOM only. */
export function markCaps(doc, techs, rules) {
  const card = doc?.getElementById?.('demo-goal');
  if (!card || !Array.isArray(techs)) return 0;
  const t = W();
  let n = 0;
  for (const li of card.querySelectorAll('li[data-dg-tech]')) {
    const x = techs.find(y => String(y.id) === li.dataset.dgTech), pct = x && !x.known && x.first ? capPct(x, rules) : 0;
    const box = li.querySelector('.dg-name');
    let el = box?.querySelector(':scope > .psci-cap') ?? null;
    if (!pct || !box) { el?.remove(); continue; }
    const text = t.cap(pct), who = x.first.nations.map(nationName).join(' / ');
    if (!el) { el = doc.createElement('span'); el.className = 'psci-cap'; box.appendChild(el); }
    if (el.textContent !== text) { el.textContent = text; el.title = t.capNote(who, pct); }
    n++;
  }
  return n;
}

// ------------------------------------------------------------------ start (the page's one call)
/**
 * Start the science path's presentation on the demo page: one 700 ms read of the goal record (the card's own cadence),
 * the Library painter, the card's marks. `fx`: the page's engine; `FrontierMap`: the map class (its draw is patched once
 * to learn the instance, as goalhud.mjs does). Returns `{stop}`.
 */
export function startSciencePathFx({ fx, FrontierMap, doc = globalThis.document, every = 700 } = {}) {
  if (!fx || !doc?.createElement || globalThis.__wyllsSciFx) return null;
  const st = doc.createElement('style'); st.id = 'psci-style'; st.textContent = CSS; doc.head.appendChild(st);
  try { if (!fx.has?.('sciFly')) fx.define('sciFly', sciFly); } catch { /* an engine without define */ }
  let map = null, prev = null, last = null, libs = [], libKey = '', state = null, plots = [];
  const log = [];   // the beats played (turn, kind, what was asked of the engine): for a verifier, read through __wyllsSciFx.beats()
  if (FrontierMap?.prototype?.draw) {
    const P = FrontierMap.prototype, draw = P.draw;
    P.draw = function (...a) { map = this; return draw.apply(this, a); };
  }
  const board = () => { try { const sv = map?.source?.()?.survey; return sv ? { work: sv.board?.work ?? null, now: Number(sv.chainNow?.() ?? 0) } : null; } catch { return null; } };
  const offPaint = fx.onPaint?.('over', (ctx, ps) => paintLibraries(ctx, ps, libs, state, doc)) ?? (() => {});
  const refreshLibs = () => {
    const b = board();
    plots = b ? librariesOf(b.work, b.now) : [];
    const key = plots.map(x => `${x.p},${x.q},${x.tile},${x.level}`).join('|');
    if (key === libKey) return;
    libKey = key;
    libs = plots.map(x => { const h = tileHex(x.p, x.q, x.tile), w = project(h.q, h.r); return { x: w.x, y: w.y, level: x.level, seed: h01(x.p * 31 + x.tile, x.q * 17) }; });
    try { map?.invalidate?.(); } catch { /* no map */ }
  };
  const homeOf = () => { const w = board()?.work; return w && [w.p, w.q, w.tile].every(Number.isInteger) ? { p: w.p, q: w.q, tile: w.tile } : null; };
  let busy = false;
  async function tick() {
    if (busy) return;
    busy = true;
    try {
      const live = await globalThis.__wyllsDemo?.world?.();
      const g = live?.goal ? live.goal() : null;
      if (!g?.science) return;
      refreshLibs();
      const s2 = libraryState(g);
      if (JSON.stringify(s2) !== JSON.stringify(state)) { state = s2; try { map?.invalidate?.(); } catch { /* no map */ } }
      last = g;
      const beats = scienceBeats(prev, g);
      prev = g;
      if (beats.length) {
        const ctx = { home: homeOf(), libs: plots, doc, rules: g.science.rules, techs: g.science.techs };
        for (const b of beats) { const asked = playBeat(fx, b, ctx); log.push({ turn: g.turn, kind: b.kind, tech: b.tech ?? null, first: b.first ?? null, asked }); if (log.length > 40) log.shift(); }
      }
      markCaps(doc, g.science.techs, g.science.rules);
    } catch { /* the world is not made yet (or reloading) */ } finally { busy = false; }
  }
  // the card is rebuilt by its own render: the cap badges are put back in the same microtask checkpoint (before a paint)
  let mo = null;
  const watch = () => {
    const card = doc.getElementById('demo-goal');
    if (!card || mo || !globalThis.MutationObserver) return;
    mo = new MutationObserver(() => { if (last?.science) markCaps(doc, last.science.techs, last.science.rules); });
    mo.observe(card, { childList: true, subtree: true });
  };
  const timer = setInterval(() => { watch(); tick(); }, every);
  tick();
  const api = { stop() { clearInterval(timer); offPaint(); mo?.disconnect(); st.remove(); globalThis.__wyllsSciFx = null; }, state: () => ({ libs: plots.slice(), state }), beats: () => log.slice() };
  globalThis.__wyllsSciFx = api;
  return api;
}
