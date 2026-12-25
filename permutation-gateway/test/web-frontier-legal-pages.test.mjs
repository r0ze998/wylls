// The draft terms and privacy pages (web/frontier/terms.html, privacy.html, their sheet legal.css), SECURITY.md, and the
// links to them from the live devnet page's notice (devnetnotice.mjs) and the walletless demo (demo/build.mjs).
// Held here: both languages say the same things in the same order, every blank the operator must fill stands in both, the
// page says that it is a draft, nothing on it loads, stores or sends anything, and the numbers on the privacy page are the
// ones in the code. Key-free, no DOM, no port.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as DN from '../../permutation-server/web/frontier/devnetnotice.mjs';

const src = f => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const W = 'permutation-server/web/frontier/';
const PAGES = { terms: src(`${W}terms.html`), privacy: src(`${W}privacy.html`) };
const BLANKS = {
  terms: ['operator', 'contact', 'age', 'region', 'liability', 'law', 'date'],
  privacy: ['operator', 'contact', 'log-days', 'backup-days', 'hosts', 'signup-days', 'age', 'date'],
};
const part = (s, l) => { const m = s.match(new RegExp(`<section id="${l}" lang="${l}" data-twin>([\\s\\S]*?)</section>`)); assert.ok(m, `one ${l} section`); return m[1]; };
const tags = s => [...s.matchAll(/<(\/?[a-z0-9]+)/g)].map(m => m[1]).join(' ');
const blanks = s => [...s.matchAll(/<mark data-blank="([a-z-]+)">([^<]*)<\/mark>/g)];

for (const [name, page] of Object.entries(PAGES)) {
  const ja = part(page, 'ja'), en = part(page, 'en');

  test(`${name}: Japanese and English have the same headings, lists, links and blanks in the same order`, () => {
    assert.equal(tags(ja), tags(en));
    assert.deepEqual(blanks(ja).map(m => m[1]), blanks(en).map(m => m[1]));
    const nums = s => [...s.matchAll(/<h2>(\d+)\./g)].map(m => +m[1]);
    assert.deepEqual(nums(ja), nums(en));
    assert.deepEqual(nums(en), nums(en).map((_, i) => i + 1), 'numbered without a gap');
    const refs = s => [...s.matchAll(/href="([^"#]*)/g)].map(m => m[1]);
    assert.deepEqual(refs(ja), refs(en));
    assert.doesNotMatch(en, /[぀-ヿ㐀-鿿]/, 'no Japanese in the English text');
  });

  test(`${name}: says that it is a draft, and marks every blank in both languages`, () => {
    assert.match(page, /<title>[^<]*\(draft\)<\/title>/);
    assert.match(ja, /<h1>[^<]*（下書き）<\/h1>\n<div class="draft" role="note">/);
    assert.match(en, /<h1>[^<]*\(draft\)<\/h1>\n<div class="draft" role="note">/);
    assert.match(ja, /弁護士などの専門家は、まだ読んでいません。運営者の承認もまだです。/);
    assert.match(en, /No lawyer has read it, and the operator has not approved it\./);
    assert.deepEqual([...new Set(blanks(en).map(m => m[1]))], BLANKS[name]);
    for (const m of blanks(ja)) assert.match(m[2], /^［未記入：.+］$/);
    for (const m of blanks(en)) assert.match(m[2], /^\[to fill in: .+\]$/);
    assert.equal((page.match(/<mark/g) ?? []).length, blanks(page).length, 'every mark is a named blank');
  });

  test(`${name}: loads one sheet and one picture of its own, no script, no form, nothing from another site`, () => {
    assert.doesNotMatch(page, /<(?:script|iframe|form|input|img|object|embed|video|audio|style)\b/i);
    assert.doesNotMatch(page, /\son[a-z]+=|\sstyle=|javascript:/i);
    assert.deepEqual([...page.matchAll(/<link [^>]*href="([^"]+)"/g)].map(m => m[1]), ['art/ui/logo.svg', 'legal.css']);
    assert.equal(page.split('</head>').length, 2, 'one </head> (the demo build adds its tags there)');
    for (const [, h] of page.matchAll(/href="([^"]+)"/g)) assert.match(h, /^(?:\.\/|#(?:ja|en)|(?:terms|privacy)\.html(?:#(?:ja|en))?|art\/ui\/logo\.svg|legal\.css|https:\/\/github\.com\/r0ze998\/wylls\/blob\/main\/(?:SECURITY\.md|LICENSE))$/, h);
    assert.match(page, /<meta name="referrer" content="no-referrer">/);
    assert.match(page, /<meta name="robots" content="noindex">/);
  });

  test(`${name}: no e-mail address, no address that has not been bought, no promise of a date`, () => {
    assert.doesNotMatch(page, /[\w.+-]+@[\w-]+\.\w/);
    assert.doesNotMatch(page, /wylls\.xyz/i);
    assert.doesNotMatch(page, /coming soon|近日/i);
  });
}

test('the sheet asks for nothing and shows one language when the address names it', () => {
  const css = src(`${W}legal.css`).replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(css, /url\(|@import|@font-face/);
  assert.match(css, /main:has\(> #en:target\) > #ja, main:has\(> #ja:target\) > #en \{ display: none; \}/);
});

test('the privacy page\'s numbers and names are the code\'s', () => {
  const ja = part(PAGES.privacy, 'ja'), en = part(PAGES.privacy, 'en');
  const chat = src('frontier-node/crates/herald/src/chat.rs');
  const days = +chat.match(/pub const KEEP_DAYS: u64 = (\d+);/)[1];
  assert.match(chat, /pub const REPORT_KEEP_DAYS: u64 = KEEP_DAYS;/);
  assert.equal(en.match(new RegExp(`for ${days} days`, 'g'))?.length, 2, 'messages and reports');
  assert.equal(ja.match(new RegExp(`${days} 日間残`, 'g'))?.length, 2);
  const mcp = +src('workstreams/03-composability/mcp/bin/public-settings.mjs').match(/auditRetentionDays[^0-9]*(\d+)/)[1];
  assert.match(en, new RegExp(`stay for ${mcp} days\\.`)); assert.ok(ja.includes(`${mcp} 日間残します`));
  // Play online: every outside server the match code names is named on the page
  const net = src('permutation-gateway/demo/src/matchnet.mjs');
  const hosts = [...net.matchAll(/(?:wss:\/\/|stun:)([\w.-]+)/g)].map(m => m[1]);
  assert.ok(hosts.length >= 4, `the match code's servers: ${hosts}`);
  for (const h of hosts) {
    const said = h.includes('google') ? 'Google' : h.includes('cloudflare') ? 'Cloudflare' : h.split('.').slice(-2).join('.');
    assert.ok(ja.includes(said) && en.includes(said), `${h} is named`);
  }
  // the sponsor's ledger: first villages kept for good, the address only as a code
  const sponsor = src('permutation-gateway/src/frontier/join-sponsor.mjs');
  assert.match(sponsor, /s\.sponsorVillageDone \?\?= \{ wallets: \{\}, guests: \{\} \};/);
  assert.match(sponsor, /export const ipTag = \(day, ip\) => createHash\('sha256'\)/);
  // …and the relay's quota: while a shape without a confirmed player is counted under its address as it is, the page says so
  // (when shapes.mjs stores a code there too, take the line off both languages)
  const raw = /`addr:\$\{addressBucket\(ip\)\}`/.test(src('permutation-gateway/src/frontier/shapes.mjs'));
  assert.equal(en.includes('the IP address <strong>as it is</strong>'), raw);
  assert.equal(ja.includes('IP アドレスを<strong>そのまま</strong>'), raw);
});

test('the live devnet notice links to both pages in the language of the page, in a tab of their own', () => {
  try {
    for (const [l, terms, privacy] of [['ja', '利用規約（下書き）', 'プライバシー（下書き）'], ['en', 'Terms (draft)', 'Privacy (draft)']]) {
      setLang(l);
      const links = `<span class="dn-links"><a href="terms.html#${l}" target="_blank" rel="noopener">${terms}</a> <a href="privacy.html#${l}" target="_blank" rel="noopener">${privacy}</a></span>`;
      for (const guest of [false, true]) {
        assert.ok(DN.joinNoteHtml({ guest }).toString().endsWith(` ${links}</p>`), 'the join card');
        assert.ok(DN.joinNoteHtml({ guest, at: 'head' }).toString().endsWith(` ${links}</p>`), 'the phone\'s copy');
        assert.ok(DN.footHtml({ guest }).toString().endsWith(`<p>${links}</p></footer>`), 'the More sheet');
      }
    }
  } finally { setLang('ja'); }
});

test('the demo build puts the same links under its More sheet, without a script', () => {
  const build = src('permutation-gateway/demo/build.mjs');
  assert.equal(src(`${W}index.html`).split('    <div id="panel-body"></div>\n').length, 2, 'the line the build looks for');
  assert.match(build, /legalLinks\('ja', '利用規約（下書き）', 'プライバシー（下書き）'\)/);
  assert.match(build, /legalLinks\('en', 'Terms \(draft\)', 'Privacy \(draft\)'\)/);
  for (const f of ['terms.html', 'privacy.html', 'legal.css']) assert.ok(!build.match(/const SKIP = \[.*/)[0].includes(f.split('.')[0]), `${f} is copied`);
});

test('SECURITY.md: both languages, a draft, no address, no promise', () => {
  const s = src('SECURITY.md');
  assert.match(s, /^# Security$/m); assert.match(s, /^# セキュリティ$/m);
  assert.doesNotMatch(s, /[\w.+-]+@[\w-]+\.\w|wylls\.xyz/i);
  assert.ok(s.includes('[to fill in: private contact]') && s.includes('［未記入：非公開の連絡先］'));
  assert.match(s, /draft/i); assert.match(s, /下書き/);
});
