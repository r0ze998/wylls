// Living map (workstream 07): the frame stopwatch that runs IN the game page (served by serve.mjs as /__lm/frames.mjs).
//
//   const { measure } = await import('/__lm/frames.mjs');
//   JSON.stringify(await measure())                      // the walk below, on whatever page and size is open
//
// It moves the camera the way a person does — pointer events for a drag, wheel events for a zoom, on the map's own
// canvas — and records, for each stretch, the time between animation frames (what the eye gets) and the map's own
// probe (map/probe.mjs: how long each draw's script took, and which kind of draw it was: full | pan | live | far).
// It changes nothing in the page but the camera. Numbers mean something only while the page is on screen (a hidden
// tab is throttled): `hidden` is in the result, with the GPU's name, the pixel ratio and the canvas sizes.
const raf = () => new Promise(res => requestAnimationFrame(res));
const round = x => Math.round(x * 10) / 10;

/** Percentiles of a list of frame gaps (ms): `{n, p50, p95, p99, max, over17, over34}`. */
export function gaps(list) {
  const a = list.slice().sort((x, y) => x - y), q = p => a[Math.min(a.length - 1, Math.floor(a.length * p))];
  return { n: a.length, p50: round(q(0.5)), p95: round(q(0.95)), p99: round(q(0.99)), max: round(a[a.length - 1]), over17: list.filter(x => x > 17.5).length, over34: list.filter(x => x > 34).length };
}

/**
 * The walk: rest, a drag and a zoom step at each level of detail the page reaches from where it is, ending zoomed out.
 * `at`: where on the map's box the pointer works (fractions); `frames`: the length of a rest and of a drag.
 */
export async function measure({ at = [0.45, 0.5], frames = 180 } = {}) {
  const { PROBE } = await import('/frontier/map/probe.mjs');
  const map = globalThis.__wyllsMap;
  if (!map?.canvas) throw new Error('no map on this page');
  const c = map.canvas, r = c.getBoundingClientRect();
  const cx = r.left + r.width * at[0], cy = r.top + r.height * at[1];
  const pointer = (type, x, y) => c.dispatchEvent(new PointerEvent(type, { pointerId: 1, pointerType: 'mouse', isPrimary: true, clientX: x, clientY: y, buttons: type === 'pointerup' ? 0 : 1, button: 0, bubbles: true }));
  const wheel = dy => c.dispatchEvent(new WheelEvent('wheel', { clientX: cx, clientY: cy, deltaY: dy, bubbles: true, cancelable: true }));
  const stretch = async (name, n, step) => {
    PROBE.reset();
    const d = []; let last = await raf();
    for (let i = 0; i < n; i++) { step(i); const t = await raf(); d.push(t - last); last = t; }
    const draws = Object.fromEntries(Object.entries(PROBE.stats()).map(([k, v]) => [k, { n: v.n, avg: v.avg, p95: v.p95, max: v.max }]));
    return { name, zoom: Math.round(map.cam.view.zoom * 1000) / 1000, lod: c.dataset.lod, frames: gaps(d), draws };
  };
  const drag = async name => {
    pointer('pointerdown', cx, cy);
    const o = await stretch(name, frames, i => pointer('pointermove', cx + Math.sin(i / 15) * 200, cy + Math.cos(i / 21) * 120));
    pointer('pointerup', cx + Math.sin(frames / 15) * 200, cy + Math.cos(frames / 21) * 120);
    await stretch('settle', 60, () => {});
    return o;
  };
  const zoomTo = (name, n, dy, until) => stretch(name, n, i => { if (i % 3 === 0 && until(map.cam.view.zoom)) wheel(dy); });
  const out = [];
  // out to the world view first, so every run starts from the same place
  await zoomTo('to-world', 200, 40, z => z > 0.03);
  await stretch('settle', 90, () => {});
  out.push(await stretch('rest world', frames, () => {}));
  out.push(await drag('drag world'));
  out.push(await zoomTo('zoom world→province', 120, -40, z => z < 0.33));
  out.push(await stretch('rest province', frames, () => {}));
  out.push(await drag('drag province'));
  out.push(await zoomTo('zoom province→tile', 180, -40, z => z < 1.1));
  out.push(await stretch('rest tile', frames, () => {}));
  out.push(await drag('drag tile'));
  out.push(await zoomTo('zoom tile→world', 240, 40, z => z > 0.03));
  let gpu = null;
  try { const g = document.createElement('canvas').getContext('webgl2'); const x = g?.getExtension('WEBGL_debug_renderer_info'); gpu = x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : null; } catch { gpu = null; }
  const ground = map.ground;
  return {
    at: new Date().toISOString(), page: location.pathname, hidden: document.hidden, gpu, dpr: devicePixelRatio, viewport: [innerWidth, innerHeight],
    canvas: [c.width, c.height], ground: ground ? [ground.width, ground.height] : null, groundMpx: ground ? Math.round(ground.width * ground.height / 1e4) / 100 : null,
    out,
  };
}
