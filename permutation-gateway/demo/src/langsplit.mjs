// first-load-trim: the English dictionaries of the old server pages, split for the demo's page bundle (build.mjs).
//
// lang.mjs merges every English dictionary into one table at load: the Frontier's own (lang/en-frontier*.mjs) and those of
// the server's lobby, inspector, faction drawers and pages (lang/en-{core,lobby,play,inspector,drawers,pages}.mjs). The
// game page asks for only a few of the latter's keys (a list separator, "投票", "{0}票"…); the rest — about 80 KiB of the
// faction politics' text — was part of the demo's first-load script all the same.
//
// At build time each key of SPLIT_GROUPS is LIVE if the page could ask for it: every word of the key's literal parts is
// somewhere in the bundle's own code (all its chunks, the dictionaries left out), in the world bundle, or in a page's
// static markup (data-i18n). Live keys stay in the group's module, as before; the others go to one lazy chunk
// (src/lang-rest-table.mjs), fetched once the page is idle and merged into lang.mjs's table (addEnglish). A key the test
// misjudged would show in Japanese until that chunk is in, then the page re-renders in English (addEnglish) — the
// test is conservative (any word missing ⇒ not live is the only way to be left out), so none is expected.
//
// Node-only helpers for build.mjs (pure, no file access); key-free test: web-frontier-first-load-trim.test.mjs.
import * as helpers_ from '../../../permutation-server/web/lang/helpers.mjs';

/** The dictionaries split (the Frontier's own stay whole: nearly every key of theirs is live). */
export const SPLIT_GROUPS = Object.freeze(['core', 'lobby', 'play', 'inspector', 'drawers', 'pages']);
/** The helpers a dictionary's function values may call (lang/helpers.mjs). */
export const HELPERS = Object.freeze(['plural', 'cap', 'inText', 'atPlace']);
// sample values a function entry is called with to compare its copy with the original
const SAMPLE_ARGS = [[0], [1], [2], ['1,000'], ['x', 'y', 'z', 'w']];
/** The mark of the lazy chunk (demo/check.mjs: in no first-load file, in one dynamic chunk). */
export const REST_MARK = '__wyllsLangRest';

// the words of a key: its literal parts (lang.mjs templateKey: values are {0}, {1}…) cut at white space, quotes, markup
// and ASCII punctuation — the pieces any copy of the text in code or markup keeps whatever its escaping
const CUT = /[\s"'`\\<>=/(){}[\],.:;!?&|*+#%@^~$-]+/;
/** The words of `key` that must all be in the corpus for the key to be live (pure). */
export const keyWords = key => String(key).split(/\{\d+\}/).flatMap(p => p.split(CUT)).filter(Boolean);

/** Normalize a corpus text: the escapes a minifier writes in strings read as the characters (pure). */
export const corpusText = s => String(s).replace(/\\n/g, '\n').replace(/\\t/g, '\t').replace(/\\(["'`\\])/g, '$1');

/** Is `key` live in `corpus` (normalized text)? Every word of it is somewhere in the corpus. A key without words is live. */
export const liveKey = (key, corpus) => keyWords(key).every(w => corpus.includes(w));

/**
 * One dictionary as module source: `export default { … }` with string values as JSON and function values as their own
 * source (arrow functions over lang/helpers.mjs only — checked: each is evaluated here with just those helpers in scope).
 * `helpers` is the import specifier of lang/helpers.mjs. Insertion order kept.
 */
export function dictSource(entries, helpers) {
  const lines = [];
  for (const [k, v] of entries) {
    let val;
    if (typeof v === 'string') val = JSON.stringify(v);
    else if (typeof v === 'function') {
      val = v.toString();
      if (!/^\(?[\w\s,]*\)?\s*=>/.test(val)) throw new Error(`langsplit: the value of ${JSON.stringify(k)} is not an arrow function`);
      // the copy, with only the helpers in scope, must answer as the original does (a name from outside it throws here)
      let same = false, why = 'another answer';
      try {
        // eslint-disable-next-line no-new-func
        const copy = new Function(...HELPERS, `"use strict"; return (${val});`)(...HELPERS.map(h => helpers_[h]));
        same = SAMPLE_ARGS.every(a => String(copy(...a)) === String(v(...a)));
      } catch (e) { why = e.message; }
      if (!same) throw new Error(`langsplit: the value of ${JSON.stringify(k)} does not stand alone (${why})`);
    } else throw new Error(`langsplit: the value of ${JSON.stringify(k)} is a ${typeof v}`);
    lines.push(`  ${JSON.stringify(k)}: ${val},`);
  }
  return `import { ${HELPERS.join(', ')} } from ${JSON.stringify(helpers)};\nexport default {\n${lines.join('\n')}\n};\n`;
}

/**
 * Split the dictionaries `groups` ({name: {key: value}}) by the corpus: → `{eager: {name: source}, rest: source, counts}`.
 * `rest` is the lazy chunk's module: `export default { name: { key: value } }` and the REST_MARK.
 */
export function splitDictionaries(groups, corpus, helpers) {
  const eager = {}, restParts = [], counts = {};
  for (const [name, dict] of Object.entries(groups)) {
    const live = [], rest = [];
    for (const e of Object.entries(dict)) (liveKey(e[0], corpus) ? live : rest).push(e);
    eager[name] = dictSource(live, helpers);
    counts[name] = { live: live.length, rest: rest.length };
    restParts.push([name, rest]);
  }
  const body = restParts.map(([name, rest]) => {
    const src = dictSource(rest, helpers);
    return `  ${JSON.stringify(name)}: {\n${src.slice(src.indexOf('{\n') + 2, src.lastIndexOf('\n};'))}\n  },`;
  }).join('\n');
  const rest = `import { ${HELPERS.join(', ')} } from ${JSON.stringify(helpers)};\nexport const mark = ${JSON.stringify(REST_MARK)};\nexport default {\n${body}\n};\n`;
  return { eager, rest, counts };
}
