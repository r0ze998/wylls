#!/usr/bin/env node
/**
 * ⑥ chain link, slice 3, end to end (LOCAL ONLY, not part of `node --test`):
 * a REAL herald built with `--features creation-records` (in its no-chain
 * `--fixture conquest` mode, cluster "fixture") behind proto/serve.mjs
 * --herald, and the prototype page in headless Chromium.
 *
 *   cargo build -p herald --features creation-records --bin frontier-herald   (in frontier-node/)
 *   node workstreams/06-creation/proto/e2e-chainlink-herald.mjs <herald-bin> <page-port> <herald-port> [screens]
 *
 * Checks: flag off → no herald request at all; flag on → the page feeds the
 * herald, every version's JSON comes back and matches; JSON never uploaded
 * is shown missing; a herald answering other bytes / oversize / garbage is
 * refused on the page; the herald itself refuses a mismatching, oversize,
 * garbage or unindexed upload; serve.mjs without --herald (port page+2)
 * leaves the page saying "not connected" (a herald without the feature
 * answers 404 on the same paths: frontier-node herald tests/creation.rs).
 */

import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { muted } from '../../../scripts/browser/muted.mjs';

function playwright() {
  for (const from of [import.meta.url, join(process.cwd(), "noop.js")]) {
    try { return createRequire(from)("playwright"); } catch { /* next */ }
  }
  throw new Error("playwright not found (install it outside the repository and run from there)");
}
const { chromium } = playwright();
const here = dirname(fileURLToPath(import.meta.url));
const [heraldBin, pagePortS, heraldPortS, shotsArg] = process.argv.slice(2);
const pagePort = Number(pagePortS);
const heraldPort = Number(heraldPortS);
if (!heraldBin || !(pagePort >= 41000 && pagePort <= 41999) || !(heraldPort >= 41400 && heraldPort <= 41599)) {
  throw new Error("usage: e2e-chainlink-herald.mjs <herald-bin> <page-port 41000-41999> <herald-port 41400-41599> [screens]");
}
const shots = shotsArg ?? join(here, "..", "out", "screens-chainlink-herald");
mkdirSync(shots, { recursive: true });

const procs = [];
function start(cmd, args, ready) {
  const p = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
  procs.push(p);
  return new Promise((ok, no) => {
    let out = "";
    const on = (d) => { out += d; if (ready.test(out)) ok(p); };
    p.stdout.on("data", on); p.stderr.on("data", on);
    p.on("exit", (c) => no(new Error(`${cmd} exited ${c}: ${out.slice(-400)}`)));
    setTimeout(() => no(new Error(`${cmd} not ready: ${out.slice(-400)}`)), 30000);
  });
}
async function waitHttp(url) {
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(url); if (r.status) return r.status; } catch { /* not yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`no answer from ${url}`);
}

const step = [];
const errors = [];
const ok = (cond, what) => { step.push(`${cond ? "ok  " : "FAIL"} ${what}`); if (!cond) process.exitCode = 1; };
const H = `http://127.0.0.1:${heraldPort}`;
const base = `http://127.0.0.1:${pagePort}/proto/`;
const sha = (b) => createHash("sha256").update(b).digest("hex");

let browser;
try {
  const data = mkdtempSync(join(tmpdir(), "e2e-6s3-"));
  const herald = spawn(heraldBin, ["--fixture", "conquest", "--data", data, "--listen", `127.0.0.1:${heraldPort}`], { stdio: ["ignore", "inherit", "inherit"] });
  procs.push(herald);
  await waitHttp(`${H}/h/creation`);
  ok((await fetch(`${H}/h/creation`)).status === 200, "the herald built with creation-records answers /h/creation");
  await start(process.execPath, [join(here, "serve.mjs"), String(pagePort), "--herald", H], /prototype:/);

  browser = await chromium.launch(muted());
  async function open(ctx, query) {
    const page = await ctx.newPage({ viewport: { width: 1280, height: 1000 } });
    page.on("pageerror", (e) => errors.push(String(e)));
    const hits = [];
    page.on("request", (r) => { if (new URL(r.url()).pathname.startsWith("/h/")) hits.push(`${r.method()} ${new URL(r.url()).pathname}`); });
    await page.goto(base + query);
    await page.waitForSelector("#paper h3");
    return { page, hits };
  }
  async function publishAs(page, who) {
    await page.click(`[data-actor="${who}"]`);
    await page.click("#load-template");
    await page.click("#publish");
    await page.waitForSelector("#goto-list");
  }
  const heraldState = async (page) => {
    await page.click('[data-tab="world"]').catch(() => {});
    await page.waitForSelector('[data-herald="on"], [data-herald="off"]', { timeout: 15000 });
    return page.$$eval("[data-herald-version]", (xs) => xs.map((x) => `${x.closest("tr").dataset.heraldEntry}@${x.dataset.heraldVersion}=${x.dataset.state}`));
  };

  // ---- flag off: nothing reaches the herald
  const offCtx = await browser.newContext();
  const off = await open(offCtx, "");
  await publishAs(off.page, "A");
  await off.page.waitForTimeout(500);
  ok(off.hits.length === 0, `flag off: no /h/ request (${off.hits.length})`);
  ok(await off.page.$eval("#chainlink-box", (b) => b.hidden), "flag off: the chain box stays hidden");
  await offCtx.close();

  // ---- flag on: feed, read back, every JSON matches
  const ctx = await browser.newContext();
  const on = await open(ctx, "?chainlink=1");
  await publishAs(on.page, "A");
  let st = await heraldState(on.page);
  ok(st.length === 1 && st[0].endsWith("=ok"), `flag on: published version comes back from the herald and matches (${st.join(", ")})`);
  ok(on.hits.some((h) => h === "POST /h/creation/local-record") && on.hits.some((h) => h.startsWith("PUT /h/creation/manifest/")), "flag on: the page fed records and the manifest");
  const ix = await (await fetch(`${H}/h/creation`)).json();
  ok(ix.entries.length === 1 && ix.entries[0].versions[0].manifest === "stored", "the herald's own index: one entry, its JSON stored");
  await on.page.screenshot({ path: join(shots, "1-on-ok.png"), fullPage: true });

  // ---- the herald refuses bad uploads (directly)
  const hash = ix.entries[0].versions[0].hash;
  const good = await (await fetch(`${H}/h/creation/manifest/${hash}`)).arrayBuffer();
  ok(sha(Buffer.from(good)) === hash, "served bytes hash to the on-chain (stand-in) hash");
  const put = async (h, body) => (await fetch(`${H}/h/creation/manifest/${h}`, { method: "PUT", body })).status;
  ok(await put(hash, Buffer.from(good).toString().replace("{", "{ ")) === 409, "herald: other bytes under the hash → 409 HashMismatch");
  ok(await put(sha("x".repeat(20000)), "x".repeat(20000)) === 413, "herald: oversize → 413");
  ok(await put(sha("{garbage"), "{garbage") === 422, "herald: garbage → 422 NotJson");
  ok(await put(sha('{"a":1}'), '{"a":1}') === 404, "herald: unindexed hash → 404 ManifestNotIndexed");

  // ---- JSON never uploaded → missing (the page's PUT is dropped on the way)
  const p2 = await ctx.newPage({ viewport: { width: 1280, height: 1000 } });
  p2.on("pageerror", (e) => errors.push(String(e)));
  await p2.route("**/h/creation/manifest/*", (r) => (r.request().method() === "PUT" ? r.abort() : r.continue()));
  await p2.goto(base + "?chainlink=1");
  await p2.waitForSelector("#paper h3");
  await publishAs(p2, "B");
  st = await heraldState(p2);
  ok(st.some((s) => s.endsWith("=missing")) && st.some((s) => s.endsWith("=ok")), `JSON never uploaded is shown missing, the other still ok (${st.join(", ")})`);
  await p2.screenshot({ path: join(shots, "2-missing.png"), fullPage: true });
  await p2.close();

  // ---- a lying herald: the page refuses what does not match
  for (const [what, body, want] of [
    ["other bytes", Buffer.from(good).toString().replace('"', '"x'), ["hash_differs", "not_json"]],
    ["oversize", " ".repeat(16 * 1024 + 1), ["too_large"]],
    ["garbage", "{not json", ["not_json"]],
  ]) {
    const p = await ctx.newPage({ viewport: { width: 1280, height: 1000 } });
    p.on("pageerror", (e) => errors.push(String(e)));
    await p.route(`**/h/creation/manifest/${hash}`, (r) => (r.request().method() === "GET" ? r.fulfill({ status: 200, contentType: "application/json", body }) : r.continue()));
    await p.goto(base + "?chainlink=1");
    await p.waitForSelector("#paper h3");
    st = await heraldState(p);
    const mine = st.find((s) => s.includes("=") && s.split("=")[1] !== "ok" && s.split("=")[1] !== "missing");
    ok(mine && want.includes(mine.split("=")[1]) && !st.every((s) => s.endsWith("=ok")), `lying herald (${what}) refused on the page (${st.join(", ")})`);
    await p.screenshot({ path: join(shots, `3-lie-${what.replace(/ /g, "-")}.png`), fullPage: true });
    await p.close();
  }
  await ctx.close();

  // ---- serve.mjs without --herald: the paths are 404 and the page says "not connected"
  await start(process.execPath, [join(here, "serve.mjs"), String(pagePort + 2)], /prototype:/);
  const lone = await browser.newContext();
  const lp = await lone.newPage({ viewport: { width: 1280, height: 1000 } });
  lp.on("pageerror", (e) => errors.push(String(e)));
  await lp.goto(`http://127.0.0.1:${pagePort + 2}/proto/?chainlink=1`);
  await lp.waitForSelector("#paper h3");
  await publishAs(lp, "A");
  await lp.click('[data-tab="world"]');
  await lp.waitForSelector('[data-herald="off"]', { timeout: 15000 });
  ok((await lp.locator('[data-herald="off"]').innerText()).includes("つながっていない"), "no --herald: the page says the herald is not connected");
  ok((await lp.locator("#chainlink-check").innerText()).includes("一覧と一致"), "no --herald: the slice-1 chain record still agrees with the list");
  await lone.close();
  ok(errors.length === 0, `no page errors (${errors.join(" | ")})`);
} catch (e) {
  step.push(`FAIL ${e.stack ?? e}`);
  process.exitCode = 1;
} finally {
  await browser?.close();
  for (const p of procs) p.kill("SIGTERM");
  console.log(step.join("\n"));
}
