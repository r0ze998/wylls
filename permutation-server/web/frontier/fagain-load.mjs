// BRINGS THE SENTENCES OF A REFUSAL THAT NAMES WHEN TO ASK AGAIN (launch-lane3, 2026-12-26): fagain-text.mjs with its English, once
// a real world's page has started. Apart from fagain.mjs, which every part of the page reads, and the demo's world as well.
import { FAR_S, againAt, againTexts } from './fagain.mjs';
import { latePart } from './flate.mjs';

const texts = latePart('what a refusal says of the time', m => { m.use(FAR_S, againAt, againTexts); Object.assign(againTexts, m); },
  () => Promise.all([import('./fagain-text.mjs'), import('../lang/en-frontier-again.mjs')]),
  () => Promise.all([import('./fagain-text.mjs?retry=1'), import('../lang/en-frontier-again.mjs?retry=1')]),
  () => Promise.all([import('./fagain-text.mjs?retry=2'), import('../lang/en-frontier-again.mjs?retry=2')]));
/** At the start of a real world's page, and again at a refusal if that failed. Never in the walletless demo, which meets no operator. `then`: draw again. */
export const loadAgainTexts = (then = null) => (globalThis.__wyllsDemo || againTexts.refusedNow ? null : texts(then));
