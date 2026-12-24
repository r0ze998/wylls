// World goal ② "world-first technology" — the research part of the world goals card (hud/worldgoals.mjs), read from the
// judge's answer (`research`, permutation-gateway world-research.mjs; owner r0ze 2026-11-25 08:56, every Q-RS
// recommendation). Read only: the pledge itself is the village card's button (screens/holding.mjs → flocalplay-research.mjs).
//
// Fog (Q-RS-9 (1) (b)): the world's era, which nations know which tech and the world firsts are public; how far a nation
// has got ("120 / 300") is told for the viewer's own nation only — the judge answers it for `?nation=` alone.
import { html, raw } from '../../util.mjs';
import { L, fmtNum } from '../../lang.mjs';
import { factionName } from '../fi18n.mjs';
import { TECHS, costV1, EFFECT_LIVE } from '../flocalplay-research.mjs';

const nation = f => Number.isInteger(f) && f >= 0 && f < 6;
const int = x => Number.isSafeInteger(x);
const intOrNull = x => x === null || Number.isSafeInteger(x);

/** The tech's name (design 01 §5.2; the EN table carries the English). */
export const techName = key => ({
  agriculture: L`農耕`, masonry: L`石工`, bronze: L`青銅`, roads: L`道`, writing: L`筆記`, wallcraft: L`城壁術`, iron: L`鉄`,
  cartography: L`地図作り`, currency: L`通貨`, fortification: L`築城`, navigation: L`航海`, administration: L`行政`,
}[key] ?? key);

/** The tech's effect (the existing numeric knob it moves; Q-RS-9 (2) readings for eras 2–3). */
export const techEffect = key => ({
  agriculture: L`食料の産出 +10%`, masonry: L`建設の時間 −10%`, bronze: L`兵の訓練費（鉱石）−10%`, roads: L`隊商・行軍の時間 −5%`,
  writing: L`科学の産出 +10%`, wallcraft: L`村の包囲に要るターン +10%`, iron: L`兵の強さ +5%`, cartography: L`霧の見える範囲 +1（ページの表示）`,
  currency: L`金の産出 +10%`, fortification: L`砦を取るのに要るターン +10%`, navigation: L`村を置く費用 −10%`, administration: L`倉庫の上限 +10%`,
}[key] ?? '');

/**
 * Whether the program applies tech `id`'s effect — `EFFECT_LIVE` (flocalplay-research.mjs) is the one list: the era-2/3
 * effects not built yet carry the note "(effect not built yet)" wherever the page lists them (the goals card and the
 * village card; fix-507, verify-pr507 H2), and an effect that lands flips its entry there, which drops every note.
 */
export const effectLive = id => EFFECT_LIVE[id] !== false;
const notBuilt = () => L`（効果は準備中）`;
/** The tech's effect, with the note while the program does not apply it. */
export const techEffectNoted = t => (effectLive(t.id) ? techEffect(t.key) : html`${techEffect(t.key)} ${notBuilt()}`);
/** The tech's name, with the note while the program does not apply its effect (the village card's tech lists). */
const techNameNoted = t => (effectLive(t.id) ? techName(t.key) : `${techName(t.key)} ${notBuilt()}`);

const goodTech = t => t && int(t.id) && t.id >= 0 && t.id < TECHS.length && typeof t.key === 'string' && int(t.era) && typeof t.open === 'boolean' && intOrNull(t.firstBell)
  && Array.isArray(t.firstNations) && t.firstNations.every(nation) && Array.isArray(t.knownBy) && t.knownBy.every(nation)
  && (t.mine === undefined || (t.mine && typeof t.mine.known === 'boolean' && int(t.mine.pledged) && int(t.mine.cost) && int(t.mine.left)));
/** Whether the answer's research part is well formed (null = research never started in this world). */
export function goodResearch(r) {
  return r === null || r === undefined || (!!r && r.view && int(r.view.era) && int(r.view.startBell) && typeof r.view.paused === 'boolean' && Array.isArray(r.view.techs) && r.view.techs.every(goodTech)
    && Array.isArray(r.history) && r.history.every(h => h && int(h.tech) && int(h.bell) && Array.isArray(h.nations) && h.nations.every(nation) && h.prize?.simulated === true && Array.isArray(h.prize.rows)));
}

/** The query that asks the judge for the viewer's nation's totals (`?nation=f`), or ''. */
export const researchQuery = FS => (nation(FS?.citizen?.faction) ? `?nation=${FS.citizen.faction}` : '');

/** The tech the viewer's nation may pledge now, by id (null: the judge said no, or there is no answer). */
export function pledgeableTechs(g) {
  return (g?.research?.view?.techs ?? []).filter(t => t.mine && t.mine.refusal === null);
}

/** Whether tech `t` is known by some nation yet has no world first: under a cap (rule V2) every nation that learned it
 * already held the era's firsts (the judge names a first only for a learner within the cap). */
const allLearnersCapped = (t, view) => int(view?.firstCap) && view.firstCap > 0 && t.firstBell === null && t.knownBy.length > 0;

function techRow(t, view, me, bell) {
  const firstNames = t.firstNations.map(n => factionName(n)).join(L`、`);
  const first = t.firstBell !== null ? L`世界初：${firstNames}（ターン ${fmtNum(t.firstBell)}）` : L`世界初はまだです`;
  const known = t.knownBy.length ? L`覚えた国 ${fmtNum(t.knownBy.length)}` : '';
  let mine = '';
  if (t.mine) {
    mine = t.mine.known
      ? html`<span class="tech-mine known" data-known="1">${L`あなたの国は覚えました`}</span>`
      : html`<span class="tech-mine" data-pledged="${t.mine.pledged}" data-cost="${t.mine.cost}"><meter min="0" max="${t.mine.cost}" value="${Math.min(t.mine.pledged, t.mine.cost)}"></meter> ${L`あなたの国 ${fmtNum(t.mine.pledged)} / ${fmtNum(t.mine.cost)}`}${t.mine.cost < (t.base ?? costV1(t.id, 0)) ? html` <small class="muted">${L`（ほかの国が覚えたので安くなっています）`}</small>` : ''}</span>`;
  }
  // (era23-impl: the era-2/3 effects not built yet are said so, never shown as working — `effectLive`; Q-ERA-2 (b): a
  //  capped learn)
  const fx = techEffectNoted(t);
  const cap = t.mine?.capped && !t.mine.known ? html`<br><small class="muted" data-capped="1">${L`あなたの国はこの時代の世界初をもう 2 つ持っています。覚えても世界初にはならず、世界初は次に覚えた国に移ります`}</small>` : '';
  // (fix-lp507, Q-LP507-2 (a): learned, yet no first — the judge leaves a tech open while only capped nations know it,
  //  world-research.mjs firstsOf — so the row says why instead of 「世界初はまだです」 alone)
  const allCapped = allLearnersCapped(t, view) ? html`<br><small class="muted" data-all-capped="1">${L`覚えた国はどれも、この時代の世界初をすでに ${fmtNum(view.firstCap)} つ持っていました（世界初は、まだ持っていない国が覚えたときに付きます）`}</small>` : '';
  return html`<li class="goal-tech${t.firstNations.includes(me) ? ' mine' : ''}" data-tech="${t.key}" data-first-bell="${t.firstBell ?? ''}"><b>${techName(t.key)}</b> · <small>${fx}</small><br><small class="muted">${first}${known ? ` · ${known}` : ''}</small>${allCapped}${mine ? html`<br>${mine}` : ''}${cap}</li>`;
}

/** The research part of the card for an answer `g` (the world goals' judge), '' when research never started. */
export function renderResearch(FS, g) {
  const r = g?.research;
  if (!r || !goodResearch(r)) return '';
  const v = r.view, me = FS?.citizen?.faction, bell = g.bell;
  const open = v.techs.filter(t => t.open);
  const state = v.paused ? html`<p class="warn" data-research="paused">${L`研究は止まっています（運営の安全弁）。覚えた技術と効果はそのままです`}</p>`
    : int(bell) && bell < v.startBell ? html`<p class="muted" data-research="soon">${L`研究はターン ${fmtNum(v.startBell)} に始まります。それまでに作った科学は差し出せません（始まった後に作った科学だけが数えられます）`}</p>` : '';
  const head = html`<h4 class="goal-research-title">${L`世界初の技術（科学）：時代 ${fmtNum(v.era)}`}</h4>`;
  const rule = html`<p class="muted small">${L`村の科学を国の研究に差し出し（村のカード）、費用に届いた国がその技術を覚えます。世界で最初に覚えた国が「世界初」です（同じターンに割引なしの費用を払い終えた国は同点）。ほかの国が前のターンまでに覚えた技術は、1 国につき 20% 安くなります（最大 60%）。国が同じ時代の技術を 3 つ覚えると、次の時代が開きます`}</p>`;
  // (rule V2, Q-ERA-1/2/3: every era opens in turn; the cap of world firsts; the science path title)
  const v2 = int(v.openEras) && v.openEras >= 3;
  const later = !v.techs.some(t => !t.open) ? '' : v2 ? html`<p class="muted small" data-later="v2">${L`次の時代の技術は、どこかの国が今の時代の技術を 3 つ覚えると開きます`}</p>`
    : html`<p class="muted small">${L`時代 2・3 の技術は準備中です（この世界では、まだ差し出せません）`}</p>`;
  const capRule = int(v.firstCap) && v.firstCap > 0 ? html`<p class="muted small" data-first-cap="${v.firstCap}">${L`1 つの国が世界初になれるのは、時代ごとに ${fmtNum(v.firstCap)} つの技術までです。それより多く覚えても世界初にはならず、世界初は次に覚えた国に移ります`}</p>` : '';
  const pathNations = Array.isArray(v.path?.nations) && v.path.nations.every(nation) && v.path.nations.length ? v.path.nations : null;
  const path = pathNations ? html`<p class="goal-path" data-path-bell="${v.path.bell}" data-path-nations="${pathNations.join(',')}">🏛 ${L`科学の道を極めた：${pathNations.map(n => factionName(n)).join(L`、`)}（ターン ${fmtNum(v.path.bell)}）`}</p>`
    : int(v.pathTechs) && v.pathTechs > 0 ? html`<p class="muted small" data-path="open">${L`時代 3 の技術を最初に 3 つ覚えた国が「科学の道を極めた」として年代記に残ります（称号ではないので「称号と記録」には入りません。賞金や勝ち負けには関わりません）`}</p>` : '';
  const mine = r.history.filter(h => nation(me) && h.nations.includes(me));
  const hist = r.history.length ? html`<ul class="goal-research-firsts">${[...r.history].reverse().slice(0, 6).map(h => {
    const row = typeof FS?.wallet?.address === 'string' ? h.prize.rows.find(x => x.wallet === FS.wallet.address) : null;
    const you = row ? (row.eligible ? L`賞金が有効なら、あなたは ${usdcText(row.amount)} テスト USDC を受け取っていました（貢献 ${fmtNum(row.points)} 点）` : L`賞金が有効でも、あなたの受け取りは 0 です（貢献 ${fmtNum(row.points)} 点）`) : '';
    const names = h.nations.map(n => factionName(n)).join(L`、`);
    return html`<li data-first="${h.tech}">${L`${techName(TECHS[h.tech]?.key)}：${names}が世界初（ターン ${fmtNum(h.bell)}）`}${you ? html`<br><small>${you}</small>` : ''}</li>`;
  })}</ul>` : '';
  return html`<div class="goal-research" data-era="${v.era}" data-firsts="${r.history.length}" data-mine="${mine.length}" data-rule="${int(v.rule) ? v.rule : ''}">${head}${state}${rule}${capRule}${path}
    <ol class="goal-techs">${open.map(t => techRow(t, v, me, bell))}</ol>${later}${hist}</div>`;
}

const usdcText = v => {
  const s = String(v).padStart(7, '0');
  return `${s.slice(0, -6)}.${s.slice(-6)}`.replace(/\.?0+$/, '') || '0';
};

/**
 * The research refusal's own words (the program answers with shared error numbers; proc/wide_research.rs
 * refusal_err): what happened, why, what to do. null for a code this does not explain.
 */
export const researchRefusalText = pc => (pc === 13 ? L`研究はまだ始まっていないか、運営が止めています。始まりのターンを過ぎてから、もう一度差し出してください。`
  : pc === 12 ? L`この技術の時代はまだ開いていません。今の時代の技術を差し出してください。`
  : pc === 40 ? L`前提の技術を、あなたの国がまだ覚えていません。先に前提の技術を差し出してください。`
  : pc === 52 ? L`この技術は、あなたの国がもう覚えました。ほかの技術を選んでください。`
  : pc === 21 ? L`村の科学が足りません。研究の始まりより前に貯めた科学は数えられません（始まった後に作った分だけです）。`
  : pc === 43 ? L`国から追放されているので、研究に差し出せません。`
  : pc === 99 ? L`この世界では研究が始まっていません。`
  : null);

/**
 * (v1-li5-research, owner Q-LI-1 (a) / Q-CORNER-1 (a)) Whether the pledge's confirm is the large centred dialog: the
 * wide-screen corner layout (frontier.css `@media (min-width: 760px)`, not a phone held sideways — <body
 * class="dpl-sideways-ok">, hud/livehud.mjs). The research rows themselves are always listed in the village sheet.
 */
export const confirmCentred = () => !!globalThis.matchMedia?.('(min-width: 760px)').matches && !globalThis.document?.body?.classList.contains('dpl-sideways-ok');

/**
 * The village card's research part: the techs the viewer's nation may pledge to (its totals, from the judge's answer
 * `b` = worldGoals.current()), the two-press pledge of the village's science, and the effects of the techs the nation
 * knows that have not reached this village yet. '' without research or a nation.
 */
export function villageResearchCard(FS, h, { science, busy = false, answer = null, mask: rawMask = null, wide = false, notFinal = false, rates = null } = {}) {
  const g = answer?.read === 'ok' ? answer.goals : null;
  const r = g?.research, me = FS?.citizen?.faction;
  if (!r || !goodResearch(r) || !nation(me) || !h) return '';
  const v = r.view, bell = g.bell;
  const started = !v.paused && !(int(bell) && bell < v.startBell);
  const sci = Math.max(0, Math.floor(Number(science) || 0));
  // (the mask rides on the herald's decoded holding, not enumerable: a settled copy of it has none — the screen passes
  //  the raw holding's; verify-pr232)
  const mask = rawMask ?? h.researchMask ?? null;
  const inVillage = mask && mask.nation === me ? mask.techs : 0;
  const known = v.techs.filter(t => t.mine?.known).reduce((a, t) => a | (1 << t.id), 0);
  const pending = known & ~inVillage;
  const at = `${h.p},${h.q},${h.site}`;
  // (fix-wide-research-page, Q-LP507-4 (a) second half: a wide (second) village's card — screens/wideholding.mjs — is the
  //  same part; every button names its village (`data-village`), so the press acts on the village whose card it is)
  const vil = raw(`data-village="${at}"${wide ? ' data-wide="1"' : ''}`);
  const hid = wide ? 'wide-research-h' : 'hp-research-h';
  const off = busy || notFinal;
  const arm = FS.ui?.researchArm && FS.ui.researchArm.at === at ? FS.ui.researchArm : null;
  const open = v.techs.filter(t => t.mine && t.mine.refusal === null);
  const dlg = !!arm && confirmCentred();
  const rows = open.map(t => {
    const amount = Math.min(sci, t.mine.left || 1);
    const armed = arm && arm.tech === t.id;
    // (fix-lp507, Q-LP507-3 (a): the goals card's cap note, here where the science is pledged)
    const capped = t.mine.capped ? html`<br><small class="muted" data-capped="1">${L`世界初にはなりません（あなたの国はこの時代の世界初をもう ${fmtNum(v.firstCap)} つ持っています。覚えることはできます）`}</small>` : '';
    const line = html`<span>${techName(t.key)} <small class="muted">${techEffectNoted(t)}</small><br><small>${L`あなたの国 ${fmtNum(t.mine.pledged)} / ${fmtNum(t.mine.cost)}（あと ${fmtNum(t.mine.left)}）`}</small>${capped}</span>`;
    // (v1-li5-research, owner Q-LI-1 (a): on a wide screen the press opens the confirm as the large centred dialog — a
    //  modal of the WAI-ARIA dialog pattern: its title, × / Esc / the backdrop cancel, the focus kept in it and given back
    //  to the row's button, hud/researchconfirm.mjs; a phone confirms in its row, as before)
    if (armed) return html`<li class="research-armed" data-tech="${t.key}"${dlg ? raw(` role="dialog" aria-modal="true" aria-labelledby="${hid}-c" aria-describedby="${hid}-w"`) : ''}>${dlg ? html`<h4 id="${hid}-c">${L`研究に差し出す`}</h4><button type="button" class="research-x" data-act="research-cancel" aria-label="${L`閉じる`}">×</button>` : ''}${line}<p class="warn" id="${hid}-w">${L`科学 ${fmtNum(arm.amount)} を「${techName(t.key)}」に差し出します。差し出した科学は戻りません。`}</p>
      <div class="actions"><button type="button" class="btn small primary" data-act="research-pledge" data-tech="${t.id}" data-amount="${arm.amount}" ${vil} ${raw(off ? 'disabled' : '')}>${L`署名して差し出す`}</button>
      <button type="button" class="btn small ghost" data-act="research-cancel">${L`やめる`}</button></div></li>`;
    return html`<li data-tech="${t.key}">${line}<button type="button" class="btn small" data-act="research-arm" data-tech="${t.id}" data-amount="${amount}" ${vil} aria-label="${L`研究に差し出す`}: ${techName(t.key)}" ${raw(off || !started || amount < 1 ? 'disabled' : '')}>${L`差し出す（${fmtNum(amount)}）`}</button></li>`;
  });
  const fx = pending ? html`<p class="research-pending" data-pending="${pending}">${L`国が覚えた技術の効果が、まだこの村に届いていません`}: ${v.techs.filter(t => pending & (1 << t.id)).map(techNameNoted).join(L`、`)}
      <button type="button" class="btn small" data-act="research-apply" ${vil} ${raw(off ? 'disabled' : '')}>${L`効果を村に届ける`}</button></p>`
    : inVillage ? html`<p class="muted small" data-in-village="${inVillage}">${L`この村で効いている技術`}: ${v.techs.filter(t => inVillage & (1 << t.id)).map(techNameNoted).join(L`、`)}</p>` : '';
  const cut = mask?.rebased ? '' : html`<p class="muted small">${L`研究の始まり（ターン ${fmtNum(v.startBell)}）より前に貯めた科学は数えられません。この村から最初に差し出すときに、始まった後に作った分まで切り下げられます。`}</p>`;
  // (a wide village: the program takes a pledge or an apply only from a final village — NotFinal before; and the numbers
  //  its record holds now, the techs in effect included: the program's set_research rewrites the rates and the caps)
  const pending0 = notFinal ? html`<p class="muted" data-not-final="1">${L`この村はまだ確定していません。確定すると、ここから研究に差し出したり、効果を届けたりできます。`}</p>` : '';
  const nums = wide && rates ? html`<p class="muted small" data-rates="${[rates.food, rates.science, rates.gold, rates.cap].join(',')}">${L`この村の記録の値（効いている技術の効果を含む）：食料 毎時 ${fmtNum(rates.food)} · 科学 毎時 ${fmtNum(rates.science)} · 金 毎時 ${fmtNum(rates.gold)} · 蔵の上限 ${fmtNum(rates.cap)}`}</p>` : '';
  return html`<section class="vcard village-research" aria-labelledby="${hid}" data-science="${sci}"${wide ? raw(` data-village="${at}" data-wide="1"`) : ''}>
    <header class="c-head"><span class="c-titles"><h3 id="${hid}">${L`研究に差し出す`}</h3><span class="c-sub">${L`村の科学 ${fmtNum(sci)}`}</span></span></header>
    ${wide ? html`<p class="muted small">${L`この村の科学も、国の研究に差し出せます。国が覚えた技術の効果は、村ごとに届きます。`}</p>` : ''}${pending0}
    ${started ? '' : html`<p class="muted">${v.paused ? L`研究は止まっています（運営の安全弁）。` : L`研究はターン ${fmtNum(v.startBell)} に始まります。`}</p>`}
    ${open.length ? html`<ul class="build-list research-list">${rows}</ul>` : html`<p class="muted">${L`今の時代で、あなたの国が差し出せる技術はありません`}</p>`}
    ${cut}${fx}${nums}${dlg && open.some(t => t.id === arm.tech) ? html`<i class="research-scrim" data-act="research-cancel" aria-hidden="true"></i>` : ''}</section>`;
}
