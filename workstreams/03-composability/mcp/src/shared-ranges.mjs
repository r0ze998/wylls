// (2026-12-25, launch) SHARED address ranges: networks whose one address stands for many people, such as the hosted AI
// connectors (claude.ai and ChatGPT call this server from their own addresses, and every one of their users shares them).
// The operator lists them in a file; a caller without a key from a listed range gets a larger allowance per address and a
// smaller one per session (public-mcp.mjs). Being listed gives nothing else: no trust, no key, no tool, no play limit.
//
// The file: one CIDR a line (`#` starts a comment), or the JSON document a provider publishes
// (`{"prefixes": [{"ipv4Prefix": "…"}, {"ipv6Prefix": "…"}]}`). Providers change their ranges: the file is theirs to follow,
// so it is read again when it changed (at most once a minute). A line that is no CIDR, or a range so wide that it would
// cover the ordinary callers, refuses the whole file: at the start the server does not start, later the last good list stays.
// KEY-FREE.
import { readFileSync, statSync } from 'node:fs';
import { BlockList, isIP } from 'node:net';

/** The widest range that can be listed: a provider's block, never "everybody". */
export const WIDEST = Object.freeze({ 4: 16, 6: 32 });
const MAX_RANGES = 2_000, MAX_BYTES = 1 << 20;

/** The ranges of a file's text: `[{address, prefix, family}]`; throws with the line that is wrong. */
export function parseRanges(text) {
  const t = String(text).trim();
  let list;
  if (t.startsWith('{')) {
    let v; try { v = JSON.parse(t); } catch { throw new Error('the JSON document cannot be read'); }
    if (!Array.isArray(v.prefixes)) throw new Error('the JSON document has no `prefixes` list');
    list = v.prefixes.map(p => p?.ipv4Prefix ?? p?.ipv6Prefix ?? '');
  } else list = t.split('\n').map(l => l.replace(/#.*/, '').trim()).filter(Boolean);
  if (!list.length || list.length > MAX_RANGES) throw new Error(`1 to ${MAX_RANGES} ranges expected, not ${list.length}`);
  return list.map(cidr => {
    const m = /^([0-9a-fA-F.:]{2,45})\/(\d{1,3})$/.exec(String(cidr)), family = m ? isIP(m[1]) : 0, prefix = Number(m?.[2]);
    if (!family || prefix > (family === 4 ? 32 : 128)) throw new Error(`not an address range: ${String(cidr).slice(0, 60)}`);
    if (prefix < WIDEST[family]) throw new Error(`${cidr}: wider than /${WIDEST[family]}, that would cover ordinary callers too`);
    return { address: m[1], prefix, family };
  });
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

/** The matcher of a file, followed while the server runs. Throws when the file cannot be used at the start. */
export function sharedRanges(file, { now = Date.now, everyMs = 60_000, log = () => {} } = {}) {
  let match, stamp, checkedAt, said = null;
  const load = () => {
    const st = statSync(file), next = `${st.mtimeMs}:${st.size}`;
    if (next === stamp) return;
    // (the stamp only after the read: a file that could not be read is tried again, wrong content is not until it changes)
    const text = st.size > MAX_BYTES ? null : readFileSync(file, 'utf8');
    stamp = next;
    if (text === null) throw new Error('the file is too large');
    match = rangeMatcher(parseRanges(text));
    said = null;
  };
  load(); checkedAt = now();
  return ip => {
    if (now() - checkedAt >= everyMs) {
      checkedAt = now();
      try { load(); } catch (e) {
        const why = e?.code ? `the file could not be read (${e.code})` : String(e?.message ?? e).slice(0, 160);
        if (why !== said) log(`shared ranges: ${why}; the last good list stays`);
        said = why;
      }
    }
    return match(ip);
  };
}
