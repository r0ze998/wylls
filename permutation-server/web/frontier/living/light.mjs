// The living map's light (workstream 07, living/): the light on the table tells the time left in the turn.
//
//   dusk   through the last part of a turn the light over the board warms toward amber (`duskAt`): nothing until
//          `DUSK.from` of the turn has run, full at its end. A tint laid soft over the board, never a darkening:
//          the land stays as readable as it was.
//   dawn   when the turn turns, a band of pale morning light crosses the board once, left to right (`DAWN.ms`).
//
// The light is a clock and nothing else: it says nothing of weather, season or sight, and it changes no rule. It is
// driven by the chain's time through two custom properties on two elements laid in the map's own clip (living.css),
// never by a CSS animation: a page that does not paint does not animate, and with motion reduced the dawn's band is
// left out (the tint, which does not move, stays). A PROPOSAL of the living map (plan §5): `?light=0` leaves it out.
const clamp01 = x => Math.max(0, Math.min(1, x));
const smooth = k => k * k * (3 - 2 * k);

/** The dusk begins when this share of the turn has run, and is this strong at its end (the element's opacity). */
export const DUSK = Object.freeze({ from: 0.6, max: 0.55 });
/** The dawn's band crosses the board in this long (ms). */
export const DAWN = Object.freeze({ ms: 1100 });

/** How far the dusk has come (0..1) when `turnShare` (0..1) of the turn has run. */
export const duskAt = turnShare => smooth(clamp01((clamp01(turnShare) - DUSK.from) / (1 - DUSK.from)));

/**
 * Put the light's two elements in `host` (the map's clip) and link its style sheet. Returns `{set(turnShare),
 * dawn(), remove()}`, or null where there is no document. `still()` says whether motion is reduced now.
 */
export function mountLight(doc, host, { still = () => false, raf = globalThis.requestAnimationFrame?.bind(globalThis), now = () => globalThis.performance?.now?.() ?? Date.now() } = {}) {
  if (!doc?.createElement || !host?.append) return null;
  // (`linked`: the link this mount made — taken away with it: a page the living map is taken off is what it was)
  let linked = null;
  if (!doc.getElementById('living-css') && doc.head) {
    const link = doc.createElement('link');
    link.id = 'living-css'; link.rel = 'stylesheet'; link.href = new URL('./living.css', import.meta.url).href;
    doc.head.append(link);
    linked = link;
  }
  const dusk = doc.createElement('div'), dawn = doc.createElement('div');
  dusk.className = 'living-dusk'; dawn.className = 'living-dawn';
  dusk.setAttribute('aria-hidden', 'true'); dawn.setAttribute('aria-hidden', 'true');
  host.append(dusk, dawn);
  let shown = -1, t0 = null;
  const step = () => {
    if (t0 === null) return;
    const k = (now() - t0) / DAWN.ms;
    if (k >= 1) { t0 = null; dawn.style.setProperty('--living-dawn', '0'); dawn.style.setProperty('--living-dawn-a', '0'); return; }
    // the band travels from before the left edge to past the right one; it is strongest in the middle of its way
    dawn.style.setProperty('--living-dawn', k.toFixed(4));
    dawn.style.setProperty('--living-dawn-a', Math.sin(k * Math.PI).toFixed(4));
    raf?.(step);
  };
  return {
    /** The turn has run this far: the dusk follows (written only when it has moved a hundredth). */
    set(turnShare) {
      const v = Math.round(duskAt(turnShare) * DUSK.max * 100) / 100;
      if (v !== shown) { shown = v; dusk.style.setProperty('--living-dusk', String(v)); }
    },
    /** The turn has turned: the morning's band crosses once (not with motion reduced). */
    dawn() {
      if (still() || !raf) return false;
      t0 = now();
      raf(step);
      return true;
    },
    remove() { t0 = null; dusk.remove?.(); dawn.remove?.(); linked?.remove?.(); linked = null; },
  };
}
