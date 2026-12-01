#!/usr/bin/env node
// test-gaps-23 (#403 docs-dev-fix: 29 documents re-linked by hand, no checker): the repository's own Markdown links.
// For every tracked *.md file (git ls-files), every inline link or image `[text](target)` / `![alt](target)` and every
// reference definition `[id]: target` whose target is in this repository (not http(s):, mailto:, data: …) must name a
// file or directory that exists in the tree, and a `#fragment` into a Markdown file (or the same file) must name one of
// its headings (GitHub's slug: lower case, punctuation and symbols dropped, spaces → '-', '-1' '-2' … for repeats) or an
// explicit `<a id|name="…">`. Code spans and fenced code blocks are skipped (they show link syntax, they are not links).
//
//   node scripts/ci/doc-links.mjs [--root DIR] [--baseline FILE] [--write-baseline FILE] [--json] [files…]
//
// --baseline: known broken links (one `file<TAB>target` per line, from before this check existed) are reported but do not
// fail; a baseline line that is no longer broken fails ("fixed: remove it from the baseline"), so the list only shrinks.
// Exit 0 = no new broken link, 1 = broken links, 2 = usage. Standard library only, no network.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, normalize, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** GitHub's heading slug (github-slugger): lower case; drop what is not a letter, mark, number, connector, '-' or ' '; ' ' → '-'. */
export function slug(text) {
  return text.trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '').replace(/ /g, '-');
}

/** Heading text as GitHub renders it for the slug: inline markup removed (links keep their text, code keeps its content). */
export function headingText(raw) {
  return raw
    .replace(/\s+#+\s*$/, '')                               // closing #'s
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')                // images → alt
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')                 // links → text
    .replace(/\[([^\]]*)\]\[[^\]]*\]/g, '$1')
    .replace(/<[^>]+>/g, '')                                 // HTML tags
    .replace(/`([^`]*)`/g, '$1')
    .replace(/(\*\*|__|\*|_|~~)(?=\S)([\s\S]*?\S)\1/g, '$2'); // emphasis
}

/** The lines outside fenced code blocks: [{n, raw, text (code spans blanked)}]. */
export function proseLines(md) {
  const out = []; let fence = null;
  md.split('\n').forEach((line, i) => {
    const f = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
    if (fence) { if (f && f[1][0] === fence[0] && f[1].length >= fence.length && !line.trim().slice(f[1].length).trim()) fence = null; return; }
    if (f) { fence = f[1]; return; }
    out.push({ n: i + 1, raw: line, text: line.replace(/(`+)[\s\S]*?\1/g, m => ' '.repeat(m.length)) });
  });
  return out;
}

/** The anchors a Markdown file offers: heading slugs (with GitHub's -1, -2 for repeats) and explicit <a id/name>. */
export function anchorsOf(md) {
  const set = new Set(), count = new Map();
  const lines = proseLines(md);
  for (let i = 0; i < lines.length; i++) {
    const { text, raw } = lines[i];
    let h = /^\s{0,3}#{1,6}\s+(.*)$/.exec(raw)?.[1];
    // setext headings: a text line followed by === or ---
    if (h === undefined && text.trim() && !/^\s*([-*_]\s*){3,}$/.test(text) && !/^\s*[|>-]/.test(text) && lines[i + 1]?.n === lines[i].n + 1 && /^\s{0,3}(=+|-+)\s*$/.test(lines[i + 1].text)) h = raw;
    if (h !== undefined) {
      const base = slug(headingText(h));
      const k = count.get(base) ?? 0; count.set(base, k + 1);
      set.add(k ? `${base}-${k}` : base);
    }
    for (const m of text.matchAll(/<a\s[^>]*?\b(?:id|name)\s*=\s*["']([^"']+)["']/gi)) set.add(m[1]);
  }
  // raw HTML ids anywhere (also inside <details> etc.)
  for (const m of md.matchAll(/\bid\s*=\s*["']([^"']+)["']/g)) set.add(m[1]);
  return set;
}

/** The repository links of one Markdown text: [{line, target, path, frag}]. */
export function linksOf(md) {
  const out = [];
  for (const { n, text } of proseLines(md)) {
    // inline links / images: [text](target "title") — target may be <…>; nested brackets in the text one level deep
    for (const m of text.matchAll(/!?\[(?:[^\[\]]|\[[^\[\]]*\])*\]\(\s*(<[^>]*>|[^\s)]+(?:\([^\s)]*\)[^\s)]*)*)(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)/g)) out.push({ line: n, target: m[1].replace(/^<|>$/g, '') });
    const def = /^\s{0,3}\[[^\]]+\]:\s*(<[^>]*>|\S+)/.exec(text);
    if (def) out.push({ line: n, target: def[1].replace(/^<|>$/g, '') });
  }
  return out.filter(l => l.target && !/^[a-z][a-z0-9+.-]*:/i.test(l.target) && !l.target.startsWith('//')).map(l => {
    const i = l.target.indexOf('#');
    const p = i < 0 ? l.target : l.target.slice(0, i), frag = i < 0 ? null : l.target.slice(i + 1);
    return { ...l, path: decodeURIComponent(p.split('?')[0]), frag: frag === null ? null : decodeURIComponent(frag) };
  });
}

/** Check files (repo-relative) under root → [{file, line, target, why}]. `read(rel)` / `exists(rel)` / `isDir(rel)` default to the disk. */
export function checkLinks(root, files, { read = r => readFileSync(join(root, r), 'utf8'), exists = r => existsSync(join(root, r)), isDir = r => statSync(join(root, r)).isDirectory() } = {}) {
  const anchors = new Map(), bad = [];
  const anchorSet = rel => { if (!anchors.has(rel)) anchors.set(rel, anchorsOf(read(rel))); return anchors.get(rel); };
  for (const file of files) {
    for (const l of linksOf(read(file))) {
      let rel;
      if (l.path === '') rel = file;
      else {
        const abs = l.path.startsWith('/') ? join(root, l.path) : resolve(root, dirname(file), l.path);
        rel = relative(root, abs).split(sep).join('/');
        if (rel.startsWith('..') || normalize(abs) !== abs.replace(/\/$/, '')) { if (rel.startsWith('..')) { bad.push({ file, line: l.line, target: l.target, why: 'points outside the repository' }); continue; } }
        if (!exists(rel)) { bad.push({ file, line: l.line, target: l.target, why: `no such file ${rel}` }); continue; }
      }
      if (l.frag && /\.md$/i.test(rel) && !isDir(rel)) {
        // GitHub's own line / text fragments are not headings
        if (/^L\d+(-L\d+)?$/.test(l.frag) || l.frag.startsWith(':~:')) continue;
        const a = anchorSet(rel);
        if (!a.has(l.frag) && !a.has(l.frag.toLowerCase())) bad.push({ file, line: l.line, target: l.target, why: `no heading or anchor "#${l.frag}" in ${rel}` });
      }
    }
  }
  return bad;
}

const key = b => `${b.file}\t${b.target}`;

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), take = f => { const i = args.indexOf(f); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
  const root = resolve(take('--root') ?? join(dirname(fileURLToPath(import.meta.url)), '../..'));
  const baselineFile = take('--baseline'), writeFile = take('--write-baseline');
  const json = args.includes('--json'); if (json) args.splice(args.indexOf('--json'), 1);
  if (args.some(a => a.startsWith('--'))) { console.error(`doc-links: unknown option ${args.find(a => a.startsWith('--'))}`); process.exit(2); }
  const files = args.length ? args : execFileSync('git', ['ls-files', '-z', '--', '*.md'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);
  const bad = checkLinks(root, files);
  if (writeFile) {
    writeFileSync(writeFile, `# doc-links baseline: broken repository links in Markdown that predate scripts/ci/doc-links.mjs (test-gaps-23).\n# One "file<TAB>target" per line. Fix a link → remove its line (a stale line fails the check). Never add lines by hand.\n${[...new Set(bad.map(key))].sort().join('\n')}\n`);
    console.log(`doc-links: wrote ${new Set(bad.map(key)).size} baseline line(s) to ${writeFile}`); process.exit(0);
  }
  const base = new Set(baselineFile ? readFileSync(baselineFile, 'utf8').split('\n').filter(l => l && !l.startsWith('#')) : []);
  const fresh = bad.filter(b => !base.has(key(b)));
  const still = new Set(bad.map(key));
  const fixed = args.length ? [] : [...base].filter(k => !still.has(k));
  if (json) console.log(JSON.stringify({ files: files.length, broken: bad.length, fresh, fixed }, null, 1));
  for (const b of fresh) console.log(`BROKEN ${b.file}:${b.line} (${b.target}): ${b.why}`);
  for (const k of fixed) console.log(`FIXED  ${k.replace('\t', ' → ')}: no longer broken — remove the line from ${baselineFile}`);
  console.log(`doc-links: ${files.length} Markdown file(s), ${bad.length} broken link(s), ${bad.length - fresh.length} in the baseline, ${fresh.length} new, ${fixed.length} baseline line(s) stale`);
  process.exit(fresh.length || fixed.length ? 1 : 0);
}
