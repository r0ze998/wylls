// WHAT A PLAYER SEES OF THE RECOVERY FILE (復元ファイル) (launch-lane3, 2026-12-26; r0ze's yes of that day to a file): saving it and
// reading it back, coming back with it, the other villages of this browser, and which device moves the village. frecovery.mjs is the file
// itself, frecovery-key.mjs the browser's store of keys; what this may do with the page is handed to it (`arrive`; controller.mjs
// recoveryPage). It comes, with the two and its English, for whoever is in a real world without a wallet (frecovery-load.mjs).
//
//   * "Saved" is said only after the file was chosen and read here: what a browser made of a download, no page can know.
//   * Nothing is asked of the world before the key in a file has proved itself, and nothing is changed before the last press.
//   * This page never takes a village over by itself: only a press does, and only from the key that stood there when it was pressed.
//   * What stands in a file may come from a stranger: its address is shown as text, never as a link, and nothing of a file is ever logged.
import { L } from '../lang.mjs';

let P, F, K, html, icon;       // the page; the file; the store; two of the page's helpers
let mine = null, looked = null;   // what this browser keeps of the village on the screen: {address, state, at, open, also}; the last look: {address, at}
let step = null, said = null;  // its file: 'saved' (handed to the browser, not read back yet) | 'checked' (just now); why the last press came to nothing
let back = null;               // the way back with a file: {busy} | {code} | {village, pair, was, here, page, nation, home}
let took = null;               // this browser's key was named in place of another device's: {key, from, at}
let ask = false, working = false, field = null;

const DAY_MS = 86_400_000, LOOK_MS = 15_000, URL_MS = 120_000, TOOK_MS = 120_000, AGAIN_MS = 3_000, LOOKS = 4;
/** Answers that leave open whether it reached the world: the connection broke, a server in between spoke, or the relay does not know. */
const UNSURE = /^(network|HTTP5\d\d|RelayOutcomeUnknown|SendOutcomeUnknown|RelayMessageChanged|Unconfirmed|TxUnqueryable|Duplicate|AlreadyProcessed)$/;
const SAY = {
  RecoveryNotFile: () => L`これは復元ファイルではありません。「${`wylls-world${world().number}-recovery`}」で始まる名前のファイルを選んでください。`,
  RecoveryTwice: () => L`このファイルには、復元ファイルが2つ以上入っています。保存した元のファイルを選んでください。`,
  RecoveryNewer: () => L`この復元ファイルは、新しい版のページで作られました。ページを読み込み直してから選んでください。`,
  RecoveryDamaged: () => L`この復元ファイルは、途中が変わっているか、欠けています。保存した元のファイルを選んでください。`,
  RecoveryNoRead: () => L`ファイルを読めませんでした。もう一度選んでください。`,
  RecoveryOtherWorld: () => L`この復元ファイルは、別の世界の村のものです。ここでは使えません。`,
  RecoveryNotItsKey: () => L`この復元ファイルの鍵は、書いてある村のものではありません。使えません。`,
  RecoveryNobody: () => L`この復元ファイルの村は、この世界に見つかりません。`,
  RecoveryUnread: () => L`いまは村を確かめられません。少し待ってから、もう一度選んでください。何も変わっていません。`,
  RecoveryHere: () => L`いま開いている村の復元ファイルです。何も変えていません。`,
  RecoveryOther: () => L`これは別の村の復元ファイルです。いま保存したファイルを選んでください。`,
  RecoveryNoSave: () => L`ファイルを保存できませんでした。もう一度押してください。`,
  RecoveryMoved: () => L`ほかのタブで、このブラウザの村が変わりました。ページを読み込み直してから、もう一度選んでください。`,
  RecoveryWait: () => L`送っている命令の結果が出てから、もう一度押してください。`,
  RecoveryTurned: () => L`動かす端末が、たったいま替わりました。何も送っていません。確かめてから、もう一度押してください。`,
};
/** The codes that have a sentence here; every other code is the page's (the test holds that no code is without one). */
export const SAYS = Object.freeze(Object.keys(SAY));
export const sentence = code => (SAY[code] ? SAY[code]() : P.words(code));
const button = (what, label, { cls = 'btn', ic = null, at = null, off = false } = {}) => html`<button type="button" class="${cls}" data-act="recovery" data-do="${what}"${at === null ? '' : html` data-at="${at}"`}${off ? html` disabled` : ''}>${ic ? icon(ic) : ''}${label}</button>`;
const refused = code => (code ? html`<p class="notice error" role="alert" data-recovery-code="${code}">${sentence(code)}</p>` : '');
/** An error by its name alone: its text could quote what it failed on. */
const log = e => console.error('frontier recovery file:', typeof e?.code === 'string' ? e.code : e?.name ?? 'Error');

/** This world as a file names it. */
const world = () => { const p = P.pin(); return { cluster: p.cluster, program: p.programId, season: p.addresses.season, number: String(p.seasonId) }; };
/** The player of this page by the address of their key, once they have joined; null for everybody with a wallet, and before. */
const own = () => (P.FS.citizen ? P.key()?.address ?? null : null);
/** Where the open village stands, for the list of this browser's villages. */
const seen = () => { const h = P.FS.holdings?.[P.FS.activeHolding ?? 0] ?? P.FS.holdings?.[0]; return { nation: P.FS.citizen?.faction ?? null, ...(h ? { p: h.p, q: h.q, site: h.site, tier: h.tier } : {}) }; };
const nameOf = h => (Number.isInteger(h?.p) ? P.holdingName(h) : null);
/** Something of this player's is on its way to the world: no other village is opened meanwhile. */
const moving = () => P.FS.inFlight > 0 || P.FS.compose?.sending === true;

// ------------------------------------------------------------------ what this browser keeps

/** Read as the village is first drawn, after every step, and now and then: another tab may have had the file checked. → `mine`, null while that is not known. */
function look(now = false) {
  const address = own();
  if (mine && mine.address !== address) mine = step = said = null;
  if (address === null || (!now && looked?.address === address && Date.now() - looked.at < LOOK_MS)) return mine;
  const at = looked = { address, at: Date.now() };
  Promise.all([K.fileState(P.scope(), address), K.villages(P.scope())]).then(([f, v]) => ({ ...f, ...v }), e => { log(e); return { state: 'unread', at: null, open: null, also: [] }; }).then(x => {
    if (looked !== at || own() !== address) return;   // (a later look, or another player)
    const was = mine; mine = { address, ...x };
    if (was && was.state !== mine.state) { said = null; if (step === 'saved') step = null; }
    if (was?.state !== mine.state || was.also.length !== mine.also.length) P.draw();
  });
  return mine;
}

// ------------------------------------------------------------------ choosing a file, and saving one

/** The browser's own window for choosing a file. Its field is made here and is part of no panel: panels are drawn anew while that window is open. */
function choose(then) {
  field?.remove(); field = document.createElement('input'); field.type = 'file'; field.hidden = true;
  const f = field;
  f.addEventListener('change', () => { const x = f.files?.[0] ?? null; f.remove(); if (x) then(x); });
  document.body.append(f); f.click();
}
/** What a chosen file says (frecovery.mjs readRecovery), or why it says nothing. Rejects when the browser cannot read it. */
const read = async file => (file.size > F.RECOVERY_MAX ? { ok: false, code: 'RecoveryNotFile' } : F.readRecovery(new Uint8Array(await file.arrayBuffer())));

const canShare = () => { try { return navigator.canShare?.({ files: [new File(['x'], 'x.txt', { type: 'text/plain' })] }) === true; } catch { return false; } };
const byHand = () => globalThis.matchMedia?.('(pointer: coarse)')?.matches === true && /^Apple\b/.test(navigator.vendor ?? '');   // (an iPhone or iPad: its sheet has 「ファイルに保存」. Elsewhere the download is enough, and Android's sheet names no such place)
/** The file is made at the press and handed to the browser; nothing of it stays here but what the browser itself still needs for the download. */
async function save(share) {
  const village = own(); if (!village || working) return;
  working = true; said = null; let key = null, bytes = null;
  try {
    key = await K.copyBytes(P.scope(), village);
    if (!key) { said = 'RecoveryNoSave'; look(true); return; }   // (another tab had it checked: the look says so)
    const f = { ...world(), village, page: location.origin }; bytes = await F.writeRecovery(f, key);
    const file = new File([bytes], F.recoveryName(f), { type: 'text/plain' });
    if (share) await navigator.share({ files: [file] });
    else {
      const url = URL.createObjectURL(file), a = document.createElement('a'); a.href = url; a.download = file.name; a.hidden = true;
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), URL_MS);
    }
    step = 'saved';
  } catch (e) { if (e?.name !== 'AbortError') { log(e); said = 'RecoveryNoSave'; } } finally { key?.fill(0); bytes?.fill(0); working = false; P.draw(); }
}
/** The saved file, chosen again: the same form, this village, and its key. The world is asked nothing: a village one minute old may not be readable yet. */
async function check(file) {
  const village = own(); if (!village || working) return;
  working = true; said = null; P.draw();
  try {
    const f = await read(file), ours = f.ok && f.village === village && !F.otherWorld(f, world()), fits = f.ok && await K.pairOf(f.key, f.village) !== null;
    said = !f.ok ? f.code : !ours ? 'RecoveryOther' : fits ? null : 'RecoveryNotItsKey';
    if (said === null) { await K.fileChecked(P.scope(), village); step = 'checked'; look(true); mine = { ...mine, address: village, state: 'checked', at: Date.now() }; }
  } catch (e) { log(e); said = 'RecoveryNoRead'; } finally { working = false; P.draw(); }
}

/** The part about the file while one can be saved. `first`: on the card of a new village (screens/join.mjs renderGrant), whose own button stays the first one. */
function saving(first) {
  const here = P.here(), inApp = here.insideAnApp?.() === true, apart = here.fromAnIcon?.() === true;
  // (inside another app, and on a page that was opened from its icon, a download may do nothing: there the sheet comes first)
  const share = canShare() && (inApp || apart || byHand()), sheet = share && (inApp || apart), main = first ? 'btn' : 'btn primary';
  const ways = again => {
    const a = button('save', again ? L`もう一度保存` : L`復元ファイルを保存`, { cls: again || sheet ? 'btn' : main, ic: again ? null : 'scroll', off: working }), b = share ? button('share', L`共有の画面から保存`, { cls: sheet && !again ? main : 'btn', off: working }) : '';
    return sheet ? html`${b}${a}` : html`${a}${b}`;
  };
  const besides = html`${share ? html`<p class="muted">${L`共有の画面では「ファイルに保存」を選んでください。チャットやメールでほかの人に送らないでください。`}</p>` : ''}${inApp ? html`<p class="muted">${L`このアプリの中では、ファイルを保存できないことがあります。保存できないときは、この村はこのアプリの中でだけ続けられます。`}</p>` : ''}`;
  const whoever = html`<p class="callout">${L`持っている人は、だれでもこの村を動かせます。だれにも送らないでください。あとから止めることはできません。`}</p>`;
  if (step === 'saved') return html`<p role="status" data-recovery-step="saved">${L`保存したファイルを、ここで一度開いて確かめてください。確かめるまで、保存できたかは分かりません。`}</p>
    ${whoever}${refused(said)}<div class="actions">${button('check', L`ファイルを選んで確かめる`, { cls: main, off: working })}${ways(true)}</div>${besides}`;
  return html`<p>${L`この村を開けるのは、いまはこのブラウザだけです。復元ファイルを保存すると、別のブラウザや端末からも、この村に戻れます。村の様子は巻き戻りません。いまの村を、また動かせるようになるだけです。`}</p>
    ${whoever}
    ${here.forgetsUnused?.() === true ? html`<p>${L`このブラウザは、しばらく開かないと、鍵を自動で消すことがあります。`}</p>` : ''}
    ${refused(said)}<div class="actions">${ways(false)}</div>${besides}
    <p class="muted">${first ? L`あとからでも、村のタブの最後にある「この村の鍵」で保存できます。` : L`保存して確かめるまでは、このブラウザを使う人なら、だれでもこのファイルを作れます。`}</p>${first ? '' : html`<div class="actions">${button('check', L`保存してあるファイルを確かめる`, { cls: 'btn small', off: working })}</div>`}`;   // (saved earlier, and the page closed before it was checked)
}
const another = () => html`<p>${L`同じ端末の中だけに置くと、端末をなくしたとき一緒になくなります。自分の別の場所にも置いてください。`}</p>`;

/** What the card says of the file: one can be saved, was, brought this village here, or there is none. */
function fileText(m) {
  if (m.state === 'checked') return html`<p role="status" data-recovery-step="${step === 'checked' ? 'checked' : 'kept'}">${step === 'checked' ? L`確かめました。このファイルで、この村に戻れます。ブラウザの中の控えは消したので、同じファイルはもう作れません。` : L`この村の復元ファイルは、保存して確かめてあります。同じファイルは、もう作れません。`}</p>${another()}`;
  if (m.state === 'came') return html`<p>${L`この村には、復元ファイルで戻りました。そのファイルは、これからも使えます。なくさないでください。`}</p>${another()}`;
  if (['copy', 'none'].includes(m.state) && !P.noPrize()) return html`<p>${L`この村を開けるのは、このブラウザだけです。`}</p>`;   // (a world with a prize, or one that says nothing of it: no word of a file)
  if (m.state === 'copy') return saving(false);
  if (m.state === 'none') return html`<p>${L`このブラウザでは、復元ファイルを作れません。この村を開けるのは、このブラウザだけです。`}</p>`;
  return m.state === 'before' ? html`<p>${L`この村は、復元ファイルができる前に始めたので、ファイルを作れません。この村を開けるのは、このブラウザだけです。`}</p>` : '';
}

// ------------------------------------------------------------------ another device moves this village

/** The key another device had named for this village; null while this browser's own is the one, and while that is not known: right after this page named its own, the world's record still shows the one before. Once a reading has shown this one (`took.own`: what the page itself wrote there at its success is no reading), the one before is no old answer any more: that device took the village back. */
export function elsewhere() {
  const k = P.key(), now = k && P.FS.citizen ? P.registeredKey(P.FS.citizen) : null;
  if (now && now === k.session.address && P.FS.citizen !== took?.own) took = null;
  return !now || now === k.session.address || (took?.key === k.session.address && took.from === now && Date.now() - took.at < TOOK_MS) ? null : now;
}
/** An order was refused because another key moves the village: whatever this page believed is over, and the record is read again. → what is said of it. */
export function stale() { took = null; if (!elsewhere()) P.soon(300); return MOVED; }
const MOVED = () => L`この村は、いま別の端末（または別のブラウザ）から動かされています。この命令は送れません。動かす端末は、村のタブのいちばん上で替えられます。`;

/** Above the orders (hud/hand.mjs) and at the top of the village tab, inside a line of text: what it means, and the press that changes it. '' while no other device moves this village. */
export function note() {
  if (!elsewhere()) { ask = false; return ''; }
  if (working) return html`<span role="status" data-recovery-mover="busy">${L`この端末から動かせるようにしています…`}</span>`;
  if (ask) return html`<span role="alert" data-recovery-mover="ask">${L`この端末で動かすと、そちらからは動かせなくなります（見ることはできます）。`}</span> ${button('yes', L`この端末で動かす`, { cls: 'btn small primary' })} ${button('leave', L`やめる`, { cls: 'btn small' })}`;
  return html`<span data-recovery-mover="other">${L`この村は、いま別の端末（または別のブラウザ）から動かされています。見ることはできますが、命令は送れません。`}</span> ${button('take', L`この端末で動かす`, { cls: 'btn small' })}`;
}
/** This browser's order key is named in place of `from`. What is said is what the world answered, and not whose the village is now: the next reading shows that. */
async function take(from) {
  const here = P.where(), { address, session: { address: key } } = P.key();
  P.busy(() => L`この端末から動かせるようにしています…`);
  let r = await P.name(from).catch(e => { log(e); return { ok: false, code: 'Unavailable' }; });
  // (the answer was lost: the world's own record tells, a moment later)
  for (let i = 0; i < LOOKS && UNSURE.test(r.code) && P.where() === here; i++) {
    await new Promise(go => setTimeout(go, AGAIN_MS));
    const me = await P.me(address).catch(() => null); if (me?.ok && P.registeredKey(me.citizen) === key) { r = { ok: true }; P.soon(300); }
  }
  if (P.where() !== here) return;   // (another player's page by now)
  if (r.ok) { took = { key, from, at: Date.now(), own: P.FS.citizen }; P.done(() => L`動かす端末の切り替えを、世界が受け付けました。`); return; }
  if (r.code === 'SponsorActNotSession') { P.soon(300); P.failed({ code: 'RecoveryTurned', retry: false, text: SAY.RecoveryTurned }); } else P.failed({ ...r, ...(UNSURE.test(r.code) ? { state: 'unknown', code: 'Unconfirmed' } : {}), retry: false });
}
async function takeOver() {
  const from = elsewhere(); ask = false; if (!from || working) return;
  working = true; P.draw();
  try { await take(from); } finally { working = false; P.draw(); }
}

// ------------------------------------------------------------------ coming back with a file, and the other villages of this browser

/** Drawn, and what is said of the chosen file on the start screen brought into sight, once (launch-lane7, 2026-12-30: that plate is shorter while the file is read, its place jumped to the top, and on a phone held sideways the answer stood under the edge). */
const tell = () => { const now = back; P.draw(); if (now) globalThis.requestAnimationFrame?.(() => { if (back === now) document.querySelector('[data-recovery="panel"]')?.scrollIntoView({ block: 'nearest' }); }); };
/** A file was chosen on the start screen or in the card: whose village it is, or why it cannot be used. In this order, so that a file that does not hold what it says never asks the world anything. */
async function openFile(file) {
  const now = back = { busy: true }, end = x => { if (back === now) { back = x; tell(); } };
  tell();
  try {
    const f = await read(file); if (!f.ok) return end({ code: f.code });
    const pair = await K.pairOf(f.key, f.village).catch(e => { log(e); return undefined; });   // (it overwrites the key, whatever comes of it)
    if (F.otherWorld(f, world())) return end({ code: 'RecoveryOtherWorld' });
    if (!pair) return end({ code: pair === null ? 'RecoveryNotItsKey' : 'BrowserKeyNoEd25519' });
    let v; try { v = await K.villages(P.scope()); } catch (e) { log(e); return end({ code: e?.code === 'RecoveryNewer' ? 'RecoveryNewer' : 'BrowserKeyNoIndexedDB' }); }
    const here = v.open?.address === f.village && !v.open.bad;   // (open in this browser's store; not on this page when it forgot which key it used)
    if (here && own() === f.village) return end({ code: 'RecoveryHere' });
    const me = await P.me(f.village); if (!me.ok || !me.citizen) return end({ code: me.ok || me.code === 'NotFound' ? 'RecoveryNobody' : 'RecoveryUnread' });
    end({ village: f.village, pair, was: v.open, here, page: F.otherPage(f, location.origin), nation: me.citizen.faction, home: me.holdings?.[0] ?? null });
  } catch (e) { log(e); end({ code: 'RecoveryNoRead' }); }
}
/** 「この村に戻る」: the keys are kept, the page becomes that village's, and this device the one that moves it: all with this one press. */
async function goBack() {
  const b = back; if (!b?.village || b.going) return;
  b.wait = moving(); if (b.wait) return;
  b.going = true; P.draw();
  try {
    if (!b.here && !await K.openVillage(P.scope(), b.village, { was: b.was, seen: seen(), pair: b.pair })) { back = { code: 'RecoveryMoved' }; return; }
    if (P.kept()) { P.reload(); return; }   // (a page has one such key: that village's page begins anew, and says there who moves it)
    await P.adopt(await P.open()); back = null;
    const from = elsewhere(); if (from) await take(from);
  } catch (e) { log(e); back = { code: 'BrowserKeyFailed' }; } finally { b.going = false; tell(); }
}
async function openOther(address) {
  if (working || !mine) return;
  if (moving()) { said = 'RecoveryWait'; return; }
  working = true; said = null; P.draw();
  try { if (await K.openVillage(P.scope(), address, { was: mine.open, seen: seen() })) P.reload(); else said = 'RecoveryMoved'; } catch (e) { log(e); said = 'BrowserKeyFailed'; } finally { working = false; P.draw(); }
}

/** What became of the chosen file; null when none was chosen. `plate`: on the dark plate of the start screen. */
function answer(plate = false) {
  const cls = plate ? 'nc-early' : '', small = plate ? 'btn small' : 'btn', line = x => html`<p class="${cls}">${x}</p>`;
  if (!back) return null;
  if (back.busy) return html`<p class="${cls}" role="status" data-recovery-file="busy">${L`ファイルを確かめています…`}</p>`;
  if (back.code) return html`${refused(back.code)}<div class="actions">${button('open', L`ほかのファイルを選ぶ`, { cls: small })}${button('stop', L`やめる`, { cls: small })}</div>`;
  const nation = P.factionName(back.nation), anew = P.kept() !== null;
  return html`<p class="${cls}" role="status" data-recovery-file="${back.home ? 'village' : 'nobody-home'}"><strong>${back.home ? L`${nameOf(back.home)}（${nation}）に戻りますか？` : L`${nation}の住民に戻りますか？いまは村がありません。`}</strong></p>
    ${line(anew ? L`開いたあと、「この端末で動かす」を押すと、この端末から動かせます。そのとき前の端末（またはブラウザ）は、見るだけになります。` : L`戻ると、この端末から動かせます。前の端末（またはブラウザ）は、見るだけになります。`)}
    ${line(back.home ? L`このファイルを作った人や、前の端末を持っている人も、この村を動かせます。端末を手放すときは、そのブラウザの WYLLS のデータを消してください。` : L`このファイルを作った人や、前の端末を持っている人も、この住民を動かせます。端末を手放すときは、そのブラウザの WYLLS のデータを消してください。`)}
    ${back.page === null ? '' : html`<p class="callout addr" data-recovery-page="other">${back.page ? L`このファイルは、別のアドレス（${back.page}）で保存されました。覚えのないアドレスなら、この村は、ほかの人にも動かせるかもしれません。` : L`このファイルを保存したアドレスは、読めませんでした。自分で保存した覚えのないファイルなら、この村は、ほかの人にも動かせるかもしれません。`}</p>`}
    ${line(L`名前や地図の印、メモは、前のブラウザに残ります。`)}
    ${own() ? line(L`いま開いている村も、このブラウザに残ります。村のタブの「この村の鍵」から開けます。`) : ''}
    ${back.wait ? refused('RecoveryWait') : ''}
    <div class="actions">${button('back', back.going ? L`戻っています…` : back.home ? L`この村に戻る` : L`この住民に戻る`, { cls: plate ? 'btn primary nc-btn' : 'btn primary', ic: 'home', off: !!back.going })}${button('stop', L`やめる`, { cls: small, off: !!back.going })}</div>`;
}

// ------------------------------------------------------------------ the places on the page

/** Whether the start screen is that of somebody who could come back here: no wallet is connected. */
const here = () => !P.FS.wallet || P.key() !== null;
/** The start screen's plate while a file is being looked at (screens/join.mjs renderNations), in place of the start button; null: the plate as it is. */
export const panel = () => { const a = here() ? answer(true) : null; return a && html`<div class="nc-guest" data-recovery="panel">${a}</div>`; };
/** … and the quiet button on it otherwise. */
export const way = () => (here() ? html`<div class="nc-guest" data-recovery="way">${button('open', L`復元ファイルで戻る`, { cls: 'btn small nc-guest-alt', ic: 'return' })}</div>` : '');
/** Under the first card of a new village (screens/join.mjs renderGrant). */
export function first() {
  const m = own() && look();
  return m && (m.state === 'copy' ? P.noPrize() : m.state === 'checked' && step === 'checked') ? html`<div data-recovery="first">${m.state === 'copy' ? saving(true) : fileText(m)}</div>` : '';
}
/** At the top of the village tab: another device moves this village; or, from the second day on, its file was never saved and checked (whether the browser kept a file that was saved, the page cannot know). */
export function top() {
  const n = note(); if (n) return html`<p class="callout">${n}</p>`;
  const m = own() && look();
  return m?.state === 'copy' && step === null && P.noPrize() && Date.now() - m.at > DAY_MS ? html`<p class="callout" data-recovery-remind="1">${L`この村の復元ファイルは、保存して確かめるところまで、まだ終わっていません。`} ${button('show', L`続ける`, { cls: 'btn small' })}</p>` : '';
}
/** At the end of the village tab: 「この村の鍵」. */
export function card() {
  const m = own() && look(); if (!m) return '';
  return html`<section class="vcard" aria-labelledby="v-key" data-recovery-card="${m.state}">${P.cardHead({ id: 'v-key', ic: 'lock', title: L`この村の鍵` })}
    ${fileText(m)}${m.state === 'copy' && P.noPrize() ? '' : refused(said)}
    ${m.also.length ? html`<h4 class="c-label"><span>${L`このブラウザにある、ほかの村`}</span></h4>${m.also.map(x => html`<div class="actions"><span>${nameOf(x.seen) ?? L`場所は、開くと分かります`}</span>${button('other', L`この村を開く`, { cls: 'btn small', at: x.address, off: working })}</div>`)}` : ''}
    ${answer() ?? html`<div class="actions">${button('open', L`別の村を復元ファイルで開く`, { cls: 'btn small' })}</div>`}</section>`;
}

const DO = { save: () => save(false), share: () => save(true), check: () => choose(check), open: () => choose(openFile), stop: () => { back = null; }, back: goBack, take: () => { ask = true; }, leave: () => { ask = false; }, yes: takeOver, other: d => openOther(String(d.at)),
  show: () => { document.querySelector('[data-recovery-card]')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); } };
/** A press on any of its buttons (`data-do`). → what it does, to its end. */
export function act(d) { const p = DO[d?.do]?.(d); tell(); return p; }

/** Called once all of it is here (frecovery-load.mjs): the places are filled in `into`, which the page reads as `FS.recovery`. */
export function arrive(into, page, form, keys) {
  [P, F, K, html, icon] = [page, form, keys, page.html, page.icon];
  K.use(page.parts); Object.assign(into, { panel, way, first, top, card, note, elsewhere, stale, act, offered: P.noPrize });
}
