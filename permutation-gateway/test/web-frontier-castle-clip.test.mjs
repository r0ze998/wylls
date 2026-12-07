// The walletless demo's castle clip: ten silent seconds, the previous flag, the battle, the new flag,
// and one share sentence. No browser, no encode — the mux and the timeline are pure.
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CLIP_AFTER, CLIP_BATTLE, CLIP_BEFORE, CLIP_FPS, CLIP_H, CLIP_SECONDS, CLIP_W, MARK_AT, NATION_EN, SHARE_TEXT, SHARE_URL,
  annexBToAvcc, avcDecoderConfig, castleLabel, clashBells, frameAt, frameCount, isAnnexB, isCastleClip, momentFromAlert,
  muxAvc, shareKind, shareText, townPoint,
} from '../demo/src/castleclip.mjs';

const alert = (over) => ({
  key: 'took:1:40', kind: 'captured', bell: 40, hold: 20, from: 1,
  castle: { nation: 1, p: 1, q: 0, tile: 4, holder: 0 }, ...over,
});

test('ten seconds at 720p30: previous flag, the battle, the new flag, mark on the final still', () => {
  assert.equal(CLIP_W, 1280);
  assert.equal(CLIP_H, 720);
  assert.equal(CLIP_FPS, 30);
  assert.equal(CLIP_BEFORE, 1);
  assert.equal(CLIP_BATTLE, 7);
  assert.equal(CLIP_AFTER, 2);
  assert.equal(CLIP_SECONDS, 10);
  assert.equal(frameCount(), 300);
  assert.equal(frameAt(0).phase, 'before');
  assert.equal(frameAt(29).phase, 'before');
  assert.equal(frameAt(30).phase, 'battle');
  assert.equal(frameAt(30).battleT, 0);
  assert.ok(frameAt(239).phase === 'battle' && frameAt(239).battleT < 7);
  assert.equal(frameAt(240).phase, 'after');
  assert.equal(frameAt(240).mark, 0);
  assert.equal(frameAt(frameCount() - 1).phase, 'after');
  assert.equal(frameAt(frameCount() - 1).mark, 1);
  assert.equal(MARK_AT, 9);
  assert.equal(frameAt(frameCount() - 1).t, (frameCount() - 1) / CLIP_FPS);
  assert.ok(frameAt(frameCount() - 1).t < CLIP_SECONDS);
});

test('the post names the castle once: took X from Y, or lost X to Y', () => {
  for (const line of Object.values(SHARE_TEXT)) {
    assert.equal((line.match(/#/g) ?? []).length, 0);
    assert.ok(!line.includes('?'));
  }
  // A third nation held it: both names stay.
  assert.equal(shareText({ kind: 'captured', to: 0, from: 2, castle: 3 }), `Aster took Dunmar's castle from Cinder. ${SHARE_URL}`);
  // The nation the castle is named for still held it: do not say that nation twice.
  assert.equal(shareText({ kind: 'captured', to: 0, from: 1, castle: 1 }), `Aster took Borealis's castle. ${SHARE_URL}`);
  assert.equal(shareText({ kind: 'captured', to: 4, from: null, castle: 5 }), `Ember took Fjordal's castle. ${SHARE_URL}`);
  // The player took their own castle back.
  assert.equal(shareText({ kind: 'retaken', to: 0, from: 1, castle: 0 }), `Aster took its castle from Borealis. ${SHARE_URL}`);
  // The player lost their own castle, and a castle of another nation they held.
  assert.equal(shareText({ kind: 'lostOwn', to: 1, from: 0, castle: 0 }), `Aster lost its castle to Borealis. ${SHARE_URL}`);
  assert.equal(shareText({ kind: 'lost', to: 2, from: 0, castle: 1 }), `Aster lost Borealis's castle to Cinder. ${SHARE_URL}`);
  for (const line of [
    shareText({ kind: 'captured', to: 1, from: 0, castle: 0 }),
    shareText({ kind: 'lostOwn', to: 1, from: 0, castle: 0 }),
    shareText({ kind: 'retaken', to: 0, from: 1, castle: 0 }),
  ]) assert.equal(line.split('Aster').length, 2, line);
  assert.equal(castleLabel(0), "Aster's castle");
  assert.deepEqual(NATION_EN, ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal']);
});

test('the frame aims at the province town, not the open castle tile', () => {
  const tiles = [
    { x: 0, y: 0, p: 1, pq: 0, site: 0, state: 1, cloud: true, lv: 0 },
    { x: 80, y: 40, p: 1, pq: 0, site: 1, state: 1, cloud: false, lv: 3 },
    { x: 400, y: 400, p: 2, pq: 0, site: 0, state: 1, cloud: false, lv: 3 },
  ];
  const at = townPoint(tiles, { p: 1, q: 0, tile: 4 });
  assert.equal(at.x, 80);
  assert.ok(at.y < 40, 'the aim sits above the tile so the roofs are in the picture');
});

test('only a castle the player took or lost becomes a clip', () => {
  for (const kind of ['captured', 'retaken', 'lost', 'lostOwn']) assert.equal(isCastleClip(kind), true);
  for (const kind of ['attacked', 'ownMoved', 'dropped', 'near', 'full']) assert.equal(isCastleClip(kind), false);
  const m = momentFromAlert(alert(), 0);
  assert.equal(m.kind, 'captured');
  assert.equal(m.from, 1);
  assert.equal(m.to, 0);
  assert.equal(m.castle, 1);
  assert.equal(m.p, 1);
  const lost = momentFromAlert({ ...alert({ kind: 'lost', key: 'lost:1:44', holder: 2, from: 0 }), castle: { nation: 1, p: 1, q: 0, tile: 4 } }, 0);
  assert.equal(lost.to, 2);
  assert.equal(lost.from, 0);
  assert.equal(momentFromAlert({ kind: 'ownMoved', castle: alert().castle, holder: 2, from: 1 }, 0), null);
  assert.equal(momentFromAlert({ kind: 'captured' }, 0), null);
  assert.equal(shareKind({ userAgent: 'Mozilla/5.0 (Linux; Android 14)' }), 'mobile');
  assert.equal(shareKind({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/157' }), 'desktop');
});

test('a length-prefixed sample is not read as Annex-B', () => {
  const avcc = new Uint8Array([0, 0, 0, 8, 0x65, 1, 2, 3, 4, 5, 6, 7]);
  assert.equal(isAnnexB(avcc), false);
  // A length of 404 (00 00 01 94) is a real AVCC sample, not a 3-byte start code.
  const mid = new Uint8Array([0, 0, 1, 0x94, 0x65, 0x88, 0x84, 0x00]);
  assert.equal(isAnnexB(mid), false);
  const annex = new Uint8Array([0, 0, 0, 1, 0x67, 0x42, 0, 0x1f, 0, 0, 0, 1, 0x68, 0xce, 0x06, 0xe2]);
  assert.equal(isAnnexB(annex), true);
  const packed = annexBToAvcc(annex);
  assert.equal(isAnnexB(packed), false);
  assert.equal(packed[4], 0x67);
});

test('the mux is a 10-second avc1 MP4', () => {
  const sps = new Uint8Array([0x67, 0x42, 0x00, 0x1f, 0xda, 0x01, 0x40, 0x16, 0xec]);
  const pps = new Uint8Array([0x68, 0xce, 0x06, 0xe2]);
  const description = avcDecoderConfig(sps, pps);
  assert.equal(description[0], 1);
  assert.equal(description[1], 0x42);
  const nal = new Uint8Array([0, 0, 0, 4, 0x65, 0x88, 0x84, 0x00]);
  const samples = Array.from({ length: 300 }, (_, i) => ({ data: nal, key: i % 30 === 0 }));
  const file = muxAvc({ width: 1280, height: 720, fps: 30, samples, description });
  const head = Buffer.from(file.subarray(4, 8)).toString('latin1');
  assert.equal(head, 'ftyp');
  const text = Buffer.from(file).toString('latin1');
  assert.ok(text.includes('avc1'));
  assert.ok(text.includes('avcC'));
  assert.ok(text.includes('mdat'));
  const at = text.indexOf('mvhd');
  assert.ok(at > 0);
  const view = new DataView(file.buffer, file.byteOffset + at + 4, 20);
  assert.equal(view.getUint8(0), 0, 'mvhd version 0');
  const timescale = view.getUint32(12);
  const duration = view.getUint32(16);
  assert.equal(timescale, 30_000);
  assert.equal(duration / timescale, 10);
});

test('the page offers a clip only from a took or lost castle', () => {
  const src = readFileSync(new URL('../demo/src/goalhud.mjs', import.meta.url), 'utf8');
  assert.match(src, /from: was\.holder \?\? null/);
  assert.match(src, /from: was\.holder/);
  assert.match(src, /if \(isCastleClip\(a\.kind\)\) queueCastleClip\(doc, a,/);
  const clip = readFileSync(new URL('../demo/src/castleclip.mjs', import.meta.url), 'utf8');
  assert.match(clip, /export const SHARE_TEXT/);
  assert.match(clip, /else recordThenShare/);
});

test('clash bells nearest the change, and only engagements in that province', () => {
  const rec = (p, q, bell, engagements = 1) => ({ fields: { p, q, bell, engagements, outcome_digest: 'x' } });
  assert.deepEqual(clashBells([rec(1, 0, 38), rec(1, 0, 40), rec(2, 0, 40), rec(1, 0, 90)], 1, 0, 40), [40, 38]);
  assert.deepEqual(clashBells([rec(1, 0, 40, 0)], 1, 0, 40), []);
});
