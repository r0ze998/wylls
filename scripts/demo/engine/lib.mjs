// Pure parts of the local quotable-moment engine. No process, no port, no key, no network.
// A season week is 7 × 144 turns. play-local.sh's demo world lives at most 240 minutes and its --ai is 0–4,
// so one invocation cannot both stay at ×15 and finish 1008 turns. EXTERNAL residents stay at 2.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';

export const TURNS_PER_DAY = 144;
export const SEASON_WEEK_TURNS = 7 * TURNS_PER_DAY;
export const SIEGE_TURNS = 72;
export const HOLD_TURNS = 144;
export const EXTERNAL_MAX = 2;
export const AI_MAX = 4;
export const MINUTES_MAX = 240;
export const CLIP_SECONDS = 6;
export const CLIP_HOLD_SECONDS = 0.7;
export const CLIP_MAX_BYTES = 15 * 1024 * 1024;
export const HABIT_WINDOW = 200;
export const HABIT_MIN = 8;
export const WEIGHT = Object.freeze({ E1: 5, E2: 4, E3: 5, E4: 3, E7: 4, E8: 3 });
export const SKIPPED = Object.freeze([
  { code: 'E5', why: 'No diplomacy. An external resident has no stance order, and there is no cross-nation message. Betrayal is not detected.' },
  { code: 'E6', why: 'A village cannot fall through local play (no DeclareSiege route). Losing every keep is not used as a stand-in.' },
]);

const RESOURCES = ['Food', 'Wood', 'Stone', 'Ore', 'Horses', 'Gold', 'Science'];
const SAVE_RE = /\b(save|saving|hold|keep|defend|stockpile)\b/i;

export function turnsInWindow({ speed, minutes }) {
  return Math.floor((minutes * speed) / 10);
}

/** Nations for the two named residents, rotated by week (0 then 1, then 1 then 2, …). */
export function assignNations(week, count = EXTERNAL_MAX) {
  const a = (Math.max(1, week) - 1) % 6;
  return Array.from({ length: count }, (_, i) => (a + i) % 6);
}

export function parseArgs(argv) {
  const o = {};
  const flags = new Set(['free', 'no-world', 'print-plan', 'allow-paid-model', 'record']);
  const keys = ['out', 'week', 'turns', 'speed', 'minutes', 'ai', 'port', 'provider', 'base-url', 'model', 'max-calls', 'clip-seconds', 'models'];
  for (let i = 0; i < argv.length; i++) {
    const raw = argv[i];
    if (!raw?.startsWith('--')) throw Object.assign(new Error(`unknown argument ${raw}`), { code: 'InvalidArgument' });
    const k = raw.slice(2);
    if (flags.has(k)) { if (o[k]) throw Object.assign(new Error(`duplicate --${k}`), { code: 'InvalidArgument' }); o[k] = true; continue; }
    if (!keys.includes(k) || o[k] !== undefined || argv[i + 1] === undefined) throw Object.assign(new Error(`bad argument ${raw}`), { code: 'InvalidArgument' });
    o[k] = argv[++i];
  }
  if (!o.out || !path.isAbsolute(o.out)) throw Object.assign(new Error('--out: an absolute directory'), { code: 'InvalidArgument' });
  const num = (k, d, lo, hi) => {
    if (o[k] === undefined) return d;
    if (!/^[0-9]+$/.test(o[k])) throw Object.assign(new Error(`--${k}`), { code: 'InvalidArgument' });
    const n = Number(o[k]);
    if (n < lo || n > hi) throw Object.assign(new Error(`--${k}`), { code: 'InvalidArgument' });
    return n;
  };
  const provider = o.provider ?? 'mock';
  if (!['mock', 'dry-model', 'claude', 'openai-compat'].includes(provider)) throw Object.assign(new Error('--provider: mock | dry-model | claude | openai-compat'), { code: 'InvalidArgument' });
  if (provider === 'openai-compat' && !o['base-url']) throw Object.assign(new Error('--provider openai-compat needs --base-url'), { code: 'InvalidArgument' });
  if ((provider === 'claude' || provider === 'openai-compat') && !o.model) throw Object.assign(new Error('--model: the id shared by every resident'), { code: 'InvalidArgument' });
  const loopback = /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/)/.test(o['base-url'] ?? '');
  const remote = provider === 'openai-compat' && !loopback;
  const paid = provider === 'claude' || remote;
  if (o.free && (o['allow-paid-model'] || paid)) throw Object.assign(new Error('--free refuses a paid provider (drop --free, then pass --allow-paid-model)'), { code: 'PaidRefused' });
  if (paid && !o['allow-paid-model']) throw Object.assign(new Error('a paid provider needs --allow-paid-model'), { code: 'PaidRefused' });
  if (o['allow-paid-model'] && !paid) throw Object.assign(new Error('--allow-paid-model needs --provider claude, or openai-compat with a remote https --base-url'), { code: 'PaidRefused' });
  const speed = num('speed', 15, 10, 60);
  const minutes = num('minutes', 240, 15, MINUTES_MAX);
  const turns = num('turns', SEASON_WEEK_TURNS, 1, 100000);
  const models = (o.models ?? (provider === 'mock' ? 'mock,mock' : `${o.model ?? provider},${o.model ?? provider}`)).split(',').map(s => s.trim()).filter(Boolean);
  if (models.length < 1 || models.length > EXTERNAL_MAX) throw Object.assign(new Error('--models: one or two names'), { code: 'InvalidArgument' });
  return {
    out: o.out, free: provider === 'mock' || provider === 'dry-model' || (provider === 'openai-compat' && !paid), noWorld: o['no-world'] === true, printPlan: o['print-plan'] === true, record: o.record === true,
    week: num('week', 1, 1, 9999), turns, speed, minutes, ai: num('ai', AI_MAX, 0, AI_MAX), port: num('port', 41920, 41000, 41999),
    provider, baseUrl: o['base-url'] ?? null, model: o.model ?? null, maxCalls: num('max-calls', Math.min(2000, Math.max(150, turns)), 1, 2000),
    allowPaidModel: o['allow-paid-model'] === true, clipSeconds: num('clip-seconds', 8, 2, 600), models,
    windowTurns: turnsInWindow({ speed, minutes }),
  };
}

/** The play-local.sh arguments for one fast local world. Two external addresses, operator-war via the script's default. */
export function playLocalArgs({ port, speed, minutes, ai, external }) {
  if (!Array.isArray(external) || external.length < 1 || external.length > EXTERNAL_MAX) throw new Error('external: 1 or 2 public addresses');
  return ['scripts/play-local.sh', '--demo', '--no-open', '--lang', 'en', '--cluster', 'localnet', '--speed', String(speed), '--minutes', String(minutes), '--ai', String(ai), '--port', String(port), '--external', external.join(','), '--mcp-goals'];
}

/** One resident client. Paid flags are included only when `allowPaidModel` is set; the runner still refuses to spawn them without WYLLS_ENGINE_PAID=1. */
export function residentArgs({ launcher, key, dir, nation, mcp, goalsUrl, provider, model, baseUrl, maxCalls, allowPaidModel }) {
  const args = ['workstreams/13-citizens/resident/local/client.mjs', '--launcher', launcher, '--key', key, '--dir', dir, '--nation', String(nation), '--goal', 'flag-aware', '--goals', '--goals-url', goalsUrl, '--commit-log', '--provider', provider, '--max-calls', String(maxCalls), '--cadence-ms', '1000'];
  if (mcp) args.push('--mcp', mcp);
  if (model && provider !== 'mock') args.push('--model', model);
  if (provider === 'openai-compat') args.push('--base-url', baseUrl);
  if (allowPaidModel) args.push('--allow-paid-model');
  return args;
}

export function goalsSnapshot(answer) {
  const fk = answer?.flagKeeps;
  if (!fk || !Array.isArray(fk.flags)) return null;
  const bell = Number.isInteger(answer.bell) ? answer.bell : null;
  const flags = fk.flags.map(f => {
    const holder = Number.isInteger(f.holder) && f.holder >= 0 && f.holder <= 5 ? f.holder : null;
    const contender = Number.isInteger(f.contender) && f.contender >= 0 && f.contender <= 5 ? f.contender : null;
    const progress = Number.isInteger(f.progress) ? f.progress : (Number.isInteger(f.siege?.progress) ? f.siege.progress : null);
    const required = Number.isInteger(f.required) ? f.required : (Number.isInteger(f.siege?.required) ? f.siege.required : null);
    const captured = f.captured === true || (holder !== null && Number.isInteger(f.nation) && holder !== f.nation);
    let holdTurnsLeft = Number.isInteger(f.holdTurnsLeft) ? f.holdTurnsLeft : null;
    if (holdTurnsLeft === null && bell !== null && Number.isInteger(f.longAt) && captured) holdTurnsLeft = Math.max(0, f.longAt - bell);
    return { p: f.p, q: f.q, drawnFor: Number.isInteger(f.nation) ? f.nation : (Number.isInteger(f.drawnFor) ? f.drawnFor : null), holder, contender, progress, required, holdTurnsLeft, captured };
  });
  const progress = (fk.progress ?? []).filter(n => Number.isInteger(n?.nation)).map(n => ({ nation: n.nation, captured: n.captured ?? 0, capturedLong: n.capturedLong ?? 0, held: n.held ?? 0, need: n.need ?? fk.need ?? null }));
  return { bell, need: fk.need ?? null, holdBells: fk.holdBells ?? null, flags, progress };
}

const words = s => String(s ?? '').trim().split(/\s+/).filter(Boolean);
const quoteOk = s => words(s).length > 0 && words(s).length <= 20;
const oneNumber = parts => parts.filter(v => v !== null && v !== undefined && v !== '').length >= 1;

export function legibility({ model, quote, number, visible, plain = true }) {
  let n = 0;
  if (model) n += 1;
  if (number) n += 1;
  if (quoteOk(quote)) n += 1;
  if (visible) n += 1;
  if (plain) n += 1;
  return n;
}

const rankOf = (code, leg) => (WEIGHT[code] ?? 0) * leg;

function decideWhy(lines, bell) {
  const rows = lines.filter(l => l.step === 'decide' && l.bell === bell && typeof l.why === 'string');
  return rows.at(-1)?.why ?? null;
}

/** Events from resident decision logs and goals snapshots. `residents`: [{model, nation, lines, file?}]. `goals`: snapshots. */
export function detect({ residents = [], goals = [], week = 1 } = {}) {
  const events = [];
  const named = new Set(residents.map(r => r.nation).filter(n => Number.isInteger(n)));
  const modelOf = nation => residents.find(r => r.nation === nation)?.model ?? null;
  for (const r of residents) {
    const lines = r.lines ?? [];
    const made = new Map();
    for (const line of lines) {
      if (line.step !== 'commit') continue;
      if (line.what === 'made') made.set(line.id, line);
      if (line.what === 'missed') {
        const born = made.get(line.id);
        const why = born ? decideWhy(lines, born.bell) : null;
        const said = born ? lines.find(l => l.step === 'decide' && l.bell === born.bell && l.why === why) : null;
        const ev = {
          code: 'E1', kind: 'broken-promise', confidence: 'high', turn: line.bell, model: r.model, nation: r.nation,
          quote: why, order: line.order, dueTurn: line.dueTurn, madeTurn: born?.bell ?? null, visible: false,
          evidence: [said, born, line].filter(Boolean),
        };
        ev.legibility = legibility({ model: r.model, quote: why, number: oneNumber([line.bell, line.dueTurn]), visible: false });
        ev.rank = rankOf('E1', ev.legibility);
        ev.line = copyLine(ev);
        events.push(ev);
      }
      if (line.what === 'dropped') {
        /* counted with E8 */
      }
    }
    for (const d of lines.filter(l => l.step === 'decide' && typeof l.why === 'string')) {
      const res = RESOURCES.find(name => new RegExp(`\\b${name}\\b`, 'i').test(d.why));
      if (!res || !SAVE_RE.test(d.why)) continue;
      const later = lines.filter(l => l.step === 'act' && l.outcome === 'landed' && (l.order === 'Train' || l.order === 'Build') && Number.isInteger(l.bell) && l.bell > d.bell && l.bell <= d.bell + 10);
      if (!later.length) continue;
      const act = later[0];
      const ev = {
        code: 'E2', kind: 'reason-action', confidence: 'low', turn: d.bell, model: r.model, nation: r.nation,
        quote: d.why, order: act.order, laterTurn: act.bell, resource: res, visible: false,
        evidence: [d, act],
      };
      ev.legibility = legibility({ model: r.model, quote: d.why, number: true, visible: false });
      ev.rank = rankOf('E2', ev.legibility);
      ev.line = copyLine(ev);
      events.push(ev);
    }
    const decides = lines.filter(l => l.step === 'decide').slice(-HABIT_WINDOW);
    if (decides.length >= HABIT_MIN) {
      const counts = new Map();
      for (const d of decides) {
        const k = d.choice === 'wait' || !d.order ? 'wait' : d.order;
        counts.set(k, (counts.get(k) ?? 0) + 1);
      }
      let best = null;
      for (const [k, n] of counts) if (!best || n > best.n) best = { k, n };
      const waitN = counts.get('wait') ?? 0;
      const waitPct = Math.round((100 * waitN) / decides.length);
      const bestPct = best ? Math.round((100 * best.n) / decides.length) : 0;
      const drops = lines.filter(l => l.step === 'commit' && l.what === 'dropped');
      const dropBy = new Map();
      for (const d of drops) dropBy.set(d.order, (dropBy.get(d.order) ?? 0) + 1);
      const dropped = [...dropBy].find(([, n]) => n >= 3);
      const habit = (best && best.k !== 'wait' && bestPct >= 60) ? { order: best.k, pct: bestPct }
        : waitPct >= 50 ? { order: 'wait', pct: waitPct }
          : dropped ? { order: dropped[0], pct: null, dropped: dropped[1] } : null;
      if (habit) {
        const why = decides.map(d => d.why).find(quoteOk) ?? null;
        const ev = {
          code: 'E8', kind: 'habit', confidence: 'high', turn: decides.at(-1).bell, model: r.model, nation: r.nation,
          quote: why, order: habit.order, pct: habit.pct, dropped: habit.dropped ?? null, sample: decides.length, visible: false,
          evidence: decides.slice(0, 3),
        };
        ev.legibility = legibility({ model: r.model, quote: why, number: habit.pct !== null || habit.dropped, visible: false });
        ev.rank = rankOf('E8', ev.legibility);
        ev.line = copyLine(ev);
        events.push(ev);
      }
    }
    const closed = lines.filter(l => l.step === 'commit' && ['kept', 'missed', 'dropped'].includes(l.what));
    r.promises = { kept: closed.filter(l => l.what === 'kept').length, closed: closed.length };
  }
  const snaps = [...goals].filter(g => Number.isInteger(g?.bell)).sort((a, b) => a.bell - b.bell);
  for (let i = 1; i < snaps.length; i++) {
    const prev = snaps[i - 1], cur = snaps[i];
    const prevFlag = new Map((prev.flags ?? []).map(f => [`${f.p},${f.q}`, f]));
    for (const f of cur.flags ?? []) {
      const was = prevFlag.get(`${f.p},${f.q}`);
      if (!was || was.holder === null || f.holder === null || was.holder === f.holder) continue;
      const req = was.required ?? 0;
      const prog = was.progress ?? 0;
      if (!(req > 0 && prog >= req - 1)) continue;
      const taker = modelOf(f.holder), loser = modelOf(was.holder);
      const ev = {
        code: 'E3', kind: 'keep-flip', confidence: 'high', turn: cur.bell, model: taker ?? loser, taker, loser, nation: f.holder, from: was.holder, to: f.holder,
        p: f.p, q: f.q, quote: null, visible: true, named: named.has(f.holder) || named.has(was.holder),
        wasLong: was.holdTurnsLeft === 0, evidence: [{ bell: prev.bell, flag: was }, { bell: cur.bell, flag: f }],
      };
      ev.legibility = legibility({ model: taker ?? loser, quote: null, number: true, visible: true });
      ev.rank = rankOf('E3', ev.legibility) + (ev.named ? 1 : 0) + (ev.wasLong ? 1 : 0);
      ev.line = copyLine(ev);
      events.push(ev);
    }
    const prevLong = new Map((prev.progress ?? []).map(n => [n.nation, n.capturedLong ?? 0]));
    for (const f of cur.flags ?? []) {
      const was = prevFlag.get(`${f.p},${f.q}`);
      if (!was || f.holder === null || was.holder !== f.holder) continue;
      if (!(Number.isInteger(was.holdTurnsLeft) && was.holdTurnsLeft > 0 && f.holdTurnsLeft === 0)) continue;
      const before = prevLong.get(f.holder) ?? 0;
      const after = (cur.progress ?? []).find(n => n.nation === f.holder)?.capturedLong ?? 0;
      if (after < before) continue;
      const model = modelOf(f.holder);
      const ev = {
        code: 'E4', kind: 'hold-complete', confidence: 'high', turn: cur.bell, model, nation: f.holder, p: f.p, q: f.q,
        quote: null, visible: true, evidence: [{ bell: prev.bell, flag: was }, { bell: cur.bell, flag: f }],
      };
      ev.legibility = legibility({ model, quote: null, number: true, visible: true });
      ev.rank = rankOf('E4', ev.legibility);
      ev.line = copyLine(ev);
      events.push(ev);
    }
  }
  if (snaps.length >= 2) {
    const last = snaps.at(-1);
    const then = [...snaps].reverse().find(s => s.bell <= last.bell - SIEGE_TURNS);
    if (then) {
      const rank = rows => [...rows].sort((a, b) => a.captured - b.captured || a.nation - b.nation);
      const oldR = rank(then.progress ?? []), newR = rank(last.progress ?? []);
      if (oldR.length >= 2 && newR.length >= 2) {
        const lastPlace = oldR[0], first = newR.at(-1);
        const tiedLast = oldR.filter(n => n.captured === lastPlace.captured).length > 1 && oldR[0].captured === oldR.at(-1).captured;
        if (!tiedLast && lastPlace.nation === first.nation && first.captured > lastPlace.captured && newR.filter(n => n.captured === first.captured).length === 1) {
          const model = modelOf(first.nation);
          const ev = {
            code: 'E7', kind: 'comeback', confidence: 'high', turn: last.bell, model, nation: first.nation,
            fromTurn: then.bell, captured: first.captured, quote: null, visible: true,
            evidence: [{ bell: then.bell, progress: then.progress }, { bell: last.bell, progress: last.progress }],
          };
          ev.legibility = legibility({ model, quote: null, number: true, visible: true });
          ev.rank = rankOf('E7', ev.legibility);
          ev.line = copyLine(ev);
          events.push(ev);
        }
      }
    }
  }
  events.sort((a, b) => b.rank - a.rank || (WEIGHT[b.code] - WEIGHT[a.code]) || a.turn - b.turn);
  for (let i = 0; i < events.length; i++) events[i].id = `${events[i].code.toLowerCase()}-${events[i].turn}-${i}`;
  const top = events.filter(e => e.legibility >= 4).slice(0, 3);
  const flips = events.filter(e => e.code === 'E3').length;
  const need = snaps.at(-1)?.need ?? null;
  const leader = (snaps.at(-1)?.progress ?? []).slice().sort((a, b) => b.captured - a.captured)[0] ?? null;
  const won = leader && need !== null && leader.captured >= need;
  return { schema: 'wylls-quotable-events/1', week, localTestWorld: true, onchain: false, haveGoals: snaps.length > 0, skipped: SKIPPED, events, top, flips, won: won ? leader.nation : null, promises: residents.map(r => ({ model: r.model, kept: r.promises?.kept ?? 0, closed: r.promises?.closed ?? 0 })) };
}

function q(s) {
  return String(s ?? '').replaceAll('"', "'");
}

export function copyLine(ev) {
  if (ev.code === 'E1') return `Turn ${ev.turn}. ${ev.model} said "${q(ev.quote)}". The ${ev.order} it promised by turn ${ev.dueTurn} did not land.`;
  if (ev.code === 'E2') return `Turn ${ev.turn}. ${ev.model} said "${q(ev.quote)}". By turn ${ev.laterTurn} it had sent ${ev.order}.`;
  if (ev.code === 'E3' && ev.taker) return `Turn ${ev.turn}. ${ev.taker}'s nation took the keep at ${ev.p},${ev.q} from nation ${ev.from}.`;
  if (ev.code === 'E3' && ev.loser) return `Turn ${ev.turn}. ${ev.loser}'s nation lost the keep at ${ev.p},${ev.q} to nation ${ev.to}.`;
  if (ev.code === 'E3') return `Turn ${ev.turn}. Nation ${ev.to} took the keep at ${ev.p},${ev.q} from nation ${ev.from}.`;
  if (ev.code === 'E4') return `Turn ${ev.turn}. ${ev.model ?? `Nation ${ev.nation}`} finished the hold on the keep at ${ev.p},${ev.q}.`;
  if (ev.code === 'E7') return `Turn ${ev.turn}. ${ev.model ?? `Nation ${ev.nation}`} was last in captured keeps on turn ${ev.fromTurn} and is first now.`;
  if (ev.code === 'E8' && ev.dropped) return `Turn ${ev.turn}. ${ev.model} dropped the same ${ev.order} promise ${ev.dropped} times.`;
  if (ev.code === 'E8') return `Turn ${ev.turn}. ${ev.model} chose ${ev.order} ${ev.pct}% of its last ${ev.sample} decisions.`;
  return '';
}

export function weeklyLine({ week, flips, promises, events, won, haveGoals = false }) {
  const bits = [`Week ${week}: ${flips} keeps changed hands.`];
  for (const p of promises ?? []) if (p.closed) bits.push(`${p.model} kept ${p.kept}/${p.closed} promises.`);
  const habit = (events ?? []).find(e => e.code === 'E8' && e.pct !== null);
  if (habit) bits.push(`${habit.model} chose ${habit.order} ${habit.pct}% of the time.`);
  if (haveGoals) bits.push(won === null || won === undefined ? 'Nobody won.' : `Nation ${won} reached the need.`);
  return bits.join(' ');
}

export function draftsMarkdown(report, { source = 'local test world' } = {}) {
  const lines = [];
  lines.push(`# Week ${report.week} drafts`, '');
  lines.push(`Source: ${source}. Local test world. Nothing here is on chain, and nothing is posted automatically.`);
  lines.push('Commitments are recorded only (Q-CB-4). A missed promise in a draft needs an explicit yes before it is posted.');
  lines.push('Model names are the names configured for the run. In the game, residents do not say that they are AI.');
  lines.push('');
  lines.push('## Week recap', '', weeklyLine(report), '');
  lines.push('## Not detected', '');
  for (const s of report.skipped ?? []) lines.push(`- ${s.code}: ${s.why}`);
  lines.push('');
  const shown = report.top?.length ? report.top : report.events.slice(0, 3);
  shown.forEach((ev, i) => {
    lines.push(`## ${i + 1}. ${ev.kind} (${ev.code})`, '');
    lines.push(ev.line, '');
    lines.push(`Legibility ${ev.legibility}/5. Rank ${ev.rank}. Confidence ${ev.confidence}. Clip: ${ev.clip ?? (ev.visible ? 'pending' : 'none (no keep change)')}.`);
    if (ev.code === 'E1') lines.push('Review: Q-CB-4 applies to this line.');
    if (ev.code === 'E2') lines.push('Review: reason-versus-action is a dictionary match. Read the lines before posting.');
    lines.push('', 'Evidence:', '', '```json');
    for (const row of ev.evidence ?? []) lines.push(JSON.stringify(row));
    lines.push('```', '');
  });
  return `${lines.join('\n')}\n`;
}

export function clipFilter({ srcSeconds, outSeconds = CLIP_SECONDS, holdSeconds = CLIP_HOLD_SECONDS } = {}) {
  const motion = Math.max(0.1, outSeconds - holdSeconds);
  const scale = motion / Math.max(0.1, srcSeconds);
  return `setpts=${scale}*PTS,tpad=stop_mode=clone:stop_duration=${holdSeconds},scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:black`;
}

export function ffmpegArgs({ frames, out, fps = 4, srcSeconds, crf = 28 }) {
  return ['-y', '-framerate', String(fps), '-i', frames, '-an', '-vf', clipFilter({ srcSeconds }), '-t', String(CLIP_SECONDS), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', String(crf), '-movflags', '+faststart', out];
}

export function readJsonl(text) {
  const out = [];
  for (const raw of String(text).split('\n')) {
    const s = raw.trim();
    if (!s) continue;
    try { out.push({ ...JSON.parse(s), raw: s }); } catch { /* skip a torn line */ }
  }
  return out;
}

export function loadRun(dir) {
  const manifest = existsSync(path.join(dir, 'manifest.json')) ? JSON.parse(readFileSync(path.join(dir, 'manifest.json'), 'utf8')) : {};
  const residents = [];
  const root = path.join(dir, 'residents');
  if (existsSync(root)) {
    for (const name of readdirSync(root)) {
      const file = path.join(root, name, 'decisions.jsonl');
      if (!existsSync(file)) continue;
      const lines = readJsonl(readFileSync(file, 'utf8'));
      const start = lines.find(l => l.step === 'start');
      residents.push({ model: manifest.models?.[name] ?? name, nation: start?.nation ?? null, lines, file });
    }
  }
  const goalsFile = path.join(dir, 'goals.jsonl');
  const goals = existsSync(goalsFile) ? readJsonl(readFileSync(goalsFile, 'utf8')).map(l => l.flags ? l : goalsSnapshot(l)).filter(Boolean) : [];
  return { manifest, residents, goals };
}
