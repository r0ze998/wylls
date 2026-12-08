// ITU-R BS.1770-4 integrated loudness of a mono signal at 48 kHz (K-weighting, 400 ms blocks at 75 % overlap, the
// -70 LUFS absolute and -10 LU relative gates), so a browser check can hold a sound to the SFX band without ffmpeg.
// Checked against ffmpeg's ebur128 filter on the same files (evidence/bell-sfx: within 0.1 LU).
const K48 = [
  { b: [1.53512485958697, -2.69169618940638, 1.19839281085285], a: [-1.69065929318241, 0.73248077421585] },
  { b: [1.0, -2.0, 1.0], a: [-1.99004745483398, 0.99007225036621] },
];
/** `integratedLufs(Float32Array | number[], 48000)` → LUFS (-Infinity for silence). Mono: channel weight 1. */
export function integratedLufs(x, sampleRate = 48000) {
  if (sampleRate !== 48000) throw new Error('48 kHz only (the BS.1770 K-weighting coefficients here are for 48 kHz)');
  let y = Float64Array.from(x);
  for (const { b, a } of K48) {
    const o = new Float64Array(y.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < y.length; i++) { const v = b[0] * y[i] + b[1] * x1 + b[2] * x2 - a[0] * y1 - a[1] * y2; x2 = x1; x1 = y[i]; y2 = y1; y1 = v; o[i] = v; }
    y = o;
  }
  const blk = 0.4 * sampleRate, hop = blk / 4, z = [];
  for (let s = 0; s + blk <= y.length; s += hop) { let e = 0; for (let i = s; i < s + blk; i++) e += y[i] * y[i]; z.push(e / blk); }
  const L = e => -0.691 + 10 * Math.log10(e);
  const abs = z.filter(e => L(e) > -70);
  if (!abs.length) return -Infinity;
  const rel = L(abs.reduce((s, e) => s + e, 0) / abs.length) - 10;
  const g = abs.filter(e => L(e) > rel);
  return L(g.reduce((s, e) => s + e, 0) / g.length);
}
