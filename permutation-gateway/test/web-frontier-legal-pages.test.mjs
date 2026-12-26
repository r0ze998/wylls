// The draft terms and privacy pages (web/frontier/terms.html, privacy.html, their sheet legal.css), SECURITY.md, and the
// links to them from the live devnet page's notice (devnetnotice.mjs) and the walletless demo (demo/build.mjs).
// Held here: both languages say the same things in the same order, every blank the operator must fill stands in both or in
// neither, no page with an empty one is published, the page says that it is a draft, nothing on it loads, stores or sends
// anything, no link opens a second game, and the numbers and the main facts on the pages are the ones in the code. Key-free,
// no DOM, no port.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as DN from '../../permutation-server/web/frontier/devnetnotice.mjs';
import { LEGAL_LINKS, emptyBlanks } from '../demo/legalpages.mjs';

const src = f => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const W = 'permutation-server/web/frontier/';
const PAGES = { terms: src(`${W}terms.html`), privacy: src(`${W}privacy.html`) };
// What the operator fills in, by page. An answer takes the place of the whole <mark>, in both languages.
const BLANKS = {
  terms: ['operator', 'contact', 'age', 'region', 'liability', 'law', 'date'],
  privacy: ['operator', 'contact', 'log-days', 'backup-days', 'hosts', 'signup-days', 'age', 'date'],
};
const NOTE = { ja: '色のついた［未記入］は、これから運営者が決めるところです。', en: ' The coloured [to fill in] parts are for the operator to decide.' };
const part = (s, l) => { const m = s.match(new RegExp(`<section id="${l}" lang="${l}" data-twin>([\\s\\S]*?)</section>`)); assert.ok(m, `one ${l} section`); return m[1]; };
const tags = s => [...s.matchAll(/<(\/?[a-z0-9]+)/g)].map(m => m[1]).join(' ');
const MARK = /<mark data-blank="([a-z-]+)">([^<]*)<\/mark>/g;
const blanks = s => [...s.matchAll(MARK)];
const left = s => blanks(s).map(m => m[1]);
const mails = s => new Set([...s.matchAll(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g)].map(m => m[0])).size;

// What holds for either page, whether its blanks are filled in or not: asked of both pages as they are, and of filled copies below.
const RULES = {
  'Japanese and English have the same headings, lists, links and blanks in the same order': page => {
    const ja = part(page, 'ja'), en = part(page, 'en');
    assert.deepEqual(left(ja), left(en), 'a blank is filled in both languages or in neither');
    assert.equal(tags(ja), tags(en));
    const nums = s => [...s.matchAll(/<h2>(\d+)\./g)].map(m => +m[1]);
    assert.deepEqual(nums(ja), nums(en));
    assert.deepEqual(nums(en), nums(en).map((_, i) => i + 1), 'numbered without a gap');
    const refs = s => [...s.matchAll(/href="([^"#]*)/g)].map(m => m[1]);
    assert.deepEqual(refs(ja), refs(en));
    assert.doesNotMatch(en, /[぀-ヿ㐀-鿿]/, 'no Japanese in the English text');
  },

  'says that it is a draft, and marks every blank in both languages': (page, name) => {
    const ja = part(page, 'ja'), en = part(page, 'en');
    assert.match(page, /<title>[^<]*\(draft\)<\/title>/);
    assert.match(ja, /<h1>[^<]*（下書き）<\/h1>\n<div class="draft" role="note">/);
    assert.match(en, /<h1>[^<]*\(draft\)<\/h1>\n<div class="draft" role="note">/);
    assert.match(ja, /弁護士などの専門家は、まだ読んでいません。運営者の承認もまだです。/);
    assert.match(en, /No lawyer has read it, and the operator has not approved it\./);
    for (const b of left(page)) assert.ok(BLANKS[name].includes(b), `"${b}" is not one of this page's blanks`);
    for (const m of blanks(ja)) assert.match(m[2], /^［未記入：.+］$/, `${m[1]}: an answer takes the place of the whole mark`);
    for (const m of blanks(en)) assert.match(m[2], /^\[to fill in: .+\]$/, `${m[1]}: an answer takes the place of the whole mark`);
    assert.equal((page.match(/<mark/g) ?? []).length, blanks(page).length, 'every mark is a named blank');
    assert.equal(page.split('data-blank').length - 1, blanks(page).length, 'the word stands in the marks alone, so whoever looks for it finds none once all are filled in');
    assert.doesNotMatch(page.replace(MARK, ''), /［未記入：|\[to fill in:/, 'every blank has its mark');
    for (const [l, text] of [['ja', ja], ['en', en]]) assert.equal(text.includes(NOTE[l]), left(page).length > 0, `the note on top speaks of the coloured parts as long as there is one, and no longer (${l}: "${NOTE[l].trim()}")`);
  },

  'loads one sheet and one picture of its own, no script, no form, nothing from another site': page => {
    assert.doesNotMatch(page, /<(?:script|iframe|form|input|img|object|embed|video|audio|style)\b/i);
    assert.doesNotMatch(page, /\son[a-z]+=|\sstyle=|javascript:/i);
    assert.deepEqual([...page.matchAll(/<link [^>]*href="([^"]+)"/g)].map(m => m[1]), ['art/ui/logo.svg', 'legal.css']);
    assert.equal(page.split('</head>').length, 2, 'one </head> (the demo build adds its tags there)');
    const known = /^(?:#(?:ja|en)|(?:terms|privacy)\.html#(?:ja|en)|art\/ui\/logo\.svg|legal\.css|https:\/\/github\.com\/r0ze998\/wylls\/blob\/main\/(?:SECURITY\.md|LICENSE))$/;
    const other = [...new Set([...page.matchAll(/href="([^"]+)"/g)].map(m => m[1]).filter(h => !known.test(h)))];
    assert.ok(other.length <= (left(page).includes('contact') ? 0 : 1), `no link but these, and the operator's contact once it is filled in: ${other.join(' ')}`);
    for (const h of other) assert.match(h, /^(?:mailto:|https:\/\/)/);
    assert.match(page, /<meta name="referrer" content="no-referrer">/);
    assert.match(page, /<meta name="robots" content="noindex">/);
  },

  'says how to go back to the game, and links to the other page in the same language': (page, name) => {
    // (a link into the game would open a second one on the same save: the tab that writes last wins, and orders are lost)
    const ja = part(page, 'ja'), en = part(page, 'en'), other = name === 'terms' ? 'privacy' : 'terms';
    assert.ok(ja.trimStart().startsWith('<p class="way">ゲームに戻るには、このページを閉じるか、「戻る」を押してください。'), 'first in the Japanese text');
    assert.ok(en.trimStart().startsWith('<p class="way">To go back to the game, close this page or press Back.'), 'first in the English text');
    for (const [l, text] of [['ja', ja], ['en', en]]) assert.match(text.match(/<p class="way">.*<\/p>/)[0], new RegExp(`<a href="${other}\\.html#${l}">`));
  },

  'no e-mail address, no address that has not been bought, no promise of a date': page => {
    assert.ok(mails(page) <= (left(page).includes('contact') ? 0 : 1), 'no e-mail address but the contact that the operator fills in');
    assert.doesNotMatch(page, /wylls\.xyz/i);
    assert.doesNotMatch(page, /coming soon|近日/i);
  },
};
for (const [name, page] of Object.entries(PAGES)) for (const [what, rule] of Object.entries(RULES)) test(`${name}: ${what}`, () => rule(page, name));

test('the operator can fill in the blanks without a change to this file, and a page with an empty one is not published', () => {
  const all = (page, name) => { for (const rule of Object.values(RULES)) rule(page, name); };
  const fill = (page, contact) => page.replace(MARK, (m, b, words) => (b === 'contact' ? contact : words.startsWith('［') ? '答え' : 'the answer')).replace(NOTE.ja, '').replace(NOTE.en, '');
  for (const [name, page] of Object.entries(PAGES)) {
    assert.deepEqual(emptyBlanks(page), [...new Set(left(page))], `${name}: the check names what is left on the page`);
    // every blank filled in (the contact is a name, an address or a link), and the note's sentence on them gone
    for (const contact of ['@example', 'help@example.org', '<a href="mailto:help@example.org">help@example.org</a>', '<a href="https://example.org/@example">@example</a>']) { all(fill(page, contact), name); assert.deepEqual(emptyBlanks(fill(page, contact)), []); }
    // one empty again: `ja` and `en` are what stands in its place in the two languages, `note` whether the sentence is there
    const BLANK = { ja: '<mark data-blank="date">［未記入：日付］</mark>', en: '<mark data-blank="date">[to fill in: the date]</mark>' };
    const one = ({ ja = BLANK.ja, en = BLANK.en, note = true } = {}) => {
      const [head, rest] = fill(page, '@example').split('<section id="en"');
      const put = (s, words, l) => { const i = s.lastIndexOf('</section>'), t = `${s.slice(0, i)}<p>${words}</p>\n${s.slice(i)}`; return note ? t.replace(/(<div class="draft" role="note">\n<p>.*<\/p>\n<p>.*)(<\/p>)/, (m, a, z) => `${a}${NOTE[l]}${z}`) : t; };
      return `${put(head, ja, 'ja')}<section id="en"${put(rest, en, 'en')}`;
    };
    all(one(), name); assert.deepEqual(emptyBlanks(one()), ['date'], `${name}: one left`);
    for (const [why, bad] of Object.entries({
      'filled in one language only': one({ ja: '答え' }),
      'the mark around the answer': one({ ja: '<mark data-blank="date">答え</mark>', en: '<mark data-blank="date">the answer</mark>' }),
      'the words without the mark': one({ ja: '［未記入：日付］', en: '[to fill in: the date]' }),
    })) { assert.throws(() => all(bad, name), assert.AssertionError, `${name}: ${why}`); assert.notDeepEqual(emptyBlanks(bad), [], `${name}: ${why}`); }
    assert.throws(() => all(one({ ja: '答え', en: 'the answer' }), name), /coloured parts/, `${name}: the sentence on the coloured parts goes with the last blank`);
  }
  // demo/check.mjs asks it of both pages, and holds a publication back only because the workflow uploads nothing that it has not passed
  const check = src('permutation-gateway/demo/check.mjs');
  assert.match(check, /^import \{ emptyBlanks \} from '\.\/legalpages\.mjs';$/m);
  assert.match(check, /for \(const f of \['terms\.html', 'privacy\.html'\]\) \{\n[^\n]*emptyBlanks\(s\);\n  check\(s !== null && empty\.length === 0, /);
  const flow = src('.github/workflows/pages-demo.yml'), at = w => { assert.equal(flow.split(w).length, 2, `once in pages-demo.yml: ${w}`); return flow.indexOf(w); };
  assert.ok(at('node build.mjs --base') < at('node check.mjs --site-url') && at('node check.mjs --site-url') < at('actions/upload-pages-artifact@'));
  assert.match(flow.slice(at('\n  deploy:\n')), /^\n  deploy:\n    name: [^\n]*\n    needs: build\n/); assert.doesNotMatch(flow, /continue-on-error|always\(\)|\|\| true/);
});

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
  // the MCP log's code of a connection is made with a number kept in a file beside the log, so whoever has both can work it back
  const beside = src('workstreams/03-composability/mcp/src/audit.mjs').includes('return `${auditFile}.salt.${programId}.${worldAddress}`;');
  assert.equal(ja.includes('接続元の符号から、もとの IP アドレスを割り出せます'), beside); assert.equal(en.includes('work out the original IP address from the code for the connection'), beside);
  // Play online: every outside server the match code names is named on the page
  const net = src('permutation-gateway/demo/src/matchnet.mjs');
  const hosts = [...net.matchAll(/(?:wss:\/\/|stun:)([\w.-]+)/g)].map(m => m[1]);
  assert.ok(hosts.length >= 4, `the match code's servers: ${hosts}`);
  for (const h of hosts) {
    const said = h.includes('google') ? 'Google' : h.includes('cloudflare') ? 'Cloudflare' : h.split('.').slice(-2).join('.');
    assert.ok(ja.includes(said) && en.includes(said), `${h} is named`);
  }
  // the sponsor's ledger: first villages kept for good
  assert.match(src('permutation-gateway/src/frontier/join-sponsor.mjs'), /s\.sponsorVillageDone \?\?= \{ wallets: \{\}, guests: \{\} \};/);
  assert.ok(ja.includes('最初の村の手数料を立て替えた番号（公開鍵）と、その日付。二度目を防ぐため、期限なく残します。') && en.includes('whose first village the operator paid for, and the day. This stays without an end date'));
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

// The operator's answers of 2026-12-26 that the servers have to keep: change a setting, and this says which sentence is wrong now. It reads
// the settings for the server only. The templates for a Mac (scripts/devnet/production/mac) delete no log, and nothing deletes a backup
// that was sent to another place: whoever publishes the page looks after those two.
test('what the operator answered is what the server settings do', () => {
  const says = (page, l, start) => +(part(PAGES[page], l).match(new RegExp(`<p>${start}[^\\n]*(?:残す期間：|Kept for: )\\D*(\\d+)[^\\n]*</p>`))?.[1] ?? NaN), open = [...left(PAGES.terms), ...left(PAGES.privacy)];
  if (!open.includes('log-days')) {
    const days = +src('scripts/devnet/production/logrotate/journald-wylls.conf.example').match(/^MaxRetentionSec=(\d+)day$/m)[1];
    for (const [l, start] of [['ja', 'サーバーは、次のことを書き残します。'], ['en', 'The servers write down the following\\.']]) assert.equal(says('privacy', l, start), days, `${l}: the servers' log is kept for ${days} days (journald-wylls.conf.example)`);
  }
  if (!open.includes('backup-days')) {
    const days = +src('docs/frontier/devnet/PRODUCTION-VPS-RUNBOOK.md').match(/ hourly, keep 48 \+ daily (\d+) /)[1], tool = 'scripts/devnet/production/bootstrap/move-lib.mjs';
    if (existsSync(new URL(`../../${tool}`, import.meta.url))) assert.equal(+src(tool).match(/^export function keepList\(names, keep, days = (\d+)\)/m)[1], days, 'the backup tool keeps what the runbook says');
    for (const [l, start] of [['ja', 'こわれたときに戻せるように、'], ['en', 'We copy the servers\' records']]) assert.equal(says('privacy', l, start), days, `${l}: a backup is kept for ${days} days (PRODUCTION-VPS-RUNBOOK.md)`);
  }
  // a rule by country would stand in front of the servers
  const edge = 'scripts/devnet/production/edge/', all = part(PAGES.terms, 'ja').includes('断っている国や地域は、今はありません') || part(PAGES.terms, 'en').includes('refuses no country or region');
  if (all) for (const f of readdirSync(new URL(`../../${edge}`, import.meta.url)).filter(f => /\.(?:example|json)$/.test(f))) assert.doesNotMatch(src(edge + f), /geoip|ip\.src\.country|cf-?ipcountry/i, `${f} refuses a country, and the terms say that none is refused`);
});

test('the pages say nothing on the number of a device as long as no page and no server for AI players sends one', () => {
  // The gateway keeps the public key of a device (guest, guestSig: join-sponsor.mjs) when a program sends one. The day the game does, the
  // privacy page needs a sentence on it: that it is kept, what for, and for how long.
  assert.match(src('permutation-gateway/src/frontier/join-sponsor.mjs'), /\bguestSig\b/);
  for (const d of ['permutation-server/web/', 'workstreams/03-composability/mcp/src/', 'permutation-gateway/mcp/']) {
    const files = readdirSync(new URL(`../../${d}`, import.meta.url), { recursive: true }).filter(f => f.endsWith('.mjs') && !f.includes('node_modules'));
    assert.ok(files.length > 0, d); assert.deepEqual(files.filter(f => /\bguestSig\b/.test(src(d + f))), [], `${d}: this sends the number of a device now, and the privacy page does not say so`);
  }
});

// These sentences are true only of a gateway that has address-tags.mjs: on a tree without it this one test is red, on purpose. It is a
// reminder and holds nothing back: pages-demo.yml publishes every merge that touches the pages, also when CI is red, and the stop in
// demo/check.mjs looks at the blanks alone. So people keep the order: that gateway on main, then running for World 4, its old logs and
// copies with whole IP addresses deleted, the blanks filled in, and only then the pages.
test('the relay lets its records of what was sent go after about a day, and keeps an IP address only as a code of that day', () => {
  const ja = part(PAGES.privacy, 'ja'), en = part(PAGES.privacy, 'en'), relay = f => src(`permutation-gateway/src/frontier/${f}`);
  assert.ok(existsSync(new URL('../src/frontier/address-tags.mjs', import.meta.url)), 'RED ON PURPOSE. The privacy page says that the gateway keeps an IP address only as a code of that day, and the gateway of this tree '
    + 'still writes the address itself. What has to be on main first: the gateway change that adds permutation-gateway/src/frontier/address-tags.mjs. Do not merge these pages before it, and do not take this test out.');
  const tags = relay('address-tags.mjs'), quota = relay('quota.mjs'), sponsor = relay('join-sponsor.mjs'), sends = relay('routes/relay.mjs');
  // Somebody who is no confirmed player is counted under a code. The record of the send and the log line say only "address", and
  // the operator's receipt in that record names the wallet and the device, never the connection.
  assert.match(quota, /^export const chargedTo = key => \(String\(key\)\.startsWith\('citizen:'\) \? key : 'address'\);$/m);
  assert.match(sends, /quotaKey: chargedTo\(key\),/); assert.match(sends, /quota \$\{chargedTo\(key\)\}, moved/);
  assert.match(sponsor, /const receipt = \{ kind, day, wallet, \.\.\.\(guest \? \{ guest \} : \{\}\), \.\.\.\(room \? \{ room \} : \{\}\), lamports: worst \};/);
  assert.ok(ja.includes('あなたの番号。IP アドレス（ネットのつなぎ先を表す番号）は書きません。だれの操作か確かめられないときは、あなたの番号も書きません。'));
  assert.ok(en.includes('and your address. Your IP address (the number of your internet connection) is not in it. If it cannot be confirmed whose action it was, your address is not in it either.'));
  assert.ok(ja.includes('取引の番号、だれの操作か確かめられたときはあなたの番号。</li>') && en.includes('and, if it can be confirmed whose action it was, your address.</li>'), 'the log of a send');
  // a refusal's log line: the shortened keys alone
  assert.doesNotMatch(sponsor, /ip#/);
  assert.ok(ja.includes('<li>手数料を断ったとき：短くした番号。</li>') && en.includes('<li>When a fee is refused: a shortened address.</li>'));
  // the code: made with a random number that stands beside the counts for the day (until then it can be worked back) and goes with
  // them: the operator's book at midnight, the count of sends with the game day or after 24 hours, also when nobody plays
  assert.match(tags, /createHmac\('sha256', secret\)/); assert.match(tags, /newSecret = \(\) => randomBytes\(32\)/);
  assert.match(sponsor, /s\.sponsorJoin\.day !== day\) s\.sponsorJoin = \{ day, count: 0, /);
  const forget = quota.match(/\n  forgetAddresses\(day = -1\) \{\n([\s\S]*?)\n  \}\n/)[1];
  assert.match(forget, /this\.now\(\) - s\.at < GAME_DAY_SECS \* 1000\) return;/); assert.match(forget, /delete this\.store\.state\.quotaSecret;/); assert.match(forget, /delete this\.entries\[k\];/);
  const minute = relay('app.mjs').match(/\nexport function everyMinute\([\s\S]*?\n\}\n/)[0];
  assert.match(minute, /joinSponsor\?\.ledger\(\);/); assert.match(minute, /quota\.forgetAddresses\(\);/); assert.match(minute, /store\.save\(\);/);
  assert.match(relay('server.mjs'), /everyMinute\(apps\.ctx\)/); assert.match(relay('server.mjs'), /setInterval\(minute, 60_000\)/);
  assert.ok(ja.includes('その日のうちは、この記録を持つ人が手間をかければ、もとの IP アドレスを割り出せます。それがだれのものか、わかることもあります。おそくとも一日ほどで（サーバーが止まっていたときは、次に動いたときに）、この回数も、符号も、符号を作るのに使ったでたらめな数も消します。'));
  assert.ok(en.includes('During that day, whoever holds this record can, with some effort, work out the original IP address, and sometimes whose it is. Within about a day (or when the server next starts, if it was stopped), the counts, the codes and the random number the codes were made with are all deleted.'));
  // A joining, a first village and the like: the record waits about a day, and then only the next send of that kind clears it. No
  // order inside a village does, nor the clean-up of every minute: if nobody comes, it stays.
  const blocks = +relay('relay-attempts.mjs').match(/^export const CLOSED_KEEP_BLOCKS = ([\d_]+);$/m)[1].replaceAll('_', '');
  assert.ok(Math.round(blocks * 0.4 / 86_400) === 1, `${blocks} blocks of 0.4 s are about a day`);
  assert.equal(sends.match(/^ +pruneClosed\(attempts, expiry\);$/gm)?.length, 1); assert.doesNotMatch(relay('devnet-play-act.mjs') + minute, /pruneClosed/);
  assert.ok(ja.includes('届いたかどうかが決まり、約一日たったものは、次にだれかが参加や最初の村などを送ったときに消えます。だれも送らなければ、残ります。'));
  assert.ok(en.includes('Once it is certain whether it arrived and about a day has passed, it is deleted the next time anyone sends a joining, a first village or the like. If nobody does, it stays.'));
  // What the game's page sends: the newest ones; what is older than a day goes with the next order of that kind (note) or at the start (entries).
  const played = relay('play-sent.mjs'), [, orders, ms] = played.match(/^export const PLAY_SENT_KEEP = Object\.freeze\(\{ orders: ([\d_]+), ms: ([\d_]+) \}\);$/m);
  const newest = (+orders.replaceAll('_', '')).toLocaleString('en-US');
  assert.equal(+ms.replaceAll('_', ''), 86_400_000, 'one day');
  assert.equal(played.match(/^      trim\(rec\);$/gm)?.length, 2); assert.doesNotMatch(sends + minute, /playSent/);
  assert.ok(ja.includes(`新しい ${newest} 件までを残します。一日たったものは、次にだれかがこの種類の操作を送ったときか、サーバーを起動したときに消えます。どちらもなければ、残ります。`));
  assert.ok(en.includes(`We keep the newest ${newest}. Those older than a day are deleted the next time anyone sends an action of this kind, or when the server starts. If neither happens, they stay.`));
  // Left out of the page on purpose: with agent wallets on, the operator's own address is written down (agent/gateway.mjs). World 4 has none.
  assert.doesNotMatch(src('scripts/devnet/production/env/world4/gateway.env.example'), /--agent-wallet/);
});

const LOST_WITH_THE_DEMO = {
  privacy: {
    ja: ['体験版と本物の世界のアドレスが同じ名前で終わるとき（例：example.com と world.example.com）、Safari と Firefox は二つを一つのサイトと数えます。その設定で体験版のデータを消すと、村の鍵も一緒に消えます。',
      'Chrome では、二つが一つの組で並びます。組ごと消すと、やはり村の鍵も消えます。'],
    en: ["When the addresses of the demo and of the real world end in the same name (for example example.com and world.example.com), Safari and Firefox count the two as one website. If you delete the demo's data in their settings, the key of your village goes too.",
      'Chrome lists the two as one group. If you delete the whole group, the key of your village goes as well.'],
  },
  terms: {
    ja: ['体験版と本物の世界のアドレスが同じ名前で終わるときは、Safari や Firefox の設定で体験版のデータを消しても、鍵が消えます。', 'Chrome では、二つを組ごと消すと、鍵も消えます。'],
    en: ["When the addresses of the demo and of the real world end in the same name, deleting the demo's data in the settings of Safari or Firefox deletes the key too.", 'In Chrome, deleting the group of the two does the same.'],
  },
};

test('both pages say how a village started without a wallet can be lost', () => {
  const days = +src(`${W}controller.mjs`).match(/^const SESSION_DAYS = (\d+) \* 86_400;$/m)[1];
  const key = src(`${W}fbrowserkey.mjs`), acts = src(`${W}fsponsored-act.mjs`);
  assert.match(key, /return `browser-key:\$\{origin\}\|\$\{programId\}\|\$\{seasonAddress\}`;/, 'a key belongs to one page address');
  for (const [name, page] of Object.entries(PAGES)) {
    const ja = part(page, 'ja'), en = part(page, 'en');
    // cleared, or deleted by the browser itself: https://webkit.org/tracking-prevention/ ("after 7 days of no user interaction"), and
    // since iOS 14 not by Safari alone: https://webkit.org/blog/10882/app-bound-domains/ ("enabled by default in all WKWebView applications")
    for (const w of ['サイトデータを消したとき|ブラウザのデータを消したとき', 'プライベートブラウズの画面を閉じたとき', '端末をなくしたとき', 'iPhone と iPad のブラウザ（Safari も、ほかのブラウザも）と、Mac の Safari では、このサイトを 7 日間さわらない', '（URL）が変わ']) assert.match(ja, new RegExp(w), name);
    for (const w of ["When you clear the site's data|when you clear the browser's data", 'close a private window', 'lose the device', 'The browsers on iPhone and iPad \\(Safari and the others\\) and Safari on a Mac (also )?delete (them|it) by themselves when you have not tapped or clicked anything on this site for 7 days', 'address \\(URL\\) of the game\'s page changes']) assert.match(en, new RegExp(w), name);
    // Safari and Firefox have one entry for a domain with all its subdomains and delete it as a whole (tracking-prevention above, "Website
    // or site"; WebKit's WebsiteDataStore.cpp; Firefox's SiteDataManager.sys.mjs). Chrome has one group with a button of its own (its
    // site_entry.ts, GroupedWebsitesSettings.java). So the demo and the world, once both stand under one name: true before that day too.
    // What happens to the key is part of what is held here, not only that the browsers are named.
    const say = LOST_WITH_THE_DEMO[name], plain = html => html.replace(/<\/?strong>/g, '');
    for (const w of say.ja) assert.ok(plain(ja).includes(w), `${name}: ${w}`);
    for (const w of say.en) assert.ok(plain(en).includes(w), `${name}: ${w}`);
    // the key's own end. The operator does not pay for a new one and the page cannot ask for it (when it can: change both pages)
    assert.ok(ja.includes(`参加してから ${days} 日で`) && en.includes(`${days} days after you joined`), `${name}: ${days} days`);
    const renews = !/SetSession: Object\.freeze\(\{ code: 'SponsorActNotAllowed'/.test(acts);
    assert.equal(ja.includes('いまのゲームには、のばす方法がありません'), !renews); assert.equal(en.includes('At present the game has no way to renew'), !renews);
  }
  // The home screen: from iOS 26 on every site opens there as an app of its own, before only one that declares itself as one
  // (https://webkit.org/blog/17333/webkit-features-in-safari-26-0/). The day index.html does, the page's last sentence on it is wrong.
  assert.doesNotMatch(src(`${W}index.html`), /apple-mobile-web-app-capable|rel=["']?manifest/);
  assert.ok(part(PAGES.privacy, 'ja').includes('それより前の版では、ホーム画面から開いてもブラウザで開くので、この決まりがあります。'));
  assert.ok(part(PAGES.privacy, 'en').includes('On older versions the icon opens in the browser, and the rule stays.'));
});

test("the days that the page gives for the MCP server's record are the ones that the server is set to", () => {
  const days = +part(PAGES.privacy, 'ja').match(/接続用の鍵を渡した人にはその鍵の番号を、(\d+) 日間残します。/)[1], mcp = 'workstreams/03-composability/mcp/';
  assert.match(part(PAGES.privacy, 'en'), new RegExp(`the number of that key stay for ${days} days\\.`));
  // without the line: this many on a public address, for ever on loopback. So every template for a server has the line, with this number.
  assert.match(src(`${mcp}bin/public-settings.mjs`), new RegExp(`out\\.auditRetentionDays = publicLoopback \\? null : ${days};`));
  const templates = ['scripts/devnet/production/env/mcp-public.env.example', 'scripts/devnet/production/env/world4/mcp-public.env.example',
    `${mcp}deploy/devnet/devnet-mcp.env.example`, `${mcp}deploy/devnet/world4-mcp.env.example`];
  for (const f of templates) assert.deepEqual(src(f).match(/^#?\s*WYLLS_MCP_PUBLIC_AUDIT_RETENTION_DAYS=.*$/gm), [`WYLLS_MCP_PUBLIC_AUDIT_RETENTION_DAYS=${days}`], f);
});

test('nothing promises the recovery file before the game has it, and both pages tell of it from that day on', () => {
  // r0ze said yes to a file for a village started without a wallet (2026-12-26). The game has it when the page says its name on the
  // screen, and until then no key can leave the browser. When this fails because the file has come, its sentences belong here too.
  const said = readdirSync(new URL(`../../${W}`, import.meta.url), { recursive: true }).filter(f => f.endsWith('.mjs') && /\bL`[^`]*復元ファイル/.test(src(W + f)));
  const there = said.length > 0, why = there ? `the game has it (${said.join(', ')})` : 'the game does not have it';
  if (!there) assert.match(src(`${W}fbrowserkey.mjs`), /generateKey\(ED25519, false, \['sign', 'verify'\]\)/, 'a key that can leave the browser, and no word of it on the screen');
  for (const [name, page] of Object.entries(PAGES)) for (const [l, file, none] of [['ja', /復元ファイル/, /控え(?:は|も)ありません/], ['en', /recovery file/i, /there is no copy/i]]) {
    assert.equal(file.test(part(page, l)), there, `${name}, ${l}: the recovery file; ${why}`);
    assert.equal(none.test(part(page, l)), !there, `${name}, ${l}: "there is no copy"; ${why}`);
  }
  if (!there) for (const f of ['SECURITY.md', 'README.md', 'docs/frontier/PLAY-DEVNET.md', 'docs/frontier/PLAY-DEVNET.ja.md']) assert.doesNotMatch(src(f), /復元ファイル|recovery file/i, `${f}; ${why}`);
});

test('the live devnet notice links to both pages in the language of the page, in a tab of their own', () => {
  try {
    for (const [l, terms, privacy] of [['ja', '利用規約（下書き）', 'プライバシー（下書き）'], ['en', 'Terms (draft)', 'Privacy (draft)']]) {
      setLang(l);
      // (a screen reader says the words on the link first, then that it opens a new tab)
      const a = (page, words) => `<a href="${page}.html#${l}" target="_blank" rel="noopener" aria-label="${words}${l === 'ja' ? '、新しいタブで開きます' : ', opens in a new tab'}">${words}</a>`;
      const links = `<span class="dn-links">${a('terms', terms)} ${a('privacy', privacy)}</span>`;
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
  assert.match(build, /^import \{ LEGAL_CSS, LEGAL_LINKS \} from '\.\/legalpages\.mjs';$/m); assert.match(build, /s = s\.replace\(END, \(\) => END \+ LEGAL_LINKS\)\.replace\('<\/head>', \(\) => `\$\{LEGAL_CSS\}<\/head>`\);/);
  assert.equal(LEGAL_LINKS, `    <p class="demo-legal">${['ja', 'en'].map(l => { setLang(l); return DN.linksHtml().toString().replace('<span class="dn-links">', `<span lang="${l}">`); }).join('')}</p>\n`, 'the same links as the live page has, in both languages');
  for (const f of ['terms.html', 'privacy.html', 'legal.css']) assert.ok(!build.match(/const SKIP = \[.*/)[0].includes(f.split('.')[0]), `${f} is copied`);
});

test('SECURITY.md: both languages, a draft, the same private way to report, no e-mail address, no promise', () => {
  const s = src('SECURITY.md');
  // GitHub's private vulnerability reporting, switched on by the owner on 2026-12-26. Whether it still is, no test here can see:
  //   gh api repos/r0ze998/wylls/private-vulnerability-reporting
  const form = 'https://github.com/r0ze998/wylls/security/advisories/new';
  const rule = s => {
    assert.match(s, /^# Security$/m); assert.equal(s.split('\n# セキュリティ\n').length, 2);
    for (const [lang, text] of Object.entries({ en: s.split('\n# セキュリティ\n')[0], ja: s.split('\n# セキュリティ\n')[1] })) {
      assert.ok(text.includes(`](${form})`) && text.includes('Security and quality') && text.includes('Report a vulnerability'), `${lang}: where to report, with GitHub's own names`);
      assert.ok(text.includes('@wyllsOS'), `${lang}: a way for people without a GitHub account`);
      assert.doesNotMatch(text, /\[to fill in:|［未記入：/, `${lang}: nothing left to fill in`);
    }
    assert.equal(mails(s), 0, 'no e-mail address'); assert.doesNotMatch(s, /wylls\.xyz/i);
    assert.match(s, /draft/i); assert.match(s, /下書き/);
  };
  rule(s);
  assert.match(src('README.md'), /\]\(SECURITY\.md\)/, 'the README leads there');
  // a change in one language only, and an address: refused
  assert.throws(() => rule(s.replace(form, 'https://github.com/r0ze998/wylls/issues/new')), /en: where to report/);
  assert.throws(() => rule(`${s}\nhelp@example.org\n`), /no e-mail address/);
});
