# The public edge (templates)

What stands between the internet and the herald / the public MCP on a server. **Templates only**: made-up names, no key, DEVNET ONLY.
Ports are world 4's (herald 41240, MCP 41246); each file says what world 3 needs.

| File | Installed as | |
|---|---|---|
| `cloudflared.yml.example` | `/etc/wylls/cloudflared.yml` | the tunnel: two hosts, one path on the MCP host, 404 for all else |
| `nginx-wylls.conf.example` | `/etc/nginx/conf.d/wylls.conf` | **layout B, for a public launch**: limits per visitor, sizes, time limits, HSTS, http → https |
| `cloudflare-rate-limit.example.json` | the Cloudflare dashboard | one coarse flood rule (free plan) for `/gw/` and `/public/mcp` |
| `Caddyfile.example` | — | the alternative without Cloudflare; no limits per visitor in stock Caddy |

| Way in | per visitor | size | answer within |
|---|---|---|---|
| the page's files | 5,000 at once, then 500 a second | 1 KiB | 30 s |
| `/h/` reads | 600, then 60 a second (the herald's own) | 1 KiB | 30 s |
| `/gw/` orders | 100, then 10 a second | 64 KiB | 95 s |
| `/h/chat/` | 30, then 1 a second (the herald's own) | 8 KiB | 30 s |
| sockets | counted with the reads | 1 KiB | 120 s of silence |
| `/public/mcp` | 60, then 5 a second | 16 KiB | 60 s |

A visitor is one IPv4 address or one IPv6 /64. The limits stop floods; they must never stop a player. One page load is about 390
files and 125 reads, and a school or an event sits behind one address: `test/edge.test.mjs` counts the files of the page in this
repository and plays twenty of them through nginx's algorithm.

Check the templates, or the filled files of a host:

    node scripts/devnet/production/edge/edge-check.mjs
    node scripts/devnet/production/edge/edge-check.mjs --nginx /etc/nginx/conf.d/wylls.conf --cloudflared /etc/wylls/cloudflared.yml --require nginx,cloudflared

It reads the files by its own rules, then asks the real `nginx -t`, `caddy validate` and `cloudflared … ingress validate`. What is
not installed is a SKIP, said in so many words.

By hand, once: `worker_rlimit_nofile 32768;` and `events { worker_connections 8192; }` in `/etc/nginx/nginx.conf` (Debian ships 768,
too few for sockets); the Cloudflare rule; "Always Use HTTPS" in the Cloudflare dashboard.
