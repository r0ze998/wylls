#!/usr/bin/env node
/**
 * A static file server for the prototype, on the loopback interface only.
 *
 *   node workstreams/06-creation/proto/serve.mjs [port] [--herald http://127.0.0.1:PORT]
 *   open http://127.0.0.1:8606/proto/
 *
 * ⑥ chain link, slice 3 (local play only): with `--herald`, the paths
 * /h/creation and /h/creation/* are passed to that herald (built with its
 * `creation-records` feature), so the page reads it from its own origin.
 * The herald must be on the loopback interface (127.0.0.1 / localhost / [::1]):
 * this never talks to a remote host. Without `--herald` those paths are 404
 * as before. GET /proto/herald-link.json answers {"herald": true|false}; the
 * page asks it first (only with its flag on, ?chainlink=1) and sends no /h/
 * request without a herald.
 */

import { createServer, request as httpRequest } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const TYPES = { ".html": "text/html; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8" };
const args = process.argv.slice(2);
const hi = args.indexOf("--herald");
const heraldArg = hi >= 0 ? args.splice(hi, 2)[1] : null;
const port = Number(args[0] ?? 8606);

/** The loopback herald, or null; anything else stops the server before it starts. */
export function loopbackHerald(text) {
  if (text == null) return null;
  let u;
  try { u = new URL(text); } catch { throw new Error(`--herald: not a URL: ${text}`); }
  if (u.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(u.hostname) || u.pathname !== "/" || u.search || u.username) {
    throw new Error(`--herald must be http://127.0.0.1:PORT (loopback, local play only): ${text}`);
  }
  return u;
}
/**
 * Whether a proxied request may pass: reads always; a write (PUT/POST) only without an
 * Origin (not a page) or from this server's own page origin. A foreign page's text/plain
 * POST needs no CORS preflight, so without this any site the player opens could feed the
 * local herald through this proxy (verify-pr364; the herald checks Origin too).
 */
export function proxyAllowed(method, origin, port) {
  if (method === "GET" || method === "HEAD") return true;
  if (origin == null) return true;
  return origin === `http://127.0.0.1:${port}` || origin === `http://localhost:${port}`;
}
const herald = loopbackHerald(heraldArg);
const BODY_MAX = 64 * 1024;

function proxy(req, res) {
  if (!proxyAllowed(req.method, req.headers.origin, port)) { res.writeHead(403, { "content-type": "application/json" }).end(JSON.stringify({ error: "OriginNotAllowed" })); return; }
  const chunks = [];
  let size = 0;
  req.on("data", (c) => { size += c.length; if (size <= BODY_MAX) chunks.push(c); });
  req.on("end", () => {
    if (size > BODY_MAX) { res.writeHead(413).end(); return; }
    const body = Buffer.concat(chunks);
    const up = httpRequest({
      host: herald.hostname.replace(/^\[|\]$/g, ""), port: herald.port || 80, method: req.method, path: req.url,
      headers: { host: `127.0.0.1:${herald.port || 80}`, "content-type": req.headers["content-type"] ?? "application/octet-stream", "content-length": body.length },
    }, (r) => {
      res.writeHead(r.statusCode, { "content-type": r.headers["content-type"] ?? "application/octet-stream", "cache-control": "no-store" });
      r.pipe(res);
    });
    up.on("error", () => { if (!res.headersSent) res.writeHead(502, { "content-type": "application/json" }); res.end(JSON.stringify({ error: "HeraldUnreachable" })); });
    up.end(body);
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (herald && (url.pathname === "/h/creation" || url.pathname.startsWith("/h/creation/"))) { proxy(req, res); return; }
    // whether a herald is linked (the page asks this first, so without one it sends no /h/ request)
    if (url.pathname === "/proto/herald-link.json") { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify({ herald: !!herald })); return; }
    let path = normalize(join(ROOT, decodeURIComponent(url.pathname)));
    if (!path.startsWith(ROOT + sep) && path !== ROOT) { res.writeHead(403).end(); return; }
    if (url.pathname.endsWith("/")) path = join(path, "index.html");
    try {
      const body = await readFile(path);
      res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream", "cache-control": "no-store" }).end(body);
    } catch {
      res.writeHead(404).end("not found");
    }
  }).listen(port, "127.0.0.1", () => console.log(`prototype: http://127.0.0.1:${port}/proto/${herald ? ` (herald ${herald.origin})` : ""}`));
}
