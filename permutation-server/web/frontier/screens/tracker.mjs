// The march tracker (web design §7.6, §8.4; contract §5.11, §9.1, I-24,
// I-44; UX design 11.13): per march, where it stands in three words a
// player reads — set out, arrived, the result — with the sealed destination
// shown only to this browser ("only you can see this"), the lock on the
// host until its result is collected (HostInTransit), the rout warning when
// the window closed without a reveal, and the button that collects the
// result once it is due (it is normally collected automatically). The
// rules' six steps (departed, the arrival turn, the key of the seal, the
// reveal, the clash resolved, the result collected) wait behind a fold.
import { html } from '../../util.mjs';
import { L, fmtNum } from '../../lang.mjs';
import { STANCES as STANCE_TEXT, TRANSIT_OUTCOME_TEXT, failureText, unitCount, factionName } from '../fi18n.mjs';
import { STANCES, unpack } from '../seal.mjs';
import { materialBytes } from '../marchbook.mjs';
import { tracker } from '../fmarch.mjs';
import { UNIT_ORDER } from '../fland.mjs';
import { lockedText, hostRows } from './host.mjs';
import { icon } from '../hud/icons.mjs';
import { tileName, keepName, provinceName } from '../hud/place.mjs';
import { chip, fold } from './parts.mjs';

/** The three things a player follows, each done when a step of the rules is: `[phase, the step that completes it]`. */
export const PHASES = Object.freeze([['depart', 'departed'], ['arrive', 'arrivalBell'], ['result', 'resolved']]);
const PHASE_TEXT = { depart: () => L`出発`, arrive: () => L`到着`, result: () => L`結果` };
/** The rules' six steps, each as what happened (the fold's list and the dots' titles). */
const STEP_TEXT = {
  departed: () => L`出発が記録された`,
  arrivalBell: () => L`到着のターンが始まった`,
  anchored: () => L`封を開ける鍵が出た（到着のターンが終わったあと）`,
  revealed: () => L`封が開けられた`,
  resolved: () => L`衝突が決着した`,
  settled: () => L`結果を受け取った`,
};
/** What a march waits for next (the first step not done). */
const WAIT_TEXT = { departed: () => L`出発が記録されるのを待っています`, arrivalBell: () => L`到着のターンを待っています`, anchored: () => L`到着しました。封を開ける鍵が出るのを待っています（ターンが終わると出ます）。`, revealed: () => L`封が開けられるのを待っています`, resolved: () => L`衝突の結果を待っています`, settled: () => L`結果が出ました。受け取りを待っています。` };
const HINT_TEXT = {
  keepersWillReveal: () => L`この端末には封の控えがありません。封は、到着のターンが終わったあと自動で開けられます。`,
  sealMismatch: () => L`チェーンに記録された封が、この端末で作った封と違います。この端末からは開けません。`,
  sealed: () => L`封をしました（まだ送っていません）`,
  sent: () => L`送りました。記録されるのを待っています。`,
  landed: () => L`出発しました`,
  revealing: () => L`この端末が封を開ける手続きを送りました`,
  revealed: () => L`封が開けられました`,
  settled: () => L`結果を受け取りました`,
  failed: () => L`送れませんでした`,
};

/**
 * The three phases of a tracker `t` (fmarch.mjs tracker): `[{id, state: 'done'|'now'|'next'}]` — the first phase not
 * done is "now".
 */
export function phasesOf(t) {
  const done = id => t.steps.find(s => s.id === id)?.state === 'done';
  let seen = false;
  return PHASES.map(([id, step]) => {
    if (done(step)) return { id, state: 'done' };
    if (!seen) { seen = true; return { id, state: 'now' }; }
    return { id, state: 'next' };
  });
}

/**
 * The private line of a march this browser sealed: destination and orders (never sent before
 * the arrival turn). The destination by its name when the page's store is given; its coordinates are not said.
 */
export function privateLine(entry, FS = null) {
  if (!entry) return null;
  const p = unpack(materialBytes(entry).plain);
  return L`${tileName(FS, p.destP, p.destQ, p.destTile)} · ${STANCE_TEXT[STANCES[p.stance]] ?? ''}`;
}

/** The marching host by its unit and troops (「槍兵 400」), from the province the page holds; null when it is not there. */
function hostName(FS, id) {
  if (!FS || !id) return null;
  let row = null;
  try { row = hostRows(FS).find(r => String(r.id) === String(id)) ?? null; } catch { row = null; }
  return row ? unitCount(UNIT_ORDER[row.unit], row.troops) : null;
}

/** One march card: `m = {entry, transit, facts: {nowBell, pipeline, slotPresent, settled, settleReady}}`. */
/** The pinned world with its generation, as the controller marks it (providerWorld). */
const worldOf = FS => { const pin = FS?.pin ?? null; return pin?.programId && pin?.addresses?.season ? `${pin.gen ?? 0}|${pin.cluster ?? ''}|${pin.programId}|${pin.addresses.season}` : null; };
/**
 * (2026-11-17, ⑦, corrected) Whether the march list on the store (`FS.marches`) is the list OF WHAT THE PAGE IS NOW —
 * by the mark it was written with (controller readMarches → `FS.marchesRead = {key, world, ctx, viewer, holding}`, each
 * taken when that reading BEGAN): the pinned world, the context number (it moves with every change of viewer, herald
 * or world: A → B → A are three), the viewer, and the village in hand (place, site, generation). `{ok, ctx}` — `ctx`
 * the LIST's own context number (a button drawn from the list carries that, never a number taken at the drawing).
 * A list read for another village, or before a change, is still on the store until the next reading: it is not
 * "the marches of this village now", and nothing is drawn or pressed from it as if it were.
 * (A mark without one of the fields — an older fixture — is not held against it on that field.)
 */
export function marchListNow(FS) {
  const mr = FS?.marchesRead ?? null, h = FS?.holdings?.[FS?.activeHolding ?? 0] ?? null;
  const ref = h ? `${h.p},${h.q},${h.site},${h.gen ?? 0}` : '';
  const ok = !!mr && (mr.world === undefined || mr.world === worldOf(FS))
    && (mr.ctx === undefined || !Number.isInteger(FS.contextSeq) || mr.ctx === FS.contextSeq)
    && (mr.viewer === undefined || mr.viewer === (FS.resident?.asset ?? FS.wallet?.address ?? null))
    && (mr.holding === undefined || mr.holding === ref);
  return { ok, ctx: ok && Number.isInteger(mr.ctx) ? mr.ctx : null };
}

export function renderMarch(m, FS = null) {
  const t = tracker({ entry: m.entry, transit: m.transit, ...m.facts });
  const own = m.entry ? unpack(materialBytes(m.entry).plain) : null;
  const host = String(m.entry?.host ?? m.transit?.hostId ?? '');
  const who = hostName(FS, host);
  const stepDone = id => t.steps.find(s => s.id === id)?.state === 'done';
  const resolved = stepDone('resolved');
  const now = t.steps.find(s => s.state === 'now') ?? null;
  // (loop-play4 B-11: a local world's runner reveals every march of its villages — no copy on this device is needed, and
  //  once the seal is open nothing is said about a copy at all; "no copy on this device" alarmed after a browser restart)
  const hint = t.route === 'self' ? (FS?.guest ? L`到着のターンが始まると、この端末が封を開けます。` : L`到着のターンが始まると、この端末が封を開けます（ウォレットの操作は要りません）。`)
    : t.hint === 'keepersWillReveal' && stepDone('revealed') ? ''
    : t.hint === 'keepersWillReveal' && FS?.localPlay ? L`このローカルの世界では、到着のターンが終わると世界の進行役が封を開けます（この端末に封の控えがなくても進みます）。`
    : HINT_TEXT[t.hint]?.() ?? '';
  // the march by where it goes when this browser knows it (its own seal, or the record once the seal is open); else by the host
  const to = own && [FS, own.destP, own.destQ, own.destTile];
  const title = own ? L`${keepName(...to) ?? tileName(...to)}へ` : m.dest ? L`${provinceName(FS, m.dest.p, m.dest.q)}へ` : who ? L`進軍：${who}` : L`進軍`;
  // what only this browser knows: the host and its stance, and who can see the destination now
  const sealed = own ? html`<p class="march-secret">${icon('lock')}<span class="secret">${[who, STANCE_TEXT[STANCES[own.stance]] ?? ''].filter(Boolean).join(' · ')}</span> <span class="muted">${stepDone('revealed') ? L`（封は開けられました）` : L`（行き先と構えはあなたにだけ見えます）`}</span></p>` : '';
  const state = s => (s.state === 'now' ? html`<span class="visually-hidden">${L`（いま）`}</span>` : s.state === 'done' ? html`<span class="visually-hidden">${L`（済み）`}</span>` : '');
  const slug = host.replace(/\D/g, '').slice(-8);
  // (2026-11-17, ⑦ the keep and the march toward it: a march whose destination is a province with a keep — in the
  //  conquest record read for the world now pinned — has the way to that keep's tile; where the march's tile is known
  //  it must be the keep's own. app.mjs 'march-keep' asks again at the press.)
  const keep = FS && m.dest ? (FS.conquest?.keeps instanceof Map ? FS.conquest.keeps.get(`${m.dest.p},${m.dest.q}`) ?? null : null) : null;
  // (corrected: `sure` — the march's own tile is known and IS the keep's tile: "see this keep". Only the province
  //  known: the way goes to the keep of that province, and says only that — whether the march is bound for the keep is
  //  not known. A march to another tile of the province has no such way. The button is drawn only from a list that is
  //  the page's own now — marchListNow — and carries the LIST's context number.)
  const keepOk = !!keep && Number.isInteger(keep.tile) && keep.tile >= 0 && keep.tile < 61;
  const sure = keepOk && Number.isInteger(m.dest.tile) && m.dest.tile === keep.tile, maybe = keepOk && !Number.isInteger(m.dest.tile);
  const listNow = FS ? marchListNow(FS) : { ok: false, ctx: null };
  const keepWay = (sure || maybe) && (FS.mode ?? 'play') === 'play' && listNow.ctx !== null
    ? html`<button type="button" class="btn small" data-act="march-keep" data-ctx="${listNow.ctx}" data-p="${keep.p}" data-q="${keep.q}" data-tile="${keep.tile}" data-sure="${sure ? 1 : 0}" data-host="${host}">${icon('flag')}${sure ? L`この砦を見る` : L`この州の砦を見る`}</button>` : '';
  return html`<li class="vcard march-card" data-march-host="${host}">
    <div class="march-top">${icon('banner')}<strong class="march-to">${title}</strong>${chip(html`${icon('bell')}${L`ターン ${fmtNum(t.arriveBell ?? 0)} に到着`}`, resolved ? 'ok' : 'info')}</div>
    ${sealed}
    <ol class="track track-phases" aria-label="${L`進軍の流れ`}">${phasesOf(t).map(s => html`<li class="${s.state}"><span class="track-dot" aria-hidden="true"></span><span class="track-name">${PHASE_TEXT[s.id]()}</span>${state(s)}</li>`)}</ol>
    <p class="march-now"><strong>${now ? WAIT_TEXT[now.id]() : L`すべて済みました`}</strong>${hint ? html`<span class="muted march-hint">${hint}</span>` : ''}</p>
    ${t.closedUnrevealed ? html`<p class="warn">${L`封が開けられないまま、受付が終わりました。軍勢は敗走する（兵・体力・チップの半分を失う）か、同じ国の到着が多すぎたときは損失なしで村へ戻ります。`}</p>` : ''}
    ${t.outcome ? html`<p class="march-out">${TRANSIT_OUTCOME_TEXT[t.outcome] ?? t.outcome}</p>` : ''}
    ${m.entry?.failure ? html`<p class="notice error">${failureText({ code: m.entry.failure })}</p>` : ''}
    ${m.unread ? html`<div class="march-unread" role="status"><p class="notice error">${m.unread.code ? L`この進軍の到着先の記録を読めていません（${m.unread.code}）。上の進み具合は、読めたところまでです。結果がないという意味ではありません。` : L`この進軍の到着先の記録を読めていません。上の進み具合は、読めたところまでです。結果がないという意味ではありません。`}</p>
      <div class="actions"><button type="button" class="btn small" data-act="march-reread" data-host="${host}" ${m.rereading ? 'disabled' : ''}>${icon('return')}${m.rereading ? L`読み込んでいます…` : L`記録をもう一度読む`}</button></div></div>` : ''}
    ${m.dest || m.facts?.settleReady ? html`<div class="actions">
      ${m.facts?.settleReady ? html`<button type="button" class="btn primary small" data-act="settle-transit" data-host="${host}" data-slot="${m.entry?.transitSlot ?? m.transit?.slot ?? ''}">${L`結果を受け取る`}</button>` : ''}
      ${m.dest && resolved && Number.isInteger(t.arriveBell) ? html`<button type="button" class="btn${m.facts?.settleReady ? '' : ' primary'} small" data-act="report-open" data-p="${m.dest.p}" data-q="${m.dest.q}" data-bell="${t.arriveBell}">${icon('scroll')}${L`報告`}</button>
        <button type="button" class="btn small" data-act="battle-play" data-p="${m.dest.p}" data-q="${m.dest.q}" data-bell="${t.arriveBell}">${icon('play')}${L`戦いを再生`}</button>` : ''}
      ${m.dest ? html`<button type="button" class="btn small" data-act="goto" data-p="${m.dest.p}" data-q="${m.dest.q}">${L`地図で見る`}</button>` : ''}${keepWay}</div>` : ''}
    ${fold(`m-steps-${slug}`, L`くわしい段階`, html`<ol class="list track-steps">${t.steps.map(s => html`<li class="${s.state}">${STEP_TEXT[s.id]()}${s.state === 'now' ? html` <span class="muted">${L`（いま）`}</span>` : s.state === 'done' ? html` <span class="muted">${L`（済み）`}</span>` : ''}</li>`)}</ol>`)}
    ${t.locked ? fold(`m-lock-${slug}`, L`この軍勢はまだ動かせません`, html`<p class="locked-note" role="note">${lockedText()}</p>`) : ''}
    ${FS && (FS.mode ?? 'play') === 'play' ? html`<div class="actions march-back"><button type="button" class="btn small quiet" data-act="tab" data-tab="hosts">${L`軍勢の一覧へ`}</button></div>` : ''}
  </li>`;
}

/** The words of an expedition's stage (flocalplay-expedition.mjs expeditionStage). */
const EXPEDITION_STAGE_TEXT = {
  sent: () => L`出発を送りました。記録されるのを待っています。`,
  marching: () => L`広い土地へ進軍中です`,
  arrived: () => L`到着しました。封が開けられるのを待っています（ワールドの進行役が公開の鍵で開けます）。`,
  revealed: () => L`封が開けられました。到着のターンの決着を待っています。`,
  resolved: () => L`決着しました。結果の受け取りを待っています。`,
  settled: () => L`結果を受け取りました`,
  unknown: () => L`この遠征の記録が見つかりません。結果を読めていません。`,
};
const EXPEDITION_FATE_TEXT = {
  stays: () => L`留まる：軍勢は広い土地の州に立っています`,
  withdrew: () => L`撤退：軍勢は村へ戻ります`,
  bounced: () => L`押し返された：軍勢は村へ戻ります`,
  retreated: () => L`退却：軍勢は損害を受けて村へ戻ります`,
  destroyed: () => L`全滅：軍勢は失われました`,
};
/** The expedition phases (depart, arrive, result), each done by its stage. */
const EXPEDITION_ORDER = ['sent', 'marching', 'arrived', 'revealed', 'resolved', 'settled'];
export function expeditionPhases(stage, arriveBell, nowBell) {
  const at = EXPEDITION_ORDER.indexOf(stage);
  const done = { depart: at >= 1 || stage === 'unknown', arrive: nowBell >= arriveBell && (at >= 2 || stage === 'unknown'), result: at >= 4 };
  let seen = false;
  return ['depart', 'arrive', 'result'].map(id => { if (done[id]) return { id, state: 'done' }; if (!seen) { seen = true; return { id, state: 'now' }; } return { id, state: 'next' }; });
}
/**
 * (fix-loop9, LP9-2) What a kept expedition's hold of a wide keep is now (flocalplay-expedition.mjs followExpeditionHold):
 * the count while it runs, then taken or lost. '' without a hold.
 */
export function expeditionHoldText(h) {
  if (!h?.to) return '';
  const where = `${h.to.p},${h.to.q}`;
  if (h.outcome === 'taken') return L`結果：遠征の軍勢が州 ${where} の砦を奪いました。砦はあなたの国のものです（ターン ${fmtNum(Number(h.at ?? 0))} に確認）。軍勢は砦の守備兵として残っています。`;
  if (h.outcome === 'lost' && h.why === 'held-by-other') return L`結果：州 ${where} の砦は奪えませんでした。占拠を進めているのはあなたの国ではなくなりました（砦は${factionName(h.holder)}が保持）。`;
  if (h.outcome === 'lost') return L`結果：州 ${where} の砦は奪えませんでした。遠征の軍勢が砦のマスからいなくなり、占拠が止まりました（ターン ${fmtNum(Number(h.at ?? 0))} に確認）。`;
  if (h.waiting) return L`遠征の軍勢は州 ${where} の砦のマスに立っています。占拠の数え始めを待っています。`;
  return L`遠征の軍勢が州 ${where} の砦を占拠中です：${fmtNum(Number(h.progress ?? 0))} / ${fmtNum(Number(h.required ?? 0))} ターン。奪えたか、占拠が止まったかを、ここに出します。`;
}
/**
 * (w2-wipeout, D-verify-pr137-3) What an ended expedition leaves for the next one: '' while its host is out or came
 * back; else why a new army is needed — wiped out (fate 全滅: no survivor, none came home), the keep taken (the host stays
 * as its garrison), or gone off the keep (the hold lost: beaten). The card offers the village's next army by a press
 * that opens the village's card (app.mjs next-army); nothing is sent.
 */
export function expeditionNextText(x) {
  if (!x) return '';
  // (verify-pr176: a capture leaves half of the holding host as the keep's garrison and the rest — when 100 or more —
  //  standing on the keep's tile (live: 488 → garrison 242 + a host of 242 on tile 18). Either way it stays at the keep;
  //  the page has no order for it, so the next expedition needs a new host)
  if (x.hold?.outcome === 'taken') return L`砦を奪った遠征の軍勢は、そのまま砦に残っています。次の遠征には、村で新しい軍勢を作ります。`;
  if (x.stage === 'settled' && x.fate === 'destroyed') return L`遠征の軍勢は全滅しました：生き残った兵はなく、村に戻った兵はいません。次の遠征には、村で新しい軍勢を作ります。`;
  if (x.hold?.outcome === 'lost' && x.hold.why === 'gone') return L`遠征の軍勢は砦のマスからいなくなりました（戦いに敗れました）。村に戻った軍勢がなければ、次の遠征には新しい軍勢を作ります。`;
  return '';
}
/**
 * (fix-loop10, LP10-5) The count beside an expedition's fate line. After a capture it is the KEEP's garrison as the
 * chain's keep record has it (`hold.garrison`, read at turn `hold.garrisonAt` — followExpeditionHold), never the host's
 * strength at its arrival (`troopsAfter`): loop-play10 showed （兵 1,289） over a chain garrison of 644. Not read yet:
 * no number at all rather than the wrong one.
 */
export function expeditionTroopsNote(x, troops) {
  if (x.hold?.outcome === 'taken') {
    return Number.isInteger(x.hold.garrison) ? html` <span class="muted" data-garrison="${x.hold.garrison}">${L`（砦の守備兵 ${fmtNum(x.hold.garrison)}・ターン ${fmtNum(Number(x.hold.garrisonAt ?? x.hold.at ?? 0))} の記録）`}</span>` : '';
  }
  return troops !== null && x.fate !== 'destroyed' ? html` <span class="muted">${L`（兵 ${fmtNum(troops)}）`}</span>` : '';
}
/** One expedition card (TEST-ONLY wide local play, fix-wide-breaks BREAK-1): `m.expedition` of flocalplay-expedition.mjs expeditionRows. */
export function renderExpedition(m, FS = null) {
  const x = m.expedition, d = x.dest, nowBell = FS?.nowBell ?? m.facts?.nowBell ?? 0;
  const troops = Number.isInteger(x.troopsAfter) ? Math.floor(x.troopsAfter / 1000) : null;
  // (verify-pr176: the sending village's index comes with the row — flocalplay-expedition.mjs holdingIndexOf; the
  //  page's holding objects carry no address, so matching `h.address` alone never found it live)
  const next = expeditionNextText(x), home = Number.isInteger(x.holdingIndex) && x.holdingIndex >= 0 && (FS?.holdings ?? [])[x.holdingIndex] ? x.holdingIndex
    : x.holding ? (FS?.holdings ?? []).findIndex(h => h?.address === x.holding) : -1;
  return html`<li class="vcard march-card" data-march-host="${x.host.slice(-16)}" data-expedition="${x.stage}">
    <div class="march-top">${icon('banner')}<strong class="march-to">${L`広い土地の州 ${d.p},${d.q} へ`}</strong>${chip(html`${icon('bell')}${L`ターン ${fmtNum(x.arriveBell)} に到着`}`, x.stage === 'settled' ? 'ok' : 'info')}</div>
    <ol class="track track-phases" aria-label="${L`進軍の流れ`}">${expeditionPhases(x.stage, x.arriveBell, nowBell).map(s => html`<li class="${s.state}"><span class="track-dot" aria-hidden="true"></span><span class="track-name">${PHASE_TEXT[s.id]()}</span></li>`)}</ol>
    <p class="march-now"><strong>${EXPEDITION_STAGE_TEXT[x.stage]?.() ?? ''}</strong></p>
    ${x.fate ? html`<p class="march-out" data-fate="${x.fate}">${x.hold?.outcome === 'taken' ? L`砦を奪いました：軍勢は砦の守備兵になりました` : EXPEDITION_FATE_TEXT[x.fate]?.() ?? x.fate}${expeditionTroopsNote(x, troops)}</p>` : ''}
    ${x.hold ? html`<p class="march-hold" role="status" data-hold="${x.hold.outcome ?? 'counting'}">${expeditionHoldText(x.hold)}</p>` : ''}
    ${next ? html`<p class="march-next" role="status" data-next="${x.hold?.outcome === 'taken' ? 'garrison' : x.fate === 'destroyed' ? 'wiped' : 'gone'}">${next}</p>` : ''}
    ${FS && (FS.mode ?? 'play') === 'play' ? html`<div class="actions">${next && home >= 0 ? html`<button type="button" class="btn primary small" data-act="next-army" data-holding="${home}">${icon('helmet')}${L`村で次の軍勢を作る`}</button>` : ''}<button type="button" class="btn small" data-act="goto" data-p="${d.p}" data-q="${d.q}">${L`地図で見る`}</button></div>` : ''}
  </li>`;
}

export function render(FS) {
  const list = FS.marches ?? [];
  // (2026-11-17, ⑦: an empty list is "none" only once the marches were read for this viewer, village and world —
  //  controller readMarches sets FS.marchesRead beside the list. Before that, for a viewer who may have marches, it is
  //  "not read yet": said as that, and read by the page's ordinary reading)
  const unread = !list.length && (FS.mode ?? 'play') === 'play' && !!FS.wallet && !FS.marchesRead && (!!FS.citizen || FS.meStatus !== 'ready');
  if (!list.length) return html`<section class="vcard" aria-labelledby="tracker-title"><h3 id="tracker-title" class="visually-hidden">${L`進軍`}</h3><p class="muted"${unread ? html` role="status" data-read="unread"` : ''}>${unread ? L`進軍の記録をまだ読めていません。進軍がないという意味ではありません。次の読み込みで確かめます。` : L`進軍中の軍勢はいません`}</p>
    <div class="actions"><button type="button" class="btn" data-act="tab" data-tab="hosts">${L`軍勢を開く`}</button></div></section>`;
  return html`<section class="bare" aria-labelledby="tracker-title"><h3 id="tracker-title" class="visually-hidden">${L`進軍`}</h3><ul class="marches">${list.map(m => (m.expedition ? renderExpedition(m, FS) : renderMarch(m, FS)))}</ul></section>`;
}

/** Whether the viewer's march list changed state (for the bell chip's dot and the polite announcement). */
export const stateKey = list => (list ?? []).map(m => `${m.entry?.host ?? m.transit?.hostId}:${m.entry?.state}:${m.transit?.state}:${m.facts?.pipeline}`).join('|');
