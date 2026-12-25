// The draft terms and privacy pages (web/frontier/terms.html, privacy.html, their sheet legal.css), SECURITY.md, and the
// links to them from the live devnet page's notice (devnetnotice.mjs) and the walletless demo (demo/build.mjs).
// Held here: both languages say the same things in the same order, every blank the operator must fill stands in both, the
// page says that it is a draft, nothing on it loads, stores or sends anything, no link opens a second game, and the numbers
// and the main facts on the pages are the ones in the code. Key-free, no DOM, no port.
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
    for (const [, h] of page.matchAll(/href="([^"]+)"/g)) assert.match(h, /^(?:#(?:ja|en)|(?:terms|privacy)\.html#(?:ja|en)|art\/ui\/logo\.svg|legal\.css|https:\/\/github\.com\/r0ze998\/wylls\/blob\/main\/(?:SECURITY\.md|LICENSE))$/, h);
    assert.match(page, /<meta name="referrer" content="no-referrer">/);
    assert.match(page, /<meta name="robots" content="noindex">/);
  });

  test(`${name}: says how to go back to the game, and links to the other page in the same language`, () => {
    // (a link into the game would open a second one on the same save: the tab that writes last wins, and orders are lost)
    const other = name === 'terms' ? 'privacy' : 'terms';
    assert.ok(ja.trimStart().startsWith('<p class="way">ゲームに戻るには、このページを閉じるか、「戻る」を押してください。'), 'first in the Japanese text');
    assert.ok(en.trimStart().startsWith('<p class="way">To go back to the game, close this page or press Back.'), 'first in the English text');
    for (const [l, text] of [['ja', ja], ['en', en]]) assert.match(text.match(/<p class="way">.*<\/p>/)[0], new RegExp(`<a href="${other}\\.html#${l}">`));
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
  assert.match(css, /main:has\(> :target\) > \[data-twin\] \{ scroll-margin-top: 100vh; \}/, 'and opens at its top, with the languages in sight');
});

test('the privacy page\'s numbers and names are the code\'s', () => {
  const ja = part(PAGES.privacy, 'ja'), en = part(PAGES.privacy, 'en');
  const chat = src('frontier-node/crates/herald/src/chat.rs');
  const days = +chat.match(/pub const KEEP_DAYS: u64 = (\d+);/)[1];
  assert.match(chat, /pub const REPORT_KEEP_DAYS: u64 = KEEP_DAYS;/);
  assert.ok(en.includes(`stay on the server for ${days} days.`) && en.includes(`stay for ${days} days from the report`), 'messages and reports');
  assert.ok(ja.includes(`サーバーに ${days} 日間残します`) && ja.includes(`通報の日から ${days} 日間残り`));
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
  // the connection's code of the day's counts is a plain hash with no secret in it, so every address can be tried: once there is
  // a secret, take the sentence about working it back off both languages
  assert.match(sponsor, /createHash\('sha256'\)\.update\((?:'wylls-sponsor-join-ip-v1'|domain)\)/);
  const open = !/createHmac|randomBytes/.test(sponsor);
  assert.equal(ja.includes('もとの IP アドレスを割り出せます'), open); assert.equal(en.includes('work out the original IP address'), open);
  // marches handed over: nothing deletes them
  const journal = src('frontier-node/crates/keeper/src/journal.rs');
  assert.match(journal, /CREATE TABLE IF NOT EXISTS owner_material\(/); assert.doesNotMatch(journal, /DELETE FROM owner_material/i);
  assert.ok(ja.includes('進軍の中身（行き先、道すじ、構え）') && en.includes('the contents of the march (where it goes, its path, its stance)'));
  // the list of access keys: who runs a key is in it, and the file has no end date of its own
  assert.match(src('workstreams/03-composability/mcp/src/api-keys.mjs'), /"kind": null \| "ai" \| "human" \| "service", "operator": null/);
  assert.ok(ja.includes('だれが動かしているか') && en.includes('who runs it'));
  // the web server in front of the world writes an access log unless its settings switch it off (nginx's default), with the
  // visitor's own address (realip) in it. Once the template says `access_log off;`, cut the line down in both languages: nginx's
  // error log still holds the address of each request that it refused
  const nginx = src('scripts/devnet/production/edge/nginx-wylls.conf.example');
  assert.match(nginx, /^real_ip_header CF-Connecting-IP;$/m);
  const logs = !/^\s*access_log\s+off;/m.test(nginx);
  assert.equal(ja.includes('<strong>IP アドレスそのもの</strong>'), logs); assert.equal(en.includes('<strong>the IP address itself</strong>'), logs);
});

// These sentences describe the relay of `claude/launch-lane2-all-20261225`: this one test fails on a tree without that branch,
// so that the page cannot be published before the code does what it says.
test('the relay lets its records of what was sent go after about a day, and the page says where an IP address stays as it is', () => {
  const ja = part(PAGES.privacy, 'ja'), en = part(PAGES.privacy, 'en');
  // What is not certain to be a player's is counted for the connection (quotaKeyOf), and that key stands in the count of sends left, in
  // the record of the send and in the log line. Once it is no bare address any more, take these sentences off both languages.
  const bare = /`addr:\$\{addressBucket\(ip\)\}`/.test(src('permutation-gateway/src/frontier/shapes.mjs'));
  for (const said of ['番号のかわりに IP アドレス（ネットのつなぎ先を表す番号）そのものが残ります。', 'IP アドレスそのものごとに数えます。', 'かわりに IP アドレスそのもの。']) assert.equal(ja.includes(said), bare, said);
  for (const said of ['the IP address itself (the number of your internet connection) is in it instead of your address.', 'we count for the IP address itself.', 'the IP address itself instead.']) assert.equal(en.includes(said), bare, said);
  assert.ok(ja.includes('ここでは IP アドレスを、そのままではなく、変換した符号で保存します。') && en.includes('Here the IP address is not saved as it is, but as a code made from it.'));
  const blocks = +src('permutation-gateway/src/frontier/relay-attempts.mjs').match(/^export const CLOSED_KEEP_BLOCKS = ([\d_]+);$/m)[1].replaceAll('_', '');
  assert.ok(Math.round(blocks * 0.4 / 86_400) === 1, `${blocks} blocks of 0.4 s are about a day`);
  assert.ok(ja.includes('届いたかどうかが決まってから、およそ一日で消します') && en.includes('It is deleted about a day after it is certain whether it arrived'));
  const [, orders, ms] = src('permutation-gateway/src/frontier/play-sent.mjs').match(/^export const PLAY_SENT_KEEP = Object\.freeze\(\{ orders: ([\d_]+), ms: ([\d_]+) \}\);$/m);
  const newest = (+orders.replaceAll('_', '')).toLocaleString('en-US');
  assert.equal(+ms.replaceAll('_', ''), 86_400_000, 'one day');
  assert.ok(ja.includes(`新しい ${newest} 件までを一日だけ残し`) && en.includes(`We keep the newest ${newest} for one day`));
});

test('both pages say how a village started without a wallet can be lost', () => {
  const days = +src(`${W}controller.mjs`).match(/^const SESSION_DAYS = (\d+) \* 86_400;$/m)[1];
  const key = src(`${W}fbrowserkey.mjs`), acts = src(`${W}fsponsored-act.mjs`);
  assert.match(key, /return `browser-key:\$\{origin\}\|\$\{programId\}\|\$\{seasonAddress\}`;/, 'a key belongs to one page address');
  for (const [name, page] of Object.entries(PAGES)) {
    const ja = part(page, 'ja'), en = part(page, 'en');
    // cleared, or deleted by the browser itself: https://webkit.org/tracking-prevention/ ("after 7 days of no user interaction")
    for (const w of ['サイトデータを消したとき|ブラウザのデータを消したとき', 'プライベートブラウズの画面を閉じたとき', '端末をなくしたとき', 'iPhone、iPad、Mac の Safari では、このサイトを 7 日間さわらない', '（URL）が変わ']) assert.match(ja, new RegExp(w), name);
    for (const w of ["When you clear the site's data|when you clear the browser's data", 'close a private window', 'lose the device', 'have not tapped or clicked anything on this site for 7 days', 'address \\(URL\\) of the game\'s page changes']) assert.match(en, new RegExp(w), name);
    // the key's own end. The operator does not pay for a new one and the page cannot ask for it (when it can: change both pages)
    assert.ok(ja.includes(`参加してから ${days} 日で`) && en.includes(`${days} days after you joined`), `${name}: ${days} days`);
    const renews = !/SetSession: Object\.freeze\(\{ code: 'SponsorActNotAllowed'/.test(acts);
    assert.equal(ja.includes('いまのゲームには、のばす方法がありません'), !renews); assert.equal(en.includes('At present the game has no way to renew'), !renews);
  }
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
