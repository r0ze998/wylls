// ⑪(b) slice 4: replay the preview vectors through the wasm32 module, as the page would call it.
//
//   node frontier-wasm/tests/ext-preview-wasm.mjs <frontier-preview.wasm> <vectors.jsonl>
//
// <frontier-preview.wasm> comes from scripts/build-wasm-preview.sh (scratch, never committed); <vectors.jsonl> from
// `PREVIEW_VECTORS_OUT=<file> cargo test --features ext-preview --test ext_preview preview_vectors` (host build).
// Every answer frame must equal the host's byte for byte: one interpreter, the same bytes on the page.
import { readFileSync } from 'node:fs';

const [wasmPath, vecPath] = process.argv.slice(2);
if (!wasmPath || !vecPath) {
  console.error('usage: node ext-preview-wasm.mjs <frontier-preview.wasm> <vectors.jsonl>');
  process.exit(2);
}
const { instance } = await WebAssembly.instantiate(readFileSync(wasmPath), {});
const x = instance.exports;
for (const n of ['alloc', 'free', 'memory', 'ext_preview_version', 'ext_describe', 'ext_dry_run']) {
  if (!(n in x)) { console.error(`missing export ${n}`); process.exit(1); }
}
const hex = (b) => Buffer.from(b).toString('hex');

function call(fn, input) {
  const p = x.alloc(input.length);
  new Uint8Array(x.memory.buffer, p, input.length).set(input);
  const out = x[fn](p, input.length);
  x.free(p, input.length);
  const head = new Uint8Array(x.memory.buffer, out, 5);
  const n = head[1] | (head[2] << 8) | (head[3] << 16) | (head[4] << 24);
  const frame = new Uint8Array(x.memory.buffer, out, 5 + n).slice();
  x.free(out, 5 + n);
  return frame;
}

const lines = readFileSync(vecPath, 'utf8').split('\n').filter(Boolean);
if (lines.length < 100) { console.error(`only ${lines.length} vectors`); process.exit(1); }
const count = { ext_describe: 0, ext_dry_run: 0 };
const status = [0, 0, 0, 0];
let bad = 0;
for (const l of lines) {
  const v = JSON.parse(l);
  const got = hex(call(v.fn, Buffer.from(v.input, 'hex')));
  if (got !== v.frame) {
    if (bad++ < 5) console.error(`${v.fn}: wasm ${got.slice(0, 80)}… host ${v.frame.slice(0, 80)}…`);
  }
  count[v.fn]++;
  status[parseInt(v.frame.slice(0, 2), 16)]++;
}
const ver = call('ext_preview_version', new Uint8Array());
if (hex(ver) !== '000400000001000000') { console.error(`version frame ${hex(ver)}`); bad++; }
if (bad) { console.error(`${bad} of ${lines.length} frames differ between the wasm32 module and the host`); process.exit(1); }
console.log(`ext-preview wasm: ${lines.length} frames byte-identical to the host (describe ${count.ext_describe}, dry run ${count.ext_dry_run}; status OK ${status[0]}, BAD_INPUT ${status[1]})`);
