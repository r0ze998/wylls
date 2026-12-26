// A scene's clock bent in time (wyl16-playback, r0ze WYL-16 「戦闘結果を短い move → attack → hit → kill で見せる」).
//
// A warp is a list of knots `[[real s, scene s], …]`, real seconds strictly rising, scene seconds never falling: the
// time is piecewise linear between them, a flat stretch is a still (the scene holds that frame), and after the last
// knot the scene runs on at its own pace. Pure, no imports: people/battle.mjs `battleTime` and fx/battle.mjs read it.

/** The scene's own time `real` seconds after a warped play began. */
export function warpScene(knots, real) {
  const k = knots;
  if (!k?.length) return real;
  if (!(real > k[0][0])) return k[0][1];
  for (let i = 1; i < k.length; i++) {
    const [r1, s1] = k[i];
    if (real <= r1) { const [r0, s0] = k[i - 1]; return s0 + (s1 - s0) * ((real - r0) / (r1 - r0)); }
  }
  const [rl, sl] = k[k.length - 1];
  return sl + (real - rl);
}

/** The first real second at which a warped play shows scene time `scene` (0 for a time before its first knot). */
export function warpReal(knots, scene) {
  const k = knots;
  if (!k?.length) return Math.max(0, scene);
  if (!(scene > k[0][1])) return k[0][0];
  for (let i = 1; i < k.length; i++) {
    const [r1, s1] = k[i];
    if (scene <= s1) { const [r0, s0] = k[i - 1]; return s1 === s0 ? r0 : r0 + (r1 - r0) * ((scene - s0) / (s1 - s0)); }
  }
  const [rl, sl] = k[k.length - 1];
  return rl + (scene - sl);
}

/** How long a warped play lasts (real seconds: its last knot). */
export const warpEnd = knots => (knots?.length ? knots[knots.length - 1][0] : 0);
