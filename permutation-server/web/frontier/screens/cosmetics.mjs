// The looks fold on the viewer's own village screen (item 25 slice 4; docs/frontier/COSMETICS-OWNER-ONLY.md).
// It stands on the viewer's OWN village card only, lists the free looks of fcosmetics.mjs and says, in words, that
// nobody else sees them. No price, no shop, no order: a press stores the choice in this browser and repaints the map.
import { html } from '../../util.mjs';
import { L } from '../../lang.mjs';
import { COSMETICS, COSMETIC_SLOTS, cosmeticsPicker } from '../fcosmetics.mjs';
import { icon } from '../hud/icons.mjs';
import { fold } from './parts.mjs';

export const slotName = slot => ({ village: L`村の飾り`, host: L`軍勢の飾り`, banner: L`名札の飾り` }[slot] ?? '');
export const lookName = look => ({ lanterns: L`ちょうちん`, garland: L`旗飾り`, plume: L`羽飾り`, pennon: L`小旗`, gilt: L`金縁`, laurel: L`月桂` }[look] ?? L`なし`);
export const onlyYouText = () => L`ここで選んだ飾りは、この端末のあなたの画面にだけ描かれます。ほかのプレイヤーの画面には出ません。無料です。`;

/** The looks the viewer wears, in a few words (the fold's summary). */
export const wornText = c => { const worn = COSMETIC_SLOTS.map(s => c?.[s]).filter(Boolean); return worn.length ? worn.map(lookName).join(' · ') : L`なし`; };

/**
 * The fold's markup (among the village screen's 「そのほか」 folds), or '' on a page with nobody to choose for (no viewer, a spectator's page, the whole-map view).
 * `choice` is the viewer's own stored choice (fcosmetics.mjs `cosmeticsPicker`); it is never another player's.
 */
export function render(choice = cosmeticsPicker()) {
  if (!choice) return '';
  const row = slot => html`<div class="choice-row" role="group" aria-label="${slotName(slot)}"><span class="choice-k">${slotName(slot)}</span><span class="seg">${[null, ...COSMETICS[slot]].map(v => html`<button type="button" class="seg-btn" data-act="cosmetic" data-slot="${slot}" data-look="${v ?? ''}" aria-pressed="${(choice[slot] ?? null) === v ? 'true' : 'false'}">${lookName(v)}</button>`)}</span></div>`;
  return fold('v-looks', html`${icon('flag')}${L`飾り（あなたにだけ見えます）`}<span class="fold-val">${wornText(choice)}</span>`, html`<div class="cos-card" data-cosmetics="own"><p class="muted">${onlyYouText()}</p>${COSMETIC_SLOTS.map(row)}</div>`);
}
