// demo-bundle-headroom-1223: what the walletless demo's build leaves out of the first-load script (demo/src/buildtrim.mjs,
// called by demo/build.mjs) — the notes written inside the HUD modules' style-sheet strings, the white space of the
// embedded JSON files, and the parts of the fixture vectors the world never reads. Key-free: no browser, no build; the
// helpers are run here on the real sources.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { stripNotes, stripSheetNotes, compactJson, jsonKeysRead, pickJson } from '../demo/src/buildtrim.mjs';

const src = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const bare = s => s.replace(/\s+/g, '');
const B = '`';

test('stripNotes: a note between two rules goes, with the lines it stood on', () => {
  const r = stripNotes('#a{color:red}\n/* (fix-1) why\n   over two lines */\n#b{top:0}\n');
  assert.equal(r.css, '#a{color:red}\n#b{top:0}\n');
  assert.deepEqual([r.dropped, r.kept], [1, 0]);
  assert.equal(r.bytes, '/* (fix-1) why\n   over two lines */\n'.length);
  // at the sheet's start, after `{`, after `;`, after another note, and at a rule's end on the same line
  assert.equal(stripNotes('/* head */\n#a{/* in */color:red;/* after */top:0} /* tail */\n/* one *//* two */\n#b{}').css, '#a{color:red;top:0} \n#b{}');
  // an indented note inside an @media block
  assert.equal(stripNotes('@media (max-width:5px){\n  /* note */\n  #a{top:0}\n}').css, '@media (max-width:5px){\n  #a{top:0}\n}');
  // multi-byte text is counted in bytes
  assert.equal(stripNotes('#a{}\n/* 「ひらく」 */\n').bytes, Buffer.byteLength('/* 「ひらく」 */\n'));
  // no note: the very same text
  assert.equal(stripNotes('#a{top:0}\n#b{}\n').css, '#a{top:0}\n#b{}\n');
});

test('stripNotes: anything that is not provably a note between rules is left as written', () => {
  for (const css of [
    '#a{margin:0 /* mid-value */ auto}',            // inside a declaration: taking it out could join two tokens
    '#a /* in a selector */ .b{top:0}',
    '#a{content:"x" /* after a string */}',
    '#a{}\n/* a script part ${X} inside */\n#b{}',  // the template's own interpolation
    '#a{}\n/* a \\n escape */\n#b{}',
    '#a{width:${W}px}${EXTRA} /* after an interpolation */',
    '#a{top:0}${f({ a: 1 })} /* after a call with braces */',
    '#a{top:${ /* inside the script part */ X}px}',
    '#a{top:0}${X; /* never closed */',
  ]) {
    const r = stripNotes(css);
    assert.equal(r.css, css, css);
    assert.deepEqual([r.dropped, r.kept, r.bytes], [0, 1, 0], css);
  }
  // a kept note does not make the next one safe (it stands after a note that is still there)
  assert.equal(stripNotes('#a /* kept */ /* also kept */{top:0}').kept, 2);
});

test('stripSheetNotes: only a top-level `const …CSS = `…`;` string is a sheet', () => {
  const sheet = (name, body) => `${name} = ${B}\n${body}\n${B};`;
  const body = '#a{top:0}\n/* note */\n#b{}';
  const one = stripSheetNotes(`// head\n${sheet('const CSS', body)}\nexport const x = 1; /* a JS note stays */\n`);
  assert.equal(one.src, `// head\nconst CSS = ${B}\n#a{top:0}\n#b{}\n${B};\nexport const x = 1; /* a JS note stays */\n`);
  assert.deepEqual([one.sheets, one.dropped, one.kept], [1, 1, 0]);
  for (const name of ['export const CSS', 'const PLAY_CSS', 'export const MASK_CSS']) assert.equal(stripSheetNotes(sheet(name, body)).dropped, 1, name);
  // not a sheet: another name, not at the line's start, not the string's whole line, a backtick inside, no closing line
  for (const text of [
    sheet('const HTML', body), sheet('  const CSS', body), `const CSS = ${B}#a{}\n/* note */\n${B};`,
    sheet('const CSS', `${body}\n\${on ? ${B}#c{}${B} : ''}`), `const CSS = ${B}\n${body}\n${B} + MORE;`,
  ]) {
    const r = stripSheetNotes(text);
    assert.equal(r.src, text, text);
    assert.equal(r.dropped, 0, text);
  }
  // two sheets in one module, and a sheet that is all note
  const two = stripSheetNotes(`${sheet('const CSS', body)}\nconst n = 1;\n${sheet('const SHARE_CSS', '/* only a note */')}\nconst m = 2;`);
  assert.equal(two.src, `const CSS = ${B}\n#a{top:0}\n#b{}\n${B};\nconst n = 1;\nconst SHARE_CSS = ${B}\n${B};\nconst m = 2;`);
  assert.deepEqual([two.sheets, two.dropped], [2, 2]);
});

test('the real HUD modules: every note of their sheets goes, every rule stays, the rest of the module is untouched', () => {
  const dir = new URL('../demo/src/', import.meta.url);
  let sheets = 0, dropped = 0, bytes = 0; const withNotes = [];
  for (const f of readdirSync(dir).filter(f => f.endsWith('.mjs')).sort()) {
    const text = readFileSync(new URL(f, dir), 'utf8'), r = stripSheetNotes(text);
    sheets += r.sheets; dropped += r.dropped; bytes += r.bytes;
    assert.equal(r.kept, 0, `${f}: a sheet note the build cannot take out (write it between two rules, without \\ or \${…})`);
    if (!r.dropped) { assert.equal(r.src, text, f); continue; }
    withNotes.push(f);
    // the same module once its notes are cut by a plain pattern: nothing but white space differs
    const lines = text.split('\n'); let plain = '', i = 0;
    while (i < lines.length) {
      if (!/^(?:export )?const \w*CSS = `$/.test(lines[i])) { plain += lines[i++] + '\n'; continue; }
      let j = i + 1; while (lines[j] !== '`;') j++;
      plain += lines[i] + '\n' + lines.slice(i + 1, j).join('\n').replace(/\/\*[^]*?\*\//g, '') + '\n'; i = j;
    }
    assert.equal(bare(r.src), bare(plain), `${f}: only notes were taken out`);
    assert.equal(text.length - r.src.length > 0 && Buffer.byteLength(text) - Buffer.byteLength(r.src) === r.bytes, true, `${f}: bytes saved are counted`);
    // no note is left in a sheet, and no rule lost its braces
    for (const m of r.src.matchAll(/^(?:export )?const \w*CSS = `\n([^`]*)\n`;$/gm)) {
      assert.equal(m[1].includes('/*'), false, `${f}: a note is left`);
      assert.equal(m[1].split('{').length, m[1].split('}').length, `${f}: braces pair`);
    }
  }
  assert.ok(sheets >= 15, `${sheets} sheets found in demo/src`);
  assert.ok(withNotes.includes('goalhud.mjs') && withNotes.includes('phonelayout.mjs'), withNotes.join(' '));
  assert.ok(dropped >= 30 && bytes >= 8 * 1024, `${dropped} notes, ${bytes} B`);
});

test('the sources keep their notes and lines: the doc-pinned line of phonelayout.mjs is where the guides say', () => {
  const lines = src('../demo/src/phonelayout.mjs').split('\n');
  for (const doc of ['../../docs/frontier/PLAY-DEMO.md', '../../docs/frontier/PLAY-DEMO.ja.md']) {
    const refs = [...src(doc).matchAll(/demo\/src\/phonelayout\.mjs:(\d+)/g)].map(m => Number(m[1]));
    assert.ok(refs.length >= 1, `${doc} names a line of phonelayout.mjs`);
    for (const n of refs) assert.ok(n <= lines.length && lines[n - 1].trim() !== '', `${doc}: phonelayout.mjs:${n} is a line of the file`);
  }
  assert.ok(src('../demo/src/phonelayout.mjs').includes('/* '), 'the notes are still in the source');
});

test('compactJson: the same value without white space, or no file', () => {
  assert.equal(compactJson('{\n  "a": [1, 2.50, "x y"],\n  "b": {"c": null}\n}\n'), '{"a":[1,2.5,"x y"],"b":{"c":null}}');
  assert.throws(() => compactJson('{"a": -0}', 'x.json'), /x\.json does not read back the same/);
  assert.throws(() => compactJson('{oops'), SyntaxError);
  for (const f of ['../../frontier-abi/vectors/presets.json', './frontier-vectors.json']) {
    const text = src(f), out = compactJson(text, f);
    assert.deepEqual(JSON.parse(out), JSON.parse(text), f);
    assert.ok(out.length < text.length && !/\n/.test(out), f);
  }
});

test('jsonKeysRead / pickJson: the parts a module names, and nothing told from a use that cannot be read', () => {
  const decl = "const vectors = JSON.parse(readFileSync(join(HERE, 'frontier-vectors.json'), 'utf8'));\n";
  assert.deepEqual([...jsonKeysRead(`${decl}const a = vectors.addresses.program, b = vectors.fees;\nconst p = join('abi', 'vectors', "vectors", x.vectors);`, 'vectors')], ['addresses', 'fees']);
  for (const use of ['export { vectors };', 'f(vectors)', 'vectors[k]', 'vectors?.addresses', 'const { addresses } = vectors;', '// the vectors are read here\nvectors.a'])
    assert.throws(() => jsonKeysRead(`${decl}${use}\nvectors.addresses;`, 'vectors', 'm.mjs'), /m\.mjs uses vectors other than as vectors\.<part>/, use);
  assert.throws(() => jsonKeysRead('vectors.addresses', 'vectors'), /0 declarations/);
  assert.throws(() => jsonKeysRead(decl, 'vectors'), /0 parts/);
  assert.equal(pickJson('{\n "a": 1,\n "b": {"c": [1, 2]},\n "d": 3\n}', ['d', 'b']), '{"b":{"c":[1,2]},"d":3}');
  assert.throws(() => pickJson('{"a":1}', ['zz'], 'v.json'), /v\.json has no "zz"/);
  assert.throws(() => pickJson('[1]', []), /not a JSON object/);
});

test('the world\'s one reader of the fixture vectors names the parts it reads, and the build embeds those', () => {
  const reader = src('./fixtures/frontier/make-fixtures.mjs'), vectors = src('./frontier-vectors.json');
  const parts = [...jsonKeysRead(reader, 'vectors')];
  assert.deepEqual(parts, ['addresses']);
  const picked = JSON.parse(pickJson(vectors, parts)), whole = JSON.parse(vectors);
  assert.deepEqual(picked, { addresses: whole.addresses });
  // what the reader takes is there, read the same way
  assert.equal(picked.addresses.program, whole.addresses.program);
  assert.equal(picked.addresses.citizen.wallet, whole.addresses.citizen.wallet);
  assert.equal(BigInt(picked.addresses.citizen.citizen_tag), BigInt(whole.addresses.citizen.citizen_tag));
  assert.ok(pickJson(vectors, parts).length < 4096 && compactJson(vectors).length > 60000, 'the unread parts are most of the file');
  // build.mjs: the helpers are wired where the bytes are (the page bundle's loader, the world's embedded files), and the
  // world bundle's inputs are checked for another reader
  const build = src('../demo/build.mjs');
  assert.ok(build.includes("import { stripSheetNotes, compactJson, jsonKeysRead, pickJson } from './src/buildtrim.mjs';"));
  assert.ok(/const r = stripSheetNotes\(src\);/.test(build) && /return noted \? \{ loader: 'js', contents: src \} : undefined;/.test(build));
  assert.ok(build.includes("jsonKeysRead(await readFile(VECTORS_READER, 'utf8'), 'vectors'") && build.includes('name === VECTORS ? pickJson(text, vectorParts, name) : compactJson(text, name)'));
  assert.ok(build.includes('if (readers.length !== 1 || readers[0] !== VECTORS_READER) throw new Error('));
  // the dictionaries' split is still measured on the bundle as written (its probe build takes no trim plugin)
  assert.ok(build.includes('write: false, plugins: [blank] });'));
});

// (launcher-page first-load trim, 2026-12-28) the start page of a test world on the player's own machine (flocalplay.mjs
// openLocalPlayGate) is about 51 KiB of script that nobody can reach in the walletless demo: the build leaves out the one
// line of app.mjs that opens it. Read as text: this file loads no page module.
test('the launcher\'s start page: one line of app.mjs opens it, the demo bundle leaves that line out, and nobody can come to it there', () => {
  const build = src('../demo/build.mjs'), app = src('../../permutation-server/web/frontier/app.mjs'), page = src('../../permutation-server/web/frontier/flocalplay.mjs');
  const said = /\bLAUNCHER_LINE = '((?:[^'\\]|\\.)*)';/.exec(build)?.[1].replaceAll('\\n', '\n');
  assert.ok(said?.endsWith('\n') && app.split(said).length === 2, `app.mjs has the build's line once: ${said}`);
  // without it nothing in app.mjs calls the page (the import is left, and esbuild drops what nobody calls); the page's sources keep it
  assert.deepEqual([...app.replace(said, '').matchAll(/^.*\bopenLocalPlayGate\b.*$/gm)].map(m => /^import \{/.test(m[0])), [true]);
  assert.match(build, /if \(src\.split\(LAUNCHER_LINE\)\.length !== 2\) throw new Error\([^\n]*\n\s*src = src\.replace\(LAUNCHER_LINE, ''\); launcherPageCut\+\+;/);
  assert.match(build, /if \(launcherPageCut !== 1\) throw new Error\(/);
  // who can come to it: a page on the player's own machine that asks for it. The demo's bundle says `dev` on every host, so the host decides
  const fn = (text, name) => { const i = text.indexOf(`export function ${name}(`), j = text.indexOf('\n}\n', i); assert.ok(i >= 0 && j > i, `${name} is a function of its own`); return text.slice(i + 'export '.length, j + 2); };
  const asked = new Function(`${fn(src('../../permutation-server/web/frontier/fephemeral-wallet.mjs'), 'isLoopbackHost')}\n${fn(page, 'localPlayRequested')}\nreturn localPlayRequested;`)(), at = href => asked({ mode: 'play', dev: true }, new URL(href));
  for (const q of ['', '?localPlay=1', '?localPlay=1&launcher=1', '?mode=war&localPlay=1']) assert.equal(at(`https://someone.github.io/wylls/frontier/index.html${q}`), false, `a public page, ${q || 'no query'}`);
  assert.deepEqual([at('http://127.0.0.1:41000/frontier/index.html?localPlay=1'), at('http://127.0.0.1:41000/frontier/index.html')], [true, false], 'the launcher\'s own page asks for it');
  // the guard on the built files looks for a class that this page alone writes
  const mark = /MARK = '(local-play-[a-z]+)'/.exec(src('../demo/check.mjs'))?.[1];
  assert.ok(page.includes(`'btn primary ${mark}'`), `${mark} is the start page's own button`);
  for (const f of readdirSync(new URL('../../permutation-server/web/frontier/', import.meta.url), { recursive: true })) if (/\.mjs$/.test(f) && f !== 'flocalplay.mjs') assert.equal(src(`../../permutation-server/web/frontier/${f}`).includes(mark), false, f);
});
