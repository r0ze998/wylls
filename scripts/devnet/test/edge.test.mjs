// The edge templates (production/edge/) read without nginx, caddy or cloudflared: the rules hold, each rule catches its mistake,
// the numbers let a real page load through, and the ports are those of the world's profile and env files. No child process, no
// port, no key. (The real parsers: edge-check.test.mjs, where they are installed.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lintCloudflared, lintNames, lintNginx, nginxRoutes, parseIngress, parseNginx, refused, routeFor } from '../production/edge/edge-lint.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../..');
const EDGE = path.join(HERE, '../production/edge');
const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');
const NGINX = read(EDGE, 'nginx-wylls.conf.example'), TUNNEL = read(EDGE, 'cloudflared.yml.example'), CADDY = read(EDGE, 'Caddyfile.example');
const RULE = JSON.parse(read(EDGE, 'cloudflare-rate-limit.example.json'));
const profile = JSON.parse(read(HERE, '../devnet-world4-profile.json'));
const envOf = (f) => Object.fromEntries(read(HERE, '../production/env', f).split('\n').map((l) => /^([A-Z_]+)=(.*)$/.exec(l)).filter(Boolean).map((m) => [m[1], m[2]]));
const PORTS = { herald: Number(profile.services.herald.listen.split(':')[1]), mcp: Number(envOf('world4/world.env.example').MCP_PUBLIC_PORT) };
const WORLD = 'world4.CHANGE-ME.example', MCP = 'mcp.CHANGE-ME.example';
const routes = nginxRoutes(parseNginx(NGINX));
const at = (p, s = WORLD) => routeFor(routes, s, p);

test('the ports are world 4\'s everywhere: the profile, both env files, nginx, the tunnel, Caddy', () => {
  assert.deepEqual(PORTS, { herald: 41240, mcp: 41246 });
  assert.equal(envOf('world4/mcp-public.env.example').WYLLS_MCP_PUBLIC_PORT, String(PORTS.mcp));
  assert.equal(envOf('world4/world.env.example').HERALD_PORT, String(PORTS.herald));
  assert.deepEqual([...CADDY.matchAll(/reverse_proxy 127\.0\.0\.1:(\d+)/g)].map((m) => Number(m[1])), [PORTS.herald, PORTS.mcp]);
  // world 3 keeps its own pair
  assert.deepEqual([envOf('world.env.example').MCP_PUBLIC_PORT, envOf('mcp-public.env.example').WYLLS_MCP_PUBLIC_PORT], ['41146', '41146']);
  assert.deepEqual(lintNginx(NGINX, PORTS), []);
  assert.deepEqual(lintCloudflared(TUNNEL, { edgePort: 41170 }), []);
  assert.deepEqual(parseIngress(TUNNEL).map((r) => r.hostname), [WORLD, MCP, undefined]);
});

test('who visited: the template leaves nginx\'s own record on, says so, and names the one line that ends it', () => {
  assert.doesNotMatch(NGINX, /^\s*access_log\b/m, 'the privacy page says what is written down: both change together'); assert.match(NGINX, /^# access_log off;$/m);
  const off = NGINX.replace(/^# (access_log off;)$/m, '$1'); assert.notEqual(off, NGINX); assert.deepEqual(lintNginx(off, PORTS), []);
  // for every server of the file: it stands above them, where conf.d is read into nginx's `http`
  assert.ok(off.search(/^access_log off;$/m) < off.search(/^server \{/m));
});

test('each path gets its own size, time and limit: the numbers of the program behind it', () => {
  const k = 1024, got = (p, s) => { const r = at(p, s); return [r.match, r.body / k, r.readTimeout, r.limit?.zone]; };
  assert.deepEqual(got('/frontier/frontier/app.mjs'), ['/', 1, 30, 'wylls_page']);
  assert.deepEqual(got('/h/province/0,0/latest'), ['/h/', 1, 30, 'wylls_read']);
  assert.deepEqual(got('/h/ws'), ['= /h/ws', 1, 120, 'wylls_read']);
  assert.deepEqual(got('/h/chat/post'), ['/h/chat/', 8, 30, 'wylls_chat']);
  assert.deepEqual(got('/h/chat/ws'), ['= /h/chat/ws', 1, 120, 'wylls_read']);
  assert.deepEqual(got('/gw/f/quota'), ['/gw/', 64, 95, 'wylls_gw']);
  assert.deepEqual(got('/public/mcp', MCP), ['= /public/mcp', 16, 100, 'wylls_mcp']);
  for (const p of ['/', '/public/mcp/', '/public/mcpx', '/h/season', '/gw/f/quota']) assert.equal(at(p, MCP).returns, '404', `${p} on the MCP host`);
  // the caps behind it, where they are written
  assert.match(read(REPO, 'frontier-node/crates/herald/src/readlimit.rs'), /burst: 600\.0,\s+per_second: 60\.0/);
  assert.deepEqual([at('/h/season').limit.burst, at('/h/season').limit.rate], [600, 60]);
  assert.match(CADDY, /64KiB[^]*8KiB[^]*1KiB[^]*16KiB/); assert.doesNotMatch(CADDY.replace(/^\s*#.*$/gm, ''), /\d+KB/);
});

/** The files a browser fetches to open the page: index.html, its links and scripts, and every module they import. */
function pageFiles() {
  const web = path.join(REPO, 'permutation-server/web/frontier'), seen = new Set();
  const go = (f) => {
    if (seen.has(f) || !fs.existsSync(f)) return; seen.add(f);
    if (/\.mjs$/.test(f)) for (const m of fs.readFileSync(f, 'utf8').matchAll(/(?:^|[\s;])(?:import|export)\s[^'"`;]*?from\s*['"](\.{1,2}\/[^'"?]+)|(?:^|\s)import\s*['"](\.{1,2}\/[^'"?]+)/gm)) go(path.resolve(path.dirname(f), m[1] ?? m[2]));
  };
  const html = fs.readFileSync(path.join(web, 'index.html'), 'utf8'); go(path.join(web, 'index.html'));
  for (const m of html.matchAll(/(?:src|href)=["'](\.{0,2}[^"'#?:]+)/g)) go(path.resolve(web, m[1]));
  return seen.size;
}

test('a page load gets through, and so do the files of a room of twenty behind one address; a flood does not', () => {
  // a lighter page (bundled modules) is welcome: nothing here asks for a least number of files, only that the count works
  const files = pageFiles(), pictures = 500, reads = 125; // reads: readlimit.rs, "a page asks ~125 /h/* reads when it loads"
  assert.ok(files >= 10, `${files} files: the count no longer follows the page`);
  const spread = (n, s) => Array.from({ length: n }, (_, i) => (i * s) / n);
  const page = at('/frontier/frontier/app.mjs').limit, read_ = at('/h/season').limit, gw = at('/gw/f/quota').limit, mcp = at('/public/mcp', MCP);
  assert.equal(refused(page, spread(files + pictures, 0.5)), 0, 'one visitor, everything in half a second');
  assert.equal(refused(page, spread(20 * (files + pictures), 10)), 0, 'twenty visitors in ten seconds, pictures too');
  // a room that plays together: each one sends an order within the same 20 s, then the page asks for its state until it has landed (the page's own
  // numbers). A refused question leaves "not confirmed yet" on the screen, a refused order is lost
  const follow = /export async function followLocalAct\(.*?tries = (\d+), every = (\d+)/.exec(read(REPO, 'permutation-server/web/frontier/flocalplay-act.mjs')).slice(1).map(Number);
  const room = (people) => Array.from({ length: people }, (_, i) => (i * 20) / people).flatMap((t) => [t, t + 1, ...Array.from({ length: follow[0] }, (_, k) => t + 2 + (k * follow[1]) / 1000)]).sort((a, b) => a - b);
  assert.ok(follow[0] >= 10 && follow[1] <= 5000, `the page asks ${follow[0]} times, every ${follow[1]} ms`);
  assert.deepEqual([20, 30, 40].map((n) => refused(gw, room(n))), [0, 0, 0], 'orders of twenty, thirty, forty people behind one address');
  assert.ok(refused(gw, spread(5000, 10)) > 4000, 'and 500 a second is cut');
  assert.ok(at('/frontier/frontier/app.mjs').conn >= 1000 && refused(page, spread(60_000, 10)) > 25_000, 'and 6,000 a second is cut');
  // the reads: four pages at the same moment, or one every 2.1 seconds without end. More is refused by the herald's own limit (the same
  // numbers), so a wider zone here would change nothing: README.md says so, and the herald's --read-limit is what to raise.
  assert.equal(refused(read_, spread(4 * reads, 0.5)), 0);
  assert.equal(refused(read_, spread(60 * reads, 60 * 2.1)), 0);
  assert.ok(refused(read_, spread(20 * reads, 10)) > 1000, 'twenty page loads in ten seconds do not fit the herald\'s limit');
  assert.match(read(EDGE, 'README.md'), /four pages at\s+the same moment/);
  // people of one hosted AI service share its few addresses: the edge allows one address what the MCP allows everybody (200, then 50 a second)
  assert.equal(envOf('world4/mcp-public.env.example').WYLLS_MCP_PUBLIC_GLOBAL_RATE, '200/0.02');
  assert.deepEqual([mcp.limit.burst, mcp.limit.rate], [200, 50]); assert.ok(mcp.conn >= 200);
  // what the template said before (20 a second, 80 at once) refused most of a page of 391 files and 125 reads
  assert.ok(refused({ rate: 20, burst: 80 }, spread(391 + 125, 2)) > 300);
  // the algorithm itself: burst + 1 at once, then one per 1/rate
  assert.deepEqual([refused({ rate: 1, burst: 2 }, [0, 0, 0, 0, 0]), refused({ rate: 1, burst: 0 }, [0, 1, 2, 2.5, 3])], [2, 1]);
});

test('one visitor is one IPv4 address or one IPv6 /64, as the herald counts', () => {
  const map = parseNginx(NGINX).find((d) => d.name === 'map' && d.args[1] === '$wylls_visitor').body;
  const key = (ip) => { for (const d of map) if (d.name.startsWith('~')) { const m = new RegExp(d.name.slice(1)).exec(ip); if (m) return d.args[0].replace(/\$(?:\{(\w+)\}|(\w+))/g, (_, a, b) => m.groups[a ?? b]); } return map.find((d) => d.name === 'default').args[0].replace('$remote_addr', ip); };
  assert.equal(key('203.0.113.7'), '203.0.113.7');
  assert.equal(key('2001:db8:1:2:aaaa:bbbb:cccc:dddd'), key('2001:db8:1:2::5'));
  assert.notEqual(key('2001:db8:1:2::5'), key('2001:db8:1:3::5'));
  assert.equal(key('2001:db8::5'), key('2001:db8::1:2:3:4'));
  assert.notEqual(key('2001:db8::5'), key('2001:db9::5'));
  // nginx writes the longest run of zeros (two groups or more, the first of equals) as "::", so one home comes in two forms when its own part ends in zeros
  const nginxWrites = (groups) => { let at = -1, most = 1; for (let i = 0; i < 8; i++) { let n = 0; while (i + n < 8 && groups[i + n] === 0) n++; if (n > most) { at = i; most = n; } } const hex = groups.map((g) => g.toString(16)); return at < 0 ? hex.join(':') : `${hex.slice(0, at).join(':')}::${hex.slice(at + most).join(':')}`; };
  assert.deepEqual([[0x2001, 0xdb8, 1, 0, 0, 0, 0, 1], [0x2001, 0xdb8, 1, 0, 0xaaaa, 1, 2, 3], [0x2001, 0, 0, 5, 1, 2, 3, 4], [0x2001, 0, 0, 5, 0, 0, 0, 4]].map(nginxWrites), ['2001:db8:1::1', '2001:db8:1:0:aaaa:1:2:3', '2001::5:1:2:3:4', '2001:0:0:5::4']);
  const homes = new Map(), ends = [[0, 0, 0, 1], [0xaaaa, 1, 2, 3], [0, 0, 9, 9], [1, 0, 0, 0], [0, 7, 0, 7], [5, 0, 0, 5]];
  for (const net of [[1, 2, 3], [1, 2, 0], [1, 0, 3], [0, 2, 3], [1, 0, 0], [0, 0, 3], [0, 2, 0], [0, 0, 0]]) { const keys = new Set(ends.map((e) => key(nginxWrites([0x2001, ...net, ...e])))); assert.equal(keys.size, 1, `the home 2001:${net.join(':')} has ${keys.size} keys: ${[...keys]}`); homes.set([...keys][0], net); }
  assert.equal(homes.size, 8, 'eight homes, eight keys');
});

test('every rule catches its mistake', () => {
  const broken = [
    ['appended, not replaced', (t) => t.replace('X-Forwarded-For $remote_addr;', 'X-Forwarded-For $proxy_add_x_forwarded_for;'), /X-Forwarded-For is "\$proxy_add/],
    ['a socket location that forgets one header', (t) => t.replace(/(= \/h\/ws \{[^}]*?)proxy_set_header Forwarded +"";/, '$1'), /\/h\/ws: Forwarded is not set/],
    ['world 3\'s port', (t) => t.replace('41240', '41140'), /this world's port is 41240/],
    ['a public address', (t) => t.replace('listen 127.0.0.1:41170;', 'listen 0.0.0.0:80;'), /listens on 0\.0\.0\.0:80/],
    ['any peer may name the visitor', (t) => t.replace('set_real_ip_from ::1;', 'set_real_ip_from 0.0.0.0/0;'), /may name the visitor/],
    ['no realip header', (t) => t.replace('real_ip_header CF-Connecting-IP;', ''), /every visitor would be 127\.0\.0\.1/],
    ['a location with its own header loses HSTS', (t) => t.replace('location /gw/ {', 'location /gw/ {\n add_header X-A b;'), /\/gw\/: no HSTS/],
    ['no HSTS on errors', (t) => t.replaceAll('max-age=31536000" always', 'max-age=31536000"'), /no HSTS/],
    ['no limit on the MCP', (t) => t.replace('limit_req zone=wylls_mcp burst=200 nodelay;', ''), /public\/mcp: no limit per visitor/],
    ['a limit that delays', (t) => t.replace('burst=300 nodelay', 'burst=300'), /\/gw\/: its limit delays/],
    ['no size', (t) => t.replace('client_max_body_size 64k;', 'client_max_body_size 0m0;'), /\/gw\/: no body size/],
    ['size 0 = no limit in nginx', (t) => t.replace('client_max_body_size 64k;', 'client_max_body_size 0;'), /\/gw\/: no body size/],
    ['time 0', (t) => t.replaceAll('client_body_timeout    10s;', 'client_body_timeout 0;'), /not timed out/],
    ['slow visitors', (t) => t.replace(/client_header_timeout {2}10s;/g, ''), /not timed out/],
    ['http stays http', (t) => t.replace('if ($http_x_forwarded_proto = http) { return 308 https://$host$request_uri; }', ''), /not sent on to https/],
    ['no default server', (t) => t.replace(' default_server', ''), /no default server/],
    ['a typo', (t) => t.replace('limit_req_status', 'limit_reqstatus'), /unknown directive limit_reqstatus/],
    ['in the wrong place', (t) => t.replace('upstream wylls_mcp', 'proxy_pass http://x;\nupstream wylls_mcp'), /proxy_pass cannot stand in http/],
    ['no ;', (t) => t.replace('limit_conn_status 429;', 'limit_conn_status 429'), /unknown directive|cannot stand|without its ;|limit_conn_status/],
    ['an open brace', (t) => `${t}\nserver {`, /never closed/],
  ];
  for (const [name, f, why] of broken) { const t = f(NGINX); assert.notEqual(t, NGINX, `${name}: the change did not apply`); assert.match(lintNginx(t, PORTS).join('\n'), why, name); }
  for (const [f, why] of [[(t) => t.replace('^/public/mcp$', '^/public/mcp'), /exactly one path/], [(t) => t.replace(/service: http:\/\/127\.0\.0\.1:41170/, 'service: http://127.0.0.1:41240'), /through the edge/],
    [(t) => t.replace('  - service: http_status:404\n', ''), /404 for all else/], [(t) => t.replace('httpHostHeader: mcp', 'httpHostHeader: world'), /httpHostHeader/]]) { const t = f(TUNNEL); assert.notEqual(t, TUNNEL); assert.match(lintCloudflared(t, { edgePort: 41170 }).join('\n'), why); }
});

test('the tunnel and nginx must name the same two hosts: nginx answers 404 to a name it does not know', () => {
  assert.deepEqual(lintNames(NGINX, TUNNEL), []);
  assert.match(lintNames(NGINX.replace(`server_name ${WORLD}`, 'server_name play.CHANGE-ME.example'), TUNNEL).join('\n'), /world4\.CHANGE-ME\.example.*404/);
  assert.match(lintNames(NGINX, TUNNEL.replaceAll(MCP, 'mcp.other.example')).join('\n'), /mcp\.other\.example.*404/);
});

test('the Cloudflare rule covers the orders, on the free plan\'s terms, and the edge behind it is not looser', () => {
  assert.equal(RULE.expression, '(starts_with(http.request.uri.path, "/gw/"))');
  assert.deepEqual([RULE.ratelimit.period, RULE.ratelimit.mitigation_timeout, RULE.action], [10, 10, 'block']);
  const gw = at('/gw/f/quota').limit; assert.ok(gw.burst + gw.rate * RULE.ratelimit.period <= RULE.ratelimit.requests_per_period, 'nor is Cloudflare stricter than the edge: a room that nginx lets through would be blocked there');
  assert.match(CADDY, /header >Strict-Transport-Security "max-age=31536000"/);
  for (const t of [NGINX, CADDY, TUNNEL]) assert.doesNotMatch(t, /wylls\.xyz|trycloudflare|\/Users\//);
});
