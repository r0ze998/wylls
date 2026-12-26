// People in the page's panels (design session, "people" request): a person
// chip (the face and the name), a nation's card, and the
// spectator's highlights ("Kaito of Ember sets out"). Markup only; names
// carry data-name (proper names, not translated text).
import { html, raw } from '../../util.mjs';
import { L, fmtNum, lang } from '../../lang.mjs';
import { factionName, DOCTRINE_NAMES, TIERS } from '../fi18n.mjs';
import { hostParts } from '../faddr.mjs';
import { homeNation } from '../fgeo.mjs';
import { decode as fromBase58 } from '../../sdk/base58.mjs';
import { identityOf, displayName, tagOf, placeName, withProfile } from './identity.mjs';
import { playerFace } from './faces.mjs';
import { leaderSvg, DOCTRINE_PITCH } from './leaders.mjs';
import { ownerFaction } from './scene.mjs';

/**
 * A player's face and name: `<span class="person">`. The face is the player's nation's character (people/faces.mjs:
 * the six are the players), the name the player's own; `own` marks the viewer's own face (the gold ring).
 */
export function personChip(identity, faction, { size = 30, full = false, note = '', own = false } = {}) {
  if (!identity) return '';
  const name = displayName(identity, { full });
  return html`<span class="person${own ? ' person-own' : ''}">${raw(playerFace(faction, { size, own }))}<span class="person-name" data-name>${name}</span>${note ? html` <span class="person-note">${note}</span>` : ''}</span>`;
}

/** Whether `identity` is the viewer's own (the same citizen tag). */
export function isOwnIdentity(FS, identity) {
  if (!identity) return false;
  try { const tag = ownTag(FS); return tag !== null && identityOf(tag).tag === identity.tag; } catch { return false; }
}

/** A holding's name: its place and tier, 「サフォードの町」 / "Saford's Town" (UI plan E5). */
export function holdingName(h, tier = h?.tier) {
  if (!h) return '';
  const n = placeName(h.p, h.q, h.site)[lang() === 'en' ? 'en' : 'ja'];
  // (the empty third value gives a village's name a template of its own: English reads "Town of Ramar", while
  // 「アステルの槍兵」, the same Japanese shape, stays "Aster's Spearmen")
  return L`${n}の${TIERS[tier] ?? TIERS[0]}${''}`;
}

/** The viewer's own citizen tag: a holding's owner, else the Citizen address of the wallet. */
export function ownTag(FS) {
  const h = FS.holdings?.find(x => x?.ownerCitizen);
  if (h) return tagOf(h.ownerCitizen);
  try {
    const a = FS.wallet && FS.pin?.addresses?.of('Citizen', { wallet: FS.wallet.address });
    return a ? tagOf(fromBase58(a)) : null;
  } catch { return null; }
}

/** The viewer's identity: derived from the tag, with their own verified profile's name (F4). */
export function ownIdentity(FS) {
  const tag = ownTag(FS);
  return tag === null ? null : withProfile(identityOf(tag), FS.ownProfile ?? null);
}

/** The "your name" section (More): the name others see, a form to sign a new one, the way back. */
export function renderNameForm(FS) {
  const id = ownIdentity(FS);
  if (!id || !FS.wallet) return '';
  const derived = identityOf(tagOf(BigInt(`0x${id.tag}`)));
  // (ui-trim-1217, owner r0ze 2026-12-17: the walletless demo's name field says no wallet / signing words, and adds no
  //  sentence of its own — the page's own demo key signs the name there)
  // (launch-lane3: nor does a player without a wallet read of one — the browser's own key signs there —, only where the name is kept)
  const demo = !!FS.sample?.demo, plain = demo || !!FS.guest;
  return html`<section aria-labelledby="name-title"><h3 id="name-title">${L`あなたの名前`}</h3>
    <p>${personChip(id, FS.citizen?.faction ?? 0, { size: 44, full: true, own: true })}</p>
    <form class="inline" data-form="profile-name"><label>${L`新しい名前（24文字まで）`}<input name="name" maxlength="24" autocomplete="nickname" value="${id.profile ? id.given.ja : ''}"></label>
      <button type="submit" class="btn primary" ${raw(FS.nameBusy ? 'disabled' : '')}>${plain ? (FS.nameBusy ? L`名前を保存しています…` : L`この名前にする`) : FS.nameBusy ? L`署名を待っています…` : L`ウォレットで署名して使う`}</button></form>
    ${id.profile ? html`<p><button type="button" class="btn small" data-act="profile-clear">${L`元の名前（${displayName(derived, { full: true })}）に戻す`}</button></p>` : ''}
    ${demo ? '' : plain ? html`<p class="muted">${L`名前は、このブラウザにだけ残ります。ほかの人の画面には、まだ出ません。`}</p>` : html`<p class="muted">${L`名前はウォレットの署名つきで、この端末に保存されます。ほかの人の画面に出るのは、名前の置き場所が決まる次の段階からです。`}</p>`}</section>`;
}

/** The identity of a host's owner (its holding's holder in the roster), or null. */
export function hostOwner(roster, hostId) {
  const h = hostParts(hostId);
  const o = h && roster?.ownerOf(h.p, h.q, h.site);
  return o ? identityOf(o.tag) : null;
}

/**
 * A nation's card: its character, its name, its doctrine and the doctrine's one-line pitch (no name and no title
 * of a person: DECISIONS ZP3). (No screen of the redesign calls it since the nation banners; the other line of
 * work's join screen does, so the export stays.)
 */
export function leaderCard(f, { size = 96 } = {}) {
  return html`<span class="leader-card">${raw(leaderSvg(f, { size }))}<span class="leader-text">
    <strong>${factionName(f)}</strong>
    <span class="leader-doctrine">${L`教義：${DOCTRINE_NAMES[f]}`}</span>
    <span class="muted">${DOCTRINE_PITCH[f]()}</span></span></span>`;
}

/**
 * The spectator's highlights from the chronicle, newest first:
 * `[{bell, kind, faction, identity, text}]` — departures (with the arrival
 * turn only: the destination is sealed), new villages, explores, clashes.
 * A place is said by its village's name, a province in words (`where`).
 * `place`: the season's first-home placement (home.mjs seasonPlace), which
 * says whose a first home's province is; without one the wedge rule.
 */
export function highlights(chronicle, overviews, roster, { limit = 8, faction = null, bell = null, where = (p, q) => L`州 ${p},${q}`, place = undefined } = {}) {
  const out = [];
  const list = chronicle ?? [];
  // the spectator's filters (UI plan G3): one faction (a clash counts for the factions holding land in its province), one bell
  const keep = x => (bell === null || x.bell === bell) && (faction === null || (x.factions ?? [x.faction]).includes(faction));
  const push = x => { if (keep(x)) out.push(x); };
  for (let i = list.length - 1; i >= 0 && out.length < limit; i--) {
    const r = list[i].record ?? list[i];
    const bell = Number(r.bell);
    if (r.name === 'DEPART' || r.name === 'EXPLORE') {
      const h = hostParts(r.host_id);
      const faction = h ? ownerFaction(overviews, h.p, h.q, h.site) : null;
      const id = hostOwner(roster, r.host_id);
      if (faction === null) continue;
      const who = id ? displayName(id) : L`名もない領主`;
      push({ bell, kind: r.name === 'DEPART' ? 'depart' : 'explore', faction, identity: id, p: h.p, q: h.q,
        text: r.name === 'DEPART' ? L`${factionName(faction)}の${who}が出陣（ターン ${fmtNum(Number(r.arrive_bell))} に到着）` : L`${factionName(faction)}の${who}が${where(Number(r.p), Number(r.q))}を探索` });
    } else if (r.name === 'HOME_PLACED' || (r.name === 'SETTLE' && (Number(r.outcome) === 0 || Number(r.outcome) === 1))) {
      const p = Number(r.p), q = Number(r.q), site = Number(r.site);
      // PlaceHome requires the citizen's home region (fgeo homeNation under the season's placement: the wedge, or
      // the dispersed provinces). Its event remains about that founder even when the current owner or overview has
      // changed. (A placement whose seed the page does not have names no nation: the line is left out, never guessed.)
      const faction = r.name === 'HOME_PLACED' ? homeNation(p, q, place) : ownerFaction(overviews, p, q, site);
      const id = identityOf(tagOf(BigInt(String(r.citizen_tag))));
      if (faction === null) continue;
      push({ bell, kind: 'settle', faction, identity: id, p, q, text: L`${factionName(faction)}の${displayName(id)}が${placeName(p, q, site)[lang() === 'en' ? 'en' : 'ja']}に村を置いた` });
    } else if (r.name === 'CLASH') {
      const p = Number(r.p), q = Number(r.q);
      push({ bell, kind: 'clash', faction: null, factions: provinceFactions(overviews, p, q), identity: null, p, q, clash: true, text: L`${where(p, q)}で衝突（ターン ${fmtNum(bell)}）` });
    }
  }
  return out;
}

/** The factions holding land in a province (the overviews). */
export function provinceFactions(overviews, p, q) {
  for (const o of overviews?.values?.() ?? []) {
    const r = o.provinces?.find(x => x.p === p && x.q === q);
    if (r) return [...new Set(r.owners.filter((f, j) => r.sites[j] === 1 && f < 6))];
  }
  return [];
}

/** The highlights list markup; with `go`, each item is a button to its place (a clash replays there). */
export function renderHighlights(items, { go = false } = {}) {
  if (!items.length) return html`<p class="muted">${L`まだ見どころはありません`}</p>`;
  // (who did it: that player's nation's character; a clash of several nations has a dot)
  const face = x => (x.identity && playerFace(x.faction) ? raw(playerFace(x.faction, { size: 30 })) : html`<span class="hl-dot" aria-hidden="true"></span>`);
  return html`<ol class="highlights">${items.map(x => html`<li class="hl-${x.kind}">${go && Number.isInteger(x.p)
    ? html`<button type="button" class="hl-go" data-act="${x.clash ? 'battle-play' : 'goto'}" data-p="${x.p}" data-q="${x.q}" data-bell="${x.bell}">${face(x)}<span>${x.text}</span></button>`
    : html`${face(x)}<span>${x.text}</span>`}</li>`)}</ol>`;
}
