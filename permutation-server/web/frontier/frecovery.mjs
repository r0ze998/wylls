// THE RECOVERY FILE (復元ファイル): ITS FORM (launch-lane3, 2026-12-26; r0ze's yes of that day, 05:47, to a file, not to words).
//
// The key of a village that was started without a wallet is in one browser only (fbrowserkey.mjs). This file takes its player
// back to it from another browser or device. Here is what such a file looks like and how it is read, bytes in and bytes out:
// this module makes no key, opens none and asks nobody.
//
// THE FORM IS FOR GOOD: a file saved today has to be read by every later version of this page. Hence
//   * it is read word by word, not line by line. Mail, chats, editors and phones change line ends, blanks, the mark at the start,
//     the encoding and where a line breaks; none of that is damage, and any text may stand above and below;
//   * the check counts what the words say and not how they are written (the key in capitals, without its hyphens). It leaves
//     out `page`, the address the file was saved at: that is only shown, mail programs rewrite addresses, and a whole key
//     must not be refused for it. The check finds damage and proves nothing: whether the key is that village's, a signature says;
//   * between `page` and `village-key` a later version may say more, and this one passes over it. What this one must not
//     read gets a higher number after `wylls-recovery`;
//   * the key is in a writing of our own (Crockford's base32, in fours), nothing that a wallet would take;
//   * the key is never a string, in either direction: a string cannot be overwritten. What held it here is filled with zeros.
import { L, inEachLang } from '../lang.mjs';

/** The most a file may have, in bytes: ours has 2 KB, twice that when an editor saved it as UTF-16. */
export const RECOVERY_MAX = 16_384;
const MARK = 'wylls-recovery', FORM = 1, KEY_LETTERS = 52, CHECK_LETTERS = 12, HYPHEN = 45;
const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
/** A character's five bits, -1 for none: small letters as capitals, and what a hand takes for a 0 or a 1 as that. */
const FIVE = new Int8Array(128).fill(-1);
for (const [i, c] of [...LETTERS].entries()) FIVE[c.charCodeAt(0)] = FIVE[c.toLowerCase().charCodeAt(0)] = i;
for (const [c, i] of [...'Oo'].map(c => [c, 0]).concat([...'IiLl'].map(c => [c, 1]))) FIVE[c.charCodeAt(0)] = i;

const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/, PAGE = /^https?:\/\/[a-z0-9.:[\]-]{1,92}$/i;
const plain = { cluster: x => /^[a-z]{1,20}$/.test(x), program: x => ADDRESS.test(x), season: x => ADDRESS.test(x), number: x => /^\d{1,9}$/.test(x), village: x => ADDRESS.test(x) };
const utf8 = s => new TextEncoder().encode(s);
const sha256 = async bytes => new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes));

/** Bytes in our writing, as character codes: five bits a letter, the last one filled up with zeros. */
function written(bytes) {
  const out = new Uint8Array(Math.ceil(bytes.length * 8 / 5));
  let bits = 0, have = 0, n = 0;
  for (const b of bytes) for (bits = (bits << 8 | b) & 0xfff, have += 8; have >= 5;) out[n++] = LETTERS.charCodeAt(bits >> (have -= 5) & 31);
  if (have) out[n] = LETTERS.charCodeAt(bits << 5 - have & 31);
  return out;
}
/** The way back, 32 bytes of 52 letters; null when the last letter says more than they can (nothing we wrote). */
function unwritten(letters) {
  const out = new Uint8Array(32);
  let bits = 0, have = 0, n = 0;
  for (const c of letters) { bits = (bits << 5 | FIVE[c]) & 0xfff; have += 5; if (have >= 8) out[n++] = bits >> (have -= 8) & 255; }
  if (!(bits & (1 << have) - 1)) return out;
  out.fill(0); return null;
}
/** In fours, with hyphens: as a person can read it out. */
function inFours(letters) {
  const out = new Uint8Array(letters.length + Math.ceil(letters.length / 4) - 1).fill(HYPHEN);
  letters.forEach((c, i) => { out[i + (i >> 2)] = c; });
  return out;
}
/** What the check says of these values and this key (its 52 letters): the first 60 bits of a SHA-256 over them. */
async function checkOf(f, letters, digest) {
  const head = utf8(`${MARK} ${FORM}\ncluster ${f.cluster}\nprogram ${f.program}\nseason ${f.season} ${f.number}\nvillage ${f.village}\nvillage-key `), all = new Uint8Array(head.length + letters.length);
  all.set(head); all.set(letters, head.length);
  try { return written((await digest(all)).subarray(0, 8)).subarray(0, CHECK_LETTERS); } finally { all.fill(0); }
}

/** The name it is saved under: whose it is can be told from the outside, and a picker shows a .txt everywhere. */
export const recoveryName = ({ number, village }) => `wylls-world${number}-recovery-${village.slice(0, 6)}.txt`;

/** What the file says for whoever opens it, in the language in hand. */
const about = ({ number, page }) => [L`WYLLS 復元ファイル（World ${number}）`, '',
  L`別のブラウザや端末から、あなたの村に戻るためのファイルです。村の様子は巻き戻りません。いまの村を、また動かせるようになるだけです。`,
  L`・持っている人は、だれでもこの村を動かせます。だれにも送らないでください。あとから止めることはできません。`,
  L`・使う場所は、WYLLS のゲームの「復元ファイルで戻る」だけです。保存した時のアドレス：${page}`,
  L`・アドレスが変わったときは、いまのアドレスを github.com/r0ze998/wylls で確かめてから使ってください。`,
  L`・同じ端末の中だけに置くと、端末をなくしたとき一緒になくなります。自分の別の場所にも置いてください。`,
  L`・なくすと、作り直せません。お金は入っていません。`, '', ''].join('\r\n');

/**
 * The whole file, as bytes: both languages, then the part that is read back. `f`: `{cluster, program, season, number, village, page}`
 * (`number`: the season's own, World 4 is 4; `page`: this page's origin); `key`: the 32 bytes. The caller overwrites `key`, and what
 * this gives once it is saved. Throws on a value that the way back would not take: such a file must not be handed to anybody.
 */
export async function writeRecovery(f, key, digest = sha256) {
  for (const [name, ok] of Object.entries(plain)) if (!ok(String(f[name]))) throw new TypeError(`recovery file: ${name}`);
  if (!PAGE.test(f.page) || key.length !== 32) throw new TypeError('recovery file: page or key');
  const { ja, en } = inEachLang(() => about(f)), line = inEachLang(() => L`ここから下は変えないでください`), letters = written(key);
  const parts = [utf8(`\uFEFF${ja}${en}------ ${line.ja} / ${line.en} ------\r\n${MARK} ${FORM}\r\ncluster ${f.cluster}\r\nprogram ${f.program}\r\nseason ${f.season} ${f.number}\r\nvillage ${f.village}\r\npage ${f.page}\r\nvillage-key `),
    inFours(letters), utf8('\r\ncheck '), inFours(await checkOf(f, letters, digest)), utf8('\r\n------ end ------\r\n')];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  letters.fill(0); parts[1].fill(0);
  return out;
}

/** UTF-16, as some editors save, with one byte for each character; what is not plain ASCII becomes a blank. (No UTF-8 text has a zero in it.) */
function oneByteEach(bytes) {
  if (!bytes.includes(0)) return bytes;
  let odd = 0, even = 0;
  bytes.forEach((b, i) => { if (!b) i & 1 ? odd++ : even++; });
  const high = odd >= even ? 1 : 0, out = new Uint8Array(bytes.length >> 1);
  for (let i = 0; i < out.length; i++) out[i] = bytes[2 * i + high] ? 32 : bytes[2 * i + 1 - high];
  return out;
}
const alnum = c => c >= 48 && c <= 57 || c >= 65 && c <= 90 || c >= 97 && c <= 122;
/** Where each word begins and ends: plain ASCII between anything else, without the signs around it (a quoted mail's ">", a "<" and ">" around an address, a line of hyphens). */
function wordsOf(b) {
  const out = [];
  for (let i = 0; i < b.length;) {
    if (b[i] <= 32 || b[i] >= 127) { i++; continue; }
    let from = i;
    while (i < b.length && b[i] > 32 && b[i] < 127) i++;
    let to = i;
    while (from < to && !alnum(b[from])) from++;
    while (to > from && !alnum(b[to - 1])) to--;
    if (to > from) out.push([from, to]);
  }
  return out;
}

const no = code => ({ ok: false, code });
/**
 * What a file says: `{ok: true, cluster, program, season, number, village, page, key}`: strings, `page` null when it is none that can
 * be shown, `key` the 32 bytes, which the caller overwrites. Else `{ok: false, code}`: `RecoveryNotFile` (not of this form: also a wallet's key or
 * words), `RecoveryTwice` (two of them in one file), `RecoveryNewer`, `RecoveryDamaged`. `bytes` is used up: it held the key, and is
 * all zeros afterwards.
 */
export async function readRecovery(bytes, digest = sha256) {
  let b = bytes, letters = null;
  try {
    if (bytes.length > RECOVERY_MAX) return no('RecoveryNotFile');
    b = oneByteEach(bytes);
    const words = wordsOf(b), is = (w, name) => !!w && w[1] - w[0] === name.length && [...name].every((c, k) => (b[w[0] + k] | 32) === c.charCodeAt(0));
    const text = w => (w ? String.fromCharCode(...b.subarray(...w)) : ''), marks = words.flatMap((w, i) => (is(w, MARK) ? [i] : []));
    if (marks.length !== 1) return no(marks.length ? 'RecoveryTwice' : 'RecoveryNotFile');
    let i = marks[0] + 1;
    const form = text(words[i++]);
    if (/^[1-9]\d{0,5}$/.test(form) && Number(form) > FORM) return no('RecoveryNewer');
    if (form !== String(FORM)) return no('RecoveryDamaged');
    const f = {};
    for (const [name, ...values] of [['cluster', 'cluster'], ['program', 'program'], ['season', 'season', 'number'], ['village', 'village']]) {
      if (!is(words[i++], name)) return no('RecoveryDamaged');
      for (const v of values) if (!plain[v](f[v] = text(words[i++]))) return no('RecoveryDamaged');
    }
    if (is(words[i], 'page')) i++; else return no('RecoveryDamaged');
    const page = is(words[i], 'village-key') ? '' : text(words[i]);
    while (i < words.length && !is(words[i], 'village-key')) i++;
    i++;
    /** So many letters of our writing from the next words, as capitals; null when something else stands there. */
    const take = count => {
      const out = new Uint8Array(count);
      let n = 0, w;
      while (n < count && (w = words[i++])) for (let k = w[0]; k < w[1]; k++) {
        if (b[k] === HYPHEN) continue;
        if (FIVE[b[k]] < 0 || n === count) { out.fill(0); return null; }
        out[n++] = LETTERS.charCodeAt(FIVE[b[k]]);
      }
      if (n === count) return out;
      out.fill(0); return null;
    };
    letters = take(KEY_LETTERS);
    const check = letters && is(words[i++], 'check') ? take(CHECK_LETTERS) : null;
    if (!check || (await checkOf(f, letters, digest)).some((c, k) => c !== check[k])) return no('RecoveryDamaged');
    const key = unwritten(letters);
    return key ? { ok: true, ...f, page: PAGE.test(page) ? page : null, key } : no('RecoveryDamaged');
  } finally { bytes.fill(0); b.fill(0); letters?.fill(0); }
}

/** Whether a file is for another world than the one this page plays: `{cluster, program, season}`, all exact. */
export const otherWorld = (f, world) => ['cluster', 'program', 'season'].some(k => f[k] !== world[k]);
/**
 * Where a file was saved, when that is not this page (`here`: its origin): null for the same, else the address, or '' when none can be shown. It may come from a
 * stranger: only an https address of plain letters, short (PAGE), to be shown as text and never as a link.
 */
export const otherPage = (f, here) => (f.page === here ? null : /^https:/i.test(f.page ?? '') ? f.page : '');
