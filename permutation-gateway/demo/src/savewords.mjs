// What the page says when the War in this tab is not kept any more (lane 6 of the launch work, 2026-12-29). A save that could no longer
// follow the world was dropped without a word — only the "demo" tag's tooltip changed —, and the player learnt it at the next load.
import { lang } from '../../../permutation-server/web/lang.mjs';

const TEXT = {
  en: { tab: 'Opened the game from your other tab.', lost: 'This game can\'t be saved in this browser. If you close or reload the page, it starts over.', other: 'This tab\'s game is no longer saved. A new game was started in another tab.' },
  ja: { tab: '別のタブのゲームを開きました。', lost: 'このブラウザに保存できません。ページを閉じるか読み直すと、最初からになります。', other: 'このタブのゲームは、もう保存されません。別のタブで新しいゲームが始まりました。' },
};
const words = k => () => TEXT[lang() === 'en' ? 'en' : 'ja'][k];
/** The page loaded itself again, into the War of another tab (`save.tab`: boot.mjs): said once, or the press that did it seems to have thrown the page over. */
export const otherTabWords = words('tab');
/**
 * `save`: `__wyllsDemo.save()` ({on, why, inputs}: save.mjs `state`) → the sentence as a thunk (hud/words.mjs `said` makes it in every
 * language), or null: it is kept, or nothing was ordered yet and there is nothing to lose, or the page has words of its own for it (a room;
 * a browser that cannot sign). Pure.
 */
export function lostSaveWords(save) {
  const k = !save || save.on || !(save.inputs > 0) ? null : save.why === 'other' ? 'other' : ['full', 'unavailable', 'gone'].includes(save.why) ? 'lost' : null;
  return k && words(k);
}
