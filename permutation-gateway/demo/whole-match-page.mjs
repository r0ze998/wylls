// What the whole-match browser player (whole-match-play.mjs) does to the page BEFORE the page's own scripts run. Handed to
// Playwright's addInitScript, so it is self-contained (no import, no name from outside). What it sees and presses inside the
// page is whole-match-eyes.mjs.

/**
 * Before the page's own scripts: the game's sound, music and bell off (the browser itself runs with --mute-audio), and a
 * stand-in for WebCrypto's keys. No key is made, imported or used in this browser and nothing is signed: the page's helper
 * gets placeholders, a "signature" is 64 zero bytes, and a check says yes — enough for the page's own controls to work.
 */
export function quietPage() {
  try {
    localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true }));
    localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false }));
    localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false }));
  } catch { /* no storage: the browser is mute anyway */ }
  document.addEventListener('play', e => { if (e.target && 'muted' in e.target) e.target.muted = true; }, true);
  const S = globalThis.SubtleCrypto?.prototype;
  if (!S) return;
  const no = () => Promise.reject(new DOMException('no keys in this run', 'NotSupportedError'));
  const ed = a => /ed25519/i.test(typeof a === 'string' ? a : a?.name ?? '');
  const digest = S.digest;
  for (const k of ['generateKey', 'deriveKey', 'deriveBits', 'exportKey', 'wrapKey', 'unwrapKey']) S[k] = no;
  S.importKey = (format, data, alg) => (ed(alg) ? Promise.resolve({ stand: 'in', type: format === 'raw' ? 'public' : 'private' }) : no());
  S.sign = () => Promise.resolve(new ArrayBuffer(64));
  S.verify = () => Promise.resolve(true);
  // (the SHA-512 of 32 bytes is how the helper would derive a key: a made-up mix instead, so an address is only a name)
  S.digest = function (alg, data) {
    const v = new Uint8Array(data.buffer ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) : data);
    if ((typeof alg === 'string' ? alg : alg?.name) !== 'SHA-512' || v.length !== 32) return digest.call(this, alg, data);
    const o = new Uint8Array(64); let x = 2166136261;
    for (let i = 0; i < 64; i++) { x = Math.imul(x ^ v[i % 32] ^ i, 16777619) >>> 0; o[i] = x & 255; }
    return Promise.resolve(o.buffer);
  };
}
