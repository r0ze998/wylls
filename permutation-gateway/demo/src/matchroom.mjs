// (online-match, rebuilt from #761 by the Cursor agent) An online match's seats and words. Pure: no clock, no network, no DOM.
// Six nations. A person asks for one; the assignment is settled when the match starts. Empty seats are the built-in
// rulers. Nothing here is a person's name, a ping, or a line about someone joining or leaving.

export const SEATS = 6;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/** A match code: 4–12 letters and digits, no 0 / O / 1 / I. The same rule everywhere a code is read (the address too). */
export const CODE_RE = /^[A-HJ-NP-Z2-9]{4,12}$/;
/** A peer id: what a browser calls itself in a room (random, per tab; sessionStorage). */
export const PEER_RE = /^[A-HJ-NP-Z2-9]{6,16}$/;

/** A match code, six letters (30 bits: a code is a door, not a secret — anyone who has it can join). */
export function roomCode(rand = () => globalThis.crypto.getRandomValues(new Uint32Array(1))[0]) {
  let s = '';
  for (let i = 0; i < 6; i++) s += ALPHABET[Math.abs(rand()) % ALPHABET.length];
  return s;
}
/** A peer id, ten letters. */
export function peerCode(rand) {
  return roomCode(rand) + roomCode(rand).slice(0, 4);
}

export const validCode = code => typeof code === 'string' && CODE_RE.test(code);
export const validPeer = id => typeof id === 'string' && PEER_RE.test(id);

/**
 * Who sits where. `peers`: `{id, pref, at}`. Sorted by arrival (`at`, then id). A preference that is free is kept;
 * anything else gets the lowest free nation. At most six. → `[{id, nation}]`.
 */
export function assignSeats(peers) {
  const list = [...(peers ?? [])].filter(p => p && validPeer(p.id) && Number.isFinite(p.at)).sort((a, b) => (a.at - b.at) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const taken = new Set(), out = [], seen = new Set();
  for (const p of list) {
    if (out.length >= SEATS || seen.has(p.id)) continue;
    seen.add(p.id);
    let n = Number.isInteger(p.pref) && p.pref >= 0 && p.pref < SEATS && !taken.has(p.pref) ? p.pref : null;
    if (n === null) n = [0, 1, 2, 3, 4, 5].find(x => !taken.has(x));
    taken.add(n);
    out.push({ id: p.id, nation: n });
  }
  return out;
}

/** What the lobby may show: a count and a wait. No nation, no person. `leftMs` only while people can still sit down. */
export function lobbyView({ phase = 'lobby', seated = 0, leftMs = 0 } = {}) {
  return { phase: phase === 'play' ? 'play' : phase === 'closed' ? 'closed' : 'lobby', seated: Math.max(0, Math.min(SEATS, seated | 0)), capacity: SEATS, leftMs: phase === 'lobby' ? Math.max(0, Math.ceil(leftMs / 1000)) : null };
}

const COPY = {
  en: {
    open: 'Play online', quick: 'Quick join', fresh: 'New match', join: 'Join', alone: 'Play alone',
    gate: code => `Online match ${code}`, gateJoin: 'Join this match', gateNote: 'Nothing is sent until you join.',
    title: 'Online match', code: 'Match code', copy: 'Copy link', start: 'Start now', copied: 'Link copied', looking: 'Looking for a match…',
    // (owner r0ze 2026-12-16 00:53, Q-OM-5 (a): the one privacy line, in the menu and on the Join gate)
    privacy: 'Finds players through public servers; players in your match can see your IP address.',
    seats: (n, of) => `${n} / ${of} seated`, soon: s => `Starts in ${s}s`, you: n => `You are ${n}`,
    // (room-outofstep, owner Q-RGD-1 a) this browser's world still stepped differently after its one reload
    outOfStep: 'This match fell out of step on this device.',
    closed: 'This match has already started.', badCode: 'A match code is 4–12 letters and digits.',
    hint: 'Empty seats are filled when the match starts. Who is who stays hidden until the end.',
    pick: 'Choose a nation', orders: 'Your orders', ally: 'Ally', truce: 'Truce', betray: 'Betray',
    march: 'March on their castle', accept: 'Accept', decline: 'Decline',
    loose: 'Loose', steady: 'Steady', close: 'Close',
    offer: n => `Offer from ${n}`, onlineOnly: 'In an online match this order goes through "Your orders".',
    // (verify-pr776, D-verify-pr774-3) the room's own answers that the page's refusal words (fi18n failureText) do not know
    // (room-inflight, D-verify-pr776-2) one of your queued orders the turn step refused (its words after the colon)
    stepNo: why => `An order of yours was refused when the turn came: ${why}`,
    // (room-polish, D-verify-pr780-2) no answer within the wait: the order may still land, so the words do not ask for it again;
    // its late answer is said with lateOk / lateNo
    lateOk: 'An order of yours that had no answer has arrived. It waits for the turn.',
    lateNo: why => `An order of yours that had no answer was refused: ${why}`,
    said: { NoReply: 'No answer from the match yet. The order may still arrive: Your orders will say when it does.', NotYours: 'That order is not yours to give.', Full: 'This match takes no more orders.', NotStarted: 'The match has not started, or it is over.' },
  },
  ja: {
    open: 'いっしょに戦う', quick: '空いている戦いに入る', fresh: '新しい戦い', join: '入る', alone: 'ひとりで戦う',
    gate: code => `みんなの戦い ${code}`, gateJoin: 'この戦いに入る', gateNote: '入るまで、何も送りません。',
    title: 'みんなの戦い', code: '合い言葉', copy: 'リンクを写す', start: '今すぐ始める', copied: '写しました', looking: '戦いを探しています…',
    privacy: '公開のサーバーで相手を探します。同じ戦いの人にはあなたの IP アドレスが見えます。',
    seats: (n, of) => `${n} / ${of} 席`, soon: s => `あと ${s} 秒で始まります`, you: n => `あなたは${n}`,
    outOfStep: 'この端末では、この戦いがずれてしまいました。',
    closed: 'この戦いはすでに始まっています。', badCode: '合い言葉は 4〜12 文字の英字と数字です。',
    hint: '空いた席は開戦のときに埋まります。誰が誰かは、最後まで分かりません。',
    pick: '国を選ぶ', orders: 'あなたの命令', ally: '同盟', truce: '停戦', betray: '裏切り',
    march: 'その旗城へ進む', accept: '受ける', decline: '断る',
    loose: 'ゆるく', steady: 'ふつう', close: '固く',
    offer: n => `${n}からの申し出`, onlineOnly: 'みんなの戦いでは、この命令は「あなたの命令」から出します。',
    stepNo: why => `ターンが来たとき、あなたの命令が断られました：${why}`,
    lateOk: '返事のなかったあなたの命令が届きました。ターンを待っています。',
    lateNo: why => `返事のなかったあなたの命令は断られました：${why}`,
    said: { NoReply: '戦いから返事がまだありません。命令はあとで届くかもしれません。届いたら「あなたの命令」でお知らせします。', NotYours: 'その命令は、あなたからは出せません。', Full: 'この戦いには、もう命令を入れられません。', NotStarted: '戦いはまだ始まっていないか、もう終わっています。' },
  },
};

export const onlineCopy = lang => COPY[lang === 'ja' ? 'ja' : 'en'];
