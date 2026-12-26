// fetch.mjs <folder>: a copy of World 4 from the public chain: the program's bytes, every account it owns, the rent sysvar, and its
// whole history. Reads only, over the public devnet RPC, slower than its limit (10 calls of a method in 10 s); no key, nothing sent.
// It goes on where an earlier run stopped.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const P = 'Eei9CDjPgNPd7wiKv5egHt48XsUHS5ajGbbzM27KmXes', RENT = 'SysvarRent111111111111111111111111111111111', U = 'https://api.devnet.solana.com';
const dir = process.argv[2]; mkdirSync(dir, { recursive: true });
const sleep = ms => new Promise(f => setTimeout(f, ms)), began = Date.now(), LIMIT_MS = Number(process.env.FETCH_MINUTES ?? 330) * 60_000;
let id = 0, busy = 0;
async function rpc(method, params, ms = 40_000) {
  for (let i = 0; i < 12; i++) {
    let r, j;
    try {
      r = await fetch(U, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }), signal: AbortSignal.timeout(ms) });
      if (r.status === 200) { j = await r.json(); if (!j.error) return j.result; }
    } catch (e) { j = { error: String(e) }; }
    busy++;
    const wait = Math.max(11_000, 1_000 * Number(r?.headers.get('retry-after') ?? 0)) * Math.min(4, i + 1);
    console.log(method, 'HTTP', r?.status, j?.error ? JSON.stringify(j.error).slice(0, 200) : '', 'again in', wait / 1000, 's');
    await sleep(wait);
  }
  throw new Error(`${method}: refused twelve times`);
}
const A = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const b58 = b => { let n = 0n, s = ''; for (const x of b) n = n * 256n + BigInt(x); while (n) { s = A[Number(n % 58n)] + s; n /= 58n; } for (const x of b) { if (x) break; s = '1' + s; } return s; };
const row = (k, a) => `${k} ${a.lamports} ${a.owner} ${a.data[0]}\n`;
if (!existsSync(`${dir}/world.txt`)) {
  const prog = await rpc('getAccountInfo', [P, { encoding: 'base64', commitment: 'finalized' }]);
  const pd = b58(Buffer.from(prog.value.data[0], 'base64').subarray(4, 36));
  const data = Buffer.from((await rpc('getAccountInfo', [pd, { encoding: 'base64', commitment: 'finalized' }], 120_000)).value.data[0], 'base64');
  writeFileSync(`${dir}/program.so`, data.subarray(45));
  console.log('the program', data.length - 45, 'bytes, deployed at slot', data.readBigUInt64LE(4).toString());
  const rent = await rpc('getAccountInfo', [RENT, { encoding: 'base64', commitment: 'finalized' }]);
  const all = await rpc('getProgramAccounts', [P, { encoding: 'base64', commitment: 'finalized', withContext: true }], 180_000);
  const slot = all.context.slot;
  let time = null;
  for (let s = slot; time === null && s > slot - 20; s--) { try { time = await rpc('getBlockTime', [s]); } catch { await sleep(1000); } }
  const by = {}; let bytes = 0;
  for (const x of all.value) { const b = Buffer.from(x.account.data[0], 'base64'); const m = b.subarray(0, 8).toString('latin1').replace(/[^\x21-\x7e]/g, '.'); (by[m] ??= [0, b.length])[0]++; bytes += b.length; }
  console.log('slot', slot, 'time', time, all.value.length, 'accounts,', bytes, 'bytes'); console.log(JSON.stringify(by));
  writeFileSync(`${dir}/world.txt`, `slot ${slot} ${time}\n` + row(RENT, rent.value) + all.value.map(x => row(x.pubkey, x.account)).join(''));
}
const slot = Number(readFileSync(`${dir}/world.txt`, 'utf8').split('\n')[0].split(' ')[1]);
if (!existsSync(`${dir}/signatures.json`)) {
  const all = []; let before;
  for (;;) {
    const page = await rpc('getSignaturesForAddress', [P, { limit: 1000, before, commitment: 'finalized' }]);
    all.push(...page); if (page.length < 1000) break;
    before = page.at(-1).signature; await sleep(2_500);
  }
  // (as the state: nothing after its slot)
  writeFileSync(`${dir}/signatures.json`, JSON.stringify(all.filter(x => x.slot <= slot).reverse()));
}
// (FETCH_FIRST: only so many, to try the rehearsal itself)
const sigs = JSON.parse(readFileSync(`${dir}/signatures.json`, 'utf8')).slice(0, Number(process.env.FETCH_FIRST || 1e9)), file = `${dir}/transactions.jsonl`;
const have = new Set(existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l).s) : []);
console.log(sigs.length, 'transactions,', have.size, 'are here already');
let next = Date.now();
for (const x of sigs) {
  if (have.has(x.signature)) continue;
  if (Date.now() - began > LIMIT_MS) { console.log('time is up; the next run goes on'); break; }
  await sleep(Math.max(0, next - Date.now())); next = Date.now() + 1_080;
  const t = await rpc('getTransaction', [x.signature, { encoding: 'base64', commitment: 'finalized', maxSupportedTransactionVersion: 1 }]);
  if (!t) { console.log('not found', x.signature); continue; }
  appendFileSync(file, JSON.stringify({ s: x.signature, slot: x.slot, err: x.err, time: x.blockTime, t }) + '\n'); have.add(x.signature);
  if (have.size % 500 === 0) console.log(have.size, 'of', sigs.length, 'after', Math.round((Date.now() - began) / 60_000), 'min;', busy, 'refusals');
}
console.log(have.size, 'of', sigs.length, 'transactions are here;', busy, 'refusals');
writeFileSync(`${dir}/state`, have.size === sigs.length ? 'whole' : 'part');
