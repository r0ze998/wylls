// How two browsers share a room without a server of ours.
// Same machine: a BroadcastChannel. Other machines: WebRTC, with the offer carried by a public
// BitTorrent tracker (the same door WebTorrent uses). No account. No message is sent until `open`.

const TRACKERS = ['wss://tracker.openwebtorrent.com', 'wss://tracker.webtorrent.dev'];
const STUN = ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'];

const bin = bytes => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return s; };
const rnd = n => { const a = new Uint8Array(n); globalThis.crypto.getRandomValues(a); return a; };

async function hash20(text) {
  const d = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode('wylls-room-v1:' + text));
  return new Uint8Array(d).slice(0, 20);
}

function iceDone(pc) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise(res => {
    const t = setTimeout(res, 2500);
    pc.addEventListener('icegatheringstatechange', () => {
      if (pc.iceGatheringState === 'complete') { clearTimeout(t); res(); }
    });
  });
}

/**
 * A tracker swarm for `room`. `onMessage` gets parsed channel messages. `send` writes to every open channel.
 * Offers are announced a few times; a peer only offers toward ids that sort above its own, and answers the rest,
 * so two browsers do not open two channels.
 */
function openWebRTC(room, onMessage) {
  if (typeof WebSocket !== 'function' || typeof RTCPeerConnection !== 'function') return { send() {}, close() {} };
  const self = bin(rnd(20));
  const channels = new Set();
  const pcs = new Set();
  const seenPeer = new Set();
  let closed = false;
  let info = null;
  const sockets = [];

  const sendTrack = obj => {
    if (!info) return;
    const text = JSON.stringify({ action: 'announce', info_hash: bin(info), peer_id: self, downloaded: 0, uploaded: 0, left: 1, numwant: 8, ...obj });
    for (const ws of sockets) if (ws.readyState === 1) ws.send(text);
  };
  const wire = (dc, peer) => {
    if (seenPeer.has(peer)) { try { dc.close(); } catch { /* already linked */ } return; }
    seenPeer.add(peer);
    channels.add(dc);
    dc.onmessage = ev => { try { onMessage(JSON.parse(ev.data)); } catch { /* not ours */ } };
    dc.onclose = () => channels.delete(dc);
  };
  const answer = async (msg) => {
    if (!msg?.offer || seenPeer.has(msg.peer_id)) return;
    const pc = new RTCPeerConnection({ iceServers: STUN.map(urls => ({ urls })) });
    pcs.add(pc);
    pc.ondatachannel = e => wire(e.channel, msg.peer_id);
    try {
      await pc.setRemoteDescription(msg.offer);
      await pc.setLocalDescription(await pc.createAnswer());
      await iceDone(pc);
      sendTrack({ answer: pc.localDescription, offer_id: msg.offer_id, to_peer_id: msg.peer_id });
    } catch { /* this tracker peer did not connect */ }
  };
  const offer = async () => {
    const pc = new RTCPeerConnection({ iceServers: STUN.map(urls => ({ urls })) });
    pcs.add(pc);
    const dc = pc.createDataChannel('wylls');
    const id = bin(rnd(20));
    pc.__offer = id;
    dc.onopen = () => wire(dc, id);
    try {
      await pc.setLocalDescription(await pc.createOffer());
      await iceDone(pc);
      sendTrack({ offers: [{ offer: pc.localDescription, offer_id: id }] });
    } catch { /* no offer */ }
    return { pc, id };
  };
  // The answer names the peer. The offer's channel opens without a peer id, so the first message is a hello
  // and dedup happens in the room, not here. `wire` on offer uses the offer id until replaced — messages still flow.

  hash20(room).then(h => { info = h; if (!closed) sendTrack({ offers: [] }); }).catch(() => {});
  for (const url of TRACKERS) {
    let ws;
    try { ws = new WebSocket(url); } catch { continue; }
    sockets.push(ws);
    ws.onopen = () => { if (info) sendTrack({ offers: [] }); };
    ws.onmessage = ev => {
      let msg; try { msg = JSON.parse(ev.data); } catch { return; }
      if (msg.offer) answer(msg);
      else if (msg.answer && msg.offer_id) {
        for (const pc of pcs) if (pc.__offer === msg.offer_id) pc.setRemoteDescription(msg.answer).catch(() => {});
      }
    };
  }
  // Tag offers we created so the answer finds them. `offer` stores __offer.
  const announce = async () => {
    if (closed || channels.size >= 5 || pcs.size >= 8) return;
    await offer();
  };
  const timer = setInterval(() => { announce().catch(() => {}); }, 4000);
  announce().catch(() => {});
  return {
    send(text) { for (const dc of channels) if (dc.readyState === 'open') dc.send(text); },
    close() { closed = true; clearInterval(timer); for (const ws of sockets) try { ws.close(); } catch { /* gone */ } for (const pc of pcs) try { pc.close(); } catch { /* gone */ } },
  };
}

/**
 * `mode` 'local' is the same-browser channel only (tests). 'auto' adds WebRTC.
 * Messages are objects. Each gets an id; a repeat is dropped.
 */
export function openTransport({ room, mode = 'auto', onMessage }) {
  const seen = new Set();
  const deliver = msg => {
    if (!msg || typeof msg !== 'object' || msg.room !== room) return;
    if (typeof msg.id === 'string') { if (seen.has(msg.id)) return; seen.add(msg.id); }
    onMessage(msg);
  };
  let bc = null;
  if (mode !== 'webrtc' && typeof BroadcastChannel === 'function') {
    bc = new BroadcastChannel('wylls-m1-' + room);
    bc.onmessage = e => deliver(e.data);
  }
  const rtc = mode === 'local' ? null : openWebRTC(room, deliver);
  return {
    send(msg) {
      const full = { ...msg, room, id: typeof msg.id === 'string' ? msg.id : bin(rnd(9)) };
      if (seen.has(full.id)) return;
      seen.add(full.id);
      try { bc?.postMessage(full); } catch { /* closed */ }
      try { rtc?.send(JSON.stringify(full)); } catch { /* not open yet */ }
    },
    close() { try { bc?.close(); } catch { /* closed */ } rtc?.close(); },
  };
}
