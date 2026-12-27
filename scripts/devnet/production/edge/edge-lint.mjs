// edge-lint: read the edge templates without nginx, caddy or cloudflared, and check what a parser never would: does every way in
// replace X-Forwarded-For, is every address loopback, is there a limit, a size and a time for each, would a visitor's first page
// load get through. Pure functions, no child process, so test/edge.test.mjs runs in the key-free CI job. The real parsers are
// asked by edge-check.mjs where they are installed.

/** Directive → where it may stand. Only what the template uses: an unknown word is a mistake here, not a feature. */
const NGINX = {
  upstream: ['http'], server: ['http', 'upstream'], map: ['http'], location: ['server'], if: ['server'],
  set_real_ip_from: ['http'], real_ip_header: ['http'], limit_req_zone: ['http'], limit_conn_zone: ['http'], limit_req_status: ['http'], limit_conn_status: ['http'], access_log: ['http', 'server'],
  listen: ['server'], server_name: ['server'], server_tokens: ['server'], return: ['server', 'location', 'if'],
  client_header_timeout: ['server'], client_body_timeout: ['server', 'location'], client_max_body_size: ['server', 'location'], send_timeout: ['server', 'location'], keepalive_timeout: ['server', 'location'],
  limit_conn: ['server', 'location'], limit_req: ['server', 'location'], add_header: ['server', 'location'], proxy_hide_header: ['server', 'location'],
  proxy_pass: ['location'], proxy_http_version: ['server', 'location'], proxy_connect_timeout: ['server', 'location'], proxy_read_timeout: ['server', 'location'], proxy_set_header: ['server', 'location'],
};
/** What a location takes from its server only when it has none of its own. */
const HEADERS = { Host: '$host', 'X-Forwarded-For': '$remote_addr', 'X-Real-IP': '', Forwarded: '' };

/** nginx text → [{name, args, line, body?}]. Throws on an open quote or brace. */
export function parseNginx(text) {
  const tokens = [];
  let line = 1;
  for (let i = 0; i < text.length;) {
    const c = text[i];
    if (c === '\n') { line++; i++; } else if (/\s/.test(c)) i++;
    else if (c === '#') { while (i < text.length && text[i] !== '\n') i++; }
    else if (c === '{' || c === '}' || c === ';') { tokens.push({ t: c, line }); i++; }
    else if (c === '"' || c === "'") {
      let v = '', j = i + 1;
      while (j < text.length && text[j] !== c) { if (text[j] === '\\' && text[j + 1] === c) j++; if (text[j] === '\n') line++; v += text[j++]; }
      if (j >= text.length) throw new Error(`line ${line}: a quote is never closed`);
      tokens.push({ word: v, line }); i = j + 1;
    } else { let j = i; while (j < text.length && !/[\s;{}]/.test(text[j])) j++; tokens.push({ word: text.slice(i, j), line }); i = j; }
  }
  let k = 0;
  const block = (depth) => {
    const out = [];
    for (;;) {
      if (k >= tokens.length) { if (depth) throw new Error('a { is never closed'); return out; }
      if (tokens[k].t === '}') { if (!depth) throw new Error(`line ${tokens[k].line}: a } too many`); k++; return out; }
      const words = [], at = tokens[k].line;
      while (k < tokens.length && tokens[k].word !== undefined) words.push(tokens[k++].word);
      if (!words.length || k >= tokens.length || tokens[k].t === '}') throw new Error(`line ${at}: a directive without its ;`);
      const d = { name: words[0], args: words.slice(1), line: at };
      if (tokens[k++].t === '{') d.body = block(depth + 1);
      out.push(d);
    }
  };
  return block(0);
}

const all = (list, name) => list.filter((d) => d.name === name);
const last = (list, name) => all(list, name).at(-1);
const bytes = (v) => { const m = /^(\d+)([km]?)$/i.exec(v ?? ''); return m ? Number(m[1]) * { '': 1, k: 1024, m: 1024 ** 2 }[m[2].toLowerCase()] : NaN; };
const seconds = (v) => { const m = /^(\d+)(s|m)?$/.exec(v ?? ''); return m ? Number(m[1]) * (m[2] === 'm' ? 60 : 1) : NaN; };

/** Everything the edge does with one path, inheritance resolved: → [{server, match, port, headers, body, limit: {rate, burst}, …}]. */
export function nginxRoutes(tree) {
  const ports = Object.fromEntries(all(tree, 'upstream').map((u) => [u.args[0], last(u.body, 'server')?.args[0]]));
  const zones = Object.fromEntries(all(tree, 'limit_req_zone').map((z) => [/^zone=([^:]+):/.exec(z.args[1])?.[1], { key: z.args[0], rate: Number(/^rate=(\d+)r\/s$/.exec(z.args[2])?.[1]) }]));
  const routes = [];
  for (const s of all(tree, 'server')) for (const l of all(s.body, 'location')) {
    const own = (name) => (all(l.body, name).length ? all(l.body, name) : all(s.body, name));
    const lim = last(own('limit_req'), 'limit_req'), zone = lim && /^zone=(.+)$/.exec(lim.args[0])?.[1];
    routes.push({ server: last(s.body, 'server_name')?.args[0], match: l.args.join(' '), line: l.line, returns: last(l.body, 'return')?.args[0] ?? null,
      upstream: ports[/^http:\/\/([^/]+)$/.exec(last(l.body, 'proxy_pass')?.args[0] ?? '')?.[1]] ?? null, proxies: all(l.body, 'proxy_pass').length > 0,
      headers: Object.fromEntries(own('proxy_set_header').map((d) => d.args)), added: own('add_header').map((d) => d.args),
      body: bytes(last(own('client_max_body_size'), 'client_max_body_size')?.args[0]), headerTimeout: seconds(last(s.body, 'client_header_timeout')?.args[0]), bodyTimeout: seconds(last(own('client_body_timeout'), 'client_body_timeout')?.args[0]),
      readTimeout: seconds(last(own('proxy_read_timeout'), 'proxy_read_timeout')?.args[0]), conn: Number(last(own('limit_conn'), 'limit_conn')?.args[1]),
      limit: zone ? { zone, ...zones[zone], burst: Number(/^burst=(\d+)$/.exec(lim.args[1] ?? '')?.[1] ?? 0), nodelay: lim.args.includes('nodelay') } : null });
  }
  return routes;
}

/** Which location serves `path` on `server` (nginx: the exact one, else the longest prefix). */
export const routeFor = (routes, server, path) => {
  const here = routes.filter((r) => r.server === server);
  return here.find((r) => r.match === `= ${path}`) ?? here.filter((r) => !r.match.startsWith('=') && path.startsWith(r.match)).sort((a, b) => b.match.length - a.match.length)[0] ?? null;
};

/** nginx's limit_req (a leaky bucket): `times` = when each request comes, in seconds → how many are refused. */
export function refused(limit, times) {
  let excess = 0, prev = null, no = 0;
  for (const t of times) {
    const next = prev === null ? 0 : Math.max(0, excess - limit.rate * (t - prev) + 1);
    if (next > limit.burst) { no++; continue; }
    excess = next; prev = t;
  }
  return no;
}

/** Problems of the nginx template, in words. `ports` = {herald, mcp} of the world. */
export function lintNginx(text, ports) {
  let tree; try { tree = parseNginx(text); } catch (e) { return [e.message]; }
  const bad = [], say = (d, m) => bad.push(`line ${d.line}: ${m}`);
  const walk = (list, where) => { for (const d of list) {
    if (where === 'map') continue;
    if (!NGINX[d.name]) say(d, `unknown directive ${d.name}`);
    else if (!NGINX[d.name].includes(where)) say(d, `${d.name} cannot stand in ${where}`);
    if (d.body) walk(d.body, d.name);
  } };
  walk(tree, 'http');
  if (bad.length) return bad;
  for (const u of all(tree, 'upstream')) for (const s of all(u.body, 'server')) if (!/^127\.0\.0\.1:\d+$/.test(s.args[0])) say(s, `upstream ${s.args[0]} is not on this machine`);
  for (const r of all(tree, 'set_real_ip_from')) if (!['127.0.0.1', '::1'].includes(r.args[0])) say(r, `${r.args[0]} may name the visitor: only cloudflared on this machine may`);
  if (last(tree, 'real_ip_header')?.args[0] !== 'CF-Connecting-IP') bad.push('real_ip_header is not CF-Connecting-IP: every visitor would be 127.0.0.1');
  const zoneNames = [...all(tree, 'limit_req_zone'), ...all(tree, 'limit_conn_zone')].map((z) => /^zone=([^:]+):/.exec(z.args[1])?.[1]);
  const servers = all(tree, 'server');
  if (servers.filter((s) => all(s.body, 'listen').some((l) => l.args.includes('default_server')) && last(s.body, 'return')).length !== 1) bad.push('no default server that refuses other host names');
  for (const s of servers) {
    for (const l of all(s.body, 'listen')) if (!/^127\.0\.0\.1:\d+$/.test(l.args[0])) say(l, `listens on ${l.args[0]}: loopback only, the tunnel is the public door`);
    if (all(s.body, 'location').length && !all(s.body, 'if').some((i) => i.args.join(' ') === '($http_x_forwarded_proto = http)' && last(i.body, 'return')?.args[0] === '308')) say(s, 'http is not sent on to https');
  }
  for (const r of nginxRoutes(tree)) {
    const at = (m) => bad.push(`line ${r.line}: ${r.server} location ${r.match}: ${m}`);
    if (!r.added.some(([k, v, a]) => k === 'Strict-Transport-Security' && /^max-age=\d{7,}$/.test(v) && a === 'always')) at('no HSTS (an add_header of its own drops the server\'s)');
    if (!r.proxies) { if (!r.returns) at('neither a proxy nor an answer'); continue; }
    const want = /^mcp\./.test(r.server) ? ports.mcp : ports.herald;
    if (r.upstream !== `127.0.0.1:${want}`) at(`goes to ${r.upstream}, this world's port is ${want}`);
    for (const [k, v] of Object.entries(HEADERS)) if (r.headers[k] !== v) at(`${k} is ${r.headers[k] === undefined ? 'not set (a proxy_set_header of its own drops the server\'s)' : `"${r.headers[k]}"`}, must be "${v}"`);
    if (!r.limit?.rate || !zoneNames.includes(r.limit.zone)) at('no limit per visitor');
    else if (!r.limit.nodelay || r.limit.key !== '$wylls_visitor') at('its limit delays, or does not count one visitor');
    if (!(r.body > 0 && r.body <= 65536)) at('no body size (0 = no limit)'); if (!(r.headerTimeout > 0 && r.headerTimeout <= 15 && r.bodyTimeout > 0 && r.bodyTimeout <= 15)) at('a slow visitor is not timed out'); if (!(r.readTimeout > 0)) at('no proxy_read_timeout'); if (!(r.conn > 0)) at('no limit_conn');
  }
  return bad;
}

/** cloudflared.yml's ingress list, enough of YAML for this one file: → [{hostname, path, service, httpHostHeader}]. */
export function parseIngress(text) {
  const rules = [];
  let on = false;
  for (const raw of text.split('\n')) {
    const l = raw.replace(/\s+#.*$|^\s*#.*$/, '').trimEnd();
    if (/^ingress:$/.test(l)) { on = true; continue; }
    if (!on || !l) continue;
    if (/^\S/.test(l)) { on = false; continue; }
    const m = /^\s+(- )?([A-Za-z]+):(?: (.*))?$/.exec(l);
    if (!m) throw new Error(`cloudflared.yml: not understood: ${l.trim()}`);
    if (m[1]) rules.push({});
    if (m[3]) rules.at(-1)[m[2]] = m[3];
  }
  return rules;
}
export function lintCloudflared(text, { edgePort }) {
  const bad = [], rules = parseIngress(text), [world, mcp] = rules;
  if (rules.length !== 3 || rules.at(-1).service !== 'http_status:404' || rules.at(-1).hostname) bad.push('the rules must be: the world, the MCP, then 404 for all else');
  if (world?.service !== `http://127.0.0.1:${edgePort}` || mcp?.service !== `http://127.0.0.1:${edgePort}`) bad.push(`both hosts must go through the edge on 127.0.0.1:${edgePort}: it holds the limits`);
  if (mcp?.path !== '^/public/mcp$') bad.push('the MCP host must open exactly one path, ^/public/mcp$');
  if (mcp?.httpHostHeader !== mcp?.hostname) bad.push('the MCP\'s httpHostHeader is not its own host name');
  return bad;
}

/** nginx answers 404 to a host name it does not know, so the tunnel and nginx must name the same hosts. */
export function lintNames(nginxText, tunnelText) {
  const inNginx = all(parseNginx(nginxText), 'server').filter((s) => all(s.body, 'location').length).flatMap((s) => all(s.body, 'server_name').flatMap((d) => d.args));
  const inTunnel = parseIngress(tunnelText).map((r) => r.hostname).filter(Boolean);
  return [...inTunnel.filter((h) => !inNginx.includes(h)).map((h) => `the tunnel sends ${h} to nginx, which has no server of that name: every visitor gets 404`),
    ...inNginx.filter((h) => !inTunnel.includes(h)).map((h) => `nginx serves ${h}, which the tunnel does not send`)];
}
