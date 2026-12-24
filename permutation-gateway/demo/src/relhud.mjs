// The walletless demo's RELATIONS card (item ㉔ slice ㉔-3 関係; display only, no rule). One button, "Relations" /
// 「関係」, beside the travelers' button; its card lists, for the viewer's nation, what the map shows:
//
//   your nation   your villages (gold double rule on the map) and your nation's other villages (two linked rings)
//   pacts         nations whose relation bit with yours is set (two linked rings); in this world none has one
//   wars          every nation with no pact (crossed swords): the villages of theirs the map shows, and "fighting you now"
//                 where the map's own war set (map/sprites.mjs model `war`) pairs them with your nation
//   neutral       no nation's: the standing bandit camps (their tents, camphud.mjs) and the travelers (travelhud.mjs)
//
// What it reads is what the map itself drew (`map.art.modelNow`: the village tiles with their owner and survey level,
// the provinces' `relations`, the war set) plus the camps' and travelers' records the demo's other markers draw, so
// the card never names ANOTHER nation's village the map does not show. Two parts read wider (recs-lp41-43, owner
// Q-LP42-1 (a)): your own villages always (the page's record of them, FS.holdings), and "fighting you" over every
// province the page has read (rememberWar). The marks are map/relation.mjs's: the card and the map draw the same shapes.
// The button stands beside the travelers' button: travelhud.mjs places the two as one group (Q-LP42-2 (b)). Bundled into the page (src/page-app.mjs). Nothing is signed, saved or sent.
import { lang } from '../../../permutation-server/web/lang.mjs';
import { FrontierMap } from '../../../permutation-server/web/frontier/map/fmap.mjs';
import { factionName } from '../../../permutation-server/web/frontier/fi18n.mjs';
import { villageName } from '../../../permutation-server/web/frontier/map/plates.mjs';
import { RELATION_HELP, RELATION_IDS, RELATION_TEXT, calmPair, relationOf, relationSvg } from '../../../permutation-server/web/frontier/map/relation.mjs';
import { mapUnder, pickSlot } from './travelhud.mjs';
import { desktopHome, uprightPhone, relDeskSlots, setFootTops, CAMERA_HUD, hudBox, cornerStackTop } from './travelhud.mjs';
import { SIDEWAYS } from './phonelayout.mjs';
import { redrawLoop } from './redraw.mjs';

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NATIONS = [0, 1, 2, 3, 4, 5];

/** The card's words, English and Japanese (never "season", never "AI": Q-UX-2). The four relation words are relation.mjs's. */
export const TEXT = {
  en: {
    button: n => (n ? `Relations · ${n} fighting you` : 'Relations'),
    title: 'Relations',
    nation: name => `Your nation: ${name}`,
    yours: 'Your villages',
    mates: 'Your nation’s other villages',
    pacts: 'Pacts',
    noPacts: 'None.',
    wars: 'At war (no pact)',
    noWars: 'None.',
    fighting: 'fighting you now',
    seen: 'on the map',
    neutral: 'Neutral',
    camps: n => `Bandit camps: ${n} standing (tents on the map)`,
    travelers: 'Travelers',
    visiting: 'visiting you',
    none: 'none in sight',
    key: 'Marks on the map',
    nojoin: 'Pick a nation to see who is with you and who is against you.',
    close: 'Close',
  },
  ja: {
    button: n => (n ? `関係・${n}か国と交戦中` : '関係'),
    title: '関係',
    nation: name => `あなたの国：${name}`,
    yours: 'あなたの村',
    mates: 'あなたの国のほかの村',
    pacts: '協定',
    noPacts: 'ありません。',
    wars: '敵対（協定なし）',
    noWars: 'ありません。',
    fighting: 'いまあなたの国と戦っています',
    seen: '地図に見えている村',
    neutral: '中立',
    camps: n => `蛮族の野営地：${n}か所（地図のテント）`,
    travelers: '旅人',
    visiting: 'あなたの村に来訪中',
    none: '見えていません',
    key: '地図の印',
    nojoin: '国を選ぶと、味方と敵がここに出ます。',
    close: '閉じる',
  },
};
const LANG = () => (lang() === 'en' ? 'en' : 'ja');
const T = () => TEXT[LANG()];

/**
 * The card's content, from what the map drew (pure; the test feeds it records):
 *   viewer     the viewer's nation (null: not joined)
 *   tiles      the map model's tiles: village tiles `{state: 1, owner, p, pq, site, hero, lv, rel}`
 *   war        the map model's war set ("P,Q:a-b")
 *   camps      the camps record (`{v: 1, camps: [{up}]}`) or null
 *   travelers  the travelers record (`{travelers: [{id, name: {en, ja}, visiting}]}`) or null
 * Returns `{joined, viewer, own: [names], mates: [names], pacts: [{nation, villages}], wars: [{nation, villages, fighting}],
 *   camps, travelers: [{name, visiting}]}`.
 */
export function relationsModel({ viewer = null, tiles = [], war = new Set(), camps = null, travelers = null, homes = [] }, l = 'en') {
  const neutralCamps = camps?.v === 1 && Array.isArray(camps.camps) ? camps.camps.filter(c => c.up).length : 0;
  const trav = (travelers?.travelers ?? []).map(x => ({ id: x.id, name: x.name?.[l] ?? x.name?.en ?? String(x.id), visiting: !!x.visiting }));
  if (!Number.isInteger(viewer) || viewer < 0 || viewer > 5) return { joined: false, viewer: null, own: [], mates: [], pacts: [], wars: [], camps: neutralCamps, travelers: trav };
  // the villages the map shows (surveyed or in sight: a tile under the chart level has no plate), one name each
  const villages = tiles.filter(t => t && t.state === 1 && Number.isInteger(t.owner) && t.owner < 6 && t.site !== undefined && !t.cloud && (t.lv === undefined || t.lv >= 2));
  const nameOf = t => villageName(t);
  const own = [], mates = [], by = new Map(NATIONS.map(f => [f, []]));
  // a nation's relation to yours: the bit in the province of your own first village shown (the program keeps it per
  // province; this world writes the same everywhere), else any province shown
  const home = villages.find(t => t.hero) ?? null;
  const relFor = f => {
    if (f === viewer) return 'ally';
    const where = home ? [home] : villages;
    return where.some(t => calmPair(t.rel ?? 0, viewer, f)) ? 'ally' : 'hostile';
  };
  // (recs-lp41-43, owner Q-LP42-1 (a): your own villages are always listed — from the page's own record of them
  //  (`homes`, FS.holdings), not only the ones on screen: loop-play42 read "Your villages: none in sight" two swipes away
  //  from home while the drawer named the village. Other nations' villages stay on-screen only)
  const ownKeys = new Set();
  for (const h of homes ?? []) {
    if (!h || !Number.isInteger(h.p) || !Number.isInteger(h.q) || !Number.isInteger(h.site)) continue;
    const k = `${h.p},${h.q},${h.site}`;
    if (ownKeys.has(k)) continue;
    ownKeys.add(k); own.push(nameOf({ p: h.p, pq: h.q, site: h.site }));
  }
  for (const t of villages) {
    if (t.hero) { const k = `${t.p},${t.pq ?? t.q},${t.site}`; if (!ownKeys.has(k)) { ownKeys.add(k); own.push(nameOf(t)); } }
    else if (t.owner === viewer) mates.push(nameOf(t));
    else by.get(t.owner).push(nameOf(t));
  }
  const fightingNow = f => [...war].some(k => { const pair = String(k).split(':')[1] ?? ''; const [a, b] = pair.split('-').map(Number); return (a === viewer && b === f) || (a === f && b === viewer); });
  const others = NATIONS.filter(f => f !== viewer);
  const pacts = others.filter(f => relFor(f) === 'ally').map(f => ({ nation: f, villages: by.get(f) }));
  const wars = others.filter(f => relFor(f) === 'hostile').map(f => ({ nation: f, villages: by.get(f), fighting: fightingNow(f) }));
  // (the nations fighting you now first, then the order of the nations)
  wars.sort((a, b) => (b.fighting ? 1 : 0) - (a.fighting ? 1 : 0) || a.nation - b.nation);
  return { joined: true, viewer, own, mates, pacts, wars, camps: neutralCamps, travelers: trav };
}

/**
 * (recs-lp41-43, owner Q-LP42-1 (a)) The war set over every province the page has read, not only the ones on screen:
 * `memory` (a Map "P,Q" → Set of the map's war keys "P,Q:a-b", kept by the caller) takes the provinces of this picture
 * (`byProv`, the map model's provinces drawn now) as they stand now — a province drawn with no war drops its old keys —
 * and keeps every other province as it was last read (the map's own war mark lasts until that province's next clash
 * resolves, so a kept key is what the map would draw there). Panning away no longer drops "· 2 fighting you" from the
 * button (loop-play42). → the union Set. Pure apart from `memory`.
 */
export function rememberWar(memory, { byProv = null, war = new Set() } = {}) {
  const now = new Map();
  for (const k of war ?? []) { const pk = String(k).split(':')[0]; if (!now.has(pk)) now.set(pk, new Set()); now.get(pk).add(String(k)); }
  const drawn = byProv && typeof byProv.keys === 'function' ? [...byProv.keys()] : [];
  for (const pk of new Set([...drawn, ...now.keys()])) { if (now.has(pk)) memory.set(pk, now.get(pk)); else memory.delete(pk); }
  const out = new Set();
  for (const keys of memory.values()) for (const k of keys) out.add(k);
  return out;
}

/** The card's HTML for a model (pure). */
export function relationsHtml(m, l = 'en') {
  const t = TEXT[l] ?? TEXT.en, W = id => RELATION_TEXT[id]();
  const mark = (id, size = 16) => relationSvg(id, size);
  const tag = id => `<span class="rel-tag rel-tag-${id}">${mark(id, 15)}<b>${esc(W(id))}</b></span>`;
  const names = list => (list.length ? esc(list.join(l === 'en' ? ', ' : '、')) : `<i>${esc(t.none)}</i>`);
  const key = `<details class="rel-key"><summary>${esc(t.key)}</summary><ul>${RELATION_IDS.map(id => `<li data-rel-key="${id}">${mark(id, 18)}<span><b>${esc(W(id))}</b> — ${esc(RELATION_HELP[id]())}</span></li>`).join('')}</ul></details>`;
  if (!m.joined) return `<p class="rel-muted" data-rel="nojoin">${esc(t.nojoin)}</p>${key}`;
  const out = [];
  out.push(`<h4>${esc(t.nation(factionName(m.viewer)))}</h4>`);
  out.push(`<p class="rel-row" data-rel="own">${tag('own')} ${esc(t.yours)}: ${names(m.own)}</p>`);
  out.push(`<p class="rel-row" data-rel="mates">${tag('ally')} ${esc(t.mates)}: ${names(m.mates)}</p>`);
  out.push(`<h4>${esc(t.pacts)}</h4>`);
  // (solo-war-p4, D-verify-solo-war-p2-6: in the demo's war the pact's own kind and turns left — "Truce — 6 turns left" —
  //  from the war's lazy chunk; nothing elsewhere)
  const pw = n => globalThis.__wyllsPact?.pactWord?.(n) ?? '';
  out.push(m.pacts.length ? m.pacts.map(p => `<p class="rel-row" data-rel="pact" data-nation="${p.nation}">${tag('ally')} <b>${esc(factionName(p.nation))}</b>${pw(p.nation) ? ` <span class="rel-pact">(${esc(pw(p.nation))})</span>` : ''}${p.villages.length ? ` — ${esc(t.seen)}: ${names(p.villages)}` : ''}</p>`).join('') : `<p class="rel-muted" data-rel="nopacts">${esc(t.noPacts)}</p>`);
  out.push(`<h4>${esc(t.wars)}</h4>`);
  out.push(m.wars.length ? m.wars.map(w => `<p class="rel-row" data-rel="war" data-nation="${w.nation}"${w.fighting ? ' data-fighting="1"' : ''}>${tag('hostile')} <b>${esc(factionName(w.nation))}</b>${w.fighting ? ` <span class="rel-now">${esc(t.fighting)}</span>` : ''}${w.villages.length ? ` — ${esc(t.seen)}: ${names(w.villages)}` : ''}</p>`).join('') : `<p class="rel-muted">${esc(t.noWars)}</p>`);
  out.push(`<h4>${esc(t.neutral)}</h4>`);
  out.push(`<p class="rel-row" data-rel="camps">${tag('neutral')} ${esc(t.camps(m.camps))}</p>`);
  out.push(`<p class="rel-row" data-rel="travelers">${tag('neutral')} ${esc(t.travelers)}: ${m.travelers.length ? m.travelers.map(x => `${esc(x.name)}${x.visiting ? ` (${esc(t.visiting)})` : ''}`).join(l === 'en' ? ', ' : '、') : `<i>${esc(t.none)}</i>`}</p>`);
  out.push(key);
  return out.join('');
}

const CSS = `
#demo-rel-btn{position:fixed;left:12px;top:150px;z-index:4;visibility:hidden;white-space:nowrap;touch-action:manipulation;background:rgba(15,32,29,.94);color:#f4efe0;border:1px solid #c9a24a;border-radius:18px;padding:6px 12px;min-height:32px;font:600 var(--t2)/1.2 var(--ui);cursor:pointer;box-shadow:0 3px 10px rgba(0,0,0,.35);display:inline-flex;align-items:center;gap:6px}
#demo-rel-btn.placed{visibility:visible}
body[data-doc="wide"] #demo-rel-btn{visibility:hidden}
/* (fix-vpr533, owner Q-VPR533-1 (a)) hidden while a building's tile is picked, with the Travelers tag (travelhud.mjs) */
body[data-pick-fold="build"] #demo-rel-btn{visibility:hidden}
/* recs-a11y (owner Q-A11Y-2 (c)): on the map, light ground and dark tiles alike — the two-colour ring of WCAG C40, as the page's own map tools (frontier.css .map-btn:focus-visible) */
#demo-rel-btn:focus-visible{outline:3px solid #f0d48a;outline-offset:2px;box-shadow:0 0 0 7px rgba(8,18,16,.8)}
#demo-rel-panel{position:fixed;left:12px;top:190px;z-index:41;width:330px;max-width:calc(100vw - 24px);max-height:62vh;overflow:auto;background:#f6efdc;color:#2a2214;border:2px solid #c9a24a;border-radius:12px;font:var(--t2)/1.45 var(--ui);box-shadow:0 8px 26px rgba(0,0,0,.45)}
#demo-rel-panel header{display:flex;align-items:center;gap:8px;padding:8px 10px;border-bottom:1px solid rgba(201,162,74,.5);font-weight:700;position:sticky;top:0;background:#f6efdc}
#demo-rel-panel header button{margin-left:auto;border-radius:7px;padding:5px 9px;min-height:32px;font:inherit;font-weight:700;cursor:pointer;border:1px solid #2a2214;background:#fff}
#demo-rel-panel .rel-body{padding:4px 10px 10px}
#demo-rel-panel h4{margin:10px 0 4px;font-size:var(--t2);letter-spacing:.02em;border-bottom:1px solid rgba(42,34,20,.18)}
#demo-rel-panel p{margin:0 0 5px}
#demo-rel-panel .rel-muted{opacity:.78}
#demo-rel-panel .rel-tag{display:inline-flex;align-items:center;gap:3px;vertical-align:middle;margin-right:2px}
#demo-rel-panel .rel-tag b{font-size:11px;text-transform:uppercase;letter-spacing:.04em}
#demo-rel-panel .rel-now{display:inline-block;padding:0 5px;border-radius:4px;border:1.5px dashed #81242c;color:#81242c;font-weight:700;font-size:12px}
#demo-rel-panel .rel-key{margin-top:10px}
#demo-rel-panel .rel-key summary{cursor:pointer;font-weight:700}
#demo-rel-panel .rel-key ul{list-style:none;margin:6px 0 0;padding:0}
#demo-rel-panel .rel-key li{display:flex;gap:6px;align-items:flex-start;margin:4px 0}
#demo-rel-panel svg{flex:none}
`;

/**
 * (fix-war-relations-btn-1223, D-fix-trav-label-shift-3) The Relations button ALONE on an upright phone — the War has no
 * Travelers button, so relhud.mjs places it itself. Two things the group's finder (travelhud.mjs) has and this one lacked:
 *   - the town plates (#demo-castles) are taken boxes there (owner Q-503B2-1 (b)): `onPlate` says whether a place stands on one;
 *   - when the usual slots are all refused — the nation picker's sheet stood 10 px under the goal card (390x844 EN on main
 *     901975b17) and the button had no place for as long as the sheet was up — the two more places of the compact
 *     Travelers chip (travelhud.mjs pickCompact): right of the goal card, then the strip above it. `relPhoneSlots` adds them
 *     after the usual ones, so nothing that had a place moves. A place taken in that second pass is left again as soon
 *     as a usual slot is free and off the plates (place(): `lifted`).
 * `card`: the goal card's box {l, t, r, b} or null; `plates`: boxes {l, t, r, b}, met with pickSlot's own 4 px of air. Pure.
 */
export const relPhoneSlots = (slots, card, edge, h) => (card ? [...slots, { left: card.r + 8, top: card.t }, { left: edge, top: card.t - h - 8 }] : [...slots]);
export const onPlate = (at, w, h, plates = []) => !!at && !pickSlot([at], w, h, { w: Infinity, h: Infinity }, plates);

/** Start the button and the card (once; the page's document). */
export function startRelationsHud(doc = globalThis.document, { FS = null } = {}) {
  if (!doc || doc.getElementById('demo-rel-style')) return;
  const style = doc.createElement('style');
  style.id = 'demo-rel-style'; style.textContent = CSS;
  doc.head.appendChild(style);
  const btn = doc.createElement('button');
  btn.type = 'button'; btn.id = 'demo-rel-btn'; btn.hidden = true; btn.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-controls', 'demo-rel-panel');
  // (in the page's <main>, under its HUD, as the travelers' button: travelhud.mjs fix-loop33)
  (doc.getElementById('frontier') ?? doc.body).appendChild(btn);
  const panel = doc.createElement('section');
  panel.id = 'demo-rel-panel'; panel.hidden = true; panel.setAttribute('role', 'region');
  doc.body.appendChild(panel);

  let map = null, open = false, html = '', btnText = '', model = null, camps = null, travelers = null, me = null;
  const warMemory = new Map();
  const loop = redrawLoop(doc);
  const P = FrontierMap.prototype, draw = P.draw;
  P.draw = function (...a) { map = this; return draw.apply(this, a); };

  function read() {
    const art = map?.art;
    // (the map's own viewer when it has drawn the tile view; else the joined nation of the in-page world)
    const viewer = art?.liveNow?.viewer ?? me;
    // (Q-LP42-1 (a): the war set over every province read so far; your own villages from the page's record of them)
    const war = rememberWar(warMemory, { byProv: art?.modelNow?.byProv ?? null, war: art?.modelNow?.war ?? new Set() });
    const homes = Number.isInteger(viewer) && Array.isArray(FS?.holdings) ? FS.holdings : [];
    return relationsModel({ viewer, tiles: art?.modelNow?.tiles ?? [], war, camps, travelers, homes }, LANG());
  }
  function render() {
    model = read();
    const l = LANG(), t = TEXT[l];
    // (fix-war-relations-btn-1223: counted once — the first load had 759 B left of its 4608 KiB)
    const fighting = model.joined ? model.wars.filter(w => w.fighting).length : 0;
    const inner = `${relationSvg('hostile', 16)}<span>${esc(t.button(fighting))}</span>`;
    if (btnText !== inner) { btn.innerHTML = inner; btnText = inner; }
    btn.dataset.fighting = String(fighting);
    btn.hidden = false;
    panel.setAttribute('aria-label', t.title);
    if (!open) { if (!panel.hidden) { panel.hidden = true; html = ''; } return; }
    const next = `<header>${relationSvg('ally', 18)}<span>${esc(t.title)}</span><button type="button" data-rel-act="close">${esc(t.close)}</button></header><div class="rel-body">${relationsHtml(model, l)}</div>`;
    if (next !== html) {
      // (the key's fold stays as the player left it)
      const keyOpen = panel.querySelector('details.rel-key')?.open ?? false;
      panel.innerHTML = next; html = next;
      if (keyOpen) { const d = panel.querySelector('details.rel-key'); if (d) d.open = true; }
      placedAt = 0;
    }
    panel.hidden = false;
  }

  // the button's place: only on free map, after the travelers' button (travelhud.mjs pickSlot and its slots)
  const HUD = '#hud-tl > *,#hud-tl .search-row > *,#feed > *,#rail > *,#panel,.sheet-handle,.hand,.hand-pop,#tabs,.topbar,.dial,.map-tools > *,#minimap > *,#demo-goal,.nchat-toggle,.home-pointer,.banner,.mile-banner,.toasts > *,.toast,#demo-trav-list.placed,#demo-trav-panel:not([hidden])';
  const box = hudBox;   // (verify-pr687c: the swinging dial by its layout box — travelhud.mjs hudBox)
  const seen = e => { if (!e || !e.getClientRects().length) return false; const s = getComputedStyle(e); return s.visibility !== 'hidden' && Number(s.opacity) > 0.05; };
  const isMap = e => !!e && (e.id === 'frontier-map' || e.id === 'frontier' || !!e.closest?.('#map-clip,#demo-castles,#demo-camps,#demo-travelers'));
  const hit = b => { for (const fx of [0.04, 0.5, 0.96]) for (const fy of [0.1, 0.5, 0.9]) { if (!mapUnder(doc.elementsFromPoint(b.l + (b.r - b.l) * fx, b.t + (b.b - b.t) * fy), isMap, btn, panel)) return false; } return true; };
  let placedAt = 0, lifted = false;
  function place() {
    if (btn.hidden) return;
    // (fix-trav-label-shift: not under the load cover — each pass in the frame of the change it answers, as travelhud.mjs placeList)
    const cover = doc.getElementById('demo-cover');
    if (!(cover && !cover.hidden) && Date.now() - placedAt < 200) { loop.wakeIn(200 - (Date.now() - placedAt)); return; }
    placedAt = Date.now();
    const w = Math.ceil(btn.offsetWidth), h = Math.ceil(btn.offsetHeight), edge = innerWidth <= 700 ? 8 : 12;
    const trav = doc.getElementById('demo-trav-list'), tag = doc.getElementById('sample-tag'), card = doc.getElementById('demo-goal');
    const tb = trav && trav.classList.contains('placed') && seen(trav) ? box(trav) : null;
    const taken = [...doc.querySelectorAll(HUD)].filter(seen).map(box).filter(b => b.r > b.l && b.b > b.t);
    const band = Math.min(innerHeight, ...taken.filter(b => b.l < edge + w + 4 && b.b > innerHeight - 140 && b.t > 0).map(b => b.t));
    // (corner-hud, Q-R687-3) a desktop stands above the whole bottom-left stack; a phone keeps the bottom band
    const low = innerWidth >= 760 ? cornerStackTop(taken, edge, innerHeight, w) : band;
    // (fix-relations2: where it stands now first, while that is still free map — it moves only when it must. Its other slots
    //  follow the travelers' button, which steps aside when this card opens over it or the phone's sheet jumps for a
    //  frame: following it, the button left the finger's place between two taps)
    const now = btn.classList.contains('placed') ? { left: parseFloat(btn.style.left), top: parseFloat(btn.style.top) } : null;
    const slots = [
      now,
      tb ? { left: tb.r + 8, top: (tb.t + tb.b - h) / 2 } : null,
      tb ? { left: tb.l, top: tb.b + 8 } : null,
      tb ? { left: tb.l, top: tb.t - h - 8 } : null,
      seen(tag) ? { left: box(tag).r + 8, top: (box(tag).t + box(tag).b - h) / 2 } : null,
      seen(card) ? { left: innerWidth >= 760 ? Math.max(edge, Math.round(box(card).l)) : edge, top: box(card).b + 8 } : { left: edge, top: 150 },   // (fix-432b: travelhud.mjs `under`)
      { left: edge, top: low - h - 8 },
      ...Array.from({ length: 8 }, (_, i) => ({ left: edge, top: innerHeight - 170 - h - i * 44 })),
    ];
    // (recs-lp41-43, owner Q-LP42-2 (b): while the Travelers button stands, travelhud.mjs places this one WITH it — one
    //  group, one slot finder — and marks it `data-group`; this finder only runs when there is no Travelers button)
    let at;
    if (btn.dataset.group && tb) at = { left: parseFloat(btn.style.left), top: parseFloat(btn.style.top) };
    else {
      // (fix-chips-plate, owner Q-LP85-1 (a)) a desktop's fixed home: the top row beside the demo's tag, never the map;
      //  (Q-LP84B-1 (a)) on an upright phone the selected village's name plate (map.selectedPlate) is a taken box
      const home = desktopHome({ w: innerWidth, h: innerHeight }, !!globalThis.matchMedia?.(SIDEWAYS)?.matches) && seen(tag) ? [{ left: Math.max(box(tag).r, ...[tag.closest?.('.search-row')].filter(seen).map(e => box(e).r)) + 8, top: (box(tag).t + box(tag).b - h) / 2 }] : null;
      const plate = uprightPhone({ w: innerWidth, h: innerHeight }) ? map?.selectedPlate?.() ?? null : null;
      // (fix-chips-plate2, owner Q-VPR687-1 (a), r0ze 2026-12-10 18:02) a desktop: the home, else the bottom-left corner (PR
      //  #675's last slot) — never a mid-map slot once the tag is up. TRAVELERS FIRST: while the Travelers button is up but
      //  has no place this one takes none; where Travelers stands alone, beside / under / above it first (relDeskSlots).
      //  (★ Q-FCP2-1, not an owner decision yet: the village bar covers the corner → the old places low on the left, the last 9 of `slots`)
      const wait = !!trav && !trav.hidden && !trav.classList.contains('placed');
      // (check-war-relations-wide-1223) the last 8 of `low` stand BESIDE the left column (travelhud.mjs `col`), not under it at
      //  the screen's edge: in the War, with the village drawer open and a notice on the home (1280x800, 1440x900), every
      //  place was refused and the button was hidden for as long as the notice stood (~30 s); the classic pair stood there
      const desk = desktopHome({ w: innerWidth, h: innerHeight }, !!globalThis.matchMedia?.(SIDEWAYS)?.matches) ? relDeskSlots(wait ? 'wait' : tb, home?.[0] ?? null, { left: edge, top: innerHeight - h - 8 }, slots, h, slots.slice(-9).map((s, i) => (i ? { ...s, left: Math.max(edge, ...taken.filter(b => b.l < edge + 4 && b.r < innerWidth / 2).map(b => b.r)) + 8 } : s))) : null;
      at = pickSlot(desk ?? slots, w, h, { w: innerWidth, h: innerHeight }, plate ? [...taken, plate] : taken, hit);
      // (fix-war-relations-btn-1223) an upright phone: no place, or a place on a town plate → asked again with the town
      //  plates taken and the two more places by the goal card (relPhoneSlots). A place clear of the plates is the same
      //  place either way (the slots keep their order), so this second pass runs only when it can change the answer.
      //  A place taken that way is not kept for its own sake (`lifted`): at each pass the usual slots are asked first
      //  WITHOUT "where it stands now", and the button goes where they say as soon as one is free and off the plates — a
      //  plate passing under it while the camera lands on the village had left it mid-map for the rest of the game.
      //  `lifted` ends when the button has moved to such a slot (while the usual answer IS where it stands, it goes on:
      //  "above the sheet" while the first-village sheet stands tall is mid-map too once the sheet has gone)
      const view = { w: innerWidth, h: innerHeight };
      if (uprightPhone(view)) {
        const towns = [...doc.querySelectorAll('#demo-castles .demo-castle')].filter(seen).map(box), own = plate ? [...taken, plate] : taken;
        const back = lifted ? pickSlot(slots.slice(1), w, h, view, own, hit) : null;
        if (back && !onPlate(back, w, h, towns)) { lifted = back.left === at?.left && back.top === at?.top; at = back; }
        if (!at || onPlate(at, w, h, towns)) { at = pickSlot(relPhoneSlots(slots, seen(card) ? box(card) : null, edge, h), w, h, view, [...own, ...towns], hit); lifted = !!at; }
      }
      btn.classList.toggle('placed', !!at);
      if (at) { if (btn.style.left !== `${at.left}px`) btn.style.left = `${at.left}px`; if (btn.style.top !== `${at.top}px`) btn.style.top = `${at.top}px`; }
      // (fix-687-n4, verify-687-delta N-4: travelhud.mjs setFootTops) on a phone the map's foot inset reads the place this
      //  button would take with no map-drawn plate taken and no memory of where it stands now, never its live place
      //  (nor the home pointer, which moves with the camera: travelhud.mjs CAMERA_HUD)
      if (innerWidth < 760) {
        const cam = [...doc.querySelectorAll(CAMERA_HUD)], footTaken = [...doc.querySelectorAll(HUD)].filter(e => seen(e) && !cam.includes(e)).map(box).filter(b => b.r > b.l && b.b > b.t);
        const footHit = b => { for (const fx of [0.04, 0.5, 0.96]) for (const fy of [0.1, 0.5, 0.9]) { if (!mapUnder(doc.elementsFromPoint(b.l + (b.r - b.l) * fx, b.t + (b.b - b.t) * fy), isMap, btn, panel, ...cam)) return false; } return true; };
        setFootTops(btn, null, [pickSlot(slots.slice(1), w, h, { w: innerWidth, h: innerHeight }, footTaken, footHit) ?? 'none']);
      } else setFootTops(btn, null, null);
    }
    if (!panel.hidden) {
      // under the button where it fits above the bottom cards, else above it; never under the top bar and the dial
      const ph = Math.min(panel.scrollHeight + 4, innerHeight * 0.62), floor = Math.max(120, low - 8);
      const x = Math.round(Math.max(8, Math.min(at ? at.left : edge, innerWidth - panel.offsetWidth - 8))), xr = x + panel.offsetWidth;
      const ceil = Math.max(8, ...[...doc.querySelectorAll('.topbar,.dial')].filter(seen).map(box).filter(r => r.b < innerHeight / 2 && r.l < xr && r.r > x).map(r => Math.ceil(r.b) + 4));
      const top = at ? at.top + h + 6 : 150;
      let y, mh = '';
      if (top + ph <= floor) y = top;
      else if (at && at.top - ph - 6 >= ceil) y = at.top - ph - 6;
      else { const below = innerHeight - 8 - top, above = at ? at.top - 6 - ceil : -1, room = Math.max(120, Math.floor(Math.max(below, above))); mh = `${room}px`; y = above > below ? at.top - 6 - Math.min(ph, room) : top; }
      y = Math.round(Math.max(ceil, y));
      if (panel.style.maxHeight !== mh) panel.style.maxHeight = mh;
      if (panel.style.top !== `${y}px`) panel.style.top = `${y}px`;
      if (panel.style.left !== `${x}px`) panel.style.left = `${x}px`;
    }
  }

  doc.addEventListener('click', e => {
    const b = e.target?.closest?.('#demo-rel-btn,[data-rel-act]');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    open = b.id === 'demo-rel-btn' ? !open : false;
    btn.setAttribute('aria-expanded', String(open));
    render(); placedAt = 0; loop.wake();
  }, true);
  // (fix-vpr539, owner Q-VPR539-1 (a), r0ze 2026-12-06 19:57) a build-tile pick starts (app.mjs pickFold: data-pick-fold on
  //  the body) → the open card closes: on a desktop it lay over lit tiles, and its tag is hidden during the pick (fix-vpr533),
  //  so only its own Close took it away. It stays closed after the pick; the tag is back then and opens it again.
  //  (Run by the redraw loop: the body's changed attribute wakes it, redraw.mjs — the frame after the pick starts.)
  function closeForPick() {
    if (!open || doc.body?.dataset?.pickFold !== 'build') return;
    open = false;
    btn.setAttribute('aria-expanded', 'false');
    render(); placedAt = 0;
  }
  async function poll() {
    try {
      const live = await globalThis.__wyllsDemo?.world?.();
      camps = live?.camps ? live.camps() : null;
      travelers = live?.travelers ? live.travelers() : null;
      const n = live?.summary ? live.summary()?.me?.nation : null;
      me = Number.isInteger(n) ? n : null;
    } catch { /* the world is not made yet (or is reloading): the next poll */ }
    render(); loop.wake();
  }
  loop.add(closeForPick);
  loop.add(place);
  setInterval(poll, 1000);
  poll();
}
