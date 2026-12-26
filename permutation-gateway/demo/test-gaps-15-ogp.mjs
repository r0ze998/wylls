#!/usr/bin/env node
// test-gaps-15 (#338 demo-ogp, verify-pr338): EVERY HTML file in a built demo bundle — at any depth, not a list — carries
// the link-preview tags, so a new page cannot ship without them (verify-pr338 found /wylls/spectate.html live with none:
// build.mjs and check.mjs had a fixed page list). Independent of check.mjs: its own walk, its own tag reader.
//
//   node test-gaps-15-ogp.mjs --dir dist-pages --site-url https://r0ze998.github.io/wylls/ [--checker]
//   node test-gaps-15-ogp.mjs --dir dist                     (a build without --site-url: no page has any tag)
//
// With --site-url, for each HTML file under --dir: every tag build.mjs writes is in the static <head> exactly once;
// og:url is the site; every URL in a tag is an absolute https:// URL under the site; og:image = twitter:image names a file
// in the bundle whose bytes are a real 1200×630 PNG (signature + IHDR) and whose ?v= is that file's sha256 prefix; the
// width/height tags say the same; no "season" in the copy or the <title>. And the set of HTML files is exactly the pages
// of permutation-server/web/ (any depth) + the generated index.html and 404.html, so the walk cannot pass on a thin bundle.
// --checker: check.mjs itself must FAIL on a copy of the bundle with the tags stripped from any ONE page (each page in turn).
// Reads files only (no browser, no network, no key); the --checker copy goes to a temp dir and is removed.
import { readFile, readdir, writeFile, cp, rm, mkdtemp } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const { values: opt } = parseArgs({ options: { dir: { type: 'string' }, 'site-url': { type: 'string', default: '' }, checker: { type: 'boolean', default: false } } });
if (!opt.dir) { console.error('--dir <built bundle> is required'); process.exit(2); }
const D = resolve(opt.dir), SITE = opt['site-url'];
const HERE = new URL('.', import.meta.url).pathname, WEB = join(HERE, '..', '..', 'permutation-server', 'web');
const fails = [];
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };

async function htmlUnder(d, base = d) {
  const out = [];
  for (const e of await readdir(d, { withFileTypes: true })) {
    const p = join(d, e.name);
    if (e.isDirectory()) out.push(...await htmlUnder(p, base));
    else if (/\.html?$/i.test(e.name)) out.push(relative(base, p).split('\\').join('/'));
  }
  return out.sort();
}
// every <meta …> in a chunk of HTML: its attributes by name, any order, either quote, entities decoded
const decode = v => v.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const metas = s => [...s.matchAll(/<meta\b([^>]*)>/gi)].map(m => Object.fromEntries([...m[1].matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(a => [a[1].toLowerCase(), decode(a[2] ?? a[3])])));
const keyOf = m => m.property ?? m.name;
const REQUIRED = ['description', 'og:type', 'og:site_name', 'og:locale', 'og:url', 'og:title', 'og:description', 'og:image', 'og:image:type', 'og:image:width', 'og:image:height', 'og:image:alt',
  'twitter:card', 'twitter:site', 'twitter:title', 'twitter:description', 'twitter:image', 'twitter:image:alt'];
const png = b => (b && b.length > 33 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) && b.subarray(12, 16).toString() === 'IHDR') ? { w: b.readUInt32BE(16), h: b.readUInt32BE(20) } : null;

const pages = await htmlUnder(D);
// (ai-marketplace-p1, owner Q-AIM-15 (c): the AI General hall, frontier/hall.html, is not published until real records exist —
//  build.mjs skips it, so it is the one web/ page that is not in the bundle)
const expected = [...new Set([...(await htmlUnder(WEB)).filter(f => f !== 'frontier/hall.html'), 'index.html', ...(pages.includes('404.html') ? ['404.html'] : [])])].sort();
check(JSON.stringify(pages) === JSON.stringify(expected), `the bundle's HTML files are web/'s pages + index.html/404.html: ${pages.length} (${pages.join(' ')})${JSON.stringify(pages) === JSON.stringify(expected) ? '' : `; expected ${expected.join(' ')}`}`);

if (!SITE) {
  for (const f of pages) {
    const tags = metas(await readFile(join(D, f), 'utf8')).map(keyOf).filter(k => /^(?:og|twitter):/.test(k ?? ''));
    check(tags.length === 0, `${f}: no og:/twitter: tag without --site-url${tags.length ? ` (found ${tags.join(' ')})` : ''}`);
  }
} else {
  const site = new URL(SITE);
  check(site.protocol === 'https:' && SITE.endsWith('/'), `--site-url ${SITE} is https:// and ends with "/"`);
  for (const f of pages) {
    const s = await readFile(join(D, f), 'utf8');
    const end = s.search(/<\/head>/i);
    const head = end < 0 ? '' : s.slice(0, end), all = metas(head);
    const vals = k => all.filter(m => keyOf(m) === k).map(m => m.content);
    const one = k => { const v = vals(k); return v.length === 1 ? v[0] : null; };
    const bad = REQUIRED.filter(k => one(k) === null);
    check(end >= 0 && bad.length === 0, `${f}: every link-preview tag once in the static <head>${bad.length ? ` (missing or doubled: ${bad.join(' ')})` : ''}`);
    if (bad.length) continue;
    check(one('og:url') === SITE, `${f}: og:url ${one('og:url')} is the site`);
    const urls = all.filter(m => /^(?:og|twitter):/.test(keyOf(m) ?? '') && /^[a-z]+:|^\/\/|^\/|\.png(?:\?|$)/i.test(m.content));
    const notAbs = urls.filter(m => { try { const u = new URL(m.content); return u.protocol !== 'https:' || !u.href.startsWith(SITE); } catch { return true; } });
    check(urls.length >= 3 && notAbs.length === 0, `${f}: every URL in a tag (${urls.length}) is absolute https under the site${notAbs.length ? `: ${notAbs.map(m => `${keyOf(m)}=${m.content}`).join(' ')}` : ''}`);
    const img = one('og:image');
    check(img === one('twitter:image'), `${f}: og:image = twitter:image`);
    let u = null; try { u = new URL(img); } catch {}
    const rel = u && u.href.startsWith(SITE) ? decodeURIComponent(u.pathname.slice(site.pathname.length)) : null;
    const bytes = rel ? await readFile(join(D, rel)).catch(() => null) : null, dim = png(bytes);
    check(!!dim && dim.w === 1200 && dim.h === 630, `${f}: og:image ${rel} is in the bundle and is a 1200×630 PNG (${dim ? `${dim.w}×${dim.h}` : 'not a PNG / missing'})`);
    check(one('og:image:width') === String(dim?.w) && one('og:image:height') === String(dim?.h) && one('og:image:type') === 'image/png', `${f}: og:image:width/height/type say the picture's own ${dim?.w}×${dim?.h} PNG`);
    const v = u?.searchParams.get('v');
    check(!!bytes && v === createHash('sha256').update(bytes).digest('hex').slice(0, v?.length || 8) && (v?.length ?? 0) >= 8, `${f}: og:image ?v=${v} is the picture's sha256 prefix (a new picture gets a new URL)`);
    check(one('twitter:card') === 'summary_large_image', `${f}: twitter:card summary_large_image`);
    const title = /<title>([^<]*)<\/title>/i.exec(head)?.[1] ?? '';
    const season = [...all.map(m => m.content ?? ''), title].filter(t => /season/i.test(t));
    check(season.length === 0, `${f}: no "season" in the tags or the <title>${season.length ? `: ${season.join(' | ')}` : ''}`);
  }
  if (opt.checker) {
    // check.mjs must notice a page without the tags, whichever page it is
    const tmp = await mkdtemp(join(tmpdir(), 'tg15-ogp-'));
    try {
      const copy = join(tmp, 'b');
      await cp(D, copy, { recursive: true });
      for (const f of pages) {
        const p = join(copy, f), orig = await readFile(p, 'utf8');
        await writeFile(p, orig.replace(/<meta (?:property|name)="(?:og|twitter):[^"]*" content="[^"]*">\n?/g, ''));
        let rc = 0, out = '';
        try { out = execFileSync(process.execPath, [join(HERE, 'check.mjs'), '--dir', copy, '--site-url', SITE], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { rc = e.status ?? 1; out = String(e.stdout ?? ''); }
        check(rc !== 0 && out.split("\n").some(l => l.startsWith(`FAIL ${f} `)), `check.mjs fails (rc ${rc}) and names ${f} when only that page lacks the tags`);
        await writeFile(p, orig);
      }
    } finally { await rm(tmp, { recursive: true, force: true }); }
  }
}
console.log(fails.length ? `\n${fails.length} check(s) failed` : `\nall checks passed (${pages.length} pages)`);
process.exit(fails.length ? 1 : 0);
