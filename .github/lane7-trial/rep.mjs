// a node:test reporter: one JSON line per finished top-level or nested test with its file, and a last line of totals
import { relative } from 'node:path';
/** Every fault a check collected (an array, or an object that holds arrays), each as one text. */
const listOf = a => { const out = []; const go = (v, k) => { if (Array.isArray(v)) v.forEach(x => go(x, k)); else if (v && typeof v === 'object') for (const [n, x] of Object.entries(v)) go(x, k ? `${k}.${n}` : n); else if (v !== undefined && v !== null) out.push(k ? `${k}: ${v}` : String(v)); }; go(a, ''); return out.slice(0, 2000); };
export default async function* (source) {
  const files = new Map(); let pass = 0, fail = 0, skip = 0, todo = 0;
  for await (const { type, data } of source) {
    if (type !== 'test:pass' && type !== 'test:fail') continue;
    if (data.details?.type === 'suite') { if (type === 'test:pass') continue; }
    const f = data.file ? relative(process.cwd(), data.file) : '?', ms = data.details?.duration_ms ?? 0, s = data.skip !== undefined, d = data.todo !== undefined;
    if (data.nesting === 0) files.set(f, (files.get(f) ?? 0) + ms);
    if (s) skip++; else if (d) todo++; else if (type === 'test:pass') pass++; else fail++;
    if (type === 'test:fail' && !d) yield JSON.stringify({ fail: data.name, file: f, line: data.line, nesting: data.nesting, error: String(data.details?.error?.cause?.message ?? data.details?.error?.message ?? data.details?.error ?? '').slice(0, 1500), list: listOf(data.details?.error?.cause?.actual) }) + '\n';
  }
  for (const [f, ms] of files) yield JSON.stringify({ file: f, ms: Math.round(ms) }) + '\n';
  yield JSON.stringify({ totals: { pass, fail, skip, todo, files: files.size } }) + '\n';
}
