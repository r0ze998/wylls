// launch-lane3 (2026-12-26): THE FORM OF THE RECOVERY FILE (web/frontier/frecovery.mjs), with which a player without a wallet gets
// back to their village from another browser. A file saved today has to be read for good: the sample below must never be
// changed, only added to. KEY-FREE: the 32 bytes are a counting pattern that belongs to nobody, and no key is made, opened or
// asked to sign; the module under test cannot.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { addEnglish, lang, setLang } from '../../permutation-server/web/lang.mjs';
import EN from '../../permutation-server/web/lang/en-frontier-recovery.mjs';
import { RECOVERY_MAX, otherPage, otherWorld, readRecovery, recoveryName, writeRecovery } from '../../permutation-server/web/frontier/frecovery.mjs';

before(() => addEnglish({ late: EN }));   // (as the page does once that part is here)

const WHAT = { cluster: 'devnet', program: 'Program'.repeat(6), season: 'Season4'.repeat(6), number: 4, village: 'ViLLage'.repeat(6), page: 'https://world4.example' };
const pattern = () => Uint8Array.from({ length: 32 }, (_, i) => i);
/** FOR GOOD. A file as the first version of this feature wrote it, its key part and its check worked out by another program as well. */
const SAMPLE = `\uFEFFWYLLS 復元ファイル（World 4）

これより上と下には、どんな文があってもかまいません。 / Any text may stand above and below.

------ ここから下は変えないでください / do not change anything below ------
wylls-recovery 1
cluster devnet
program ProgramProgramProgramProgramProgramProgram
season Season4Season4Season4Season4Season4Season4 4
village ViLLageViLLageViLLageViLLageViLLageViLLage
page https://world4.example
village-key 000G-40R4-0M30-E209-185G-R38E-1W81-24GK-2GAH-C5RR-34D1-P70X-3RFG
check KCJ3-3R9M-2HC5
------ end ------
`;
const utf8 = s => new TextEncoder().encode(s), text = b => new TextDecoder('utf-8', { ignoreBOM: true }).decode(b);
const utf16 = (s, little) => { const b = new Uint8Array(s.length * 2); [...Array(s.length).keys()].forEach(i => { const c = s.charCodeAt(i); b[2 * i + (little ? 0 : 1)] = c & 255; b[2 * i + (little ? 1 : 0)] = c >> 8; }); return b; };
const read = x => readRecovery(typeof x === 'string' ? utf8(x) : Uint8Array.from(x));
const GOOD = { ok: true, ...WHAT, number: '4', key: pattern() };
const change = (from, to, s = SAMPLE) => { assert.ok(s.includes(from), from); return s.replace(from, to); };
const inBoth = async f => { const was = lang(); try { for (const l of ['ja', 'en']) { setLang(l); await f(l); } } finally { setLang(was); } };

test('the sample is read, today and for good; and what is written today has the same words below the line', async () => {
  assert.deepEqual(await read(SAMPLE), GOOD);
  const below = s => s.slice(s.indexOf('wylls-recovery 1')).replaceAll('\r\n', '\n');
  await inBoth(async () => assert.equal(below(text(await writeRecovery(WHAT, pattern()))), below(SAMPLE)));
});

test('what is written can be read, for any bytes; the way there and back changes nothing', async () => {
  let x = 1; const next = () => (x = (x * 48271) % 2147483647) & 255;
  for (let i = 0; i < 300; i++) {
    const key = i === 0 ? new Uint8Array(32) : i === 1 ? new Uint8Array(32).fill(255) : Uint8Array.from({ length: 32 }, next), f = { ...WHAT, number: i, village: 'V'.repeat(32 + i % 13), page: i % 2 ? 'https://a.example:8443' : 'http://127.0.0.1:43123' };
    assert.deepEqual(await readRecovery(await writeRecovery(f, key)), { ok: true, ...f, number: String(i), key }, String(i));
  }
});

test('it is the same file after mail, a chat, an editor or a phone had it', async () => {
  const lines = SAMPLE.split('\n'), key = '000G-40R4-0M30-E209-185G-R38E-1W81-24GK-2GAH-C5RR-34D1-P70X-3RFG', body = lines.slice(5, 14);
  const wrap = (s, n) => s.replace(new RegExp(`(.{1,${n}})( |$)`, 'gm'), '$1\n');
  const same = {
    'line ends of Windows': SAMPLE.replaceAll('\n', '\r\n'), 'line ends of an old Mac': SAMPLE.replaceAll('\n', '\r'), 'no mark at the start': SAMPLE.slice(1),
    'blanks at the ends': SAMPLE.replaceAll('\n', '  \t\n   '), 'tabs and wide blanks': body.join('\n').replaceAll(' ', '\t\u3000'), 'blanks that do not break': SAMPLE.replaceAll(' ', '\u00a0'),
    'empty lines between': SAMPLE.replaceAll('\n', '\n\n\n'), 'one long line': body.join(' '), 'a mail that breaks after 40 signs': wrap(SAMPLE, 40), 'a break inside the key': change('E209-185G', 'E209-\n185G'),
    'quoted once': SAMPLE.replaceAll('\n', '\n> '), 'quoted twice, without a blank': SAMPLE.replaceAll('\n', '\n>>'), 'starred': SAMPLE.replaceAll('\n', '\n* '),
    'the key in small letters': change(key, key.toLowerCase()), 'the key without hyphens': change(key, key.replaceAll('-', '')), 'the key with other hyphens': change(key, key.replaceAll('-', '\u2011')), 'the key in blanks': change(key, key.replaceAll('-', ' ')),
    'a hand wrote O, I and l for 0 and 1': change(key, key.replaceAll('0', 'O').replaceAll('1', 'l')).replace('D1', 'DI'), 'names in capitals': SAMPLE.replace(/^(cluster|program|season|village|page|village-key|check)/gm, m => m.toUpperCase()),
    'a colon after each name': SAMPLE.replace(/^(cluster|program|season|village|page|village-key|check) /gm, '$1: '), 'only the part below the line': body.join('\n'), 'text around it': `Fwd: my file 復元\n${SAMPLE}\nSent from my phone. 送りました\n`,
    'without its last line': lines.slice(0, 13).join('\n'), 'the last line glued on': change('2HC5\n------ end', '2HC5------ end'),
  };
  for (const [what, s] of Object.entries(same)) assert.deepEqual(await read(s), GOOD, what);
  for (const little of [true, false]) for (const s of [SAMPLE, SAMPLE.slice(1), body.join('\r\n')]) assert.deepEqual(await read(utf16(s, little)), GOOD, `UTF-16, ${little ? 'little' : 'big'}, ${s.length}`);
  // (Shift_JIS, an old editor's: 復元 is 95 9C 8C B3 there; our own words are plain letters in every one of them)
  assert.deepEqual(await read([0x95, 0x9c, 0x8c, 0xb3, 0x5c, 13, 10, ...utf8(body.join('\r\n'))]), GOOD, 'Shift_JIS');
  // a later version may say more between the page's address and the key: this one passes over it
  assert.deepEqual(await read(change('village-key', 'saved 2027-01-05\nplace Halden 1,2\nvillage-key')), GOOD);
});

test('the page\'s address is only shown: what a mail program or a stranger makes of it never costs a whole key', async () => {
  const at = async s => { const r = await read(change('page https://world4.example', s)); assert.deepEqual({ ...r, page: 0 }, { ...GOOD, page: 0 }, s); return r.page; };
  for (const s of ['page https://world4.example/', 'page <https://world4.example>', 'page "https://world4.example"', 'page https://world4.example <https://world4.example/>']) assert.equal(await at(s), WHAT.page, s);
  for (const s of ['page', 'page https://world4.example<https://world4.example/>', 'page [https://a.example](https://a.example)', 'page <img src=x onerror=alert(1)>', 'page https://a.example/<b>x</b>', 'page javascript:alert(1)', 'page https://user:pw@a.example',
    'page https://\u202egro.elpmaxe', `page https://${'a'.repeat(93)}`, `page https://${'a.'.repeat(5_000)}example`, 'page //a.example', 'page ftp://a.example', 'page saved at home']) assert.equal(await at(s), null, s.slice(0, 60));
  assert.equal(otherPage(GOOD, WHAT.page), null); assert.equal(otherPage(GOOD, 'https://new.example'), WHAT.page);
  assert.equal(otherPage({ page: null }, WHAT.page), ''); assert.equal(otherPage({ page: 'http://127.0.0.1:1' }, WHAT.page), '', 'never shown as one to trust'); assert.equal(otherPage({ page: 'http://127.0.0.1:1' }, 'http://127.0.0.1:1'), null);
});

test('one sign changed anywhere, or cut short anywhere: damaged, and never another key', async () => {
  const from = SAMPLE.indexOf('cluster devnet'), pageAt = SAMPLE.indexOf('page https'), keyAt = SAMPLE.indexOf('village-key'), end = SAMPLE.indexOf('2HC5') + 4;
  let seen = 0;
  for (let i = from; i < end; i++) {
    const c = SAMPLE[i]; if (/[\s-]/.test(c) || (i >= pageAt + 4 && i < keyAt)) continue;
    const r = await read(`${SAMPLE.slice(0, i)}${c === '7' ? '8' : '7'}${SAMPLE.slice(i + 1)}`); assert.deepEqual(r, { ok: false, code: 'RecoveryDamaged' }, `sign ${i} ${JSON.stringify(SAMPLE.slice(i - 8, i + 8))}`); seen++;
  }
  assert.ok(seen > 230, String(seen));
  for (let i = SAMPLE.indexOf('wylls-recovery 1') + 14; i < end; i++) assert.deepEqual(await read(SAMPLE.slice(0, i)), { ok: false, code: 'RecoveryDamaged' }, `cut after ${JSON.stringify(SAMPLE.slice(i - 10, i))}`);
  assert.equal((await read(SAMPLE.slice(0, end))).ok, true);
  const swap = (a, b) => change(a, '@@').replace(b, a).replace('@@', b);
  for (const s of [swap('000G', '40R4'), swap('Program', 'Season4'), change('000G-', ''), change('3RFG', '3RFG-0'), change('3RFG', '3RFG 0000'), change('season', 'saison'), change('check', 'chick'), change('page https', 'pago https'), change('wylls-recovery 1', 'wylls-recovery one'), change('wylls-recovery 1', 'wylls-recovery 0'), change('2HC5', '2HC57')]) assert.equal((await read(s)).code, 'RecoveryDamaged', s.slice(200));
  // (the last letter of the key carries four bits that say nothing: a file that uses them is none of ours, even with a check that fits)
  const any = async () => new Uint8Array(32), odd = text(await writeRecovery(WHAT, pattern(), any)); assert.equal((await readRecovery(utf8(odd), any)).ok, true);
  for (const c of 'HJZ') assert.deepEqual(await readRecovery(utf8(change('3RFG', `3RF${c}`, odd)), any), { ok: false, code: 'RecoveryDamaged' }, c);
});

test('anything else is no recovery file: a wallet\'s key, its words, another file, an empty one, one that is too large', async () => {
  const none = ['', ' ', JSON.stringify(Array.from({ length: 64 }, (_, i) => i)), '5'.repeat(88), 'apple river stone cloud paper light green house music table water bread', '<!doctype html><title>WYLLS</title>', 'wylls-world4-recovery-ViLLag.txt', 'WYLLS 復元ファイル（World 4）', 'wylls recovery 1'];
  for (const s of none) assert.deepEqual(await read(s), { ok: false, code: 'RecoveryNotFile' }, s.slice(0, 40));
  assert.deepEqual(await read(Uint8Array.from({ length: 9_000 }, (_, i) => (i * 7919) & 255)), { ok: false, code: 'RecoveryNotFile' }, 'a picture');
  assert.equal((await read(SAMPLE + ' '.repeat(RECOVERY_MAX - utf8(SAMPLE).length))).ok, true); assert.equal((await read(SAMPLE + ' '.repeat(RECOVERY_MAX - utf8(SAMPLE).length + 1))).code, 'RecoveryNotFile');
  for (const s of [SAMPLE + SAMPLE, `${SAMPLE}\nwylls-recovery 1\n`]) assert.deepEqual(await read(s), { ok: false, code: 'RecoveryTwice' });
  for (const n of ['2', '10', '99999']) assert.deepEqual(await read(change('wylls-recovery 1', `wylls-recovery ${n}`)), { ok: false, code: 'RecoveryNewer' }, n);
  assert.equal((await read('wylls-recovery 2\nanything at all')).code, 'RecoveryNewer');
});

test('which world it is for: all three words, exactly', async () => {
  const here = { cluster: WHAT.cluster, program: WHAT.program, season: WHAT.season };
  assert.equal(otherWorld(await read(SAMPLE), here), false);
  for (const k of ['cluster', 'program', 'season']) assert.equal(otherWorld(await read(SAMPLE), { ...here, [k]: `${here[k]}x` }), true, k);
  assert.equal(otherWorld(await read(SAMPLE), {}), true, 'a page that knows no world takes none');
});

test('nothing of the key stays where it was read or written, whatever came of it', async () => {
  const zeros = b => b.every(x => x === 0);
  for (const s of [SAMPLE, SAMPLE + SAMPLE, change('KCJ3', 'KCJ4'), change('wylls-recovery 1', 'wylls-recovery 2'), change('3RFG', '3RF'), change('check', 'chick'), 'no such file', utf16(SAMPLE, true), new Uint8Array(RECOVERY_MAX + 1).fill(65)]) {
    const b = typeof s === 'string' ? utf8(s) : s; await readRecovery(b); assert.ok(zeros(b), 'the bytes of the file');
  }
  // (what the check is counted over holds the key as well)
  const held = [], digest = async b => { held.push([b, b.slice()]); return new Uint8Array(32).fill(7); };
  const out = await writeRecovery(WHAT, pattern(), digest); assert.ok((await readRecovery(out.slice(), digest)).ok);
  assert.equal(held.length, 2); for (const [b, was] of held) { assert.ok(zeros(b)); assert.match(text(was), /village-key 000G40R40M30E209185GR38E1W8124GK2GAHC5RR34D1P70X3RFG$/); }
  await assert.rejects(readRecovery(utf8(SAMPLE), async () => { throw new Error('no such thing here'); }), /no such thing/);
  // (and every array that the module makes for itself on the way: none but the one it gives back holds eight signs of it)
  const runs = [Buffer.from(pattern().slice(0, 8)), Buffer.from(pattern().slice(24)), ...['40R40M30', '40R4-0M3', 'P70X3RFG', 'P70X-3RF'].map(x => Buffer.from(x))], holds = a => runs.some(r => Buffer.from(a.buffer, a.byteOffset, a.length).includes(r));
  const during = async f => { const Real = globalThis.Uint8Array, made = []; globalThis.Uint8Array = class extends Real { constructor(...a) { super(...a); made.push(this); } }; try { return [await f(), made]; } finally { globalThis.Uint8Array = Real; } };
  for (const s of [utf8(SAMPLE), utf16(SAMPLE, true), utf16(SAMPLE, false)]) {
    const [r, made] = await during(() => readRecovery(s)); assert.equal(r.ok, true); assert.ok(holds(r.key)); assert.ok(made.length > 3 && made.includes(r.key)); assert.equal(made.filter(a => a !== r.key && holds(a)).length, 0, 'left behind by reading');
  }
  for (const s of [change('P70X', 'P7*X'), change('3RFG', '3RFG0'), SAMPLE.slice(0, SAMPLE.indexOf('P70X')), change('KCJ3', 'KCJ4'), change('KCJ3', 'KC*3')]) {
    const [r, made] = await during(() => readRecovery(utf8(s))); assert.equal(r.code, 'RecoveryDamaged'); assert.equal(made.filter(holds).length, 0, 'left behind by a file that was refused');
  }
  const its = pattern(), [file, made] = await during(() => writeRecovery(WHAT, its)); assert.ok(holds(file) && made.includes(file) && made.length > 5); assert.equal(made.filter(a => a !== file && holds(a)).length, 0, 'left behind by writing');
});

test('a value that could not be read again is never written into a file', async () => {
  for (const [k, v] of [['cluster', 'dev net'], ['program', 'short'], ['season', `${'S'.repeat(40)} 4`], ['number', '4a'], ['number', undefined], ['village', '0'.repeat(40)], ['page', 'https://a.example/path'], ['page', undefined], ['page', 'file:///x']]) await assert.rejects(writeRecovery({ ...WHAT, [k]: v }, pattern()), TypeError, `${k} ${v}`);
  for (const n of [0, 31, 33, 64]) await assert.rejects(writeRecovery(WHAT, new Uint8Array(n)), TypeError);
});

test('what the file says of itself: in both languages, whichever the page shows; what it is, who may have it, where to use it, what it cannot do', async () => {
  const made = []; await inBoth(async () => made.push(text(await writeRecovery(WHAT, pattern()))));
  assert.equal(made[0], made[1]); const s = made[0], [above] = s.split('------ '), ja = above.slice(0, above.indexOf('WYLLS recovery file')), en = above.slice(ja.length);
  assert.ok(s.startsWith('\uFEFFWYLLS 復元ファイル（World 4）\r\n'), 'the mark a phone\'s preview needs to show Japanese'); assert.equal(s.replaceAll('\r\n', '').includes('\n'), false);
  for (const re of [/だれでもこの村を動かせます/, /だれにも送らないでください/, /あとから止めることはできません/, /巻き戻りません/, /「復元ファイルで戻る」だけ/, /アドレス：https:\/\/world4\.example\r\n/, /自分の別の場所にも/, /作り直せません/, /お金は入っていません/]) assert.match(ja, re);
  for (const re of [/Whoever has this file can command the village/, /Do not send it to anyone/, /Nobody can stop that later/, /Nothing in the village is turned back/, /only at "Come back with a recovery file"/, /saved: https:\/\/world4\.example\r\n/, /another place of your own/, /cannot be made again/, /no money in it/]) assert.match(en, re);
  assert.doesNotMatch(en, /[぀-ヿ一-鿿]/); for (const x of [ja, en]) { assert.match(x, /github\.com\/r0ze998\/wylls/); assert.doesNotMatch(x, /ウォレット|wallet|秘密|secret|never ask|求めません|wylls-recovery/i); }
  assert.equal(recoveryName({ number: 4, village: WHAT.village }), 'wylls-world4-recovery-ViLLag.txt');
});

test('source: the form alone. It names no key operation, no storage, no page and no network', () => {
  const s = readFileSync(new URL('../../permutation-server/web/frontier/frecovery.mjs', import.meta.url), 'utf8').replace(/(^|\s)\/\/[^\n]*/g, '$1').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.deepEqual([...s.matchAll(/^import .*$/gm)].map(m => m[0]), ["import { L, inEachLang } from '../lang.mjs';"]);
  assert.doesNotMatch(s, /importKey|exportKey|wrapKey|indexedDB|localStorage|document|fetch\(|console|location|btoa|atob/); assert.deepEqual([...s.matchAll(/subtle\.(\w+)/g)].map(m => m[1]), ['digest']);
});
