// v1-live-bgm: the live page's music pack as a real herald --web serves it (frontier/frontier/bgm/: audio/mpeg, 206 byte
// ranges, the page's livemusic.mjs tag). Local-only: it starts FRONTIER_HERALD_BIN (--fixture conquest) on
// FRONTIER_LIVE_BGM_PORT (default 41801, a v1-live-bgm port, never 41920–41989); skipped without it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';

const MANIFEST = JSON.parse(readFileSync(new URL('../../permutation-server/web/frontier/bgm/MANIFEST.json', import.meta.url), 'utf8'));
const BIN = process.env.FRONTIER_HERALD_BIN;
test('a real herald --web serves frontier/bgm/ with 206 (FRONTIER_HERALD_BIN; local-only)', { skip: !BIN && 'FRONTIER_HERALD_BIN not set' }, async () => {
  const port = Number(process.env.FRONTIER_LIVE_BGM_PORT ?? 41801);
  assert.ok(port >= 41800 && port <= 41809, 'a v1-live-bgm port');
  const data = mkdtempSync(join(tmpdir(), 'v1-live-bgm-'));
  const web = new URL('../../permutation-server/web', import.meta.url).pathname;
  const child = spawn(BIN, ['--fixture', 'conquest', '--data', data, '--listen', `127.0.0.1:${port}`, '--web', web], { stdio: 'ignore' });
  try {
    const base = `http://127.0.0.1:${port}/frontier/frontier/`;
    let page = null;
    for (let i = 0; i < 100 && !page; i++) { try { page = await fetch(base); } catch { await new Promise(r => setTimeout(r, 100)); } }
    assert.equal(page?.status, 200);
    assert.match(await page.text(), /<script type="module" src="livemusic\.mjs"><\/script>/);
    const js = await fetch(`${base}livemusic.mjs`);
    assert.equal(js.headers.get('content-type'), 'text/javascript; charset=utf-8');
    const man = await fetch(`${base}bgm/MANIFEST.json`);
    assert.equal(man.status, 200);
    const row = MANIFEST.tracks.find(t => t.state === 'map_peace');
    const r = await fetch(`${base}bgm/map_peace.mp3`, { headers: { Range: 'bytes=0-' } });
    assert.equal(r.status, 206);
    assert.equal(r.headers.get('content-type'), 'audio/mpeg');
    assert.equal(r.headers.get('content-range'), `bytes 0-${row.enc_bytes - 1}/${row.enc_bytes}`);
    assert.equal((await r.arrayBuffer()).byteLength, row.enc_bytes);
    const mid = await fetch(`${base}bgm/map_peace.mp3`, { headers: { Range: 'bytes=1000-1999' } });
    assert.equal(mid.status, 206);
    assert.equal((await mid.arrayBuffer()).byteLength, 1000);
    assert.equal((await fetch(`${base}bgm/README.md`)).status, 200, 'the pack folder as it is in the tree');
  } finally {
    child.kill('SIGTERM');
    await new Promise(r => child.once('exit', r));
    rmSync(data, { recursive: true, force: true });
  }
});
