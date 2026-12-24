// demo-bundle-headroom-1223: bytes of the demo's first-load script that no browser ever reads, dropped at build time
// (build.mjs). The sources are not changed: their comments stay where they are, and so do their line numbers.
//
// 1. The notes inside a module's style sheet. A HUD module writes its sheet as one template string
//
//        const CSS = `
//        #demo-goal{…}
//        /* (fix-…) why this rule is here */
//        #demo-goal header{…}
//        `;
//
//    and esbuild keeps a string as written, so every such note was shipped to every player. stripSheetNotes() takes
//    them out of the copy that is bundled. It only touches what it can prove is a note between two rules:
//      - the sheet is a top-level `const <NAME>CSS = \`` line … the next line that is exactly `\`;` (with no other
//        backtick between them, so the whole block is that one string and nothing else);
//      - the note stands where CSS allows any white space: after `{`, `}`, `;`, another note, or at the sheet's start;
//      - that character is the sheet's own, not part of a `${…}` of the script, and the note has no `\`, `${` or
//        backtick in it (nothing of the script inside it).
//    Anything else is left as written (the build prints how many notes were kept). Where a note took whole lines, the
//    lines go with it; white space between rules means nothing to a style sheet, so the rules read the same.
//
// 2. The white space of the JSON files the world bundle carries as text (build.mjs `embedded`): compactJson() writes
//    the same value without it, and refuses a file whose value would not read back identical.
//
// 3. The parts of an embedded JSON file the world never reads. The fixture vectors (test/frontier-vectors.json, ~70 KiB
//    without white space) hold the clash model's, the codec's and the seal's test cases; the world's one reader
//    (test/fixtures/frontier/make-fixtures.mjs) takes three addresses from them. jsonKeysRead() reads from that module's
//    own source which top-level parts it names (`vectors.addresses…`) and refuses any other use of the value (passing
//    it on, indexing it by a variable); pickJson() writes the file with those parts only. A new read of another part
//    is picked up by the next build with no list to keep; a use that cannot be read from the source stops the build.
//
// Node-only helpers for build.mjs (pure, no file access); key-free test: web-frontier-demo-bundle-headroom.test.mjs.
import { isDeepStrictEqual } from 'node:util';

const OPEN = /^(?:export )?const (?:[A-Za-z_$][\w$]*)?CSS = `$/;
const CLOSE = '`;';
const NOTE = /\/\*[^]*?\*\//g;

// the template's own `${…}` parts: [from the `$`, to the closing `}`] (to the end where none closes)
function scriptParts(css) {
  const parts = [];
  for (let i = css.indexOf('${'); i >= 0; ) {
    let depth = 0, j = i + 1;
    for (; j < css.length; j++) { if (css[j] === '{') depth++; else if (css[j] === '}' && --depth === 0) break; }
    parts.push([i, j]);
    i = css.indexOf('${', j);
  }
  return parts;
}

/** One sheet's text (what stands between the opening and the closing line) without its notes. */
export function stripNotes(css) {
  const parts = scriptParts(css), inScript = k => parts.some(([a, b]) => k >= a && k <= b);
  let out = '', at = 0, dropped = 0, kept = 0, bytes = 0;
  // where the last character before the note is that the browser would read (-1: none yet; notes taken out are skipped)
  let last = -1;
  for (const m of css.matchAll(NOTE)) {
    const note = m[0], gap = css.slice(at, m.index), end = m.index + note.length;
    if (gap.trim() !== '') last = at + gap.trimEnd().length - 1;
    out += gap;
    const safe = (last === -1 || ('{};'.includes(css[last]) && !inScript(last))) && !inScript(m.index) && !note.includes('\\') && !note.includes('${') && !note.includes('`');
    if (!safe) { out += note; at = end; last = end - 1; kept++; continue; }
    at = end; dropped++; bytes += Buffer.byteLength(note);
    // a note that stood on lines of its own takes them along: back to the line's start, on past its line break
    const lineStart = out.lastIndexOf('\n') + 1;
    if (out.slice(lineStart).trim() === '') {
      const nl = css.slice(at).match(/^[ \t]*\n/);
      if (nl) { bytes += Buffer.byteLength(out.slice(lineStart)) + nl[0].length; out = out.slice(0, lineStart); at += nl[0].length; }
    }
  }
  return { css: out + css.slice(at), dropped, kept, bytes };
}

/**
 * A module's source with the notes of its style sheets taken out (see the head of this file).
 * → { src, sheets, dropped, kept, bytes }: sheets found, notes dropped / left as written, UTF-8 bytes saved.
 */
export function stripSheetNotes(src) {
  const lines = src.split('\n');
  let sheets = 0, dropped = 0, kept = 0, bytes = 0;
  for (let i = 0; i < lines.length; i++) {
    if (!OPEN.test(lines[i])) continue;
    let j = i + 1;
    while (j < lines.length && lines[j] !== CLOSE && !lines[j].includes('`')) j++;
    // (no closing line, or a backtick first: not one plain string — left as written)
    if (j >= lines.length || lines[j] !== CLOSE) continue;
    const r = stripNotes(lines.slice(i + 1, j).join('\n'));
    sheets++; dropped += r.dropped; kept += r.kept; bytes += r.bytes;
    if (r.dropped) lines.splice(i + 1, j - i - 1, ...(r.css === '' ? [] : r.css.split('\n')));
    i += (r.dropped ? (r.css === '' ? 0 : r.css.split('\n').length) : j - i - 1) + 1;
  }
  return { src: lines.join('\n'), sheets, dropped, kept, bytes };
}

/** A JSON text without its white space; throws unless it reads back as the very same value. */
export function compactJson(text, name = 'JSON') {
  const value = JSON.parse(text), out = JSON.stringify(value);
  if (!isDeepStrictEqual(JSON.parse(out), value)) throw new Error(`walletless demo: ${name} does not read back the same without its white space`);
  return out;
}

/**
 * The top-level keys a module reads from a parsed JSON value it holds as `ident` (`ident.key…`). Throws on any other
 * use of `ident` but its own `ident = JSON.parse(` line: then what the module needs cannot be told from its source.
 */
export function jsonKeysRead(src, ident, name = 'the module') {
  const keys = new Set(); let declared = 0;
  for (const m of src.matchAll(new RegExp(`(?<![\\w$.'"\`/-])${ident}(?![\\w$'"\`/-])(?=([^]{0,40}))`, 'g'))) {
    const k = m[1].match(/^\.([A-Za-z_][\w]*)(?![\w$])/);
    if (k) keys.add(k[1]);
    else if (/^ = JSON\.parse\(/.test(m[1])) declared++;
    else throw new Error(`walletless demo: ${name} uses ${ident} other than as ${ident}.<part> (…${ident}${m[1].split('\n')[0]}…)`);
  }
  if (declared !== 1 || keys.size === 0) throw new Error(`walletless demo: ${name} does not hold ${ident} as one parsed JSON value with named parts (${declared} declarations, ${keys.size} parts)`);
  return keys;
}

/** A JSON object's text with only the given top-level keys (in the file's own order), without white space. */
export function pickJson(text, keys, name = 'JSON') {
  const value = JSON.parse(text), want = new Set(keys), out = {};
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error(`walletless demo: ${name} is not a JSON object`);
  for (const k of want) if (!Object.hasOwn(value, k)) throw new Error(`walletless demo: ${name} has no "${k}"`);
  for (const k of Object.keys(value)) if (want.has(k)) out[k] = value[k];
  const s = JSON.stringify(out);
  if (!isDeepStrictEqual(JSON.parse(s), out)) throw new Error(`walletless demo: ${name} does not read back the same without its white space`);
  return s;
}
