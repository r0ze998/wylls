// An online match's seats. Pure: no clock, no network, no DOM.
// Six nations. A person asks for one; the assignment is settled when the match starts.
// Empty seats are not people. Nothing here is a name, a ping, or a line about someone joining or leaving.

export const SEATS = 6;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** A room code, six letters, no 0/O or 1/I. */
export function roomCode(rand = () => globalThis.crypto.getRandomValues(new Uint32Array(1))[0]) {
  let s = '';
  for (let i = 0; i < 6; i++) s += ALPHABET[Math.abs(rand()) % ALPHABET.length];
  return s;
}

export function validCode(code) {
  return typeof code === 'string' && /^[A-HJ-NP-Z2-9]{4,12}$/.test(code);
}

/**
 * Who sits where. `peers`: `{id, pref, at}` in the order they arrived (`at`, then id).
 * A preference that is free is kept. Anything else gets the lowest free nation.
 * At most six. → `[{id, nation}]`.
 */
export function assignSeats(peers) {
  const list = [...(peers ?? [])].filter(p => p && typeof p.id === 'string').sort((a, b) => (a.at - b.at) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const taken = new Set();
  const out = [];
  for (const p of list) {
    if (out.length >= SEATS) break;
    let n = Number.isInteger(p.pref) && p.pref >= 0 && p.pref < SEATS && !taken.has(p.pref) ? p.pref : null;
    if (n === null) n = [0, 1, 2, 3, 4, 5].find(x => !taken.has(x));
    taken.add(n);
    out.push({ id: p.id, nation: n });
  }
  return out;
}

/**
 * What the lobby may show. A count and a wait. No nation, no person, no connection.
 * `leftMs` is only while people can still sit down.
 */
export function lobbyView({ phase = 'lobby', seated = 0, leftMs = 0 } = {}) {
  return { phase: phase === 'play' ? 'play' : phase === 'closed' ? 'closed' : 'lobby', seated: Math.max(0, Math.min(SEATS, seated | 0)), capacity: SEATS, leftMs: phase === 'lobby' ? Math.max(0, Math.ceil(leftMs / 1000)) : null };
}

const COPY = {
  en: {
    open: 'Play online', quick: 'Quick join', fresh: 'New match', join: 'Join', alone: 'Play alone',
    title: 'Online match', code: 'Match code', copy: 'Copy link', copied: 'Link copied',
    seats: (n, of) => `${n} / ${of} seated`, soon: s => `Starts in ${s}s`, you: n => `You are ${n}`,
    full: 'This match is full.', closed: 'This match has already started.',
    hint: 'Empty seats are filled when the match starts. Who is who stays hidden until the end.',
    pick: 'Choose a nation', orders: 'Your orders', ally: 'Ally', truce: 'Truce', betray: 'Betray',
    march: 'March on their castle', accept: 'Accept', decline: 'Decline',
    loose: 'Loose', steady: 'Steady', close: 'Close',
    offer: n => `Offer from ${n}`,
  },
  ja: {
    open: 'いっしょに戦う', quick: '空いている戦いに入る', fresh: '新しい戦い', join: '入る', alone: 'ひとりで戦う',
    title: 'みんなの戦い', code: '合い言葉', copy: 'リンクを写す', copied: '写しました',
    seats: (n, of) => `${n} / ${of} 席`, soon: s => `あと ${s} 秒で始まります`, you: n => `あなたは${n}`,
    full: 'この戦いは満席です。', closed: 'この戦いはすでに始まっています。',
    hint: '空いた席は開戦のときに埋まります。誰が誰かは、最後まで分かりません。',
    pick: '国を選ぶ', orders: 'あなたの命令', ally: '同盟', truce: '停戦', betray: '裏切り',
    march: 'その旗城へ進む', accept: '受ける', decline: '断る',
    loose: 'ゆるく', steady: 'ふつう', close: '固く',
    offer: n => `${n}からの申し出`,
  },
};

export const onlineCopy = lang => COPY[lang === 'ja' ? 'ja' : 'en'];

/** Words that would say who is a person, or that someone connected. The lobby and the order bar must not match. */
const banned = (a, b) => a + b;
export const LEAK = new RegExp(String.raw`\b(ping|latency|joined the|has left|disconnected|reconnect|humans?)\b|` + banned('A', 'I') + '|' + banned('ボ', 'ット') + '|人間|参加しました|退出し', 'i');
