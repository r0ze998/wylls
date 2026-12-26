// (2026-12-25, launch) SHARED address ranges: networks whose one address stands for many people, such as the hosted AI
// connectors (claude.ai and ChatGPT call this server from their own addresses, and every one of their users shares them),
// or an office or an event whose address the operator was told (r0ze, 2026-12-26: known ones are listed, limits stay).
// The operator lists them in a file; a caller without a key from a listed range gets a larger allowance per address and a
// smaller one per session (public-mcp.mjs). Being listed gives nothing else: no trust, no key, no tool, no play limit.
//
// The file: one address or CIDR a line (`#` starts a comment), or the JSON document a provider publishes
// (`{"prefixes": [{"ipv4Prefix": "…"}, {"ipv6Prefix": "…"}]}`). Providers change their ranges, and events end: the file is
// read again when it changed (at most once a minute), and the log says how many ranges count. It is kept by hand, so a slip
// must not take the others' lines or the server down: a line that is no address, or so wide that it would cover the
// ordinary callers, is left out, and the log gives its number (never its text). A file with nothing usable in it (cut off,
// something else saved over it) is a mistake: the last good list stays, and a server that starts with it lists nobody. Only
// a comment: nobody, on purpose. A file that cannot be read stops the start (the setting names the wrong place). KEY-FREE.
import { readFileSync, statSync } from 'node:fs';
import { BlockList, isIP } from 'node:net';

/** The widest range that can be listed: a provider's block, never "everybody". */
export const WIDEST = Object.freeze({ 4: 16, 6: 32 });
const MAX_RANGES = 2_000, MAX_BYTES = 1 << 20;

/** Whether an IPv6 range reaches into ::ffff:0:0/96, the place every IPv4 address has inside IPv6: the matcher finds IPv4
 *  callers there. */
const holdsIPv4 = (address, prefix) => { const b = new BlockList(); b.addSubnet('::ffff:0:0', Math.min(prefix, 96), 'ipv6'); return b.check(address, 'ipv6'); };

/** The range of one line, `{address, prefix, family}`, or what is wrong with it. An address alone is the caller it stands
 *  for: the limits count an IPv4 caller by its address and an IPv6 one by its /64. */
function rangeOf(line) {
  const m = /^([0-9a-fA-F.:]{2,45})(?:\/(\d{1,3}))?$/.exec(line), family = m ? isIP(m[1]) : 0;
  const prefix = Number(m?.[2] ?? (family === 4 ? 32 : 64));
  if (!family || prefix > (family === 4 ? 32 : 128)) return 'is not an address or a range of them';
  if (prefix < WIDEST[family]) return `is wider than /${WIDEST[family]}: that would cover ordinary callers too`;
  if (family === 6 && holdsIPv4(m[1], prefix)) return 'is about IPv4 callers: write their IPv4 address';
  return { address: m[1], prefix, family };
}

/** The ranges of a file's text. `wrong(why)` is told of each line that cannot be used, by its number and not its text, and
 *  the line is left out; without `wrong` the first one throws. A text with nothing usable in it always throws. */
export function parseRanges(text, wrong = why => { throw new Error(why); }) {
  const t = String(text);
  if (!t.trim()) throw new Error('the file is empty (to list nobody, leave a comment line)');
  let list;
  if (t.trim().startsWith('{')) {
    let v; try { v = JSON.parse(t.trim()); } catch { throw new Error('the JSON document cannot be read'); }
    if (!Array.isArray(v.prefixes) || !v.prefixes.length) throw new Error('the JSON document has no `prefixes`');
    list = v.prefixes.map((p, i) => [`prefix ${i + 1}`, String(p?.ipv4Prefix ?? p?.ipv6Prefix ?? '')]);
  } else list = t.split('\n').map((l, i) => [`line ${i + 1}`, l.replace(/#.*/, '').trim()]).filter(([, l]) => l);
  if (list.length > MAX_RANGES) throw new Error(`${list.length} ranges: at most ${MAX_RANGES}`);
  const good = [], bad = [];
  for (const [where, line] of list) { const r = rangeOf(line); if (typeof r === 'string') bad.push(`${where} ${r}`); else good.push(r); }
  bad.forEach(wrong);
  if (bad.length && !good.length) throw new Error(bad[0]);
  return good;
}

/** `(ip) => boolean` over ranges; an IPv4-mapped IPv6 address counts as its IPv4 one. */
export function rangeMatcher(ranges) {
  const b = new BlockList();
  for (const r of ranges) b.addSubnet(r.address, r.prefix, `ipv${r.family}`);
  return ip => {
    const a = String(ip).toLowerCase().replace(/^::ffff:(?=\d+\.)/, ''), f = isIP(a);
    return f !== 0 && b.check(a, `ipv${f}`);
  };
}

/** The matcher of a file, followed while the server runs. Throws when the file cannot be read at the start. */
export function sharedRanges(file, { now = Date.now, everyMs = 60_000, log = () => {} } = {}) {
  let match = null, stamp, checkedAt, said = null;
  const load = () => {
    const st = statSync(file), next = `${st.mtimeMs}:${st.size}`;
    if (next === stamp) return;
    // (the stamp only after the read: a file that could not be read is tried again, wrong content is not until it changes)
    const text = st.size > MAX_BYTES ? null : readFileSync(file, 'utf8');
    stamp = next;
    if (text === null) throw new Error('the file is too large');
    const bad = [], ranges = parseRanges(text, why => bad.push(why));
    match = rangeMatcher(ranges);
    said = null;
    log(`shared addresses: the list was read, ${ranges.length} range${ranges.length === 1 ? '' : 's'}${bad.length ? `; ${bad.length} left out: ${bad.slice(0, 3).join('; ')}${bad.length > 3 ? '; …' : ''}` : ''}`);
  };
  const follow = () => {
    checkedAt = now();
    try { load(); } catch (e) {
      if (e?.code && !match) throw e;
      const why = e?.code ? `the file could not be read (${e.code})` : String(e?.message ?? e).slice(0, 160);
      if (why !== said) log(`shared addresses: ${why}; ${match ? 'the last good list stays' : 'nobody is listed'}`);
      said = why;
      match ??= () => false;
    }
  };
  follow();
  return ip => {
    if (now() - checkedAt >= everyMs) follow();
    return match(ip);
  };
}
