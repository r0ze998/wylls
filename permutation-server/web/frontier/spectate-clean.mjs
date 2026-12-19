// Spectator recording hooks. Loaded by spectate.html. ?clean=1 hides the HUD (spectate-clean.css).
// `globalThis.__wyllsCamera` is the external camera: a fixed view of one keep and the ring around it.
// The page's map is already `globalThis.__wyllsMap` (app.mjs). This file does not decide or send.
const CLEAN_ZOOM = 1;

if (new URLSearchParams(globalThis.location?.search ?? '').get('clean') === '1') {
  document.documentElement.dataset.clean = '1';
}

const mapOf = () => globalThis.__wyllsMap ?? null;

globalThis.__wyllsCamera = {
  /** Point at a keep and hold that zoom. `{p, q, tile?, zoom?}`. Returns whether the map took the call. */
  flyToKeep({ p, q, tile, zoom = CLEAN_ZOOM } = {}) {
    const map = mapOf();
    if (!map || !Number.isInteger(p) || !Number.isInteger(q) || typeof map.flyTo !== 'function') return false;
    map.flyTo({ p, q, ...(Number.isInteger(tile) ? { tile } : {}), zoom }, 0, { auto: true, exact: true });
    return true;
  },
  /** Turn the spectator's follow-battles switch off (`ps-fwatch:v1`), so the camera stays where it was put. */
  lock(on = true) {
    try { localStorage.setItem('ps-fwatch:v1', on ? '0' : '1'); } catch { /* private mode */ }
    return !!on;
  },
};
