// Milestones and the season timeline (UI plan F1, F2; Civ's era quotes and
// Rise and Fall's timeline): the first holding, its confirmation, the first
// march, the first battle held, a holding's tier rising, a ring opening.
// When one is reached a small banner shows the viewer's character and the
// nation's words for it (no named speaker: DECISIONS ZP3; not a modal, gone
// on its own); every milestone keeps its turn, and More shows
// them as the season's timeline. All from state the page already has.
import { html, raw } from '../../util.mjs';
import { icon } from './icons.mjs';
import { L, fmtNum } from '../../lang.mjs';
import { factionName, unitCount } from '../fi18n.mjs';
import { leaderFigure } from '../people/leaders.mjs';
import { holdingName } from '../people/ui.mjs';
import { provinceName } from './place.mjs';
import { UNIT_ORDER } from '../fland.mjs';
import { hostRows } from '../screens/host.mjs';
import { keepTarget, conquestGuide } from '../screens/conquestguide.mjs';
import { stoodHosts, firstHostNext, firstHostNextLine, marchOpenFor } from './firststeps.mjs';

export const MILESTONE_KEY = 'ps-fmile:';
export const BANNER_MS = 12_000;

/** A holding's name in the page's language now (the record keeps coordinates and tier, never a name). */
const nameOf = x => holdingName({ p: x.p, q: x.q, site: x.site }, x.tier ?? 0);

const TEXT = {
  'first-holding': { title: x => L`最初の村：${nameOf(x)}`, line: () => L`旗は立った。ここが我らの始まりの地だ。` },
  confirmed: { title: x => L`村が確定：${nameOf(x)}`, line: () => L`もう誰にも奪わせはしない。この地は我らが守り抜く。` },
  'first-host': { title: () => L`最初の軍勢が立った`, line: () => L`旗のもとに兵が並んだ。この軍勢が、我らの最初の力だ。` },
  'first-march': { title: () => L`最初の出陣`, line: () => L`封は閉じた。行き先を知るのは我らだけだ。` },
  'first-win': { title: x => L`最初の勝利：${provinceName(null, x.p, x.q)}`, line: () => L`見事な勝利だ。辺境は勇む者の手に渡る。` },
  'tier-up': { title: x => L`${nameOf(x)}になった`, line: () => L`民が増え、壁が伸びる。次のターンも手を休めまい。` },
  ring: { title: x => L`第${x.ring}輪がひらいた`, line: () => L`霧が晴れ、新しい地が見えた。誰より先に向かおう。` },
};

/** Milestones reached in the state: `[{id, kind, p?, q?, ring?, name?}]` (ids stable across loads). */
export function reachedMilestones(FS) {
  const out = [];
  const hs = FS.holdings ?? [];
  if (hs.length) { const h = hs[0]; out.push({ id: 'first-holding', kind: 'first-holding', p: h.p, q: h.q, site: h.site, tier: 0 }); }
  const fin = hs.find(h => h.state === 2);
  if (fin) out.push({ id: 'confirmed', kind: 'confirmed', p: fin.p, q: fin.q, site: fin.site, tier: Number(fin.tier ?? 0) });
  for (const h of hs) for (let t = 1; t <= Number(h.tier ?? 0); t++) out.push({ id: `tier:${h.p},${h.q},${h.site}:${t}`, kind: 'tier-up', p: h.p, q: h.q, site: h.site, tier: t });
  const ms = FS.marches ?? [];
  const marched = ms.length > 0 || hs.some(h => (h.transit ?? []).some(t => t.state >= 1));
  // the first host that STANDS in the record (state 1, formed; a host still forming does not count), once: the seen
  // record keeps its id, and a page's first load records what is already reached without a banner. A viewer who has
  // already marched is past it (no late banner for old news)
  if (!marched) {
    let stood = [];
    try { stood = stoodHosts(hostRows(FS)).filter(r => r.state === 1 && !r.inTransit); } catch { stood = []; }
    if (stood.length) {
      const r = stood[0], troops = Math.floor(Number(r.troops)) || 0;
      let need = null;
      try { need = keepTarget(FS)?.need ?? null; } catch { need = null; }
      // (fix-loop25, loop-play25 BREAK-2: while the guide's step is the camp, the banner's next goal is the camp too)
      let campFirst = false;
      try { campFirst = conquestGuide(FS)?.current === 'camp'; } catch { campFirst = false; }
      out.push({ id: 'first-host', kind: 'first-host', unit: r.unit, troops, need, next: firstHostNext({ troops, need, marchOpen: marchOpenFor(FS), campFirst }) });
    }
  }
  if (marched) out.push({ id: 'first-march', kind: 'first-march' });
  const won = ms.find(m => (m.facts?.settled?.outcome ?? m.transit?.outcome) === 'Stays' && m.dest);
  if (won) out.push({ id: 'first-win', kind: 'first-win', p: won.dest.p, q: won.dest.q });
  const rings = FS.record?.rings?.length ?? 0;
  for (let r = 2; r < rings; r++) out.push({ id: `ring:${r}`, kind: 'ring', ring: r });
  return out;
}

/**
 * The milestones worth a banner, of `fresh` (newMilestones): a ring opening is the world's news, not the viewer's, so
 * the rings already open when this viewer's record is first made (`firstRecord`: e.g. a player who joins a grown map,
 * the TEST-ONLY wide land or a devnet season past ring 100) are recorded without a banner, and of several rings that
 * open together only the newest is told. Everything else is kept, in order.
 */
export function bannerMilestones(fresh, { firstRecord = false } = {}) {
  const rings = fresh.filter(m => m.kind === 'ring');
  const newest = rings.reduce((a, m) => (a === null || Number(m.ring) > Number(a.ring) ? m : a), null);
  return fresh.filter(m => m.kind !== 'ring' || (!firstRecord && m === newest));
}

/** Load the seen record `{v:1, seen: {id: {bell, kind, ...}}}` (a damaged one reads as none). */
export function loadSeen(storage, key) {
  try { const v = JSON.parse(storage.get(key) ?? 'null'); if (v && v.v === 1 && v.seen && typeof v.seen === 'object') return v; } catch { /* damaged */ }
  return null;
}

/**
 * The new milestones and the record to store: the first load of a season
 * records what is already reached quietly (no banners for old news).
 */
export function newMilestones(record, reached, bell) {
  const first = !record;
  const seen = { ...(record?.seen ?? {}) };
  const fresh = [];
  for (const m of reached) {
    if (seen[m.id]) continue;
    seen[m.id] = { bell: bell ?? 0, kind: m.kind, p: m.p, q: m.q, site: m.site, tier: m.tier, ring: m.ring };
    if (!first) fresh.push(m);
  }
  return { fresh, record: { v: 1, seen } };
}

/**
 * A milestone's title ('' for a kind without words). A long Japanese one breaks after its 「：」 or between 「シンダー方面・」
 * and 「第104輪の州」, never inside them (zero-width spaces and word joiners: a phone's lines ended 「シンダー方」 and 「第」).
 */
const titleOf = m => (TEXT[m.kind]?.title(m) ?? '').replace('：', '：\u200b').replace(/第(?=\d)/, '第\u2060').replace(/方面・(.+輪の)州/, '方\u2060面・\u200b$1\u2060州');

/**
 * The banner of one milestone: the viewer's character (the look of every player of that nation) and the nation's words.
 * (`village-read`: Japanese words stay whole at a line's end, people/leaders.css; the timeline has it from its fold.)
 */
export function renderBanner(m, faction) {
  const t = TEXT[m.kind];
  if (!t) return '';
  const f = Number.isInteger(faction) ? faction : 0;
  return html`<div class="mile-inner"><span class="mile-fig">${raw(leaderFigure(f))}</span><div class="mile-text village-read">
    <strong class="mile-title">${titleOf(m)}</strong>
    <q class="mile-line">${t.line()}</q> <span class="muted">— ${factionName(f)}</span>${m.kind === 'first-host' && Number.isInteger(m.unit) ? html`<br><span class="mile-next">${unitCount(UNIT_ORDER[m.unit], m.troops)}${m.next ? html` · ${firstHostNextLine(m.next, { unit: m.unit, need: m.need })}` : ''}</span>` : ''}</div>
    <button type="button" class="btn small" data-act="mile-close" aria-label="${L`閉じる`}">${icon('close')}</button></div>`;
}

/** The season's timeline (More): the viewer's milestones by bell. */
export function renderTimeline(record) {
  const list = Object.entries(record?.seen ?? {}).map(([id, x]) => ({ id, ...x })).sort((a, b) => a.bell - b.bell);
  if (!list.length) return '';
  return html`<section aria-labelledby="timeline-title"><h3 id="timeline-title">${L`世界の年表`}</h3>
    <ol class="timeline">${list.map(x => html`<li class="tl-${x.kind}"><span class="tl-bell">${L`ターン ${fmtNum(x.bell)}`}</span> <span>${titleOf(x) || x.id}</span>
      ${Number.isInteger(x.p) ? html` <button type="button" class="btn small" data-act="goto" data-p="${x.p}" data-q="${x.q}">${L`地図で見る`}</button>` : ''}</li>`)}</ol></section>`;
}

