// (2026-11-20, ③ public exposure) The settings of the PUBLIC read-only server (bin/wylls-mcp-public.mjs), checked
// before anything is opened. Pure: no I/O; an error names the setting and the rule, never its value.
//
// Its own names (WYLLS_MCP_PUBLIC_*), so that it can run beside the owner server from one shell. The exposure rules
// are the owner server's (bin/mcp-settings.mjs, reused): loopback bind unless WYLLS_MCP_PUBLIC_ALLOW_REMOTE_BIND=1, a
// Host allow-list of loopback + the public origin's host + WYLLS_MCP_PUBLIC_ALLOWED_HOSTS.
//
//   WYLLS_MCP_PUBLIC_PORT=41961               listen port (default 41961)
//   WYLLS_MCP_PUBLIC_HOST=127.0.0.1           listen host (loopback only unless WYLLS_MCP_PUBLIC_ALLOW_REMOTE_BIND=1)
//   WYLLS_MCP_PUBLIC_ORIGIN=https://…         the public origin clients use (default http://127.0.0.1:<port>)
//   WYLLS_MCP_PUBLIC_ALLOWED_HOSTS=a,b        extra Host names (a reverse proxy that sends an internal name)
//   WYLLS_MCP_PUBLIC_HERALD=http://…          the public herald (required)
//   WYLLS_MCP_PUBLIC_KEYS=<file>              the API key file (bin/wylls-mcp-key.mjs; 0600). Without it no key works
//   WYLLS_MCP_PUBLIC_ANONYMOUS=1              also accept callers with no key (per address; stricter limits). Off
//   WYLLS_MCP_PUBLIC_RATE=30/1                per key: burst / seconds per call      WYLLS_MCP_PUBLIC_PER_DAY=5000
//   WYLLS_MCP_PUBLIC_ANON_RATE=10/3           per anonymous address                  WYLLS_MCP_PUBLIC_ANON_PER_DAY=500
//   WYLLS_MCP_PUBLIC_GLOBAL_RATE=200/0.02     the whole server (protects the herald)
//   WYLLS_MCP_PUBLIC_ANON_WIDE_FACTOR=3       an IPv6 /48 may do this many times what one address without a key may
//   WYLLS_MCP_PUBLIC_SHARED_RANGES=<file>     addresses many people share (hosted AI connectors): one CIDR a line, or the
//                                             provider's JSON list; read again when it changes. Each listed address may do
//                                             WYLLS_MCP_PUBLIC_SHARED_RATE=60/0.1 and _SHARED_PER_DAY=50000, each session
//                                             of it what one address without a key may
//   WYLLS_MCP_PUBLIC_AUDIT=<file>             the audit log (JSON lines, 0600). Off when unset
//   WYLLS_MCP_PUBLIC_AUDIT_IP=hash|off        client addresses as salted hashes (default) or not at all
//   WYLLS_MCP_PUBLIC_AUDIT_SALT=<text>        a fixed salt (hashes link across restarts); default per WORLD: a 0600 file
//                                             beside the audit log (<audit>.salt.<program>.<world record>, Q-RECS-7),
//                                             per process when the world record is not read at start
//   WYLLS_MCP_PUBLIC_AUDIT_FILES=9            rotated audit files that are kept, 10 MB each
//   WYLLS_MCP_PUBLIC_AUDIT_RETENTION_DAYS=14  (MCP-6) audit lines and the rotated file older than this are dropped
//                                             (1–366, or `off`). Default: 14 when the public origin is not loopback,
//                                             off on loopback (a local run keeps its log as before)
// (MCP-11) WYLLS_MCP_PUBLIC_ORIGIN on a host that is not loopback must be https: an http public URL there would carry
// the keys in plaintext, so it is refused at start (http stays fine on 127.0.0.1 / localhost / [::1]).
//   WYLLS_MCP_PUBLIC_TRUST_PROXY=1            the client address is the right-most X-Forwarded-For entry. Off
//   WYLLS_MCP_PUBLIC_ORIGINS=https://a,…      browser Origins not refused 403 besides the public origin (no CORS headers are sent: PUBLIC-EXPOSURE §5)
// (mcp-devnet) The world pin: the server starts only when the herald's world record (/h/season) carries these values,
// and every tool answers WrongWorld while it does not (a swapped herald). Any of the three may be set; unset = not pinned.
//   WYLLS_MCP_PUBLIC_EXPECT_PROGRAM=<base58>  the program id (devnet World 3: GGFRJr9dwzq5g4Dj4w1gN9DdSwhVz1McfUGtekiECMrr)
//   WYLLS_MCP_PUBLIC_EXPECT_CLUSTER=devnet    the record's cluster name
//   WYLLS_MCP_PUBLIC_EXPECT_WORLD=3           the record's world id (the "season" field)
// (2026-12-23, p1-mcp-world4-public) More public READ tools for a continuous wide-land world (src/public-tools.mjs
// WORLD_TOOLS: the world now, a map view, wars, the chronicle, the event feed, the world's goals). Off unless set.
//   WYLLS_MCP_PUBLIC_WORLD_TOOLS=1              also list the nine WORLD tools (a guide, and reads of the same public herald)
//   WYLLS_MCP_PUBLIC_WORLD_URL=https://…        the world's own public address (its herald and page), told to clients by
//                                               get_play_info so that a local play bridge can read its own records there: the one
//                                               where the world itself answers (world4.<domain>); a bridge follows no redirect
// (2026-12-23, p1-mcp-world4-public) The PLAY tools (src/public-play.mjs): forwards of player-signed transactions to the
// world's gateway, through the operator's sponsored caps. OFF unless set; the server holds no key in any mode.
//   WYLLS_MCP_PUBLIC_PLAY=off|dry-run|on        off (default): read-only, no play tool is listed. dry-run: the play
//                                               tools are listed, everything is checked and counted, NOTHING is forwarded.
//   WYLLS_MCP_PUBLIC_GATEWAY=http://127.0.0.1:41233   the gateway's PUBLIC listener (required with dry-run / on): loopback
//                                               http, or https. Never its operator listener.
//   WYLLS_MCP_PUBLIC_PLAY_ANONYMOUS=1           callers without a key may use the play WRITE tools too (needs
//                                               WYLLS_MCP_PUBLIC_ANONYMOUS=1). Off: a write needs a key; reads do not
//   WYLLS_MCP_PUBLIC_PLAY_HALT=<file>           while this file exists every play write answers WritesPaused (no restart)
//   WYLLS_MCP_PUBLIC_PLAY_SESSION_WRITES=100    accepted writes per session      …_PLAY_SESSIONS_PER_ADDRESS=3
//   WYLLS_MCP_PUBLIC_PLAY_MAX_SESSIONS=200      playing sessions at once         …_PLAY_SESSION_TTL_SECS=21600  …_PLAY_SESSION_IDLE_SECS=1800
//   WYLLS_MCP_PUBLIC_PLAY_SESSION_RATE=4/10     per session   …_PLAY_ADDRESS_RATE=8/5   per client address   …_PLAY_RATE=20/1  whole server
//   WYLLS_MCP_PUBLIC_PLAY_ADDRESS_PER_DAY=150   writes per client address per UTC day   …_PLAY_ADDRESS_ENTRIES_PER_DAY=2
//   WYLLS_MCP_PUBLIC_PLAY_PER_DAY=600           writes of the whole server per UTC day  …_PLAY_ENTRIES_PER_DAY=20
//   WYLLS_MCP_PUBLIC_PLAY_MARCHES_PER_DAY=      (2026-12-26) marches of the whole server per UTC day. Unset: this server forwards no
//                                               march and lists no tool for it. The world's gateway has to pay marches too
//                                               (`--sponsor-marches`, 200 a day for everybody, the page's players included)
//   WYLLS_MCP_PUBLIC_PLAY_ADDRESS_MARCHES_PER_DAY=12   … of one client address (needs the line above)
//   WYLLS_MCP_PUBLIC_PLAY_WIDE_FACTOR=3         an IPv6 /48 may do this many times what one client address may (its /64)
// Play needs the world pin (WYLLS_MCP_PUBLIC_EXPECT_PROGRAM and _CLUSTER), and the cluster must be devnet or localnet:
// there is no play on any other cluster.
import { mcpSettings } from './mcp-settings.mjs';
import { PLAY_MODES, PLAY_DEFAULTS } from '../src/public-play.mjs';
import { parseRate } from '../src/rate-limit.mjs';
import { PUBLIC_DEFAULTS } from '../src/public-mcp.mjs';
import { MAX_ROTATED } from '../src/audit.mjs';

export const PUBLIC_PORT_DEFAULT = 41961;

export function publicSettings(env = {}) {
  const given = k => env[k] !== undefined && env[k] !== '';
  const map = { WYLLS_MCP_PUBLIC_PORT: 'WYLLS_MCP_PORT', WYLLS_MCP_PUBLIC_HOST: 'WYLLS_MCP_HOST', WYLLS_MCP_PUBLIC_ORIGIN: 'WYLLS_MCP_ISSUER',
    WYLLS_MCP_PUBLIC_ALLOWED_HOSTS: 'WYLLS_MCP_ALLOWED_HOSTS', WYLLS_MCP_PUBLIC_ALLOW_REMOTE_BIND: 'WYLLS_MCP_ALLOW_REMOTE_BIND', WYLLS_MCP_PUBLIC_HERALD: 'WYLLS_MCP_HERALD' };
  const inner = { WYLLS_MCP_PORT: String(PUBLIC_PORT_DEFAULT) };
  for (const [k, v] of Object.entries(map)) if (given(k)) inner[v] = env[k];
  const s = mcpSettings(inner);
  // the owner server's messages name its own settings: say ours
  if (s.error?.startsWith('WYLLS_MCP_HOST: a loopback host')) return { error: 'WYLLS_MCP_PUBLIC_HOST: a loopback host (127.0.0.1, localhost, ::1); behind a reverse proxy or tunnel keep it on loopback; to listen elsewhere set WYLLS_MCP_PUBLIC_ALLOW_REMOTE_BIND=1 (an owner decision for a public world)' };
  if (s.error) return { error: Object.entries(map).reduce((m, [ours, theirs]) => m.replaceAll(theirs, ours), s.error) };
  if (!given('WYLLS_MCP_PUBLIC_HERALD')) return { error: 'WYLLS_MCP_PUBLIC_HERALD: the public herald\'s http or https URL is required' };
  // (MCP-11, owner 2026-12-02) the public URL: https unless its host is this machine
  const pub = new URL(s.issuer), publicLoopback = ['127.0.0.1', 'localhost', '[::1]'].includes(pub.hostname);
  if (!publicLoopback && pub.protocol !== 'https:') return { error: 'WYLLS_MCP_PUBLIC_ORIGIN: https is required for a host that is not loopback (an http public URL would carry the keys in plaintext); http is accepted on 127.0.0.1, localhost and [::1] only' };
  const out = { port: s.port, host: s.host, origin: s.issuer, endpoint: `${s.issuer}/public/mcp`, remoteBind: s.remoteBind, allowedHosts: s.allowedHosts, herald: s.herald, limits: {} };
  for (const [k, name] of [['keyRate', 'WYLLS_MCP_PUBLIC_RATE'], ['anonRate', 'WYLLS_MCP_PUBLIC_ANON_RATE'], ['globalRate', 'WYLLS_MCP_PUBLIC_GLOBAL_RATE'], ['sharedRate', 'WYLLS_MCP_PUBLIC_SHARED_RATE']]) {
    if (!given(name)) { out.limits[k] = PUBLIC_DEFAULTS[k]; continue; }
    const r = parseRate(env[name]);
    if (!r) return { error: `${name}: burst/seconds, e.g. 30/1` };
    out.limits[k] = r;
  }
  for (const [k, name] of [['keyPerDay', 'WYLLS_MCP_PUBLIC_PER_DAY'], ['anonPerDay', 'WYLLS_MCP_PUBLIC_ANON_PER_DAY'], ['sharedPerDay', 'WYLLS_MCP_PUBLIC_SHARED_PER_DAY'], ['anonWideFactor', 'WYLLS_MCP_PUBLIC_ANON_WIDE_FACTOR']]) {
    if (!given(name)) { out.limits[k] = PUBLIC_DEFAULTS[k]; continue; }
    if (!/^\d{1,9}$/.test(String(env[name])) || Number(env[name]) < 1) return { error: `${name}: a whole number ≥ 1` };
    out.limits[k] = Number(env[name]);
  }
  const flag = name => {
    if (!given(name)) return false;
    if (env[name] !== '1') return null;
    return true;
  };
  for (const [k, name] of [['anonymous', 'WYLLS_MCP_PUBLIC_ANONYMOUS'], ['trustProxy', 'WYLLS_MCP_PUBLIC_TRUST_PROXY'], ['worldTools', 'WYLLS_MCP_PUBLIC_WORLD_TOOLS']]) {
    const f = flag(name);
    if (f === null) return { error: `${name}: 1 or unset` };
    out[k] = f;
  }
  // (2026-12-25) addresses that many people share: the hosted AI connectors (src/shared-ranges.mjs)
  out.sharedRanges = given('WYLLS_MCP_PUBLIC_SHARED_RANGES') ? String(env.WYLLS_MCP_PUBLIC_SHARED_RANGES) : null;
  if (out.sharedRanges && !out.sharedRanges.startsWith('/')) return { error: 'WYLLS_MCP_PUBLIC_SHARED_RANGES: an absolute file path (one CIDR a line, or a provider\'s JSON list)' };
  if (out.sharedRanges && !out.anonymous) return { error: 'WYLLS_MCP_PUBLIC_SHARED_RANGES: needs WYLLS_MCP_PUBLIC_ANONYMOUS=1 (it is about callers without a key)' };
  if (!out.sharedRanges && (given('WYLLS_MCP_PUBLIC_SHARED_RATE') || given('WYLLS_MCP_PUBLIC_SHARED_PER_DAY'))) return { error: 'WYLLS_MCP_PUBLIC_SHARED_RATE / _SHARED_PER_DAY: only with WYLLS_MCP_PUBLIC_SHARED_RANGES' };
  out.worldUrl = null;
  if (given('WYLLS_MCP_PUBLIC_WORLD_URL')) {
    let u = null;
    try { u = new URL(String(env.WYLLS_MCP_PUBLIC_WORLD_URL)); } catch { /* refused below */ }
    const local = u && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname);
    if (!u || u.search || u.hash || u.username || u.password || u.pathname !== '/' || !(u.protocol === 'https:' || (u.protocol === 'http:' && local))) return { error: 'WYLLS_MCP_PUBLIC_WORLD_URL: an https origin (or http on 127.0.0.1 / localhost / [::1]), no path' };
    out.worldUrl = u.origin;
  }
  out.keys = given('WYLLS_MCP_PUBLIC_KEYS') ? String(env.WYLLS_MCP_PUBLIC_KEYS) : null;
  if (!out.keys && !out.anonymous) return { error: 'WYLLS_MCP_PUBLIC_KEYS: a key file is required unless WYLLS_MCP_PUBLIC_ANONYMOUS=1 (nobody could call the server)' };
  out.audit = given('WYLLS_MCP_PUBLIC_AUDIT') ? String(env.WYLLS_MCP_PUBLIC_AUDIT) : null;
  out.auditIp = given('WYLLS_MCP_PUBLIC_AUDIT_IP') ? String(env.WYLLS_MCP_PUBLIC_AUDIT_IP) : 'hash';
  if (!['hash', 'off'].includes(out.auditIp)) return { error: 'WYLLS_MCP_PUBLIC_AUDIT_IP: hash or off' };
  out.auditSalt = given('WYLLS_MCP_PUBLIC_AUDIT_SALT') ? String(env.WYLLS_MCP_PUBLIC_AUDIT_SALT) : null;
  // (MCP-6) retention: 14 days on a public (non-loopback) origin, off on loopback, unless set
  out.auditRetentionDays = publicLoopback ? null : 14;
  if (given('WYLLS_MCP_PUBLIC_AUDIT_RETENTION_DAYS')) {
    const v = String(env.WYLLS_MCP_PUBLIC_AUDIT_RETENTION_DAYS);
    if (v === 'off') out.auditRetentionDays = null;
    else if (/^\d{1,3}$/.test(v) && Number(v) >= 1 && Number(v) <= 366) out.auditRetentionDays = Number(v);
    else return { error: 'WYLLS_MCP_PUBLIC_AUDIT_RETENTION_DAYS: a whole number of days from 1 to 366, or off' };
  }
  // (2026-12-25) how many rotated files are kept, 10 MB each
  out.auditFiles = 9;
  if (given('WYLLS_MCP_PUBLIC_AUDIT_FILES')) {
    const v = String(env.WYLLS_MCP_PUBLIC_AUDIT_FILES);
    if (!/^\d{1,3}$/.test(v) || Number(v) < 1 || Number(v) > MAX_ROTATED) return { error: `WYLLS_MCP_PUBLIC_AUDIT_FILES: a whole number from 1 to ${MAX_ROTATED}` };
    out.auditFiles = Number(v);
  }
  out.origins = given('WYLLS_MCP_PUBLIC_ORIGINS') ? String(env.WYLLS_MCP_PUBLIC_ORIGINS).split(',').map(x => x.trim()).filter(Boolean) : [];
  for (const o of out.origins) {
    let u = null;
    try { u = new URL(o); } catch { /* refused below */ }
    if (!u || !['http:', 'https:'].includes(u.protocol) || u.origin !== o) return { error: 'WYLLS_MCP_PUBLIC_ORIGINS: comma-separated origins (scheme://host[:port], no path)' };
  }
  out.expect = null;
  const ex = {};
  if (given('WYLLS_MCP_PUBLIC_EXPECT_PROGRAM')) {
    const v = String(env.WYLLS_MCP_PUBLIC_EXPECT_PROGRAM);
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(v)) return { error: 'WYLLS_MCP_PUBLIC_EXPECT_PROGRAM: a base58 program id (32–44 characters)' };
    ex.programId = v;
  }
  if (given('WYLLS_MCP_PUBLIC_EXPECT_CLUSTER')) {
    const v = String(env.WYLLS_MCP_PUBLIC_EXPECT_CLUSTER);
    if (!/^[a-z][a-z0-9-]{0,31}$/.test(v)) return { error: 'WYLLS_MCP_PUBLIC_EXPECT_CLUSTER: a cluster name such as devnet (lower case letters, digits, -)' };
    ex.cluster = v;
  }
  if (given('WYLLS_MCP_PUBLIC_EXPECT_WORLD')) {
    const v = String(env.WYLLS_MCP_PUBLIC_EXPECT_WORLD);
    if (!/^\d{1,19}$/.test(v)) return { error: 'WYLLS_MCP_PUBLIC_EXPECT_WORLD: the world id, a whole number' };
    ex.season = String(BigInt(v));
  }
  if (Object.keys(ex).length) out.expect = ex;
  // (p1-mcp-world4-public) the play tools: off unless set
  out.play = { mode: 'off', gateway: null, anonymous: false, halt: null, limits: {} };
  const playNames = Object.keys(env).filter(k => k.startsWith('WYLLS_MCP_PUBLIC_PLAY_') && given(k));
  if (given('WYLLS_MCP_PUBLIC_PLAY')) {
    const m = String(env.WYLLS_MCP_PUBLIC_PLAY);
    if (!PLAY_MODES.includes(m)) return { error: 'WYLLS_MCP_PUBLIC_PLAY: off, dry-run or on' };
    out.play.mode = m;
  }
  if (out.play.mode === 'off') {
    if (playNames.length) return { error: `${playNames[0]}: the play settings need WYLLS_MCP_PUBLIC_PLAY=dry-run or on` };
    if (given('WYLLS_MCP_PUBLIC_GATEWAY')) return { error: 'WYLLS_MCP_PUBLIC_GATEWAY: only with WYLLS_MCP_PUBLIC_PLAY=dry-run or on (a read-only server asks no gateway)' };
    return out;
  }
  if (!ex.programId || !ex.cluster) return { error: 'WYLLS_MCP_PUBLIC_PLAY: the world pin is required (WYLLS_MCP_PUBLIC_EXPECT_PROGRAM and WYLLS_MCP_PUBLIC_EXPECT_CLUSTER)' };
  if (!['devnet', 'localnet'].includes(ex.cluster)) return { error: 'WYLLS_MCP_PUBLIC_PLAY: devnet or localnet only (WYLLS_MCP_PUBLIC_EXPECT_CLUSTER); there is no play on any other cluster' };
  if (!given('WYLLS_MCP_PUBLIC_GATEWAY')) return { error: 'WYLLS_MCP_PUBLIC_GATEWAY: the gateway\'s public listener is required with WYLLS_MCP_PUBLIC_PLAY=dry-run or on' };
  let gw = null;
  try { gw = new URL(String(env.WYLLS_MCP_PUBLIC_GATEWAY)); } catch { /* refused below */ }
  const gwLoopback = gw && ['127.0.0.1', 'localhost', '[::1]'].includes(gw.hostname);
  if (!gw || gw.search || gw.hash || gw.username || gw.password || !(gw.protocol === 'https:' || (gw.protocol === 'http:' && gwLoopback))) {
    return { error: 'WYLLS_MCP_PUBLIC_GATEWAY: an https URL, or http on 127.0.0.1 / localhost / [::1] (no query, no credentials)' };
  }
  out.play.gateway = `${gw.origin}${gw.pathname.replace(/\/+$/, '')}`;
  const pf = flag('WYLLS_MCP_PUBLIC_PLAY_ANONYMOUS');
  if (pf === null) return { error: 'WYLLS_MCP_PUBLIC_PLAY_ANONYMOUS: 1 or unset' };
  if (pf && !out.anonymous) return { error: 'WYLLS_MCP_PUBLIC_PLAY_ANONYMOUS: needs WYLLS_MCP_PUBLIC_ANONYMOUS=1 (no caller without a key reaches the server otherwise)' };
  out.play.anonymous = pf;
  if (given('WYLLS_MCP_PUBLIC_PLAY_HALT')) {
    const h = String(env.WYLLS_MCP_PUBLIC_PLAY_HALT);
    if (!h.startsWith('/')) return { error: 'WYLLS_MCP_PUBLIC_PLAY_HALT: an absolute file path' };
    out.play.halt = h;
  }
  for (const [k, name] of [['sessionRate', 'WYLLS_MCP_PUBLIC_PLAY_SESSION_RATE'], ['addressRate', 'WYLLS_MCP_PUBLIC_PLAY_ADDRESS_RATE'], ['globalRate', 'WYLLS_MCP_PUBLIC_PLAY_RATE']]) {
    if (!given(name)) continue;
    const r = parseRate(env[name]);
    if (!r) return { error: `${name}: burst/seconds, e.g. 4/10` };
    out.play.limits[k] = r;
  }
  for (const [k, name, max] of [['sessionWrites', 'WYLLS_MCP_PUBLIC_PLAY_SESSION_WRITES', 10_000], ['sessionsPerAddress', 'WYLLS_MCP_PUBLIC_PLAY_SESSIONS_PER_ADDRESS', 1_000],
    ['maxSessions', 'WYLLS_MCP_PUBLIC_PLAY_MAX_SESSIONS', 10_000], ['sessionTtlSecs', 'WYLLS_MCP_PUBLIC_PLAY_SESSION_TTL_SECS', 7 * 86_400], ['sessionIdleSecs', 'WYLLS_MCP_PUBLIC_PLAY_SESSION_IDLE_SECS', 86_400],
    ['addressWritesPerDay', 'WYLLS_MCP_PUBLIC_PLAY_ADDRESS_PER_DAY', 100_000], ['addressEntriesPerDay', 'WYLLS_MCP_PUBLIC_PLAY_ADDRESS_ENTRIES_PER_DAY', 1_000],
    ['globalWritesPerDay', 'WYLLS_MCP_PUBLIC_PLAY_PER_DAY', 100_000], ['globalEntriesPerDay', 'WYLLS_MCP_PUBLIC_PLAY_ENTRIES_PER_DAY', 10_000],
    ['globalMarchesPerDay', 'WYLLS_MCP_PUBLIC_PLAY_MARCHES_PER_DAY', 10_000], ['addressMarchesPerDay', 'WYLLS_MCP_PUBLIC_PLAY_ADDRESS_MARCHES_PER_DAY', 1_000],
    ['wideFactor', 'WYLLS_MCP_PUBLIC_PLAY_WIDE_FACTOR', 65_536]]) {
    if (!given(name)) continue;
    if (!/^\d{1,7}$/.test(String(env[name])) || Number(env[name]) < 1 || Number(env[name]) > max) return { error: `${name}: a whole number from 1 to ${max}` };
    out.play.limits[k] = Number(env[name]);
  }
  const known = ['ANONYMOUS', 'HALT', 'SESSION_RATE', 'ADDRESS_RATE', 'RATE', 'SESSION_WRITES', 'SESSIONS_PER_ADDRESS', 'MAX_SESSIONS', 'SESSION_TTL_SECS', 'SESSION_IDLE_SECS',
    'ADDRESS_PER_DAY', 'ADDRESS_ENTRIES_PER_DAY', 'PER_DAY', 'ENTRIES_PER_DAY', 'MARCHES_PER_DAY', 'ADDRESS_MARCHES_PER_DAY', 'WIDE_FACTOR'].map(x => `WYLLS_MCP_PUBLIC_PLAY_${x}`);
  const stray = playNames.find(k => !known.includes(k));
  if (stray) return { error: `${stray}: not a play setting of this server` };
  if (given('WYLLS_MCP_PUBLIC_PLAY_ADDRESS_MARCHES_PER_DAY') && !given('WYLLS_MCP_PUBLIC_PLAY_MARCHES_PER_DAY')) return { error: 'WYLLS_MCP_PUBLIC_PLAY_ADDRESS_MARCHES_PER_DAY: needs WYLLS_MCP_PUBLIC_PLAY_MARCHES_PER_DAY (without it this server forwards no march)' };
  out.play.limits = { ...PLAY_DEFAULTS, ...out.play.limits, sessionAttempts: 4 * (out.play.limits.sessionWrites ?? PLAY_DEFAULTS.sessionWrites) };
  return out;
}
