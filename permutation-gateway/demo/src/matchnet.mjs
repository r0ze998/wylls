// (online-match, rebuilt from #761 by the Cursor agent) How browsers share a room without a server of ours.
//   same computer   a BroadcastChannel (tabs of this browser on this computer; nothing leaves the computer);
//   other computers WebRTC data channels. The offer / answer is carried by public WebTorrent trackers (wss://) — the
//                   way WebTorrent and trystero (github.com/dmotz/trystero, "torrent" strategy) find peers: each room is a
//                   20-byte info_hash, offers ride on the tracker's `announce`, the answer comes back the same way.
// Nothing here runs until matchplay.mjs opens a transport (the person pressed Play online's New match / Join / Quick join).
//
// What leaves the browser, and to whom (README "Play online"):
//   - the trackers (third parties) see this browser's IP address, a hash of the match code (not the code), and the
//     offer / answer ENCRYPTED with a key from the match code (AES-GCM, as trystero does): they cannot read the network
//     addresses inside them;
//   - the STUN servers (Google, Cloudflare) see the IP address (WebRTC asks them for the public address);
//   - every other browser in the match sees this browser's IP address (a direct WebRTC link), and the game's messages.
//
// Every message is checked here before matchplay.mjs sees it: a JSON object under MAX_CHARS, this room's, a string id
// (a repeat is dropped), and at most RATE messages a sender in RATE_MS (more are dropped). A WebRTC channel is bound to
// the peer that first spoke on it (a message claiming another peer is dropped), and a peer id belongs to ONE live link:
// a second link claiming an id another link holds is dropped while that link is open and spoke in the last 10 s. No eval,
// no HTML.

export const TRACKERS = Object.freeze(['wss://tracker.openwebtorrent.com', 'wss://tracker.webtorrent.dev']);
export const STUN = Object.freeze(['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478']);
/** The largest message (characters): a reload's catch-up carries the whole list of orders. */
export const MAX_CHARS = 200_000;
/** At most RATE messages a sender in RATE_MS. */
export const RATE = 60, RATE_MS = 5_000;
const MAX_PCS = 12, MAX_CHANNELS = 8, OFFER_MS = 4_000, STALE_MS = 25_000;

const enc = new TextEncoder(), dec = new TextDecoder();
const rnd = n => { const a = new Uint8Array(n); globalThis.crypto.getRandomValues(a); return a; };
const bin = bytes => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return s; };
const b64 = bytes => btoa(bin(bytes));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const PRINT = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
const token = n => Array.from(rnd(n), b => PRINT[b % PRINT.length]).join('');

/** The room's tracker info_hash (20 bytes as a binary string) and its SDP key — both from the match code, different salts. */
export async function roomKeys(room) {
  const h = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', enc.encode('wylls-room-v2:' + room)));
  const k = await globalThis.crypto.subtle.digest('SHA-256', enc.encode('wylls-sdp-v2:' + room));
  const key = await globalThis.crypto.subtle.importKey('raw', k, 'AES-GCM', false, ['encrypt', 'decrypt']);
  return { infoHash: bin(h.slice(0, 20)), key };
}
async function seal(key, text) {
  const iv = rnd(12), ct = new Uint8Array(await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(text)));
  return `${b64(iv)}.${b64(ct)}`;
}
async function open(key, sealed) {
  if (typeof sealed !== 'string' || sealed.length > 20_000) throw new Error('bad');
  const [iv, ct] = sealed.split('.');
  return dec.decode(await globalThis.crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, key, unb64(ct)));
}

/** A per-sender rate check: `ok(sender)` true while the sender is under RATE messages in the last RATE_MS. */
export function rateGate({ rate = RATE, ms = RATE_MS, now = () => Date.now() } = {}) {
  const seen = new Map();
  return {
    ok(sender) {
      const t = now(), k = String(sender), list = (seen.get(k) ?? []).filter(x => t - x < ms);
      if (list.length >= rate) { seen.set(k, list); return false; }
      list.push(t); seen.set(k, list);
      if (seen.size > 256) seen.delete(seen.keys().next().value);
      return true;
    },
  };
}

/**
 * A raw message → the parsed object, or null: a string under MAX_CHARS (or an object from a BroadcastChannel), parsed
 * as JSON, a plain object, this room's, with a string id of up to 32 characters and a string `t` of up to 16.
 */
export function parseMessage(raw, room) {
  let msg = raw;
  if (typeof raw === 'string') {
    if (raw.length > MAX_CHARS) return null;
    try { msg = JSON.parse(raw); } catch { return null; }
  } else {
    try { if (JSON.stringify(raw).length > MAX_CHARS) return null; } catch { return null; }
  }
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return null;
  if (msg.room !== room || typeof msg.id !== 'string' || msg.id.length < 1 || msg.id.length > 32) return null;
  if (typeof msg.t !== 'string' || msg.t.length > 16) return null;
  return msg;
}

function iceDone(pc) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise(res => {
    const t = setTimeout(res, 2500);
    pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); res(); } });
  });
}

/** The tracker swarm for `room`: `deliver(raw, sender)` gets every channel message; `send(text)` writes to every open channel. */
function openWebRTC(room, deliver, trackers, iceServers, onGone = () => {}) {
  if (typeof WebSocket !== 'function' || typeof RTCPeerConnection !== 'function') return { send() {}, sendTo() {}, close() {}, stats: () => ({ trackers: 0, channels: 0 }) };
  const self = token(20);
  const channels = new Map();      // remote peer_id → data channel (one each)
  const pcs = new Map();           // offer id / answer key → {pc, at}
  const sockets = [];
  let closed = false, keys = null, opened = 0;
  const track = obj => {
    if (!keys || closed) return;
    const text = JSON.stringify({ action: 'announce', info_hash: keys.infoHash, peer_id: self, downloaded: 0, uploaded: 0, left: 1, numwant: 8, ...obj });
    for (const ws of sockets) if (ws.readyState === 1) { try { ws.send(text); } catch { /* the tracker went away */ } }
  };
  const wire = (dc, remote) => {
    if (closed || channels.has(remote) || channels.size >= MAX_CHANNELS) { try { dc.close(); } catch { /* gone */ } return; }
    channels.set(remote, dc);
    dc.onmessage = ev => deliver(typeof ev.data === 'string' ? ev.data : null, `rtc:${remote}`);
    dc.onclose = () => { if (channels.get(remote) === dc) { channels.delete(remote); onGone(`rtc:${remote}`); } };
  };
  const drop = id => { const x = pcs.get(id); if (x) { pcs.delete(id); try { x.pc?.close(); } catch { /* gone */ } } };
  const tidy = () => { const t = Date.now(); for (const [id, x] of pcs) if (!x.linked && t - x.at > STALE_MS) drop(id); };
  const answer = async msg => {
    const remote = msg.peer_id;
    if (typeof remote !== 'string' || remote.length !== 20 || remote === self || channels.has(remote) || pcs.size >= MAX_PCS || typeof msg.offer_id !== 'string' || msg.offer_id.length > 40) return;
    // (the same offer comes through every tracker: answered once — a second answer would make the offerer drop the link)
    const id = `a:${remote}:${msg.offer_id}`;
    if (pcs.has(id)) return;
    pcs.set(id, { pc: null, at: Date.now() });
    let sdp;
    try { sdp = await open(keys.key, msg.offer?.sdp); } catch { pcs.delete(id); return; }   // not this room's (or not ours): ignored
    const pc = new RTCPeerConnection({ iceServers });
    pcs.get(id).pc = pc;
    pc.ondatachannel = e => { const x = pcs.get(id); if (x) x.linked = true; wire(e.channel, remote); };
    try {
      await pc.setRemoteDescription({ type: 'offer', sdp });
      await pc.setLocalDescription(await pc.createAnswer());
      await iceDone(pc);
      track({ answer: { type: 'answer', sdp: await seal(keys.key, pc.localDescription.sdp) }, offer_id: msg.offer_id, to_peer_id: remote });
    } catch { drop(id); }
  };
  const offer = async () => {
    if (closed || channels.size >= MAX_CHANNELS - 1 || pcs.size >= MAX_PCS) return;
    const pc = new RTCPeerConnection({ iceServers }), id = token(20);
    pcs.set(id, { pc, at: Date.now() });
    const dc = pc.createDataChannel('wylls', { ordered: true });
    try {
      await pc.setLocalDescription(await pc.createOffer());
      await iceDone(pc);
      track({ offers: [{ offer: { type: 'offer', sdp: await seal(keys.key, pc.localDescription.sdp) }, offer_id: id }] });
    } catch { drop(id); return; }
    pcs.get(id).dc = dc;
  };
  const onAnswer = async msg => {
    const x = pcs.get(msg.offer_id), remote = msg.peer_id;
    if (!x || !x.dc || x.linked || typeof remote !== 'string' || remote.length !== 20 || remote === self || channels.has(remote)) return;
    let sdp;
    try { sdp = await open(keys.key, msg.answer?.sdp); } catch { return; }
    x.linked = true;   // (set before the await: a second answer to this offer, through the other tracker, is ignored)
    try {
      await x.pc.setRemoteDescription({ type: 'answer', sdp });
      x.dc.onopen = () => wire(x.dc, remote);
    } catch { drop(msg.offer_id); }
  };
  const connect = url => {
    if (closed) return;
    let ws;
    try { ws = new WebSocket(url); } catch { return; }
    sockets.push(ws);
    ws.onopen = () => { opened++; track({ offers: [] }); };
    ws.onmessage = ev => {
      if (typeof ev.data !== 'string' || ev.data.length > 60_000) return;
      let msg; try { msg = JSON.parse(ev.data); } catch { return; }
      if (!msg || typeof msg !== 'object' || msg.info_hash !== keys?.infoHash) return;
      if (msg.offer) answer(msg).catch(() => {});
      else if (msg.answer) onAnswer(msg).catch(() => {});
    };
    ws.onclose = () => { const i = sockets.indexOf(ws); if (i >= 0) sockets.splice(i, 1); if (!closed) setTimeout(() => connect(url), 5_000); };
    ws.onerror = () => { try { ws.close(); } catch { /* gone */ } };
  };
  let timer = null;
  roomKeys(room).then(k => {
    keys = k;
    if (closed) return;
    for (const url of trackers) connect(url);
    timer = setInterval(() => { tidy(); offer().catch(() => {}); }, OFFER_MS);
    setTimeout(() => offer().catch(() => {}), 600);
  }).catch(() => {});
  return {
    send(text) { for (const dc of channels.values()) if (dc.readyState === 'open') { try { dc.send(text); } catch { /* closing */ } } },
    /** Only to the channels in `vias` ('rtc:<remote>'). */
    sendTo(text, vias) { for (const [remote, dc] of channels) if (vias.has(`rtc:${remote}`) && dc.readyState === 'open') { try { dc.send(text); } catch { /* closing */ } } },
    close() { closed = true; if (timer) clearInterval(timer); for (const ws of sockets) { try { ws.close(); } catch { /* gone */ } } for (const id of [...pcs.keys()]) drop(id); for (const dc of channels.values()) { try { dc.close(); } catch { /* gone */ } } channels.clear(); },
    stats: () => ({ trackers: opened, channels: channels.size }),
  };
}

/** (B-2) A peer id belongs to ONE live link: another link claiming it is dropped until that link has closed or been silent this long. */
export const LIVE_MS = 10_000;

/**
 * A room's transport. `mode`: 'local' — this computer only (BroadcastChannel; the same-computer test runs); 'auto' — that
 * and WebRTC through the trackers. `onMessage(msg, from)`: a checked message and who sent it ('<peer>' for a WebRTC link,
 * bound to that link, or 'bc:<msg.peer>' on this computer). Messages are objects; each gets an id; a repeat is dropped.
 * (B-2, verify-online-match: #765 first bound a link to the first peer id it carried but let a SECOND link claim an id
 *  that was already live — anyone with the code could speak as another person or as the clock. Now one live link per
 *  peer id: a link (or this computer's channel) claiming an id another link holds is dropped while that link is open
 *  and has spoken in the last LIVE_MS; a reload takes its id back once the old link closed or fell silent.)
 * `send(msg, {to})`: `to` (peer ids) limits the WebRTC links it goes to; this computer's channel always hears it.
 */
export function openTransport({ room, mode = 'auto', onMessage, trackers = TRACKERS, stun = true, now = () => Date.now() }) {
  const seen = new Map(), gate = rateGate(), bound = new Map(), owner = new Map(), open = new Set();
  let closed = false;
  const remember = id => { seen.set(id, 1); if (seen.size > 5000) seen.delete(seen.keys().next().value); };
  const live = o => !!o && (o.via === 'bc' || open.has(o.via)) && now() - o.last < LIVE_MS;
  /** Whether link `via` may speak as `peer` now (and record it). */
  const claim = (via, peer) => {
    const o = owner.get(peer);
    if (o && o.via !== via && live(o)) return false;
    owner.set(peer, { via, last: now() });
    if (owner.size > 256) owner.delete(owner.keys().next().value);
    return true;
  };
  const deliver = (raw, via) => {
    if (closed) return;
    const msg = parseMessage(raw, room);
    if (!msg || seen.has(msg.id)) return;
    const peer = typeof msg.peer === 'string' ? msg.peer : null;
    if (via.startsWith('rtc:')) {
      open.add(via);
      const was = bound.get(via);
      if (was !== undefined && was !== peer) return;        // a link speaks for one peer
      if (peer === null || !claim(via, peer)) return;        // ... and only for an id no other live link holds
      if (was === undefined) bound.set(via, peer);
    } else if (peer !== null && !claim('bc', peer)) return;
    const sender = via.startsWith('rtc:') ? peer : `bc:${peer ?? '?'}`;
    if (!gate.ok(sender)) return;
    remember(msg.id);
    try { onMessage(msg, sender); } catch { /* a bad message ends here */ }
  };
  const gone = via => { open.delete(via); bound.delete(via); for (const [p, o] of owner) if (o.via === via) owner.delete(p); };
  let bc = null;
  if (typeof BroadcastChannel === 'function') {
    try { bc = new BroadcastChannel('wylls-m2-' + room); bc.onmessage = e => deliver(e.data, 'bc'); } catch { bc = null; }
  }
  // (`stun` false: no STUN server is asked — `?ice=none`, a same-computer test run; links on one computer still form)
  const rtc = mode === 'local' ? null : openWebRTC(room, deliver, trackers, stun ? STUN.map(urls => ({ urls })) : [], gone);
  return {
    send(msg, { to = null } = {}) {
      if (closed) return;
      const full = { ...msg, room, id: token(16) };
      remember(full.id);
      let text;
      try { text = JSON.stringify(full); } catch { return; }
      if (text.length > MAX_CHARS) return;
      try { bc?.postMessage(full); } catch { /* closed */ }
      try {
        if (to) { const want = new Set(to); rtc?.sendTo(text, new Set([...bound].filter(([, p]) => want.has(p)).map(([v]) => v))); }
        else rtc?.send(text);
      } catch { /* not open yet */ }
    },
    close() { closed = true; try { bc?.close(); } catch { /* closed */ } rtc?.close(); },
    stats: () => ({ local: !!bc, ...(rtc ? rtc.stats() : { trackers: 0, channels: 0 }) }),
    /** (tests) the delivery door, as a link would use it. */
    _deliver: deliver, _gone: gone,
  };
}
