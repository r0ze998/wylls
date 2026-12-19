import { html } from '../../util.mjs';
import { L, fmtNum } from '../../lang.mjs';
import { factionName } from '../fi18n.mjs';
import { territoryTotals, territoryEnabled, landClaimOn } from '../territory.mjs';
import { cardHead } from './parts.mjs';
import { icon } from '../hud/icons.mjs';

export function render(FS) {
  if (!territoryEnabled(FS)) return '';
  const totals = territoryTotals(FS), faction = FS.citizen?.faction;
  return html`<section class="vcard territory-panel" aria-labelledby="territory-title">
    ${cardHead({ id: 'territory-title', ic: 'banner', title: L`領土を広げる` })}
    <p class="territory-count">${Number.isInteger(faction) ? L`${factionName(faction)}の領地：${fmtNum(totals[faction])}マス` : L`国を選び、最初の村から始めましょう。`}</p>
    ${landClaimOn(FS) ? '' : html`<p class="muted">${L`最初の村は保護されています。斥候と開拓者は領地を獲得しません。`}</p>`}
    <div class="actions"><button class="btn" type="button" data-act="tab" data-tab="holding">${icon('hammer')}${L`建設に配分する`}</button><button class="btn primary" type="button" data-act="tab" data-tab="hosts">${icon('sword')}${L`兵力に配分する`}</button></div>
  </section>`;
}
