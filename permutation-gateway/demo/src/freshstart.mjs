// The walletless demo, before the page starts (imported ahead of app.mjs): a fresh world — Play again, Start over, no
// save or an old one — forgets which first village the page had already welcomed (fix-loop33, loop-play32 BREAK-9). The
// same nation gets the same site in the same world seed, so the page's note `wylls-home:…` ("this grant was seen") of
// the game before hid the welcome of the new one. A resumed save keeps the note. Nothing else is cleared here.
export function forgetHomeNotes(storage, restore) {
  if (!storage || restore === 'resume') return 0;
  let n = 0;
  try { for (const k of Object.keys(storage)) if (k.startsWith('wylls-home:')) { storage.removeItem(k); n++; } } catch { /* storage refused */ }
  return n;
}
if (globalThis.__wyllsDemo?.save) { let ls = null; try { ls = globalThis.localStorage; } catch { /* refused */ } forgetHomeNotes(ls, globalThis.__wyllsDemo.save().restore); }
