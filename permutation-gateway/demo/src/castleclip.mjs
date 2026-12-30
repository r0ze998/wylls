// A short clip when the player's nation takes or loses a flag castle (walletless demo only).
//
// The picture is the game's own: one still of the map, framed on that castle, then the battle
// the page already plays (people/battle.mjs paintBattle) and the demo's own pennant
// (goalhud.mjs flagSvg, drawn here at the same shape and the palette's own colours).
// The DOM HUD is not in the picture. Nothing here runs until a castle actually changes hands.
//
// The file is MP4 / H.264. On Chrome 157 desktop (Linux, a secure page) both paths work:
// MediaRecorder isTypeSupported('video/mp4;codecs=avc1.42E01F') is true and the file it
// writes is Constrained Baseline H.264, but the length follows the wall clock (a 15-frame
// probe came out 0.60 s at about 25 fps). WebCodecs VideoEncoder avc1.42E01F is frame-exact
// (30 frames muxed here are 1.000 s at 30 fps, all decoded), so that is the path used when
// it is there. MediaRecorder video/mp4 is the fallback. VideoEncoder is absent outside a
// secure context; the demo is served over https.
//
// The post text is SHARE_TEXT. Edit that one string.

import { battleScene, startBattle, paintBattle, battleLayout, preloadBattle, PHASE } from '../../../permutation-server/web/frontier/people/battle.mjs';
import { decode } from '../../../permutation-server/web/frontier/fcodec.mjs';
import { fromBase64 } from '../../../permutation-server/web/sdk/bytes.mjs';
import { tileHex } from '../../../permutation-server/web/frontier/fgeo.mjs';
import { project } from '../../../permutation-server/web/map.mjs';
import { NATION_FILL, NATION_DARK } from '../../../permutation-server/web/frontier/palette.mjs';
import { lang } from '../../../permutation-server/web/lang.mjs';

/** English nation labels, the game's own (i18n CIV_NAMES). The post uses these so the sentence stays one language. */
export const NATION_EN = Object.freeze(['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal']);

export const CLIP_W = 1280;
export const CLIP_H = 720;
export const CLIP_FPS = 30;
/** Seconds on the castle with the previous owner's pennant still up. */
export const CLIP_BEFORE = 1;
/** The battle scene's own length (people/battle.mjs PHASE.end). */
export const CLIP_BATTLE = PHASE.end;
/** Seconds holding the castle with the new owner's pennant. */
export const CLIP_AFTER = 2;
export const CLIP_SECONDS = CLIP_BEFORE + CLIP_BATTLE + CLIP_AFTER;
/** The small wylls mark fades in at this second and stays through the final still. */
export const MARK_AT = CLIP_BEFORE + CLIP_BATTLE + 1;

export const SHARE_URL = 'https://r0ze998.github.io/wylls/';
/**
 * The post. Edit these. No hashtags.
 * {castle} is the game's own name ("Aster's castle", place.mjs / the goal card).
 * {taker} took it, {from} held it, {loser} is who lost it, {url} is the demo.
 * When a name would be said twice ("Aster's castle from Aster", "Aster lost Aster's castle"),
 * the shorter line is used: "took Aster's castle" or "lost its castle".
 */
export const SHARE_TEXT = Object.freeze({
  took: '{taker} took {castle} from {from}. {url}',
  tookHome: '{taker} took {castle}. {url}',
  tookOwn: '{taker} took its castle from {from}. {url}',
  lost: '{loser} lost {castle} to {taker}. {url}',
  lostOwn: '{loser} lost its castle to {taker}. {url}',
});

/** What the desktop path tells the player, because an X web intent cannot attach the file. */
export const SHARE_NOTE = {
  en: 'The video downloaded. Attach that file to the post. X cannot take the video from here.',
  ja: '動画をダウンロードしました。投稿にそのファイルを添付してください。X にはここから動画を付けられません。',
};
const BUTTON = {
  en: { share: 'Share', preparing: 'Preparing…', failed: 'Cannot make an MP4' },
  ja: { share: '共有', preparing: '準備しています…', failed: 'MP4 を作れません' },
};

/** Took a castle, or lost one. A castle passing between two rivals is not one of these. */
export const CLIP_KINDS = new Set(['captured', 'retaken', 'lost', 'lostOwn']);
export const isCastleClip = kind => CLIP_KINDS.has(kind);

const nationEn = n => (Number.isInteger(n) && n >= 0 && n < 6 ? NATION_EN[n] : null);
/** The game's English castle label (`castle: n => `${n}'s castle``). */
export const castleLabel = nation => (nationEn(nation) ? `${nationEn(nation)}'s castle` : 'a castle');

const fillShare = (tpl, moment) => tpl
  .replaceAll('{taker}', nationEn(moment?.to) ?? 'A nation')
  .replaceAll('{from}', nationEn(moment?.from) ?? 'nobody')
  .replaceAll('{loser}', nationEn(moment?.from) ?? 'A nation')
  .replaceAll('{castle}', castleLabel(moment?.castle))
  .replaceAll('{url}', SHARE_URL);

/**
 * The post for one moment. A loss is "{loser} lost {castle} to {taker}".
 * A take is "{taker} took {castle} from {from}". A name that the castle already carries is not said again.
 */
export function shareText(moment) {
  const lost = moment?.kind === 'lost' || moment?.kind === 'lostOwn';
  const ownCastle = Number.isInteger(moment?.castle) && moment.castle === (lost ? moment.from : moment.to);
  const homeHeld = !nationEn(moment?.from) || moment?.from === moment?.castle;
  if (lost) return fillShare(ownCastle || moment?.kind === 'lostOwn' ? SHARE_TEXT.lostOwn : SHARE_TEXT.lost, moment);
  if (ownCastle && nationEn(moment?.from)) return fillShare(SHARE_TEXT.tookOwn, moment);
  return fillShare(homeHeld ? SHARE_TEXT.tookHome : SHARE_TEXT.took, moment);
}

export function frameCount(fps = CLIP_FPS) {
  const n = Math.round(CLIP_SECONDS * fps);
  return n > 0 ? n : 1;
}

/**
 * Where frame `i` sits. `battleT` is the battle scene's own seconds during the replay, else 0.
 * `mark` is 0..1 for the closing wylls line.
 */
export function frameAt(i, fps = CLIP_FPS) {
  const n = frameCount(fps);
  const k = Math.max(0, Math.min(n - 1, i | 0));
  const t = k / fps;
  let phase = 'after';
  let battleT = 0;
  if (t < CLIP_BEFORE) phase = 'before';
  else if (t < CLIP_BEFORE + CLIP_BATTLE) { phase = 'battle'; battleT = Math.min(PHASE.end - 1e-3, t - CLIP_BEFORE); }
  const mark = t >= MARK_AT ? Math.max(0, Math.min(1, (t - MARK_AT) / 0.3)) : 0;
  return { i: k, t, phase, battleT, mark };
}

/**
 * A goal alert the clip can record, or null. `player` is the nation's index.
 * `from` is the holder before the change (goalAlerts sets it; null when nobody held it).
 */
export function momentFromAlert(alert, player) {
  if (!alert || !isCastleClip(alert.kind) || !alert.castle) return null;
  if (![alert.castle.p, alert.castle.q, alert.castle.tile].every(Number.isInteger)) return null;
  const took = alert.kind === 'captured' || alert.kind === 'retaken';
  const from = Number.isInteger(alert.from) ? alert.from : (took ? null : player);
  const to = took ? player : alert.holder;
  if (!Number.isInteger(to)) return null;
  return {
    key: alert.key,
    kind: alert.kind,
    castle: alert.castle.nation,
    p: alert.castle.p, q: alert.castle.q, tile: alert.castle.tile,
    bell: alert.bell,
    from: Number.isInteger(from) ? from : null,
    to,
  };
}

const words = () => BUTTON[lang() === 'ja' ? 'ja' : 'en'];

// ------------------------------------------------------------------ the picture

/** The demo's pennant (goalhud flagSvg) in the nation's own colours. Foot of the pole at (x, y). `h` is the height in px. */
export function paintPennant(ctx, x, y, faction, h = 78) {
  if (!ctx?.save) return;
  const s = h / 30;
  const fill = faction === null || faction === undefined ? '#9a9a92' : (NATION_FILL[faction] ?? '#9a9a92');
  const dark = faction === null || faction === undefined ? '#4a4a44' : (NATION_DARK[faction] ?? '#4a4a44');
  ctx.save();
  ctx.translate(x - 5.4 * s, y - 29 * s);
  ctx.scale(s, s);
  ctx.fillStyle = '#3a2a10';
  ctx.beginPath();
  ctx.rect(3, 2, 2.4, 27);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(5.4, 3);
  ctx.lineTo(22.4, 3);
  ctx.lineTo(18.4, 8);
  ctx.lineTo(22.4, 13);
  ctx.lineTo(5.4, 13);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = dark;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(11, 6.2);
  ctx.lineTo(12.1, 8.4);
  ctx.lineTo(14.5, 8.7);
  ctx.lineTo(12.8, 10.4);
  ctx.lineTo(13.2, 12.8);
  ctx.lineTo(11, 11.6);
  ctx.lineTo(8.8, 12.8);
  ctx.lineTo(9.2, 10.4);
  ctx.lineTo(7.5, 8.7);
  ctx.lineTo(9.9, 8.4);
  ctx.closePath();
  ctx.fillStyle = '#ffd24d';
  ctx.fill();
  ctx.lineWidth = 0.5;
  ctx.strokeStyle = '#5a4208';
  ctx.stroke();
  ctx.restore();
}

/** The closing mark: the word wylls and the demo link, small, in the game's ivory on its ink. */
export function paintMark(ctx, w, h, alpha) {
  if (!ctx?.save || !(alpha > 0)) return;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const a = 'wylls';
  const b = 'r0ze998.github.io/wylls';
  const aw = ctx.measureText(a).width;
  const bw = ctx.measureText(b).width;
  const pad = 8;
  const boxW = Math.ceil(Math.max(aw, bw) + pad * 2);
  const boxH = 40;
  const x = w - boxW - 16;
  const y = h - boxH - 16;
  ctx.fillStyle = 'rgba(18,38,34,0.82)';
  ctx.fillRect(x, y, boxW, boxH);
  ctx.fillStyle = '#f3ead2';
  ctx.fillText(a, x + pad, y + 13);
  ctx.font = '500 12px system-ui, sans-serif';
  ctx.fillText(b, x + pad, y + 28);
  ctx.restore();
}

/**
 * One frame on `ctx` (a 1280×720 canvas, or `view.width` × `view.height`).
 * `still` is the map, already framed on the castle. `view.zoom` is output pixels per world pixel,
 * and the castle's world point is the centre of the frame (captureKeepStill says so).
 */
export function paintClipFrame(ctx, { index, still, scene, play, from, to, view }) {
  const w = view?.width ?? CLIP_W, h = view?.height ?? CLIP_H;
  const fr = frameAt(index);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#d7c7a2';
  ctx.fillRect(0, 0, w, h);
  if (still) ctx.drawImage(still, 0, 0, w, h);
  if (fr.phase === 'battle') {
    // A light veil, not a black field: the town and the land stay readable behind the fight.
    ctx.fillStyle = 'rgba(8,16,14,0.28)';
    ctx.fillRect(0, 0, w, h);
    if (scene && play && view?.zoom > 0) {
      const z = view.zoom;
      // The still is centred on the town. The clash is recorded on the castle tile, which is often
      // a different hex. Draw the fight on the town so the clip reads as that castle changing hands.
      const fight = view.fight ?? { x: view.x, y: view.y };
      ctx.setTransform(z, 0, 0, z, w / 2 - fight.x * z, h / 2 - fight.y * z);
      const layout = battleLayout({ width: Math.round(w * 0.7), height: Math.round(h * 0.7) }, { title: 20 });
      paintBattle(ctx, play, {
        zoom: z, at: fr.battleT, top: true, fit: 1, layout,
        lossText: n => `−${n}`, numText: n => String(n),
      });
    }
  } else {
    // The demo's pennant, foot on the town (the frame is centred on its roofs), large enough that the colour reads at once.
    paintPennant(ctx, w / 2, h * 0.5, fr.phase === 'before' ? from : to, Math.round(h * 0.17));
  }
  if (fr.mark > 0) paintMark(ctx, w, h, fr.mark);
  return fr;
}

// ------------------------------------------------------------------ MP4 / H.264

const enc = new TextEncoder();
const u8 = (...xs) => Uint8Array.from(xs);
const u16be = n => { const b = new Uint8Array(2); new DataView(b.buffer).setUint16(0, n); return b; };
const u32be = n => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n >>> 0); return b; };
const str = s => enc.encode(s);
function cat(parts) {
  let n = 0;
  for (const p of parts) n += p.byteLength;
  const o = new Uint8Array(n);
  let i = 0;
  for (const p of parts) { o.set(p instanceof Uint8Array ? p : new Uint8Array(p), i); i += p.byteLength; }
  return o;
}
const box = (type, ...body) => { const payload = cat(body); return cat([u32be(8 + payload.byteLength), str(type), payload]); };
const full = (type, version, flags, ...body) => box(type, u8(version, (flags >> 16) & 255, (flags >> 8) & 255, flags & 255), ...body);

const MATRIX = cat([
  u32be(0x00010000), u32be(0), u32be(0),
  u32be(0), u32be(0x00010000), u32be(0),
  u32be(0), u32be(0), u32be(0x40000000),
]);

/** AVCDecoderConfigurationRecord from a SPS and a PPS (no start codes). */
export function avcDecoderConfig(sps, pps) {
  return cat([
    u8(1, sps[1], sps[2], sps[3], 0xff, 0xe1),
    u16be(sps.byteLength), sps,
    u8(1), u16be(pps.byteLength), pps,
  ]);
}

/**
 * True for a buffer that starts with a 4-byte Annex-B start code.
 * A 3-byte start code (00 00 01) is not used: a length-prefixed NAL of 256–511
 * bytes begins with those same three bytes. WebCodecs annex-B uses the 4-byte code,
 * and a real NAL is never exactly 1 byte long, so 00 00 00 01 is not a length.
 */
export function isAnnexB(data) {
  return !!data && data.length >= 4 && data[0] === 0 && data[1] === 0 && data[2] === 0 && data[3] === 1;
}

/** Length-prefixed NALs from an Annex-B buffer. */
export function annexBToAvcc(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const nals = [];
  let i = 0;
  const start = (at) => {
    if (at + 3 <= b.length && b[at] === 0 && b[at + 1] === 0 && b[at + 2] === 1) return 3;
    if (at + 4 <= b.length && b[at] === 0 && b[at + 1] === 0 && b[at + 2] === 0 && b[at + 3] === 1) return 4;
    return 0;
  };
  while (i < b.length && !start(i)) i++;
  while (i < b.length) {
    const mark = start(i);
    if (!mark) break;
    const from = i + mark;
    let j = from;
    while (j < b.length && !start(j)) j++;
    const nal = b.subarray(from, j);
    nals.push(nal);
    i = j;
  }
  return cat(nals.map(n => cat([u32be(n.byteLength), n])));
}

function nalType(nal) { return nal[0] & 0x1f; }

/** Pull SPS (7) and PPS (8) out of a length-prefixed or Annex-B keyframe. */
function parameterSets(sample) {
  const b = sample;
  const nals = splitAvcc(isAnnexB(b) ? annexBToAvcc(b) : b);
  return { sps: nals.find(n => nalType(n) === 7) ?? null, pps: nals.find(n => nalType(n) === 8) ?? null };
}
function splitAvcc(b) {
  const out = [];
  let i = 0;
  while (i + 4 <= b.length) {
    const len = new DataView(b.buffer, b.byteOffset + i, 4).getUint32(0);
    if (!len || i + 4 + len > b.length) break;
    out.push(b.subarray(i + 4, i + 4 + len));
    i += 4 + len;
  }
  return out;
}

/**
 * One H.264 track, no audio. `samples` are `{data, key}` in decode order, length-prefixed NALs
 * (Annex-B is converted). `description` is the AVCDecoderConfigurationRecord; without it the
 * first keyframe's SPS and PPS are used. Timescale is `fps` × 1000 so each frame is 1000 ticks
 * and the file is exactly `samples.length / fps` seconds.
 */
export function muxAvc({ width, height, fps = CLIP_FPS, samples, description = null }) {
  const rate = Math.max(1, fps | 0);
  const timescale = rate * 1000;
  const delta = 1000;
  const list = samples.map(s => {
    let data = s.data instanceof Uint8Array ? s.data : new Uint8Array(s.data);
    if (isAnnexB(data)) data = annexBToAvcc(data);
    return { data, key: !!s.key || (data.length > 4 && nalType(data.subarray(4)) === 5) };
  });
  let avcC = description ? (description instanceof Uint8Array ? description : new Uint8Array(description)) : null;
  if (!avcC) {
    const key = list.find(s => s.key) ?? list[0];
    const sets = key ? parameterSets(key.data) : {};
    if (!sets.sps || !sets.pps) throw new Error('mp4: no SPS/PPS');
    avcC = avcDecoderConfig(sets.sps, sets.pps);
  }
  const duration = list.length * delta;
  const mdatPayload = cat(list.map(s => s.data));
  const avc1 = visualSample(width, height, avcC);
  const stsd = full('stsd', 0, 0, u32be(1), avc1);
  const stts = full('stts', 0, 0, u32be(1), u32be(list.length), u32be(delta));
  const stsc = full('stsc', 0, 0, u32be(1), u32be(1), u32be(list.length), u32be(1));
  const stsz = full('stsz', 0, 0, u32be(0), u32be(list.length), ...list.map(s => u32be(s.data.byteLength)));
  const keys = list.map((s, i) => (s.key ? i + 1 : 0)).filter(Boolean);
  const stss = keys.length && keys.length < list.length ? full('stss', 0, 0, u32be(keys.length), ...keys.map(u32be)) : null;
  const ftyp = box('ftyp', str('isom'), u32be(0x200), str('isom'), str('iso2'), str('avc1'), str('mp41'));
  // stco is 4 bytes either way, so the moov length does not depend on the offset's value.
  const moovOf = (offset) => {
    const stco = full('stco', 0, 0, u32be(1), u32be(offset));
    const stbl = box('stbl', stsd, stts, stsc, stsz, ...(stss ? [stss] : []), stco);
    const vmhd = full('vmhd', 0, 1, u16be(0), u16be(0), u16be(0), u16be(0));
    const url = full('url ', 0, 1);
    const dref = full('dref', 0, 0, u32be(1), url);
    const dinf = box('dinf', dref);
    const minf = box('minf', vmhd, dinf, stbl);
    const mdhd = full('mdhd', 0, 0, u32be(0), u32be(0), u32be(timescale), u32be(duration), u16be(0x55c4), u16be(0));
    const hdlr = full('hdlr', 0, 0, u32be(0), str('vide'), u32be(0), u32be(0), u32be(0), str('VideoHandler\0'));
    const mdia = box('mdia', mdhd, hdlr, minf);
    const tkhd = full('tkhd', 0, 3,
      u32be(0), u32be(0), u32be(1), u32be(0), u32be(duration),
      u32be(0), u32be(0), u16be(0), u16be(0), u16be(0), u16be(0),
      MATRIX, u32be(width << 16), u32be(height << 16));
    const trak = box('trak', tkhd, mdia);
    const mvhd = full('mvhd', 0, 0,
      u32be(0), u32be(0), u32be(timescale), u32be(duration),
      u32be(0x00010000), u16be(0x0100), u16be(0), u32be(0), u32be(0),
      MATRIX, u32be(0), u32be(0), u32be(0), u32be(0), u32be(0), u32be(0), u32be(2));
    return box('moov', mvhd, trak);
  };
  const moovLen = moovOf(0).byteLength;
  const offset = ftyp.byteLength + moovLen + 8;
  const moov = moovOf(offset);
  const mdat = box('mdat', mdatPayload);
  return cat([ftyp, moov, mdat]);
}

function visualSample(width, height, avcC) {
  const name = new Uint8Array(32);
  const label = str('Wylls H264');
  name[0] = label.length;
  name.set(label, 1);
  const body = cat([
    u8(0, 0, 0, 0, 0, 0), u16be(1),
    u16be(0), u16be(0), u32be(0), u32be(0), u32be(0),
    u16be(width), u16be(height),
    u32be(0x00480000), u32be(0x00480000), u32be(0), u16be(1),
    name, u16be(0x0018), u16be(0xffff),
    box('avcC', avcC),
  ]);
  return cat([u32be(8 + body.byteLength), str('avc1'), body]);
}

const H264_CODECS = ['avc1.42E01F', 'avc1.4D401F', 'avc1.640028', 'avc1.42001E'];

/** What this browser can encode. `{webcodecs, mediaRecorder, mrMime}` — no encoder is created. */
export async function h264Support(scope = globalThis) {
  const out = { webcodecs: false, mediaRecorder: false, mrMime: null, codec: null };
  const MR = scope.MediaRecorder;
  if (MR?.isTypeSupported) {
    for (const mime of ['video/mp4;codecs=avc1.42E01F', 'video/mp4;codecs=avc1.4D401F', 'video/mp4;codecs=avc1', 'video/mp4']) {
      try { if (MR.isTypeSupported(mime)) { out.mediaRecorder = true; out.mrMime = mime; break; } } catch { /* the next */ }
    }
  }
  const VE = scope.VideoEncoder;
  if (VE?.isConfigSupported) {
    for (const codec of H264_CODECS) {
      try {
        const s = await VE.isConfigSupported({ codec, width: CLIP_W, height: CLIP_H, bitrate: 1_600_000, framerate: CLIP_FPS, avc: { format: 'avc' } });
        if (s?.supported) { out.webcodecs = true; out.codec = s.config?.codec || codec; break; }
      } catch { /* the next */ }
    }
  }
  return out;
}

/**
 * Encode `frames` paints (each draws frame i on the canvas) to an MP4 blob.
 * WebCodecs H.264 when the browser has it; otherwise MediaRecorder video/mp4, played
 * at the wall clock so the file is about CLIP_SECONDS long. Yields between frames.
 */
export async function encodeClip(canvas, paint, { fps = CLIP_FPS, frames = frameCount(), signal = null } = {}) {
  const support = await h264Support();
  if (support.webcodecs && globalThis.VideoEncoder && globalThis.VideoFrame) return encodeWebCodecs(canvas, paint, { fps, frames, codec: support.codec, signal });
  if (support.mediaRecorder && globalThis.MediaRecorder) return encodeMediaRecorder(canvas, paint, { fps, frames, mime: support.mrMime, signal });
  const err = new Error('This browser cannot make an H.264 MP4');
  err.code = 'no-h264';
  throw err;
}

async function encodeWebCodecs(canvas, paint, { fps, frames, codec, signal }) {
  const samples = [];
  let description = null;
  let failed = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      samples.push({ data, key: chunk.type === 'key' });
      if (meta?.decoderConfig?.description) description = new Uint8Array(meta.decoderConfig.description);
    },
    error: e => { failed = e; },
  });
  encoder.configure({
    codec, width: canvas.width, height: canvas.height,
    bitrate: 1_600_000, framerate: fps, avc: { format: 'avc' },
    latencyMode: 'quality', hardwareAcceleration: 'no-preference',
  });
  const step = 1e6 / fps;
  try {
    for (let i = 0; i < frames; i++) {
      if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
      if (failed) throw failed;
      paint(i);
      const frame = new VideoFrame(canvas, { timestamp: Math.round(i * step), duration: Math.round(step) });
      encoder.encode(frame, { keyFrame: i % fps === 0 });
      frame.close();
      if (i % 3 === 2) await new Promise(r => setTimeout(r, 0));
    }
    await encoder.flush();
    if (failed) throw failed;
  } finally {
    try { encoder.close(); } catch { /* already closed on failure */ }
  }
  const bytes = muxAvc({ width: canvas.width, height: canvas.height, fps, samples, description });
  return new Blob([bytes], { type: 'video/mp4' });
}

function encodeMediaRecorder(canvas, paint, { fps, frames, mime }) {
  return new Promise((resolve, reject) => {
    const stream = canvas.captureStream(0);
    let rec;
    try { rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 1_600_000 }); }
    catch (e) { reject(e); return; }
    const bits = [];
    rec.ondataavailable = e => { if (e.data?.size) bits.push(e.data); };
    rec.onerror = () => reject(new Error('MediaRecorder failed'));
    rec.onstop = () => resolve(new Blob(bits, { type: 'video/mp4' }));
    rec.start();
    const track = stream.getVideoTracks()[0];
    let i = 0;
    const tick = () => {
      if (i >= frames) { rec.stop(); return; }
      paint(i);
      try { track.requestFrame(); } catch { /* a stream that frames itself */ }
      i += 1;
      setTimeout(tick, 1000 / fps);
    };
    tick();
  });
}

// ------------------------------------------------------------------ the map still

/** Closest the map camera will go (map/fmap.mjs ZOOM_MAX). The crop then tightens further, still from those pixels. */
export const CLIP_CAM_ZOOM = 2.2;
/**
 * World px across the 1280-wide frame. A town is about two hex radii (~88 px) wide, so this puts the
 * building and its flag in the middle of the picture with a little revealed land around them.
 */
export const CLIP_WORLD_W = 300;

/**
 * The town to frame: a standing, surveyed village in the castle's province, nearest the castle tile.
 * The castle tile itself is open ground and is often still under fog; the town is the picture of the castle.
 * `tiles` are the map's `art.tiles` (`{x, y, p, pq, site, state, cloud, lv}`). Pure.
 */
export function townPoint(tiles, { p, q, tile }) {
  const hex = Number.isInteger(tile) ? tileHex(p, q, tile) : null;
  const castle = hex ? project(hex.q, hex.r) : null;
  const villages = (tiles ?? []).filter(t => t && !t.cloud && t.site !== undefined && t.state === 1 && (t.lv === undefined || t.lv >= 2));
  const home = villages.filter(t => t.p === p && t.pq === q);
  const pool = home.length ? home : villages;
  if (!castle) return pool[0] ? { x: pool[0].x, y: pool[0].y } : null;
  let best = null, bd = Infinity;
  for (const t of pool) {
    const d = Math.hypot((t.x ?? 0) - castle.x, (t.y ?? 0) - castle.y);
    if (d < bd) { bd = d; best = t; }
  }
  // A village of another province only stands in when it is close; otherwise the castle tile is all we have.
  if (!home.length && !(bd < 480)) return { x: castle.x, y: castle.y };
  if (!best) return { x: castle.x, y: castle.y };
  // The sprite rises above the tile. Aim a little above the foot so the roofs, not the ground, sit in the middle.
  return { x: best.x, y: best.y - 26 };
}

/**
 * One picture of the live map, framed on the castle's town, without leaving the camera there.
 * Returns `{canvas, x, y, zoom}`: world point (x, y) is the centre, `zoom` is output px per world px.
 * Null when the map has not drawn. The player's view is put back before the browser paints.
 */
export function captureKeepStill(map, { p, q, tile }, { width = CLIP_W, height = CLIP_H } = {}) {
  if (!map?.draw || !map.cam) return Promise.resolve(null);
  const hex = tileHex(p, q, tile);
  if (!hex) return Promise.resolve(null);
  const saved = { ...map.cam.view };
  const moved = map.cam.userMoved;
  const raf = globalThis.requestAnimationFrame ?? (fn => Promise.resolve().then(() => fn(0)));
  return new Promise(resolve => {
    raf(() => {
      try {
        const castle = project(hex.q, hex.r);
        map.flyTo({ x: castle.x, y: castle.y, zoom: CLIP_CAM_ZOOM }, 0, { auto: true, exact: true });
        map.draw();
        const at = townPoint(map.art?.tiles, { p, q, tile }) ?? castle;
        map.flyTo({ x: at.x, y: at.y, zoom: CLIP_CAM_ZOOM }, 0, { auto: true, exact: true });
        map.draw();
        const still = cropKeep(map, at.x, at.y, width, height);
        map.setView(saved, { auto: true, ms: 0 });
        map.cam.userMoved = moved;
        map.draw();
        resolve(still);
      } catch { resolve(null); }
    });
  });
}

function cropKeep(map, wx, wy, width, height) {
  const src = map.ground?.getContext ? map.ground : map.canvas;
  const v = map.groundView?.() ?? map.cam.drawn;
  const sz = map.groundSize?.() ?? map.size();
  const ratio = map.groundRatio?.() ?? map.dpr?.() ?? 1;
  const cx = ((wx - v.x) * v.zoom + sz.width / 2) * ratio;
  const cy = ((wy - v.y) * v.zoom + sz.height / 2) * ratio;
  // Tighten past the camera's own limit so the town fills the frame. The pixels are still the map's.
  const rw = Math.max(32, Math.min(src.width || width, CLIP_WORLD_W * v.zoom * ratio));
  const rh = rw * height / width;
  const out = map.canvas.ownerDocument.createElement('canvas');
  out.width = width;
  out.height = height;
  const g = out.getContext('2d');
  g.imageSmoothingEnabled = true;
  g.drawImage(src, cx - rw / 2, cy - rh / 2, rw, rh, 0, 0, width, height);
  const zoom = (width / rw) * v.zoom * ratio;
  return { canvas: out, x: wx, y: wy, zoom, width, height };
}

// ------------------------------------------------------------------ clash → scene

/** Bells of clashes in this province near `bell` (the world's own records), nearest first. */
export function clashBells(records, p, q, bell) {
  const hits = [];
  for (const r of records ?? []) {
    const f = r.fields ?? {};
    if (Number(f.p) !== p || Number(f.q) !== q) continue;
    if (f.outcome_digest === undefined || !(Number(f.engagements) > 0)) continue;
    const b = Number(f.bell);
    if (Number.isInteger(b) && Math.abs(b - bell) <= 3) hits.push(b);
  }
  return [...new Set(hits)].sort((a, b) => Math.abs(a - bell) - Math.abs(b - bell) || a - b);
}

/** The battle scene of this moment, from the clash report the page already reads. Null when none is near. */
export async function sceneForMoment(moment, { read, records = [] } = {}) {
  const bells = clashBells(records, moment.p, moment.q, moment.bell);
  const tryAt = bells.length ? bells : [moment.bell, moment.bell - 1, moment.bell - 2].filter(b => b > 0);
  for (const bell of tryAt) {
    let rep = null;
    try { rep = await read(moment.p, moment.q, bell); } catch { rep = null; }
    if (!rep?.inputs_b64) continue;
    try {
      const inputs = decode('ClashInputs', fromBase64(rep.inputs_b64));
      const before = rep.province_before_b64 ? decode('Province', fromBase64(rep.province_before_b64)) : null;
      const scene = battleScene({ p: moment.p, q: moment.q, bell, inputs, before, after: null });
      if (scene?.tiles?.length) return scene;
    } catch { /* the next bell */ }
  }
  return null;
}

// ------------------------------------------------------------------ share

export function clipFileName(moment) {
  const castle = (nationEn(moment.castle) ?? 'castle').toLowerCase();
  return `wylls-${castle}-${moment.bell}.mp4`;
}

/** Mobile with a Web Share that accepts files, or the desktop path (download + X intent). */
export function shareKind(nav = globalThis.navigator) {
  const ua = nav?.userAgent ?? '';
  const mobile = /Android|iPhone|iPad|iPod/i.test(ua);
  return mobile ? 'mobile' : 'desktop';
}

/**
 * Hand the file to the player. Mobile: Web Share with the file and the text, when the browser
 * accepts files. Otherwise: download the MP4 and open an X intent with the text only.
 * → `'shared' | 'download' | 'cancelled'`.
 */
export async function shareFile(blob, moment, { doc = globalThis.document, nav = globalThis.navigator, open = globalThis.open } = {}) {
  const text = shareText(moment);
  const file = new File([blob], clipFileName(moment), { type: 'video/mp4' });
  const mobile = shareKind(nav) === 'mobile';
  if (mobile && nav?.canShare?.({ files: [file] }) && nav.share) {
    try { await nav.share({ files: [file], text, title: 'wylls' }); return 'shared'; }
    catch (e) { if (e?.name === 'AbortError') return 'cancelled'; }
  }
  const url = URL.createObjectURL(blob);
  const a = doc.createElement('a');
  a.href = url;
  a.download = file.name;
  a.rel = 'noopener';
  doc.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  const intent = `https://x.com/intent/post?text=${encodeURIComponent(text)}`;
  try { open?.(intent, '_blank', 'noopener,noreferrer'); } catch { /* a popup blocked: the file is still downloaded */ }
  return 'download';
}

// ------------------------------------------------------------------ the button, only after a flip

const jobs = new Map();
let watching = false;
let styleOn = false;

function ensureStyle(doc) {
  if (styleOn || !doc?.head || doc.getElementById('castle-clip-style')) { styleOn = true; return; }
  const style = doc.createElement('style');
  style.id = 'castle-clip-style';
  style.textContent = `[data-castle-clip]{margin-left:6px;border:1px solid #c9a24a;background:#1f4d44;color:#f3ead2;border-radius:6px;padding:2px 8px;font:600 12px/1.3 system-ui,sans-serif;cursor:pointer}
[data-castle-clip][disabled]{opacity:.7;cursor:progress}
[data-castle-clip-note]{display:block;margin:4px 0 0;font:12px/1.35 system-ui,sans-serif;color:#f3ead2}`;
  doc.head.appendChild(style);
  styleOn = true;
}

function buttonLabel(job) {
  const w = words();
  if (job.state === 'failed') return w.failed;
  if (job.state === 'preparing') return w.preparing;
  return w.share;
}

/**
 * Put a Share button on the notice and on that castle's row. No-op while nothing is recorded.
 * (2026-12-30) The row has one button, its castle's last change of hands: it kept every one, and the castle's name beside them was
 * drawn one letter a line — 828 px high after five changes. An older notice in the feed keeps its own.
 */
export function stampShareButtons(doc = globalThis.document) {
  if (!doc?.querySelectorAll || !jobs.size) return;
  ensureStyle(doc);
  const last = new Map([...jobs.values()].map(job => [job.moment.castle, job]));
  for (const job of jobs.values()) {
    const hosts = [];
    for (const b of doc.querySelectorAll('[data-act="feed-dismiss"]')) {
      if ((b.dataset?.id ?? '').includes(job.moment.key)) {
        const toast = b.closest?.('.toast') ?? b.parentElement;
        const acts = toast?.querySelector?.('.toast-acts') ?? toast;
        if (acts) hosts.push(acts);
      }
    }
    const row = last.get(job.moment.castle) === job ? doc.querySelector?.(`#demo-goal li[data-castle="${job.moment.castle}"]`) : null;
    if (row) { hosts.push(row); for (const old of row.querySelectorAll?.('[data-castle-clip]') ?? []) if (old.dataset.castleClip !== job.moment.key) old.remove(); }
    for (const host of hosts) {
      let btn = [...host.querySelectorAll?.('[data-castle-clip]') ?? []].find(el => el.dataset.castleClip === job.moment.key);
      if (!btn) {
        btn = doc.createElement('button');
        btn.type = 'button';
        btn.dataset.castleClip = job.moment.key;
        host.appendChild(btn);
      }
      const label = buttonLabel(job);
      if (btn.textContent !== label) btn.textContent = label;
      btn.disabled = job.state === 'preparing' || job.state === 'failed';
    }
  }
}

function watch(doc) {
  if (watching || !doc) return;
  watching = true;
  doc.addEventListener?.('click', ev => {
    const btn = ev.target?.closest?.('[data-castle-clip]');
    if (!btn) return;
    ev.preventDefault();
    ev.stopPropagation();
    const job = jobs.get(btn.dataset.castleClip);
    if (!job || job.state === 'preparing' || job.state === 'failed') return;
    if (job.blob) shareJob(job, doc, btn);
    else recordThenShare(job, doc, btn);
  }, true);
  const MO = doc.defaultView?.MutationObserver ?? globalThis.MutationObserver;
  if (MO) {
    const obs = new MO(() => stampShareButtons(doc));
    const arm = () => {
      const feed = doc.getElementById?.('feed'), card = doc.getElementById?.('demo-goal');
      if (feed) obs.observe(feed, { childList: true, subtree: true });
      if (card) obs.observe(card, { childList: true, subtree: true });
    };
    arm();
  }
  stampShareButtons(doc);
}

async function shareJob(job, doc, btn) {
  if (job.state !== 'ready' || !job.blob) return;
  job.state = 'working';
  stampShareButtons(doc);
  let how = 'download';
  try { how = await shareFile(job.blob, job.moment, { doc }); }
  catch { how = 'download'; }
  job.state = 'ready';
  stampShareButtons(doc);
  if (how === 'download') {
    const host = btn.parentElement;
    if (host && !host.querySelector('[data-castle-clip-note]')) {
      const note = doc.createElement('span');
      note.dataset.castleClipNote = '1';
      note.textContent = SHARE_NOTE[lang() === 'ja' ? 'ja' : 'en'];
      host.appendChild(note);
    }
  }
}

const mapOf = (getMap) => {
  try { return getMap?.() ?? null; } catch { return null; }
};

/**
 * Offer Share for `alert` (a took / lost castle). Returns at once.
 * The clash is read now (the same report the page already fetches) and kept.
 * The map still and the encode run only when Share is pressed, so a flip that
 * nobody shares does not move the camera or encode a frame.
 * A second call for the same key does nothing. With no document, nothing is started.
 */
export function queueCastleClip(doc, alert, { player, read, live = null, map = null } = {}) {
  const moment = momentFromAlert(alert, player);
  if (!moment || !doc?.createElement) return null;
  if (jobs.has(moment.key)) return jobs.get(moment.key);
  const records = (() => { try { return live?.records?.(-1) ?? []; } catch { return []; } })();
  const job = {
    moment, state: 'offered', blob: null, error: null, map, doc,
    scenePromise: read ? sceneForMoment(moment, { read, records }) : Promise.resolve(null),
  };
  jobs.set(moment.key, job);
  watch(doc);
  stampShareButtons(doc);
  publish();
  return job;
}

async function recordJob(job) {
  if (job.blob) return job.blob;
  if (job.recording) return job.recording;
  job.state = 'preparing';
  stampShareButtons(job.doc);
  job.recording = (async () => {
    const scene = await job.scenePromise;
    const play = scene ? startBattle(scene, 0, 1) : null;
    if (scene) { try { preloadBattle(scene, 96); } catch { /* the painter's own fallback */ } }
    if (scene) await new Promise(r => setTimeout(r, 300));
    let still = null;
    for (let i = 0; i < 8 && !still; i++) {
      still = await captureKeepStill(mapOf(job.map), job.moment);
      if (!still) await new Promise(r => setTimeout(r, 200));
    }
    if (!still?.canvas) throw new Error('map not drawn');
    const film = job.doc.createElement('canvas');
    film.width = CLIP_W;
    film.height = CLIP_H;
    const ctx = film.getContext('2d', { alpha: false });
    const fightHex = scene ? tileHex(scene.p, scene.q, scene.tiles.find(t => t.idx === job.moment.tile)?.idx ?? scene.tiles[0].idx) : null;
    const fight = fightHex ? project(fightHex.q, fightHex.r) : null;
    const view = { x: still.x, y: still.y, zoom: still.zoom, width: CLIP_W, height: CLIP_H, fight };
    const paint = i => paintClipFrame(ctx, { index: i, still: still.canvas, scene, play, from: job.moment.from, to: job.moment.to, view });
    const blob = await encodeClip(film, paint);
    job.blob = blob;
    job.state = 'ready';
    return blob;
  })().catch(e => {
    job.error = String(e?.message ?? e);
    job.state = 'failed';
    job.recording = null;
    throw e;
  });
  return job.recording;
}

async function recordThenShare(job, doc, btn) {
  try { await recordJob(job); }
  catch { stampShareButtons(doc); return; }
  stampShareButtons(doc);
  if (job.blob) await shareJob(job, doc, btn);
}

function publish() {
  const api = {
    jobs: () => [...jobs.values()].map(j => ({ key: j.moment.key, state: j.state, bytes: j.blob?.size ?? 0, error: j.error, text: shareText(j.moment) })),
    blob: key => jobs.get(key)?.blob ?? null,
    moment: key => jobs.get(key)?.moment ?? null,
    /** The same encode Share runs. Resolves to the MP4 blob. */
    record: async key => { const job = jobs.get(key); if (!job) return null; try { return await recordJob(job); } finally { stampShareButtons(job.doc); publish(); } },
  };
  try { globalThis.__wyllsCastleClip = api; } catch { /* a frozen global */ }
  return api;
}

/** Test hook: forget recorded clips. */
export function resetCastleClips() {
  jobs.clear();
}
