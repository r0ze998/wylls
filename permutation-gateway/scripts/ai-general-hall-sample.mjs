#!/usr/bin/env node
// The 戦績ホール's SAMPLE file (permutation-server/web/frontier/hall/hall-sample.json): a deterministic made-up arena —
// six Generals of five creators, thirty-two matches — run through the real register, card, rating and hall code, so
// the read-only hall page has something to show in the static demo. Marked `sample: true` and said so on the page:
// no real match, no real record. Its card IDs are real digests of their bodies (the page re-computes them); their
// line proofs are placeholders, so no card here re-derives from any world.
//
//   node scripts/ai-general-hall-sample.mjs [--check]    (--check: exit 1 when the file in the tree differs)
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { encode } from '../../permutation-server/web/sdk/base58.mjs';
import { admitGeneral, emptyRegister, recordSmoke, registerGeneral } from '../src/frontier/arena/generals.mjs';
import { buildCard, tierOf } from '../src/frontier/arena/record.mjs';
import { buildHall, setShowcase } from '../src/frontier/arena/hall.mjs';

export const SAMPLE_FILE = new URL('../../permutation-server/web/frontier/hall/hall-sample.json', import.meta.url);
const T0 = Date.UTC(2026, 11, 1, 3);
const H = 3_600_000, DAY = 86_400_000;
const key = s => encode(createHash('sha256').update(`wylls-hall-sample:${s}`).digest());

const GENERALS = [
  { creator: 'kai', name: '風林', motto: '疾きこと風の如し', style: '守りを固めてから一気に攻める', look: { banner: 'laurel', village: 'lanterns' }, model: 'sample-model 1.0' },
  { creator: 'mio', name: '白鷺', motto: '戦わずして勝つ', style: '同盟と補給で包囲する', look: { host: 'plume' } },
  { creator: 'ren', name: '鉄壁', motto: '一歩も退かず', style: '砦の増援を最優先', look: { banner: 'gilt' } },
  { creator: 'sora', name: '迅雷', motto: '先手必勝', style: '開幕から遠征を重ねる', look: {} },
  { creator: 'yuki', name: '霧隠', motto: '見えぬ者は討てぬ', style: '偵察と奇襲', look: { host: 'pennon', village: 'garland' } },
  { creator: 'kai', name: '山岳', motto: '動かざること山の如し', style: '自国の要所だけを守る', look: {} },
];

/** A seeded LCG (deterministic sample). */
function rng(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32); }

export function sampleHall() {
  const reg = emptyRegister();
  const ids = GENERALS.map((g, i) => {
    const r = registerGeneral(reg, { creator: g.creator, playKey: key(g.name), persona: { name: g.name, motto: g.motto, style: g.style, model: g.model ?? '' }, now: T0 + i * 60_000 });
    if (i < 5) {
      // (Q-AIM-17: a made-up smoke match first — this is a sample, nothing here was played)
      const sc = buildCard({ general: r, match: { world: `sample-smoke-${i + 1}`, season: 'sample:0', nation: i % 6, smoke: true }, fairPlay: { acts: 2, timeouts: 0, noContext: 0, capped: 0, timeoutShare: 0, flagged: false } });
      recordSmoke(reg, r.id, { ...sc, tier: 'A', checks: { idOk: true, lines: sc.lines.map(() => ({ ok: true, problems: [] })) } }, { now: T0 + H / 2 + i * 60_000 });
      admitGeneral(reg, r.id, { now: T0 + H + i * 60_000 });
    }
    setShowcase(reg, r.id, g.look);
    return r.id;
  });
  const rand = rng(20261211), cards = [];
  for (let m = 0; m < 32; m++) {
    const end = T0 + DAY + m * (DAY / 2), world = `sample-${String(m + 1).padStart(2, '0')}`;
    // two or three Generals a match, in different nations; the sixth General (registered, never admitted) plays none
    const playing = [0, 1, 2, 3, 4].filter(() => rand() < 0.62).slice(0, 3);
    while (playing.length < 2) { const x = Math.floor(rand() * 5); if (!playing.includes(x)) playing.push(x); }
    playing.forEach((gi, k) => {
      const g = reg.generals[ids[gi]], strength = [0.9, 0.7, 0.55, 0.45, 0.35][gi];
      const lines = [];
      if (rand() < strength) lines.push({ kind: 'capture', wallet: g.playKey, nation: k, province: { p: 3 + k, q: -1 - m % 3 }, quantity: 1, unit: 'province', bell: 120 + m * 7 + k, host: String(1000 + m * 10 + k), signatures: [`sample-proof-${m}-${k}-c`] });
      const troops = Math.floor(rand() * 900 * strength);
      if (troops >= 100) lines.push({ kind: 'reinforcement', wallet: g.playKey, nation: k, province: { p: 3 + k, q: -1 - m % 3 }, quantity: troops, unit: 'troops', bell: 90 + m * 5 + k, host: String(2000 + m * 10 + k), signatures: [`sample-proof-${m}-${k}-r`] });
      const acts = 18 + Math.floor(rand() * 20), timeouts = gi === 3 && m % 4 === 0 ? 9 : Math.floor(rand() * 2);
      const share = timeouts / (acts + timeouts);
      const card = buildCard({ general: g, match: { world, season: 'sample:0', nation: k, startedAt: end - 6 * H, endedAt: end, result: { keepsHeld: Math.floor(rand() * 4), keepsTotal: 6, goal: rand() < 0.2 ? 'achieved' : 'missed' } }, lines,
        fairPlay: { acts, timeouts, noContext: 0, capped: 0, timeoutShare: Math.round(share * 1000) / 1000, flagged: share > 0.2 } });
      // the checks a sample can honestly carry: none re-derived from a world; tiers are illustrated as A / B / C
      const pick = rand(), lineOk = pick < 0.7, sv = pick >= 0.7 && pick < 0.85;
      const checks = { idOk: true, lines: card.lines.map(() => ({ ok: lineOk, problems: lineOk ? [] : ['sample: not re-derived'] })), nation: { ok: lineOk, problems: lineOk ? [] : ['sample: not re-counted'] }, seasonVerifier: sv ? { pass: true, season: 'sample:0', reportDigest: createHash('sha256').update(world).digest('hex') } : null, checkedAt: end + H };
      cards.push({ ...card, checks, tier: tierOf(card, checks) });
    });
  }
  const params = JSON.parse(readFileSync(new URL('../src/frontier/prize-params.json', import.meta.url), 'utf8'));
  return { ...buildHall({ register: reg, cards, params, now: T0 + 9 * DAY }), sample: true };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const text = JSON.stringify(sampleHall()) + '\n';
  if (process.argv.includes('--check')) {
    const same = readFileSync(SAMPLE_FILE, 'utf8') === text;
    console.log(same ? 'hall-sample.json is current' : 'hall-sample.json differs: run node scripts/ai-general-hall-sample.mjs');
    process.exit(same ? 0 : 1);
  }
  writeFileSync(SAMPLE_FILE, text);
  console.log(`wrote ${SAMPLE_FILE.pathname} (${(text.length / 1024).toFixed(1)} KiB)`);
}
