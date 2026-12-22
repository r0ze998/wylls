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
//      - the note has no `\` and no `${` in it (nothing of the script inside it).
//    Anything else is left as written (the build prints how many notes were kept). Where a note took whole lines, the
//    lines go with it; white space between rules means nothing to a style sheet, so the rules read the same.
//
// 2. The white space of the JSON files the world bundle carries as text (build.mjs `embedded`): compactJson() writes
//    the same value without it, and refuses a file whose value would not read back identical.
//
// Node-only helpers for build.mjs (pure, no file access); key-free test: web-frontier-demo-bundle-headroom.test.mjs.
import { isDeepStrictEqual } from 'node:util';

const OPEN = /^(?:export )?const (?:[A-Za-z_$][\w$]*)?CSS = `$/;
const CLOSE = '`;';
const NOTE = /\/\*[^]*?\*\//g;

/** One sheet's text (what stands between the opening and the closing line) without its notes. */
export function stripNotes(css) {
  let out = '', at = 0, dropped = 0, kept = 0, bytes = 0;
  // (the text before a note, as the browser would read it: earlier notes are already out of `out`)
  const before = () => { const t = out.trimEnd(); return t === '' ? '' : t[t.length - 1]; };
  for (const m of css.matchAll(NOTE)) {
    out += css.slice(at, m.index);
    const note = m[0], prev = before();
    const safe = (prev === '' || prev === '{' || prev === '}' || prev === ';') && !note.includes('\\') && !note.includes('${') && !note.includes('`');
    if (!safe) { out += note; at = m.index + note.length; kept++; continue; }
    at = m.index + note.length; dropped++; bytes += Buffer.byteLength(note);
    // a note that stood on lines of its own takes them along: back to the line's start, on past its line break
    const lineStart = out.lastIndexOf('\n') + 1;
    if (out.slice(lineStart).trim() === '') {
      const rest = css.slice(at), nl = rest.match(/^[ \t]*\n/);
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
