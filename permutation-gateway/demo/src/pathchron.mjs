// (recs-lp41-43, owner r0ze 2026-12-02 12:04 「おまかせ」 → Q-LP41-4 (a)) The walletless demo's chronicle lines for the
// science and economy paths, under the chronicle's "Growth" filter: a tech learned (by any nation, "first in the world"
// when it was) and, in the War, that the last of them announced its win; the player's caravan delivered to its great work, the player's caravan taken, and a rival's caravan the
// player's host took. loop-play41: the chronicle had castles and clashes but nothing of the other two paths.
//
// Built like goalhud.mjs castleEvents (fix-loop38): from two goal records, keyed so a record seen twice adds nothing,
// fed to the page's chronicle through FS.demoCastles (screens/chronicle.mjs chronicleRows reads each entry's `kind`).
// Only what the goal record already shows: the techs' `first` / `knownBy` (the card's "1 nation knows it") and the
// economy's `recent` (the player's own caravans and its raids — the card's last lines). Pure; display only.
import { inEachLang, lang } from '../../../permutation-server/web/lang.mjs';
import { CIV_NAMES } from '../../../permutation-server/web/i18n.mjs';

const KEYS = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'];
const nationName = n => (Number.isInteger(n) && n >= 0 && n < 6 ? CIV_NAMES[KEYS[n]] : '—');
const sum = a => (Array.isArray(a) ? a.reduce((x, k) => x + (Number(k) || 0), 0) : 0);

/** The lines' words (EN / JA). */
export const PATH_CHRON_TEXT = {
  en: {
    tech: ['Agriculture', 'Masonry', 'Bronze Working', 'Roads'],
    learnedFirst: (who, tech) => `${who} learned ${tech}, first in the world`,
    learned: (who, tech) => `${who} learned ${tech}`, announced: who => `${who} announced its win by science`,
    delivered: (who, n) => `${who}'s caravan delivered ${n} to the great work`,
    taken: (by, who, n) => `${by} took ${who}'s caravan (${n})`,
  },
  ja: {
    tech: ['農耕', '石工', '青銅', '道'],
    learnedFirst: (who, tech) => `${who}が${tech}を世界で最初に覚えた`,
    learned: (who, tech) => `${who}が${tech}を覚えた`, announced: who => `${who}が科学を発表した`,
    delivered: (who, n) => `${who}の隊商が大建造物に${n}を届けた`,
    taken: (by, who, n) => `${by}が${who}の隊商（${n}）を奪った`,
  },
};
const words = f => inEachLang(() => f(PATH_CHRON_TEXT[lang() === 'en' ? 'en' : 'ja']));

/**
 * The science and economy lines between goal records `prev` and `g` (oldest first). A tech: one line a nation that knows
 * it now and did not in `prev` — its turn is the tech's first turn when it was among the first, else `g.turn`; with no
 * `prev` (the page's first record: a reload) only the firsts, whose turn is known. A caravan: each `recent` entry once.
 * → `[{key, bell, kind: 'growth', mine, p?, q?, tile?, words: {en, ja}}]`
 */
export function pathEvents(prev, g) {
  const out = [];
  if (!g || g.posted === null || g.posted === undefined) return out;
  const me = g.player;
  const techs = g.science?.techs;
  if (Array.isArray(techs)) for (const x of techs) {
    const was = prev?.science?.techs?.find(y => y.id === x.id);
    const before = new Set(was?.knownBy ?? []), first = x.first?.nations ?? [];
    for (const n of x.knownBy ?? []) {
      if (before.has(n)) continue;
      const isFirst = first.includes(n) && Number.isInteger(x.first?.bell);
      if (!prev && !isFirst) continue;
      const bell = isFirst ? x.first.bell : g.turn;
      out.push({ key: `tech:${x.id}:${n}`, bell, kind: 'growth', mine: n === me,
        words: words(t => (isFirst ? t.learnedFirst : t.learned)(nationName(n), t.tech[x.id] ?? x.key)) });
    }
  }
  // (r0ze 2026-12-29: the War's last tech announces the win; the record keeps the turn)
  for (const a of g.science?.announced ?? []) if (!(prev?.science?.announced ?? []).some(y => y.nation === a.nation)) {
    out.push({ key: `sci:said:${a.nation}`, bell: a.at, kind: 'growth', mine: a.nation === me, words: words(t => t.announced(nationName(a.nation))) });
  }
  const e = g.economy;
  if (e && Array.isArray(e.recent)) {
    const site = (e.sites ?? []).find(s => s.nation === me) ?? null;
    for (const y of e.recent) {
      if (!Number.isFinite(Number(y.bell))) continue;
      if (y.kind === 'delivered' && y.nation === me) {
        out.push({ key: `eco:d:${y.caravan}`, bell: Number(y.bell), kind: 'growth', mine: true, ...(site ? { p: site.p, q: site.q, tile: site.tile } : {}),
          words: words(t => t.delivered(nationName(me), sum(y.cargo))) });
      } else if (y.kind === 'taken' && (y.nation === me || y.mine === true)) {
        out.push({ key: `eco:t:${y.caravan}`, bell: Number(y.bell), kind: 'growth', mine: true,
          words: words(t => t.taken(nationName(y.by), nationName(y.nation), sum(y.cargo))) });
      }
    }
  }
  return out.sort((a, b) => a.bell - b.bell);
}
