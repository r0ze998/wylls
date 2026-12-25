// "Recent wars & expansions" (p2-ai-residents-chronicle, 2026-12-23): a short digest over the chronicle and the
// spectator page, so someone who opens the world sees at once who is fighting whom, which castles and keeps changed
// hands, and which nations are surging. Display only: it reads what the chronicle already reads and decides nothing.
//
// Sources (the chronicle's own, screens/chronicle.mjs chronicleRows):
//   - the conquest events of the herald's day files (FS.conquest.events: keep_contest / keep_taken, `from` → `to`);
//   - the demo's flag castles changing hands (FS.demoCastles, demo goalhud.mjs castleEvents: key `castle:…`);
//   - the log's records (FS.chronicle): CLASH (a clash that had engagements), HOME_PLACED / SETTLE (a village founded).
// Fog: the same rules as the chronicle's lines (map/fog.mjs viewRecord / viewClash). Under the fog a clash names no
// nation (who holds land in a province is not public there) and a village is counted only by its home province's
// nation (HOME_PLACED, geometry), never by the overviews.
import { html } from '../../util.mjs';
import { L, fmtNum, lang } from '../../lang.mjs';
import { factionName } from '../fi18n.mjs';
import { titleLines } from '../../lang/ja-lines.mjs';
import { homeNation } from '../fgeo.mjs';
import { keepEventSide } from '../fconquest.mjs';
import { viewRecord, viewClash, keepTileIn, fogNow } from '../map/fog.mjs';
import { ownerFaction } from '../people/scene.mjs';
import { provinceName } from '../hud/place.mjs';
import { seasonPlace } from '../home.mjs';
import { icon } from '../hud/icons.mjs';
import { cardHead } from './parts.mjs';

/** The log's mark of a record written before the first turn (chronicle.mjs NO_TURN): such a record has no turn to tell. */
const NO_TURN = 0xffffffff;
/** How far back "recent" reaches, in turns, from the newest thing known (a game day is 144 turns). */
export const DIGEST_WINDOW = 144;
/** Lines shown per part. */
export const DIGEST_LIMITS = Object.freeze({ fights: 4, changes: 5, surging: 3 });
/** A nation's surge score: a castle or keep taken counts twice a village founded; one lost takes as much away. */
export const SURGE_WEIGHTS = Object.freeze({ taken: 2, lost: -2, founded: 1 });

const nation = f => Number.isInteger(f) && f >= 0 && f < 6;
const int = Number.isInteger;
const turnOf = b => { const n = Number(b); return Number.isFinite(n) && n >= 0 && n < NO_TURN ? n : null; };
/** The nations holding a village in (p, q), as the overviews carry them (people/ui.mjs provinceFactions). */
function holdersIn(overviews, p, q) {
  for (const o of overviews?.values?.() ?? []) {
    const r = o?.provinces?.find?.(x => x.p === p && x.q === q);
    if (r) return [...new Set((r.owners ?? []).filter((f, j) => r.sites?.[j] === 1 && f < 6))];
  }
  return [];
}

/**
 * Everything the digest is made of, each thing once, in no order:
 * `[{key, bell, kind: 'contest'|'taken'|'castle'|'clash'|'founded', from, to, nations, p, q, tile, mine, words?}]`.
 * `from` loses and `to` gains (a contest: `from` holds, `to` contends); `nations`: who is in it (a clash: the two
 * nations with villages in its province, only without fog and only when exactly two). Pure given FS and the fog.
 */
export function digestEvents(FS, { mine = FS?.isMine ?? (() => false) } = {}) {
  const out = new Map();
  const fog = !!fogNow().on;
  const me = FS?.citizen?.faction ?? null;
  const add = e => { if (!out.has(e.key)) out.set(e.key, e); };
  for (const e of FS?.conquest?.events ?? []) {
    const bell = turnOf(e?.bell);
    if (bell === null || !['keep_contest', 'keep_taken'].includes(e.kind) || !nation(e.to)) continue;
    const side = keepEventSide(e, me);
    if (int(e.p) && int(e.q) && !viewClash({ p: e.p, q: e.q, keepTile: keepTileIn(FS?.overviews, e.p, e.q), mine: !!side })) continue;
    const kind = e.kind === 'keep_taken' ? 'taken' : 'contest';
    add({ key: `keep:${kind}:${e.p},${e.q}:${bell}:${e.to}`, bell, kind, from: nation(e.from) ? e.from : null, to: e.to,
      nations: [e.from, e.to].filter(nation), p: int(e.p) ? e.p : null, q: int(e.q) ? e.q : null, tile: null, mine: !!side });
  }
  for (const e of FS?.demoCastles ?? []) {
    // (only a castle changing hands: the goal's "held long" and "the game ended" lines and the paths' lines are not)
    if (!String(e?.key ?? '').startsWith('castle:') || !nation(e.holder)) continue;
    const bell = turnOf(e.bell);
    if (bell === null) continue;
    const from = nation(e.from) ? e.from : nation(e.nation) && e.nation !== e.holder ? e.nation : null;
    const tile = int(e.tile) && e.tile >= 0 && e.tile < 61 ? e.tile : null;
    add({ key: `castle:${e.key}`, bell, kind: 'castle', from, to: e.holder, nations: [from, e.holder].filter(nation),
      p: int(e.p) ? e.p : null, q: int(e.q) ? e.q : null, tile, mine: !!e.mine, words: e.words ?? null });
  }
  const place = seasonPlace(FS?.season);
  for (const x of FS?.chronicle ?? []) {
    const r = x?.record ?? x;
    const bell = turnOf(r?.bell);
    if (bell === null || !viewRecord(r, mine)) continue;
    const p = Number(r.p), q = Number(r.q);
    if (r.name === 'CLASH') {
      if (Number(r.engagements ?? 1) === 0 || !int(p) || !int(q)) continue;
      const holders = fog ? [] : holdersIn(FS?.overviews, p, q);
      add({ key: `clash:${p},${q}:${bell}`, bell, kind: 'clash', from: null, to: null, nations: holders.length === 2 ? holders : [], p, q, tile: null, mine: !!mine(r) });
    } else if (r.name === 'HOME_PLACED' || (r.name === 'SETTLE' && Number(r.outcome) === 0)) {
      if (!int(p) || !int(q)) continue;
      // (a first home is its province's nation's, by the season's placement; any other village only by the overviews,
      //  which the fog does not open)
      const f = r.name === 'HOME_PLACED' ? homeNation(p, q, place) : fog ? null : ownerFaction(FS?.overviews, p, q, Number(r.site));
      if (!nation(f)) continue;
      add({ key: `home:${p},${q},${Number(r.site)}`, bell, kind: 'founded', from: null, to: f, nations: [f], p, q, tile: null, mine: !!mine(r) });
    }
  }
  return [...out.values()];
}

/**
 * The digest: `{fights, changes, surging, newest, empty}`.
 *   fights   who is fighting whom: `[{a, b, count, bell, p, q, tile, mine}]` (a < b), one line a pair of nations,
 *            the latest first, then the busier pair;
 *   changes  castles and keeps that changed hands: `[{key, bell, kind, from, to, p, q, tile, mine, words}]`, newest first;
 *   surging  nations on the rise: `[{faction, taken, lost, founded, score}]`, score above 0 only, the highest first.
 * `faction` / `bell`: the spectator's filters (one nation, one turn). Only the last `window` turns before the newest
 * thing known count ("recent").
 */
export function warDigest(FS, { faction = null, bell = null, window = DIGEST_WINDOW, limits = DIGEST_LIMITS, mine } = {}) {
  const all = digestEvents(FS, mine ? { mine } : {});
  const newest = all.reduce((m, e) => Math.max(m, e.bell), int(FS?.nowBell) ? FS.nowBell : -1);
  const recent = all.filter(e => e.bell > newest - window && (bell === null || e.bell === bell) && (faction === null || e.nations.includes(faction)));
  // (stable: by turn, newest first; a turn's own things by their key)
  recent.sort((x, y) => (y.bell - x.bell) || (x.key < y.key ? -1 : x.key > y.key ? 1 : 0));

  const pairs = new Map();
  for (const e of recent) {
    if (e.kind === 'founded' || e.nations.length !== 2 || e.nations[0] === e.nations[1]) continue;
    const [a, b] = [...e.nations].sort((x, y) => x - y);
    const k = `${a}:${b}`, was = pairs.get(k);
    if (was) { was.count++; was.mine = was.mine || e.mine; } else pairs.set(k, { a, b, count: 1, bell: e.bell, p: e.p, q: e.q, tile: e.tile, mine: e.mine });
  }
  const fights = [...pairs.values()].sort((x, y) => (y.bell - x.bell) || (y.count - x.count) || (x.a - y.a) || (x.b - y.b)).slice(0, limits.fights);

  const changes = recent.filter(e => e.kind === 'taken' || e.kind === 'castle').slice(0, limits.changes);

  const tally = new Map();
  const of = f => { if (!tally.has(f)) tally.set(f, { faction: f, taken: 0, lost: 0, founded: 0, score: 0 }); return tally.get(f); };
  for (const e of recent) {
    if (e.kind === 'taken' || e.kind === 'castle') { of(e.to).taken++; if (nation(e.from) && e.from !== e.to) of(e.from).lost++; }
    else if (e.kind === 'founded') of(e.to).founded++;
  }
  for (const t of tally.values()) t.score = t.taken * SURGE_WEIGHTS.taken + t.lost * SURGE_WEIGHTS.lost + t.founded * SURGE_WEIGHTS.founded;
  const surging = [...tally.values()].filter(t => t.score > 0 && (faction === null || t.faction === faction))
    .sort((x, y) => (y.score - x.score) || (y.taken - x.taken) || (x.faction - y.faction)).slice(0, limits.surging);

  return { fights, changes, surging, newest: newest >= 0 ? newest : null, empty: !fights.length && !changes.length && !surging.length };
}

/** A change's words: the castle's own (both languages come with it), or the keep's. `where`: a province in words. */
export function changeText(c, where = (p, q) => L`州 ${p},${q}`) {
  if (c.kind === 'castle') { const w = c.words?.[lang() === 'en' ? 'en' : 'ja'] ?? c.words?.ja; if (w) return w; }
  const at = int(c.p) && int(c.q) ? where(c.p, c.q) : null;
  if (c.from === null) return at ? L`${factionName(c.to)}が砦を取った（${at}）` : L`${factionName(c.to)}が砦を取った`;
  return at ? L`${factionName(c.to)}が${factionName(c.from)}の砦を奪った（${at}）` : L`${factionName(c.to)}が${factionName(c.from)}の砦を奪った`;
}
/** A surging nation's words. */
export const surgeText = s => [
  s.taken ? L`奪った拠点 ${fmtNum(s.taken)}` : null,
  s.founded ? L`新しい村 ${fmtNum(s.founded)}` : null,
  s.lost ? L`失った拠点 ${fmtNum(s.lost)}` : null,
].filter(Boolean).join(L`、`);

const swatch = f => html`<span class="swatch f${nation(f) ? f : 6}" aria-hidden="true"></span>`;
const stamp = b => html` <span class="muted">${L`ターン ${fmtNum(b)}`}</span>`;
const mineMark = () => html` <span class="mine-mark">${L`（あなたの国）`}</span>`;
/** A nation of a pair: its mark of colour, its name and, for the viewer's own (`me`), 「（あなたの国）」 right after it. */
// (the second of a pair is one piece: its mark does not end a line whose next one begins with its name)
const side = (f, me) => html`${swatch(f)}${factionName(f)}${nation(f) && f === me ? mineMark() : ''}`;
/**
 * A change's words with 「（あなたの国）」 right after the viewer's own nation, whichever side of it that is. (At the line's end it
 * read as the other nation's: "Aster took Cinder's castle (your nation)" to an Aster player.) An English possessive keeps
 * what it owns: "Dunmar took Aster's keep (your nation) (…)".
 */
function markedWords(c, text, me) {
  if (!c.mine) return text;
  const own = nation(me) ? factionName(me) : null, at = own ? text.indexOf(own) : -1;
  if (at < 0) return html`${text}${mineMark()}`;
  const end = at + own.length + (/^'s \p{L}+/u.exec(text.slice(at + own.length))?.[0].length ?? 0);
  return html`${text.slice(0, end)}${mineMark()}${text.slice(end)}`;
}
/** A line: the button that flies to its place (the chronicle's own act, chron-go), or plain text without one. */
function line(kind, x, body) {
  if (!int(x.p) || !int(x.q)) return html`<li class="hl-${kind}${x.mine ? ' mine' : ''}"><span>${body}</span></li>`;
  return html`<li class="hl-${kind}${x.mine ? ' mine' : ''}"><button type="button" class="hl-go" data-act="chron-go" data-p="${x.p}" data-q="${x.q}"${int(x.tile) ? html` data-tile="${x.tile}"` : ''}><span>${body}</span></button></li>`;
}
const part = (key, ic, title, items) => (items.length ? html`<div class="digest-part" data-part="${key}"><h4 class="chron-stamp">${icon(ic)}${title}</h4><ol class="highlights">${items}</ol></div>` : '');

/**
 * The digest's card. Nothing to tell: '' (the chronicle under it says what it says), or with `showEmpty` one line.
 * `scope`: the spectator's filters in words, for the title.
 */
export function renderDigest(FS, { faction = null, bell = null, showEmpty = false, scope = '' } = {}) {
  const d = warDigest(FS, { faction, bell });
  const head = cardHead({ id: 'digest-title', ic: 'swords', title: scope ? L`最近の戦いと広がり（${scope}）` : L`最近の戦いと広がり` });
  if (d.empty) return showEmpty ? html`<section class="vcard war-digest" aria-labelledby="digest-title" data-empty="1">${head}<p class="muted">${L`まだ大きな動きはありません`}</p></section>` : '';
  // (a place's name breaks between its side and its ring, nowhere else: 「シンダー方面・｜第12輪の州」, "Ember side, | ring 9")
  const where = (p, q) => titleLines(provinceName(FS, p, q)).replace(/ring (?=\d)/, 'ring\u00a0'), me = FS?.citizen?.faction ?? null;
  return html`<section class="vcard war-digest" aria-labelledby="digest-title">${head}
    ${part('fights', 'swords', L`いま戦っている国`, d.fights.map(f => line('clash', f, html`${side(f.a, f.mine ? me : null)} ${L`対`} <span class="nowrap">${side(f.b, f.mine ? me : null)}</span>${stamp(f.bell)}${f.count > 1 ? html` <span class="muted">${L`（${fmtNum(f.count)} 回）`}</span>` : ''}`)))}
    ${part('changes', 'flag', L`持ち主が変わった城と砦`, d.changes.map(c => line('settle', c, html`${swatch(c.to)}${markedWords(c, changeText(c, where), me)}${stamp(c.bell)}`)))}
    ${part('surging', 'bell', L`勢いのある国`, d.surging.map(s => html`<li class="hl-explore"><span>${swatch(s.faction)}<strong>${factionName(s.faction)}</strong> <span class="muted">${surgeText(s)}</span></span></li>`))}
  </section>`;
}
