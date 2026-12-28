// First-5-minute playtest & UX friction audit: the pure half (no browser, no network, no file access).
// scripts/ci/first5-audit.mjs drives a muted headless Chromium and hands what it saw to these functions; the unit test
// (first5-audit.test.mjs) checks them on literal data.
//
//   scanForbidden(chunks)          the words a player must never read: `wallet`, `connect`, `sign-up` (any case) and
//                                  their Japanese forms (ウォレット, サインアップ, 接続 as a wallet prompt)
//   classifyControl(observation)   ok / noop-selected / dead / error / blocked / unverified for one clicked control
//   layoutFindings(snapshot, …)    horizontal overflow, a key control outside the viewport, overlapping / covered controls
//   buildFindings(run) / scoreRun  findings with a severity (S1 blocker … S3 minor), a 0–100 score and pass / fail
//   rankFriction(runs)             the same finding seen in several runs or steps, merged and ranked
//   renderMarkdown(report)         the human-readable report

/** The words no player-facing text may hold (owner rule). `wallet` and `connect` match inside longer words too
 *  ("walletless", "reconnecting"): the rule is zero occurrences. `sign-up` also as "sign up" / "signup" (whole words,
 *  so "design update" is not one). */
const FORBIDDEN_EN = [
  { word: 'wallet', re: /wallet/gi },
  { word: 'connect', re: /connect/gi },
  { word: 'sign-up', re: /\bsign[\s\-_‐-―]?up\b/gi },
];
/** The same words in Japanese text (r0ze 2026-12-24, Q-P2F5-2: they fail a run exactly as the English ones).
 *  ウォレット and サインアップ: any occurrence. 接続 is an everyday word (「サーバーに接続できません」, 「接続を確認して再試行」,
 *  「接続先」, 「接続用トークン」 are not the forbidden one), so `connect` is only its WALLET-CONNECT use: 接続 in one sentence
 *  with ウォレット, a control or line that is nothing but 接続 / 接続する / 再接続 / 接続を切る / 接続を解除 / 接続済み, and the loan
 *  word コネクト. */
const FORBIDDEN_JA = [
  { word: 'wallet', re: /ウォレット/g, lang: 'ja' },
  { word: 'sign-up', re: /サインアップ/g, lang: 'ja' },
  { word: 'connect', re: /ウォレット[^。．！？!?\n]{0,24}?接続|接続[^。．！？!?\n]{0,24}?ウォレット|^[ \t\u3000]*再?接続(?:する|を切る|を解除|解除|済み)?[ \t\u3000]*$|コネクト/gm, lang: 'ja' },
];
export const FORBIDDEN = [...FORBIDDEN_EN, ...FORBIDDEN_JA];
/** Forms that are listed and do NOT fail a run: none now (the Japanese forms were here until Q-P2F5-2; `variant` stays in
 *  a hit and in the report so that a later non-failing form has a place). */
export const FORBIDDEN_VARIANTS = [];

const squeeze = s => String(s ?? '').replace(/\s+/g, ' ').trim();

/** Every forbidden word in `chunks` ([{text, selector?, where?}] or plain strings): [{word, match, context, selector, where, variant, lang}]. */
export function scanForbidden(chunks, { variants = true } = {}) {
  const hits = [];
  for (const c of chunks ?? []) {
    const text = typeof c === 'string' ? c : c?.text;
    if (!text) continue;
    const lists = variants ? [[FORBIDDEN, false], [FORBIDDEN_VARIANTS, true]] : [[FORBIDDEN, false]];
    for (const [list, variant] of lists) for (const { word, re, lang = 'en' } of list) {
      for (const m of String(text).matchAll(new RegExp(re.source, re.flags))) {
        const whole = squeeze(text), a = Math.max(0, m.index - 40), b = Math.min(text.length, m.index + m[0].length + 40);
        hits.push({ word, match: m[0], context: whole.length <= 200 ? whole : squeeze(text.slice(a, b)), selector: c?.selector ?? null, where: c?.where ?? 'text', variant, lang });
      }
    }
  }
  return hits;
}

/** Hits with the same word, context and place merged (a page-wide text and its own text node name the same words). */
export function dedupeHits(hits) {
  const seen = new Map();
  for (const h of hits) {
    const key = `${h.word}|${h.variant ? 'v' : ''}|${h.match}|${h.context.toLowerCase()}`;
    const old = seen.get(key);
    if (!old || (!old.selector && h.selector)) seen.set(key, h);
  }
  return [...seen.values()];
}

/** What one click did. `obs`: {clicked, blockedBy, selectedBefore, domChanged, urlChanged, canvas, pixelsChanged,
 *  ambientPixels, noPicture, errors: []}. `domChanged`: a change in the DOM other than what the page changes on its own.
 *  The picture (`pixelsChanged`, with `ambientPixels` = it was already changing before the press) is taken only on a
 *  page with a canvas, where a press may redraw the map and nothing else. A control that was already the selected one
 *  (a pressed tab) may do nothing. */
export function classifyControl(obs) {
  if (obs.errors?.length) return 'error';
  if (!obs.clicked) return obs.blockedBy ? 'blocked' : 'skipped';
  if (obs.urlChanged || obs.domChanged) return 'ok';
  if (obs.canvas && obs.pixelsChanged && !obs.ambientPixels) return 'ok';
  if (obs.selectedBefore) return 'noop-selected';
  // on a page with a map: it was moving (a redraw by this press cannot be told apart), or no picture could be taken
  if (obs.canvas && (obs.ambientPixels || obs.noPicture)) return 'unverified';
  return 'dead';
}

const area = r => Math.max(0, r.w) * Math.max(0, r.h);
export function intersection(a, b) {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y), w = Math.min(a.x + a.w, b.x + b.w) - x, h = Math.min(a.y + a.h, b.y + b.h) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}
const inside = (r, vp, slack = 1) => r.x >= -slack && r.y >= -slack && r.x + r.w <= vp.width + slack && r.y + r.h <= vp.height + slack;

/** Layout findings of one step. `snap`: {scrollWidth, clientWidth, wide: [{selector, x, w}], controls: [{selector, key,
 *  text, x, y, w, h, topmost, coveredBy, coveredByControl, scrollClipped, path}], must: [{selector, found, visible, x, y,
 *  w, h, topmost, coveredBy}]}; `vp`: {width, height}; `mobile`: small tap targets are looked at on a phone only.
 *  `afterPresses`: the audit has pressed controls on this page already, so a panel it opened may lie over others — only
 *  the page-wide checks (sideways scroll, the key controls) are made, not control against control. */
export function layoutFindings(snap, vp, { mobile = false, minTap = 24, overlapShare = 0.2, afterPresses = false } = {}) {
  const out = [];
  if (snap.scrollWidth > snap.clientWidth + 1) {
    out.push({ type: 'horizontal-overflow', severity: 'S2', selector: snap.wide?.[0]?.selector ?? 'html',
      detail: `the page scrolls sideways: content ${snap.scrollWidth}px in a ${snap.clientWidth}px viewport`, metric: { scrollWidth: snap.scrollWidth, clientWidth: snap.clientWidth, widest: (snap.wide ?? []).slice(0, 5) } });
  }
  for (const m of snap.must ?? []) {
    if (!m.found || !m.visible) out.push({ type: 'cta-missing', severity: 'S1', selector: m.selector, detail: `key control ${m.label ?? m.selector} is ${m.found ? 'not visible' : 'not on the page'}` });
    else if (!inside(m, vp)) out.push({ type: 'cta-off-viewport', severity: 'S1', selector: m.selector, detail: `key control ${m.label ?? m.selector} is outside the ${vp.width}×${vp.height} viewport (at ${Math.round(m.x)},${Math.round(m.y)}, ${Math.round(m.w)}×${Math.round(m.h)})`, metric: { x: m.x, y: m.y, w: m.w, h: m.h } });
    else if (m.topmost === false) out.push({ type: 'cta-covered', severity: 'S1', selector: m.selector, detail: `key control ${m.label ?? m.selector} is covered by ${m.coveredBy ?? 'another element'}` });
  }
  if (afterPresses) return out;
  const cs = (snap.controls ?? []).filter(c => c.w > 0 && c.h > 0);
  for (const c of cs) {
    if (!c.scrollClipped && (c.x + c.w > vp.width + 1 || c.x < -1) && c.x < vp.width && c.x + c.w > 0) {
      out.push({ type: 'control-clipped', severity: 'S2', selector: c.selector, detail: `control "${c.text}" is cut off by the viewport edge (x ${Math.round(c.x)}…${Math.round(c.x + c.w)} of ${vp.width})` });
    }
    if (c.topmost === false && c.coveredByControl) out.push({ type: 'control-covered', severity: 'S2', selector: c.selector, detail: `control "${c.text}" is covered at its centre by another control (${c.coveredBy})` });
    if (mobile && (c.w < minTap || c.h < minTap)) out.push({ type: 'small-tap-target', severity: 'S3', selector: c.selector, detail: `control "${c.text}" is ${Math.round(c.w)}×${Math.round(c.h)}px (under ${minTap}px) on a phone` });
  }
  for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
    const a = cs[i], b = cs[j];
    if (a.topmost === false || b.topmost === false) continue;              // a covered one is named above, once
    if (a.path && b.path && (a.path.startsWith(b.path) || b.path.startsWith(a.path))) continue;   // one holds the other
    const x = intersection(a, b); if (!x) continue;
    const share = area(x) / Math.min(area(a), area(b));
    // one lying wholly on a larger one, each still answering at its own centre (a close button on a sheet's handle bar): minor
    if (share >= 0.95 && Math.max(area(a), area(b)) >= 2 * Math.min(area(a), area(b))) out.push({ type: 'control-stacked', severity: 'S3', selector: `${a.selector} ∩ ${b.selector}`, detail: `control "${area(a) < area(b) ? a.text : b.text}" lies wholly on the larger control "${area(a) < area(b) ? b.text : a.text}"` });
    else if (share >= overlapShare) out.push({ type: 'control-overlap', severity: 'S2', selector: `${a.selector} ∩ ${b.selector}`, detail: `controls "${a.text}" and "${b.text}" overlap (${Math.round(share * 100)}% of the smaller one)`, metric: { share: Math.round(share * 100) / 100 } });
  }
  return out;
}

export const BUDGET = { firstActionMs: 10_000, joinedMs: 30_000 };
const norm = s => squeeze(s).replace(/\d+/g, '#');

/** Every finding of one run (one page × one viewport), each {type, severity, selector, detail, step?, shot?}. */
export function buildFindings(run, budget = BUDGET) {
  const f = [];
  for (const b of run.blocked ?? []) f.push({ type: 'flow-blocked', severity: 'S1', selector: b.selector ?? null, step: b.step, detail: b.detail, evidence: b.evidence, shot: b.shot });
  for (const e of run.pageErrors ?? []) f.push({ type: 'page-error', severity: 'S1', selector: null, step: e.step, detail: `uncaught error: ${e.text}` });
  for (const e of run.consoleErrors ?? []) f.push({ type: 'console-error', severity: 'S2', selector: null, step: e.step, detail: `console error: ${e.text}${e.url ? ` (${e.url})` : ''}` });
  for (const w of run.blockedWrites ?? []) f.push({ type: 'write-attempt', severity: 'S1', selector: null, step: w.step, detail: `the page tried a write while only looking: ${w.method} ${w.url} (stopped by the audit)` });
  for (const h of run.forbidden ?? []) {
    f.push({ type: h.variant ? 'forbidden-word-variant' : 'forbidden-word', severity: h.variant ? 'S3' : 'S1', selector: h.selector, step: h.step, shot: h.shot,
      detail: `${h.variant ? 'listed form of a forbidden word' : 'forbidden word'} "${h.match}" (${h.word}) in ${h.where}: “${h.context}”`, word: h.word });
  }
  for (const s of run.steps ?? []) for (const l of s.layout ?? []) f.push({ ...l, step: s.name, shot: s.shot });
  for (const c of run.controls ?? []) {
    if (c.result === 'dead') f.push({ type: 'dead-control', severity: 'S2', selector: c.selector, step: c.step, detail: `control "${c.text}" does nothing when pressed (no change in the page, its address or its picture)` });
    else if (c.result === 'error') f.push({ type: 'control-error', severity: 'S1', selector: c.selector, step: c.step, detail: `pressing "${c.text}" raised: ${c.errors.join(' | ')}` });
    else if (c.result === 'blocked') f.push({ type: 'control-blocked', severity: 'S2', selector: c.selector, step: c.step, detail: `control "${c.text}" cannot be pressed: ${c.blockedBy}` });
  }
  for (const x of run.soundSwitches ?? []) f.push({ type: 'sound-switched-on', severity: 'S2', selector: x.selector, step: x.step, detail: `after pressing "${x.text}" the page's ${x.switched.join(' and ')} setting was on, though the visitor had it off (the audit switched it off again; the browser stayed muted)` });
  const m = run.metrics ?? {};
  if (m.firstActionMs != null && m.firstActionMs > budget.firstActionMs) f.push({ type: 'slow-first-action', severity: 'S3', selector: m.firstActionSelector ?? null, detail: `the first action took ${m.firstActionMs} ms (budget ${budget.firstActionMs} ms)`, metric: { firstActionMs: m.firstActionMs } });
  if (m.joinedMs != null && m.joinedMs > budget.joinedMs) f.push({ type: 'slow-start', severity: 'S3', selector: null, detail: `reaching the first turn took ${m.joinedMs} ms (budget ${budget.joinedMs} ms)`, metric: { joinedMs: m.joinedMs } });
  if (run.turnsWanted && (m.turnsSeen ?? 0) < run.turnsWanted) f.push({ type: 'turns-short', severity: 'S1', selector: run.turnSelector ?? null, detail: `only ${m.turnsSeen ?? 0} of ${run.turnsWanted} turns went by in the time allowed` });
  return f;
}

const WEIGHT = { S1: 25, S2: 10, S3: 3 };
const SEV = ['S1', 'S2', 'S3'];
/** A finding's identity across steps, viewports and pages (numbers folded, so "Turn 462" and "Turn 463" are one). */
export const findingKey = f => `${f.type}|${norm(f.selector ?? '')}|${norm(f.type.startsWith('forbidden') ? `${f.word}|${f.detail.replace(/^.*?: /, '')}` : f.detail)}`.toLowerCase();

/** {score 0–100, pass, counts, findings}: findings merged within the run; pass = no S1 and no S2. */
export function scoreRun(run, budget = BUDGET) {
  const merged = new Map();
  for (const f of buildFindings(run, budget)) {
    const k = findingKey(f), old = merged.get(k);
    if (old) { old.count++; if (f.step && !old.steps.includes(f.step)) old.steps.push(f.step); }
    else merged.set(k, { ...f, count: 1, steps: f.step ? [f.step] : [] });
  }
  const findings = [...merged.values()].sort((a, b) => SEV.indexOf(a.severity) - SEV.indexOf(b.severity) || b.count - a.count || a.type.localeCompare(b.type));
  const counts = { S1: 0, S2: 0, S3: 0 };
  for (const f of findings) counts[f.severity]++;
  const score = Math.max(0, 100 - findings.reduce((n, f) => n + WEIGHT[f.severity], 0));
  return { score, pass: counts.S1 === 0 && counts.S2 === 0, counts, findings };
}

/** The same finding across runs merged: [{…finding, runs: ['demo desktop', …], count}] by severity, then reach. */
export function rankFriction(runs) {
  const merged = new Map();
  for (const r of runs) for (const f of r.result.findings) {
    const k = findingKey(f), tag = `${r.target} ${r.viewport}`, old = merged.get(k);
    if (old) { old.count += f.count; if (!old.runs.includes(tag)) old.runs.push(tag); for (const s of f.steps) if (!old.steps.includes(s)) old.steps.push(s); if (!old.shot && f.shot) old.shot = f.shot; }
    else merged.set(k, { ...f, steps: [...f.steps], runs: [tag] });
  }
  return [...merged.values()].sort((a, b) => SEV.indexOf(a.severity) - SEV.indexOf(b.severity) || b.runs.length - a.runs.length || b.count - a.count || a.type.localeCompare(b.type));
}

const ms = v => (v == null ? '—' : `${v} ms`);
const cell = s => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
const code = s => (s ? `\`${String(s).replace(/`/g, "'")}\`` : '—');

/** The Markdown report. `report`: {generatedAt, tool, browser: {muted, args}, runs: [{target, url, viewport, mode, metrics, result, steps, controls, …}], friction}. */
export function renderMarkdown(report, { top = 15, title = 'First-5-minute playtest & UX friction audit' } = {}) {
  const L = [];
  L.push(`# ${title}`, '');
  L.push(`Generated ${report.generatedAt} by \`${report.tool}\`. Browser: headless Chromium, ${report.browser?.muted ? 'muted (`--mute-audio` read back from its command line; the page\'s own sound setting off)' : 'MUTE NOT CONFIRMED'}.`, '');
  const pass = report.runs.every(r => r.result.pass);
  L.push(`**Overall: ${pass ? 'PASS' : 'FAIL'}** — ${report.runs.filter(r => r.result.pass).length} of ${report.runs.length} runs pass (a run passes with no S1 and no S2 finding).`, '');
  L.push('## Runs', '', '| Page | Viewport | Mode | Score | Result | First control shown | First action | First turn reached | Turns seen | Console errors | Page errors | Dead controls | Forbidden words | S1 / S2 / S3 |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const r of report.runs) {
    const m = r.metrics, dead = r.controls.filter(c => c.result === 'dead').length, words = (r.forbidden ?? []).filter(h => !h.variant).length;
    L.push(`| ${cell(r.target)} | ${r.viewport} ${r.size} | ${r.mode} | ${r.result.score} | ${r.result.pass ? 'pass' : 'FAIL'} | ${ms(m.firstControlMs)} | ${ms(m.firstActionMs)} | ${ms(m.joinedMs)} | ${m.turnsSeen ?? '—'}${r.turnsWanted ? ` / ${r.turnsWanted}` : ''} | ${r.consoleErrors.length} | ${r.pageErrors.length} | ${dead} of ${r.controls.length} | ${words} | ${r.result.counts.S1} / ${r.result.counts.S2} / ${r.result.counts.S3} |`);
  }
  L.push('', 'Times are from the start of navigation. "First action" = the first control press that the page answered.', '');
  L.push(`## Top friction (ranked: severity, then how many runs show it)`, '');
  if (!report.friction.length) L.push('None found.', '');
  report.friction.slice(0, top).forEach((f, i) => {
    L.push(`${i + 1}. **${f.severity} · ${f.type}** — ${f.detail}`);
    L.push(`   - where: ${code(f.selector)}${f.steps.length ? ` · step ${f.steps.join(', ')}` : ''} · seen in ${f.runs.join('; ')} (${f.count}×)`);
    if (f.evidence) L.push(`   - ${f.evidence}`);
    if (f.shot) L.push(`   - screenshot: \`${f.shot}\``);
    if (f.metric) L.push(`   - metric: \`${JSON.stringify(f.metric)}\``);
  });
  if (report.friction.length > top) L.push('', `(${report.friction.length - top} more in the JSON report.)`);
  L.push('');
  for (const r of report.runs) {
    L.push(`## ${r.target} — ${r.viewport} ${r.size} (${r.mode})`, '', `URL \`${r.url}\` · score ${r.result.score} · ${r.result.pass ? 'pass' : 'FAIL'}`, '');
    L.push('| Step | At | Screenshot | Layout findings |', '|---|---|---|---|');
    for (const s of r.steps) L.push(`| ${cell(s.name)} | ${ms(s.atMs)} | ${s.shot ? code(s.shot) : '—'} | ${s.layout.length ? cell(s.layout.map(l => `${l.severity} ${l.type} ${l.selector ?? ''}`).join('; ')) : 'none'} |`);
    if (r.metrics.turnMs?.length) L.push('', `Turn lengths seen: ${r.metrics.turnMs.map(t => `${t} ms`).join(', ')}.`);
    const by = {}; for (const c of r.controls) by[c.result] = (by[c.result] ?? 0) + 1;
    if (r.soundSwitches?.length) L.push('', `Sound switches found by pressing (switched off again at once; the browser stayed muted): ${r.soundSwitches.map(x => `"${x.text}" ${code(x.selector)} → ${x.switched.join(' + ')}`).join('; ')}.`);
    L.push('', `Controls pressed: ${r.controls.length} (${Object.entries(by).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'}). Never pressed: ${r.neverPressed?.length ? r.neverPressed.map(code).join(', ') : 'none'}.`);
    const bad = r.controls.filter(c => !['ok', 'noop-selected'].includes(c.result));
    if (bad.length) { L.push('', '| Control | Selector | Step | Result |', '|---|---|---|---|'); for (const c of bad) L.push(`| ${cell(c.text)} | ${code(c.selector)} | ${cell(c.step)} | ${c.result}${c.blockedBy ? `: ${cell(c.blockedBy)}` : ''}${c.errors?.length ? `: ${cell(c.errors.join(' / '))}` : ''} |`); }
    if (r.result.findings.length) { L.push('', 'Findings:', ''); for (const f of r.result.findings) L.push(`- ${f.severity} ${f.type}${f.count > 1 ? ` ×${f.count}` : ''}: ${f.detail}${f.selector ? ` — ${code(f.selector)}` : ''}`); }
    L.push('');
  }
  return L.join('\n');
}
