#!/usr/bin/env node
// A stand-in for `openssl`, for tests and rehearsals in which no key may exist: it answers the three calls of state-backup.mjs and
// ENCRYPTS NOTHING. A "pair" is two files of made-up text with the same name in them. What it does keep of the real thing: the exact
// options, a file that opens with its own pair only, and a damaged file that does not open.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ME = fileURLToPath(import.meta.url), HEAD = 'STAND-IN, NOT ENCRYPTED';
const sha = (b) => createHash('sha256').update(b).digest('hex');
/** Two files of text in `dir`: `<name>.pub.pem` where the recipient is asked for, `<name>.pem` where the key is. */
export function madeUpPair(dir, name) {
  const pub = path.join(dir, `${name}.pub.pem`), key = path.join(dir, `${name}.pem`);
  fs.writeFileSync(pub, `made up, not a certificate: pair ${name}\n`); fs.writeFileSync(key, `made up, not a key: pair ${name}\n`, { mode: 0o600 });
  return { pub, key };
}
/** `openssl` in the directory `bin` → its path. (WYLLS_OPENSSL=<it>, or `bin` first on PATH.) */
export function fakeOpenssl(bin) {
  const f = path.join(bin, 'openssl'); fs.writeFileSync(f, `#!/bin/sh\nexec "${process.execPath}" "${ME}" "$@"\n`, { mode: 0o755 }); return f;
}

const pairOf = (f) => /: pair (\S+)\n$/.exec(fs.readFileSync(f, 'utf8'))?.[1];
/** The options of state-backup.mjs, each with its value, in its order. Anything else is a call that this does not know. */
const ENCRYPT = ['cms', '-encrypt', '-binary', '-stream', '-aes-256-gcm', '-outform', 'DER', '-out', null, '-recip', null, '-keyopt', 'rsa_padding_mode:oaep', '-keyopt', 'rsa_oaep_md:sha256'];
const DECRYPT = ['cms', '-decrypt', '-binary', '-inform', 'DER', '-in', null, '-inkey', null, '-out', null];
const values = (args, want) => (args.length === want.length && want.every((w, i) => w === null || w === args[i]) ? args.filter((_, i) => want[i] === null) : null);
function main(args) {
  if (args.length === 1 && args[0] === 'version') { console.log('OpenSSL 3.9.9 (a stand-in: it encrypts nothing)'); return 0; }
  const e = values(args, ENCRYPT), d = values(args, DECRYPT);
  if (e) { const data = fs.readFileSync(0), pair = pairOf(e[1]); if (!pair) return 1; fs.writeFileSync(e[0], Buffer.concat([Buffer.from(`${HEAD}: pair ${pair}, ${sha(data)}\n`), data])); return 0; }
  if (d) {
    const all = fs.readFileSync(d[0]), at = all.indexOf(10) + 1, [, pair, sum] = /^STAND-IN, NOT ENCRYPTED: pair (\S+), ([0-9a-f]{64})\n$/.exec(all.subarray(0, at).toString()) ?? [], data = all.subarray(at);
    if (!pair || pair !== pairOf(d[1]) || sha(data) !== sum) { console.error('the stand-in: another pair, or a damaged file'); return 4; }
    fs.writeFileSync(d[2], data); return 0;
  }
  console.error(`the stand-in does not know this call: openssl ${args.join(' ')}`); return 2;
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === ME) process.exitCode = main(process.argv.slice(2));
