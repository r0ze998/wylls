// The Skip of the short battle playback (wyl16-playback, r0ze WYL-16: 「スキップできる」). While the sequence plays
// (move → attack → hit → kill, people/battle.mjs PLAYBACK) the person can have its result at once by
//
//   * the Skip button: a real <button> of the page (not in the aria-hidden #fx-hud), in the bottom-right corner of the
//     stage the HUD leaves free (fx.free().place: never over the top strip, the dial, the dock, a sheet or the goal card —
//     the strict rule of #541/#542 for anything drawn over the map),
//   * Escape (the first press skips; the next one goes to whatever else listens for it), or
//   * a press on the map itself.
//
// The control lives as an effect on the effects clock for `dur` seconds (until the result stands) and is gone with it,
// or with the scene when that is cancelled. It never takes the focus.
import { L } from '../../lang.mjs';

/**
 * Where the Skip button stands: the bottom-right corner of the free stage (client px), kept off the HUD by `place`. Not
 * the middle of its foot: the scene's own block (title, numbers, figures, strength bars) is centred in that stage
 * (fx/battle.mjs battleFrame), and its outcome plates stood under a centred button (seen in the demo, 2026-12-07).
 */
export function skipSpot(free, { w = 96, h = 36, pad = 14, stage = true } = {}) {
  const st = (stage ? free?.stage : null) ?? free?.centre ?? free?.bounds;
  if (!st || !(st.width > w * 2) || !(st.height > h * 2)) return null;
  const cx = st.right - pad - w / 2, cy = st.bottom - pad - h / 2;
  const at = typeof free.place === 'function' ? free.place(cx, cy, w, h, 4) : { x: cx, y: cy };
  return { x: at.x, y: at.y };
}

/** The Skip control for one playback: `{dur, skip(), stage}` → the effect's handle (null without a page). */
export function skipControl(fx, { dur, skip, stage = true } = {}) {
  const doc = fx?.doc;
  if (!doc?.createElement || !(dur > 0) || typeof skip !== 'function') return null;
  const el = doc.createElement('button');
  el.type = 'button';
  el.className = 'btn small fx-skip';
  el.dataset.act = 'battle-skip';
  el.textContent = L`スキップ`;
  el.title = L`戦いの再生をとばして結果を見る`;
  el.hidden = true;
  let done = false;
  const fire = () => { if (done) return false; done = true; skip(); return true; };
  const onClick = e => { e.preventDefault(); e.stopPropagation(); fire(); };
  const onKey = e => { if (e.key === 'Escape' && !done && fire()) { e.stopPropagation(); e.preventDefault(); } };
  const mapEl = () => fx.map?.canvas ?? doc.getElementById('frontier-map');
  const onPress = e => { const m = mapEl(), st = doc.getElementById('map-stage'); if ((m && (e.target === m || m.contains?.(e.target))) || (st && st.contains?.(e.target))) fire(); };
  let wired = false;
  const wire = on => {
    if (on === wired) return;
    wired = on;
    const f = on ? 'addEventListener' : 'removeEventListener';
    el[f]('click', onClick);
    doc[f]('keydown', onKey, true);
    doc[f]('pointerdown', onPress, true);
  };
  doc.body?.append(el);
  const off = () => { wire(false); el.hidden = true; el.remove(); };
  const h = fx.add({ name: 'battle-skip', layer: 'top', dur, info: false, seed: 'battle-skip',
    dom: { el, on() { el.hidden = false; wire(true); }, off, update(node, s) {
      const at = skipSpot(s.free, { stage });
      if (!at) { node.style.visibility = 'hidden'; return; }
      node.style.visibility = '';
      node.style.setProperty('--fx-x', `${Math.round(at.x)}px`); node.style.setProperty('--fx-y', `${Math.round(at.y)}px`);
    } } });
  if (!h) { off(); return null; }
  return { id: h.id, cancel() { h.cancel(); off(); } };
}
