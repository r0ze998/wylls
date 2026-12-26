// BRINGS THE RECOVERY FILE (復元ファイル) (launch-lane3, 2026-12-26): what the player sees of it, its form, the browser's store of keys, and
// their English, in one part that comes after the first load, for a real world's player without a wallet (controller.mjs wantRecovery).
// Only controller.mjs imports this file; every screen finds what came in `FS.recovery` (frecovery-ui.mjs `arrive`), and says nothing of a file without it.
import { html } from '../util.mjs';
import { failureText, factionName } from './fi18n.mjs';
import { registeredKey } from './fdelegation.mjs';
import { keepNotes } from './fkeepvillage.mjs';
import { icon } from './hud/icons.mjs';
import { latePart } from './flate.mjs';
import { holdingName } from './people/ui.mjs';
import { cardHead } from './screens/parts.mjs';

/** The places on the page, by name; empty until it is here. */
export const recovery = {};
let page = null;
function arrived(ui, form, keys) {
  ui.arrive(recovery, { ...page, html, icon, cardHead, holdingName, factionName, registeredKey, here: () => keepNotes, words: code => failureText({ code, guest: true }), reload: () => location.reload() }, form, keys);
  keepNotes.file = recovery.offered;   // (what the start screen says of keeping a village names the file then: fkeepvillage-text.mjs)
}
const part = latePart('the recovery file', arrived,
  () => Promise.all([import('./frecovery-ui.mjs'), import('../lang/en-frontier-recovery.mjs'), import('./frecovery.mjs'), import('./frecovery-key.mjs')]),
  () => Promise.all([import('./frecovery-ui.mjs?retry=1'), import('../lang/en-frontier-recovery.mjs?retry=1'), import('./frecovery.mjs?retry=1'), import('./frecovery-key.mjs?retry=1')]),
  () => Promise.all([import('./frecovery-ui.mjs?retry=2'), import('../lang/en-frontier-recovery.mjs?retry=2'), import('./frecovery.mjs?retry=2'), import('./frecovery-key.mjs?retry=2')]));
/** Bring it, once: `use` is what it may do with the page, `then` draws again. Never in the walletless demo, whose village is no key's. */
export function loadRecovery(use, then) { if (globalThis.__wyllsDemo || page) return; page = use; part(then); }
