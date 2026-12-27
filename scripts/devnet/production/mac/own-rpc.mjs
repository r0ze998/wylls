// An RPC of its own for a world on a Mac: the questions that ask-secrets.mjs puts to a person, and the lines about it in the two files that
// name it: keeper-a/keeper.toml and the herald's loop, run-herald-w4.sh. mac-rpc.mjs puts them in place. Nothing is started or stopped here.
//
// Both ask the same one: on the public RPC the herald reads less than a keeper with its own writes, and the page falls hours behind. The
// public one stays the second address of both: they go on there, slower, while the first does not answer. (Each has one pace for both
// addresses. The public one refuses what is too much of a kind. Then that kind of call waits the ten seconds it is told, and the keeper of
// the repair asks less often for a while: fclient/src/rpc.rs, Pacer.)
//
// The provider's key goes into a file of its own when the provider takes it in a header. In the address it would stand in the list of
// running programs: the herald is told its address on its command line, and in no other way.
import fs from 'node:fs';
import path from 'node:path';

export const PUBLIC_RPC = 'https://api.devnet.solana.com', DEVNET_GENESIS = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
/** Milliseconds between two calls. The keeper's while it catches up: as many as the contract allows. Later: about 4 million a month, however busy it is. */
const LATER = 600, HERALD = 100;

/** Where everything is. `copies`: the repair (WORLD4-DEPLOY-RUNBOOK.md, 10) makes its new files from these copies of the two, so they say the same. */
export function filesOf(run, world) {
  const at = (...p) => path.join(run, ...p);
  return { keeper: at('keeper-a/keeper.toml'), herald: at(`run-herald-w${world}.sh`), copies: ['.before-repair', '.repair'], run, moved: at('MOVED-TO-SERVER'), next: at('rpc/next.json'), header: at('rpc/header'), before: at('rpc/public.json'), stopped: at('rpc/keeper-was-stopped') };
}

const KEYS = { keeper: ['rpc', 'rpc_header_file', 'rpc_min_gap_ms', 'rpc_feed_gap_ms'], herald: ['--rpc', '--rpc-header-file', '--rpc-fallback', '--rpc-min-gap-ms'] };
const LINE = (k) => new RegExp(`^[ \\t]*${k}[ \\t]*=.*$`, 'gm');
const FLAG = (k) => new RegExp(`(?<=^|[ \\t])${k}(?:[ \\t]+|=)(?:'[^'\\n]*'|"[^"\\n]*"|[^\\s'"\\\\]+)(?=[ \\t\\\\]|$)`, 'gm');
/** Every place of `k`: [where, its text]. In a loop the comment lines do not count. */
function places(kind, text, k) {
  const bare = kind === 'herald' ? text.replace(/^[ \t]*#.*$/gm, (l) => ' '.repeat(l.length)) : text;
  return [...bare.matchAll((kind === 'herald' ? FLAG : LINE)(k))].map((m) => [m.index, m[0]]);
}
/** What a file says about its RPC, word for word → {key: its line or its flag, null when it is not there}. Throws when it does not stand there in a way that can be changed safely. */
export function said(kind, text) {
  const out = {};
  for (const k of KEYS[kind]) { const p = places(kind, text, k); if (p.length > 1) throw new Error(`${k} stands there ${p.length} times`); out[k] = p[0]?.[1] ?? null; }
  if (!addressIn(kind, out)) throw new Error(kind === 'keeper' ? 'it has no line rpc = ["https://…"]' : 'it has no --rpc https://…');
  return out;
}
/** The first address in what `said` found. */
export const addressIn = (kind, words) => (kind === 'keeper' ? /^[ \t]*rpc[ \t]*=[ \t]*\[[ \t]*"(https?:\/\/[^"]+)"[^\]]*\]/ : /^--rpc(?:[ \t]+|=)['"]?(https?:\/\/[^'"]+)/).exec(words[KEYS[kind][0]] ?? '')?.[1] ?? null;
export const isPublic = (address) => new URL(address).hostname === new URL(PUBLIC_RPC).hostname;

/** The text with these words in place of the old ones (null = without). Every other character stays as it is. */
export function saying(kind, text, words) {
  said(kind, text);
  const between = kind === 'keeper' ? '\n' : ' ';
  for (const k of KEYS[kind]) {
    const [[at, old] = [], now] = [places(kind, text, k)[0], words[k]];
    if (old !== undefined) text = text.slice(0, now === null && text[at - 1] === between ? at - 1 : at) + (now ?? '') + text.slice(at + old.length);
    else if (now !== null) { const [first, rpc] = places(kind, text, KEYS[kind][0])[0], end = first + rpc.length; text = text.slice(0, end) + between + now + text.slice(end); } // (a new one: right behind the address)
  }
  return text;
}
/** The words for the RPC that a person named: `next` = {url, header, gap, heraldGap}, `header` = the file that holds its key. */
export function wordsFor({ url, header, gap, heraldGap }, headerFile) {
  if (/['"\\\n]/.test(headerFile)) throw new Error('a quote or a backslash in the path of the run directory');
  return {
    keeper: { rpc: `rpc = ["${url}", "${PUBLIC_RPC}"]`, rpc_header_file: header ? `rpc_header_file = "${headerFile}"` : null, rpc_min_gap_ms: `rpc_min_gap_ms = ${gap}`, rpc_feed_gap_ms: `rpc_feed_gap_ms = ${gap}` },
    // (quoted: a shell takes ? and & in an address for its own)
    herald: { '--rpc': `--rpc '${url}'`, '--rpc-header-file': header ? `--rpc-header-file '${headerFile}'` : null, '--rpc-fallback': `--rpc-fallback ${PUBLIC_RPC}`, '--rpc-min-gap-ms': `--rpc-min-gap-ms ${heraldGap}` },
  };
}

const helius = (u) => /(^|\.)helius-rpc\.com$/.test(u.hostname);
/** What is wrong with `v` as the address of an RPC for devnet? → a word of WORDS.why, or null. No more characters than the programs take (check_post_url in fclient/src/https.rs). */
export function rpcProblem(v) {
  if (!v) return 'empty';
  if (!/^[\w\-.~:/?=&]+$/.test(v)) return 'letters';
  let u; try { u = new URL(v); } catch { return 'url'; }
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && u.hostname === '127.0.0.1')) return 'https';
  if (!/^[a-z0-9.-]+$/.test(u.hostname) || !/^[\w\-.~/]+$/.test(u.pathname) || !/^(\?[\w\-.~=&]+)?$/.test(u.search) || v.length > 1000) return 'url';
  if (/mainnet|testnet/.test(u.hostname)) return 'chain';
  if (isPublic(v)) return 'public';
  return helius(u) && !u.searchParams.get('api-key') ? 'nokey' : null;
}
/**
 * How the key can be handed over → [{url, header}], the better way first. Helius takes it in a header
 * (https://www.helius.dev/docs/api-reference/authentication); whether for devnet too, only a try can tell. Any other provider: as it stands.
 */
export function waysOf(v) {
  const u = new URL(v), key = helius(u) && u.searchParams.get('api-key'), whole = () => `${u.origin}${u.pathname}${u.search}`, plain = { url: whole(), header: null };
  if (!key) return [plain];
  u.searchParams.delete('api-key'); return [{ url: whole(), header: `X-Api-Key: ${key}` }, plain];
}
/** One question to the RPC: which chain does it serve? → null when it is devnet, else {why, code}. Nothing of its answer is shown. */
export async function chainOf({ url, header }, fetch) {
  const [, name, value] = /^([^:]+): (.*)$/.exec(header ?? '') ?? [];
  let r; try { r = await fetch(url, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(20_000), headers: { 'content-type': 'application/json', ...(name ? { [name]: value } : {}) }, body: '{"jsonrpc":"2.0","id":1,"method":"getGenesisHash"}' }); } catch { return { why: 'lost' }; }
  if (r.status !== 200) return { why: r.status === 401 || r.status === 403 ? 'key' : r.status === 429 ? 'busy' : 'http', code: r.status };
  let chain; try { chain = JSON.parse(await r.text()).result; } catch { return { why: 'answer' }; }
  return chain === DEVNET_GENESIS ? null : { why: typeof chain === 'string' ? 'chain' : 'answer' };
}

const WORDS = {
  ja: {
    head: (world) => `World ${world} の、ターンを進める係（キーパー）と画面用サーバー（ヘラルド）が使う RPC のアドレスを決めます。\n打った文字も貼りつけた文字も、画面には出ません。入れたら Enter を押してください。\nやめるときは Ctrl と C を一緒に押します。動いている物は、ここでは止めも変えもしません。`,
    url: '1  契約した RPC の、devnet のアドレスを貼って、Enter。\n    （Helius なら、画面を Devnet に切りかえて、api-key= の付いたほうをコピーします）',
    when: '2  いまはどちらですか。番号と Enter。\n    1 World を直す前か、直している間（できるだけ速く）    2 追いついたあと（ふだんの速さ）', whens: ['', '    直す前か、直している間', '    追いついたあと'],
    many: '3  契約では、1秒に何回まで聞けますか。数字と Enter。\n    （Helius の Developer は 50）', much: (n) => `    1秒に ${n} 回まで`,
    why: { chain: 'devnet のアドレスではありません（mainnet か testnet のものです）。会社の画面を Devnet に切りかえて、コピーし直してください。', public: 'それは公開の RPC です。契約した会社のアドレスを貼ってください。', nokey: '鍵（api-key=）の付いていないアドレスです。こちらは1秒に5回までしか使えません。api-key= の付いたほうをコピーしてください。', many: '1 から 500 までの数字で答えてください。' },
    trying: '書く前に、どのチェーンの RPC か、1回聞きます…', took: (host) => `    ${host} が、devnet だと答えました。`,
    not: { key: (c) => `    断られました（HTTP ${c}）。鍵がまちがっているか、もう使えないものです。`, busy: (c) => `    聞く回数の上限に当たりました（HTTP ${c}）。少し待って、入れ直してください。`, http: (c) => `    使えない答えでした（HTTP ${c}）。アドレスのまちがいかもしれません。`, answer: () => '    RPC の答えではありません。アドレスをコピーし直してください。', lost: () => '    つながりませんでした。アドレスのまちがいか、ネットにつながっていません。' },
    then: 'どうしますか。番号と Enter。\n    1 入れ直す    2 やめる（何も書かない）',
    open: '    鍵は、アドレスの中に入ったままです。画面用サーバーが動いている間、動いているプログラムの一覧（ps）に出るので、その画面を人に見せないでください。',
    done: (l) => `用意ができました。動いている物は、まだ何も変わっていません。\n次の3つを、上から1つずつ打ってください。その間、ページは開きません。\n\n1 止める\n${l('stop')}\n2 切りかえる\n${l('switch')}\n3 始める\n${l('start')}\n\n公開の RPC に戻すときは、2 のかわりに\n${l('back')}`, again: '\nWorld が追いついたら、もう一度この道具を動かして、「追いついたあと」を選んでください。速いままだと、1か月の回数を使い切ることがあります。',
  },
  en: {
    head: (world) => `Which RPC do the keeper and the herald of World ${world} ask?\nWhat you type or paste is not shown. Press Enter after each answer.\nCtrl-C stops. Nothing that runs is stopped or changed here.`,
    url: '1  Paste the devnet address of the RPC that you pay for, then Enter.\n    (Helius: switch its page to Devnet, and copy the address with api-key= in it)',
    when: '2  Which is it now? The number, then Enter.\n    1 before the repair of the world, or during it (as fast as it goes)    2 it has caught up (the everyday pace)', whens: ['', '    before the repair, or during it', '    it has caught up'],
    many: '3  How many calls a second does the contract allow? The number, then Enter.\n    (Helius Developer: 50)', much: (n) => `    ${n} a second`,
    why: { chain: 'That is no devnet address: it is one for mainnet or testnet. Switch the provider\'s page to Devnet and copy it again.', public: 'That is the public RPC. Paste the address of the one that you pay for.', nokey: 'This address has no key (api-key=): it takes 5 calls a second and no more. Copy the one with api-key= in it.', many: 'Answer with a number from 1 to 500.' },
    trying: 'Before anything is written: one question, which chain it serves…', took: (host) => `    ${host} says that it is devnet.`,
    not: { key: (c) => `    it refused (HTTP ${c}): a wrong key, or one that is no longer used.`, busy: (c) => `    too many calls just now (HTTP ${c}). Wait a moment, then once more.`, http: (c) => `    no answer that can be used (HTTP ${c}). Perhaps a wrong address.`, answer: () => '    that is not what an RPC answers. Copy the address again.', lost: () => '    no connection. A wrong address, or this Mac has no network.' },
    then: 'What now? The number, then Enter.\n    1 once more    2 stop (nothing is written)',
    open: '    The key stays in the address. While the herald runs, the list of running programs (ps) shows it: let nobody see that.',
    done: (l) => `Ready. Nothing that runs has changed yet.\nNow these three, one after the other. Meanwhile the page does not open.\n\n1 stop\n${l('stop')}\n2 switch\n${l('switch')}\n3 start\n${l('start')}\n\nBack to the public RPC: in place of 2\n${l('back')}`, again: '\nWhen the world has caught up, start this once more and choose "it has caught up": at this pace the calls of a month can run out.',
  },
};

/** The run directory's two files as they are now → what is wrong with them for this, or null. Asked before a person types anything. */
export function unfit(F) {
  if (fs.existsSync(F.moved)) return `this world has moved to the server (${F.moved}): its RPC is set there`;
  for (const kind of ['keeper', 'herald']) {
    let text; try { text = fs.readFileSync(F[kind], 'utf8'); } catch (e) { return `cannot read ${F[kind]} (${e.code})`; }
    try { saying(kind, text, wordsFor({ url: PUBLIC_RPC, header: 'x', gap: 1, heraldGap: 1 }, F.header)[kind]); } catch (e) { return `${F[kind]}: ${e.message}. This one is changed by hand`; }
  }
  return null;
}
/** What was prepared (rpc/next.json) → {url, header, gap, heraldGap}, or null: nothing. Throws, without a word of what stands in it, when it cannot be used. */
export function preparedIn(F) {
  let p; try { p = JSON.parse(fs.readFileSync(F.next, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; }
  const why = p ? rpcProblem(p.url) : 'empty', key = /^[\w-]+: \S.*$/.test(p?.header ?? ''); // (Helius without its key in the address: then it is in the header)
  if ((why && !(why === 'nokey' && key)) || (p.header !== null && !key) || ![p.gap, p.heraldGap].every((n) => Number.isInteger(n) && n > 0)) throw new Error('cannot be used');
  return p;
}
/** The RPC of its own that was named before, prepared or in use → {url, header}, or null. */
function named(F) {
  const read = (f) => { try { return fs.readFileSync(f, 'utf8').trim(); } catch { return null; } };
  let next = null; try { next = preparedIn(F); } catch { /* as if there were none: it is asked for anew */ }
  if (next) return { url: next.url, header: next.header };
  const words = said('keeper', read(F.keeper)), url = addressIn('keeper', words), file = /"([^"]+)"/.exec(words.rpc_header_file ?? '')?.[1], header = file ? read(path.resolve(F.run, file)) : null;
  return isPublic(url) || (file && !header) ? null : { url, header };
}

/** The questions, the try, and what is written: rpc/next.json. → the exit code, or 'stop'. `t` = the terminal of ask-secrets.mjs. */
export async function askRpc({ F, world, en, line, t }) {
  const W = WORDS[en ? 'en' : 'ja'], { say, ask, or, fetch, write, words, hostOf } = t, why = { ...words.why, ...W.why };
  const number = (last) => (v) => (/^\d{1,3}$/.test(v) && v >= 1 && v <= last ? { is: Number(v) } : { why: last > 9 ? W.why.many : why.number });
  const old = named(F); let ways = old && [old], way, no; // (what Enter keeps: the one from before, or the one that was typed last)
  say(W.head(world));
  for (;;) {
    const given = await ask(W.url + (ways ? words.keep(null) : ''), (v) => { if (!v && ways) return { is: null }; const p = rpcProblem(v); return p ? { why: why[p] } : { is: v }; }, (v) => (v === null ? words.kept : words.got(v.length, hostOf(v))));
    if (given !== null) ways = waysOf(given);
    say(`\n${W.trying}`);
    for (way of ways) { no = await or(chainOf(way, fetch)); if (!no || !['key', 'http'].includes(no.why)) break; }
    if (!no) break;
    say(no.why === 'chain' ? `    ${why.chain}` : W.not[no.why](no.code));
    if (await ask(W.then, number(2), () => '') === 2) return 'stop';
  }
  say(W.took(hostOf(way.url))); if (!way.header && way.url !== `${new URL(way.url).origin}/`) say(W.open);
  const when = await ask(W.when, number(2), (v) => W.whens[v]), gap = when === 2 ? LATER : Math.ceil(1000 / await ask(W.many, number(500), W.much));
  write(F.next, `${JSON.stringify({ ...way, gap, heraldGap: Math.max(HERALD, when === 2 ? 0 : gap) }, null, 1)}\n`, 0o600);
  say(`\n${W.done(line)}`); if (when === 1) say(W.again);
  return 0;
}
