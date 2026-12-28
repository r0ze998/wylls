// (solo-war-p4, wylls-solo-mvp-handoff.md PR 4 "年代記") The war's chronicle lines: alliances and truces made, a betrayal,
// a joint attack that came or was missed, an exile, and a nation that came near to a win or into check. Built like
// pathchron.mjs (and goalhud.mjs castleEvents): from goal records, keyed so a record seen twice adds nothing, fed to the
// page's chronicle through FS.demoCastles (permutation-server/web/frontier/screens/chronicle.mjs chronicleRows reads each
// entry's `kind` and `pact`). Only what the goal record already shows: the pact log (the record's `pact.log`, the war
// strip's own lines) and the threat levels warvisuals.mjs reads (demopersona.mjs pathThreat). Pure; display only.
import { inEachLang, lang } from '../../../permutation-server/web/lang.mjs';
import { CIV_NAMES } from '../../../permutation-server/web/i18n.mjs';
import { logKey, WAR_TEXT } from './warvisuals.mjs';

const KEYS = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'];
const nationName = n => (Number.isInteger(n) && n >= 0 && n < 6 ? CIV_NAMES[KEYS[n]] : '—');

/** The lines' words (EN / JA). */
export const PACT_CHRON_TEXT = {
  en: {
    path: { territory: 'the flag castles', science: 'science', economy: 'the great work', exploration: 'the marker', diplomacy: 'the council' },
    pact: (a, b) => `${a} and ${b} made an alliance`,
    truce: (a, b) => `${a} and ${b} made a truce`,
    betray: (a, b) => `${a} betrayed ${b}`,
    jointCame: (a, b) => `${a} came to the joint attack with ${b}`,
    jointMissed: (a, b) => `${a} missed the joint attack with ${b}`,
    exiled: n => `${n} was exiled for 10 turns`,
    near: (n, p) => `${n} came near to a win by ${p}`,
    check: (n, p) => `${n} is one step from a win by ${p}`,
    // (ai-stamp-words, owner r0ze 2026-12-16 22:00 Q-LCW-2 (a)) a check whose turns to a win are longer than the war has left
    // (warvisuals.mjs lateToWin, the moment's `late`): the banner's own words and the progress, not "one step from a win"
    // (r0ze 2026-12-27: "cannot win" only when it is `out` — demowar.mjs outOfReach; else it "came near")
    checkLate: (n, p, prog) => `${n} cannot win by ${p}${prog ? ` (${prog})` : ''}`,
  },
  ja: {
    path: { territory: '旗城', science: '科学', economy: '大事業', exploration: '未踏マーカー', diplomacy: '評議会' },
    pact: (a, b) => `${a}と${b}が同盟を結んだ`,
    truce: (a, b) => `${a}と${b}が停戦した`,
    betray: (a, b) => `${a}が${b}を裏切った`,
    jointCame: (a, b) => `${a}が${b}との共同攻撃に来た`,
    jointMissed: (a, b) => `${a}は${b}との共同攻撃に来なかった`,
    exiled: n => `${n}が10ターン追放された`,
    near: (n, p) => `${n}が${p}で勝利に近づいた`,
    check: (n, p) => `${n}が${p}で勝利まであと一歩になった`,
    checkLate: (n, p, prog) => `${n}は、${p}の道では勝てない${prog ? `（${prog}）` : ''}`,
  },
};
const words = f => inEachLang(() => f(PACT_CHRON_TEXT[lang() === 'en' ? 'en' : 'ja']));
const PACT_KINDS = new Set(['pact', 'truce', 'betray', 'joint-came', 'joint-missed', 'exiled']);

/**
 * The war's chronicle lines of goal record `g` (oldest first): every pact log entry of the kinds above that `prev` did not
 * have (with no `prev` — the page's first record, a reload — every one the record still carries: each has its turn), and
 * `threat` (warvisuals.mjs warEvents' 'near' / 'check' moments of this look). A joint attack's line stands at its castle.
 * → `[{key, bell, kind: 'war', pact, mine, p?, q?, tile?, words: {en, ja}}]`
 */
export function pactEvents(prev, g, threat = []) {
  const out = [];
  if (!g?.pact || g.posted === null || g.posted === undefined) return out;
  const me = g.player;
  const before = new Set(prev && prev.posted === g.posted && prev.player === g.player ? (prev.pact?.log ?? []).map(logKey) : []);
  const castleAt = n => { const c = (g.castles ?? []).find(x => x.nation === n); return c && [c.p, c.q, c.tile].every(Number.isInteger) ? { p: c.p, q: c.q, tile: c.tile } : {}; };
  for (const x of g.pact.log ?? []) {
    if (!PACT_KINDS.has(x.kind) || !Number.isInteger(x.bell)) continue;
    const key = logKey(x);
    if (before.has(key)) continue;
    const mine = x.a === me || x.b === me;
    const line = x.kind === 'pact' ? t => t.pact(nationName(x.a), nationName(x.b))
      : x.kind === 'truce' ? t => t.truce(nationName(x.a), nationName(x.b))
        : x.kind === 'betray' ? t => t.betray(nationName(x.a), nationName(x.b))
          : x.kind === 'joint-came' ? t => t.jointCame(nationName(x.b), nationName(x.a))
            : x.kind === 'joint-missed' ? t => t.jointMissed(nationName(x.b), nationName(x.a))
              : t => t.exiled(nationName(x.a));
    out.push({ key: `pact:${key}`, bell: x.bell, kind: 'war', pact: x.kind, mine: x.kind === 'exiled' ? x.a === me : mine,
      ...(x.kind.startsWith('joint') ? castleAt(x.castle) : x.kind === 'betray' ? castleAt(x.b) : {}), words: words(line) });
  }
  for (const e of threat ?? []) {
    if (e.kind !== 'near' && e.kind !== 'check') continue;
    out.push({ key: `threat:${e.key}`, bell: e.bell, kind: 'war', pact: e.kind, mine: e.nation === me, ...castleAt(e.nation),
      words: words(t => (e.kind === 'check' && e.late === true && e.out !== true ? t.near(nationName(e.nation), t.path[e.path] ?? e.path) : e.kind === 'check' && e.late === true
        ? t.checkLate(nationName(e.nation), t.path[e.path] ?? e.path, WAR_TEXT[t === PACT_CHRON_TEXT.en ? 'en' : 'ja'].prog(e.prog))
        : t[e.kind](nationName(e.nation), t.path[e.path] ?? e.path))) });
  }
  return out.sort((a, b) => a.bell - b.bell);
}
