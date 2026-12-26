# The public edge (templates)

What stands between the internet and the herald / the public MCP on a server. **Templates only**: made-up names, no key, DEVNET ONLY.
Ports are world 4's (herald 41240, MCP 41246); each file says what world 3 needs.

| File | Installed as | |
|---|---|---|
| `cloudflared.yml.example` | `/etc/wylls/cloudflared.yml` | the tunnel: two hosts, one path on the MCP host, 404 for all else |
| `nginx-wylls.conf.example` | `/etc/nginx/conf.d/wylls.conf` | **layout B, for a public launch**: limits per visitor, sizes, time limits, HSTS, http → https |
| `cloudflare-rate-limit.example.json` | the Cloudflare dashboard | one coarse flood rule (free plan) for `/gw/`. Not for the MCP: the people of one hosted AI service share its addresses |
| `Caddyfile.example` | — | the alternative without Cloudflare; no limits per visitor in stock Caddy |

| Way in | per visitor | size | answer within |
|---|---|---|---|
| the page's files | 20,000 at once, then 1,000 a second | 1 KiB | 30 s |
| `/h/` reads | 600, then 60 a second (the herald's own) | 1 KiB | 30 s |
| `/gw/` orders | 300, then 30 a second (the Cloudflare rule: 600 in 10 s) | 64 KiB | 95 s |
| `/h/chat/` | 30, then 1 a second (the herald's own) | 8 KiB | 30 s |
| sockets | counted with the reads | 1 KiB | 120 s of silence |
| `/public/mcp` | 200, then 50 a second (what the MCP allows all together; per key it is 30, then 1) | 16 KiB | 100 s |

A visitor is one IPv4 address or one IPv6 /64. The limits are there for floods. One page load is about 390 files, its pictures and
125 reads, and a school or an event sits behind one address: `test/edge.test.mjs` counts the files of the page in this repository and
plays the files of twenty visitors in ten seconds, and the orders of forty who send at the same time, through nginx's algorithm.

**What does not fit yet:** the reads of such a room. The herald itself allows one address 600 reads, then 60 a second: four pages at
the same moment, then one more every two seconds. nginx has the same numbers, so it is never the stricter one. For an event, raise
`--read-limit` of the herald and the `wylls_read` zone together.

**Who visited:** nginx writes every request down with the visitor's own address, and the template leaves that on until the operator has
decided (its head has the line that ends it; the privacy page has the sentence that goes with it). Caddy writes nothing down unless told to.

Check the templates, or the filled files of a host:

    node scripts/devnet/production/edge/edge-check.mjs
    node scripts/devnet/production/edge/edge-check.mjs --nginx /etc/nginx/conf.d/wylls.conf --cloudflared /etc/wylls/cloudflared.yml --require nginx,cloudflared

It reads the files by its own rules, then asks the real `nginx -t`, `caddy validate` and `cloudflared … ingress validate`. What is
not installed is a SKIP, said in so many words.

By hand, once: `worker_rlimit_nofile 32768;` and `events { worker_connections 8192; }` in `/etc/nginx/nginx.conf` (Debian ships 768,
too few for sockets); in the Cloudflare dashboard the flood rule, "Always Use HTTPS", and the redirect from `world.<domain>` to the world
that is open (`../bootstrap/README.md`, step 2: 307, with path and query).
