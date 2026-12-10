#!/usr/bin/env python3
"""Fails when a CI job that a push or pull request can start would run a
key-using check (owner rule, 2026-11-06), or when the key-tests job could
start without the manual approval. Read-only; no network.

  python3 scripts/ci/check-ci-keyfree.py [--root DIR] [.github/workflows/ci.yml ...]
  python3 scripts/ci/check-ci-keyfree.py [--root DIR] --list-smoke-importers
"""
import fnmatch, glob, os, re, shlex, sys, yaml

FORBIDDEN = [
    (r'svm-tests', 'LiteSVM suite'),
    (r'build-(frontier|prize|program)[\w-]*\.sh', 'SBF build (cargo-build-sbf may write a program keypair)'),
    (r'cargo-build-sbf|cargo build-sbf', 'SBF build'),
    (r'release\.anza\.xyz', 'Agave install (only the SBF builds need it)'),
    (r'(^|\s)npm test(\s|$)|npm run test', 'full Node suite (includes listed key tests)'),
    (r'cargo test[^\n]*--workspace', 'frontier-node workspace tests (test payers, test-beacon key)'),
    (r'solana-keygen|solana program deploy|solana-test-validator', 'key or validator CLI'),
]
APPROVED_IF = "github.event_name == 'workflow_dispatch' && inputs.key_tests == 'approved'"

# Format and lint steps (2026-11-21): `cargo fmt --check` reads source and
# `cargo clippy` compiles every target but runs none, so no test, and no key
# code in a test, is executed (the same reasoning as frontier-node's lints).
# A step whose `run` is nothing but such lines may name a LiteSVM crate
# (svm-tests): that one pattern is waived for it, every other pattern still
# applies. Anything else on a line (cargo test, a script, `&&`, `;`, a pipe)
# makes the step an ordinary one again.
LINT_LINE = re.compile(
    r'^cargo (fmt( --all| -p [\w-]+)? -- --check'
    r'|clippy --locked( --workspace| -p [\w-]+)?( --features [\w,-]+)? --all-targets -- -D warnings)$')

# The one owner-approved exception (Q-FDW-1 = B, r0ze 2026-11-28 08:30, inbox 2026-11-28-0830-r0ze-fdw1-answer.md;
# docs/ci/KEY-FREE-CI.ja.md): the walletless demo's browser smoke (permutation-gateway/demo/smoke.mjs) may run in a
# push/PR job ONLY as `--pre-join`. The page then derives the PUBLIC key of its Dev Wallet from the sample world's fixed
# seed (permutation-gateway/screens/world.mjs DEV_SEED, 32 × 0x11; no chain, no funds) and stops at the start button.
# The only signature is the page's load-time Ed25519 test (src/boot.mjs cryptoCheck: throwaway seed 32 × 0x07, fixed
# text "Wylls demo preflight", at most once per load; Q-FDW-2 = A, r0ze 2026-11-28 11:50): smoke.mjs counts it apart
# (0 or 1) and requires 0 other signatures and no private key from another seed. Any other smoke.mjs run signs (joining makes
# a session key, orders are signed): every line that runs smoke.mjs outside key-tests must carry --pre-join and none of
# --act / --loop.
# `npm run smoke` / `npm run-script smoke` (permutation-gateway/demo/package.json: "smoke": "node smoke.mjs") and the
# other demo smokes (smoke-save.mjs joins and signs; it has no --pre-join, so any run of it here fails) count too.
# Q-TG10-1 = a (r0ze 2026-11-28 19:45, inbox 2026-11-28-1524-test-gaps-10-questions.md; fix-tg10): the rule reads the
# run text the way the shell does, not line by line. `\`-newline continuations are joined, a `# …` comment (at a word
# start, outside quotes) is dropped to the end of its line, and the text is cut into commands at newlines and at
# `;` `&` `|` outside quotes. Each command that names a demo smoke is then split into words (quotes removed), so
# `node "smoke.mjs" --act`, `node smoke.mjs --pre-join \` + `--act`, and `node smoke.mjs --lang en # --pre-join` are
# runs without --pre-join (or with --act). Also refused (fix-tg10): a smoke command whose words come from somewhere the
# checker cannot read — `$(…)`, backticks, `<(…)`, `${{ … }}`, eval, xargs — and any --act / --loop / --claim word
# anywhere in a step that runs a smoke or in the workflow/job/step `env:` values (variable indirection:
# `F=--act; node smoke.mjs --pre-join $F`). `X=smoke.mjs` counts as naming the smoke (`node $X …`).
# NOT caught (documented in docs/ci/KEY-FREE-CI.ja.md): a script name or flag built at run time from pieces
# (`node "${N}.mjs"` with N=smoke; `--$A` with A=act; `F=--a""ct` outside the smoke command — inside it the quotes are
# removed and --act is seen), flags written to $GITHUB_ENV by
# another step from computed text, and flags in a file the smoke reads (it reads none today). Review covers those.
# `npm run smoke` passes flags to smoke.mjs only after `--` (`npm run smoke --pre-join` runs a signing smoke).
SMOKE_RUN = re.compile(r'(^|[\s/"\'=])smoke(-[\w-]+)?\.mjs(?![\w.-])|(^|\s)npm (run|run-script) ["\']?smoke["\']?(\s|$)')
SIGNING_FLAGS = ('--act', '--loop', '--claim')       # each needs a joined player (smoke.mjs); --claim since #306
SIGNING_FLAG = re.compile(r'(^|[\s=\'"(])--(act|loop|claim)(?=$|[\s\'")=;&|])')
OPAQUE = re.compile(r'\$\(|`|<\(|\$\{\{|(^|\s)(eval|xargs)(\s|$)')
# verify-pr323: package.json's `smoke` script reached through a runner the regex above does not see — npm with options
# before or after `run` (`npm --prefix demo run smoke`, `npm run --silent smoke`), `node --run smoke` (Node 22+), pnpm,
# yarn, bun. The command's words name a runner and the word `smoke`. npm still counts only words after `--`; any other
# runner is refused outright (no key-free job uses one).
RUNNERS = ('npm', 'pnpm', 'yarn', 'bun', 'corepack')
SMOKE_SCRIPT = re.compile(r'(^|[\s"\'=])smoke(-[\w-]+)?(["\']|\s|$)')

def runner_smoke(c):
    ws = words(c)
    if ws is None:
        return bool(SMOKE_SCRIPT.search(c) and re.search(r'(^|\s)(npm|pnpm|yarn|bun|corepack|node\s+--run)(\s|=|$)', c))
    script = any(re.fullmatch(r'smoke(-[\w-]+)?', w) or re.fullmatch(r'--run=smoke(-[\w-]+)?', w) for w in ws)
    npm_run = 'npm' in ws and any(w in ('run', 'run-script', 'rum', 'urn') for w in ws)    # npm's run aliases
    return script and (npm_run or any(w in RUNNERS[1:] for w in ws) or any(w == '--run' or w.startswith('--run=') for w in ws))

def shell_commands(text):
    """The run text cut into commands as sh reads it: continuations joined, comments dropped, split at newline ; & |
    outside quotes (a parenthesis is kept in the word; the word check strips it)."""
    out, cur, q, i, n = [], [], None, 0, len(text)
    def flush():
        c = ''.join(cur).strip()
        if c:
            out.append(c)
        cur.clear()
    while i < n:
        c = text[i]
        if q == "'":
            cur.append(c); q = None if c == "'" else q; i += 1; continue
        if c == '\\' and i + 1 < n:
            if text[i + 1] == '\n':
                i += 2; continue                       # a continuation: the next line is the same command
            cur += [c, text[i + 1]]; i += 2; continue
        if q == '"':
            cur.append(c); q = None if c == '"' else q; i += 1; continue
        if c in '\'"':
            q = c; cur.append(c); i += 1; continue
        if c == '#' and (not cur or cur[-1] in ' \t;&|('):
            while i < n and text[i] != '\n':
                i += 1                                 # a comment, to the end of the line
            continue
        if c in '\n;&|':
            flush(); i += 1; continue
        cur.append(c); i += 1
    flush()
    return out

def words(cmd):
    try:
        ws = shlex.split(cmd, posix=True)
    except ValueError:
        return None                                    # unbalanced quotes: unreadable, refused
    return [w.strip('(){}') for w in ws]

# Q-TG13-5 = A (r0ze 2026-11-29 15:03, inbox 2026-11-29-0352-test-gaps-13-questions.md; fix-tg13): every rule reads
# the words the shell would run, not only the line. Quotes and backslashes are removed (`sm"o"ke.mjs`, `npm "test"`,
# `cargo-build-"sbf"`), runs of blanks and continuations collapse (`npm  test`, `cargo test \` + `--workspace`), and a
# word with a glob or brace (`smok*.mjs`, `{smoke,x}.mjs`, `build-front*.sh`) that could expand to a smoke or build
# script counts as naming it (a smoke named that way is refused even with --pre-join: no word is a plain smoke*.mjs).
# A smoke inside an inline script (`node -e "import('./smoke.mjs')"`) is a smoke run that is not `node smoke.mjs`:
# refused. The FORBIDDEN patterns also see each command's words joined by one space, and NPM/CARGO/SOLANA below
# read the words for spellings no line pattern holds (`npm t`, `npm --prefix x test`, `pnpm test`, `node --run test`,
# `cargo +1.95.0 test --workspace`, `cargo t --all`, `solana transfer …`).
_HERE = os.path.dirname(os.path.abspath(__file__))
SMOKE_NAMES = sorted({'smoke.mjs', 'smoke-a.mjs', *(os.path.basename(p) for p in glob.glob(os.path.join(_HERE, '..', '..', 'permutation-gateway', 'demo', 'smoke*.mjs')))})
BUILD_NAMES = sorted({'build-frontier.sh', 'build-prize.sh', 'build-program.sh', 'build-frontier-a.sh',
                      *(os.path.basename(p) for p in glob.glob(os.path.join(_HERE, '..', 'build-*.sh')) if re.match(r'build-(frontier|prize|program)', os.path.basename(p)))})
WILD = re.compile(r'[*?\[{]')

def raw_words(cmd):
    try:
        return shlex.split(cmd, posix=True)
    except ValueError:
        return None

def braces(w, budget=64):
    """`{a,b}` expanded as bash does (first group first); a word without a comma group is itself."""
    m = re.search(r'\{([^{}]*,[^{}]*)\}', w)
    if not m or budget <= 0:
        return [w]
    out = []
    for alt in m.group(1).split(','):
        out += braces(w[:m.start()] + alt + w[m.end():], budget - 1)
    return out[:64]

def could_name(w, names):
    """A glob / brace word that may expand to one of `names` (by its last path part). A part with no letter or digit
    (`*` in `$(( a * b ))`) is no file name."""
    if not WILD.search(w):
        return False
    parts = [c.rsplit('/', 1)[-1] for c in braces(w)]
    return any(re.search(r'[A-Za-z0-9]', c) and fnmatch.fnmatchcase(n, c) for c in parts for n in names)

# verify-pr349: npm's install-and-test commands run the same suite (`npm it`, `npm cit`, ...).
TEST_WORDS = ('test', 't', 'tst', 'it', 'install-test', 'cit', 'sit', 'install-ci-test', 'clean-install-test')
# verify-pr349: a command inside an inline script of another language (`python3 -c "os.system('npm test')"`,
# `node -e "execSync('npm test')"`, `perl -e 'system("cargo","test","--workspace")'`) is no shell word. The rules
# also read the run text with quotes, brackets and commas made blanks (`;`, `&`, `|` and newlines still split).
LOOSE = re.compile(r'[\'"`()\[\]{},]')

def loose(text):
    return re.sub(r'[ \t]+', ' ', LOOSE.sub(' ', text))

def command_words(text):
    """Each command of the run text as its words joined by one space (the command itself when unreadable)."""
    out = []
    for c in shell_commands(text):
        ws = raw_words(c)
        out.append(' '.join(ws) if ws else c)
    return out

def word_rules(text):
    """Reasons for spellings of the FORBIDDEN checks that only the words show."""
    why = []
    for c in shell_commands(text):
        ws = raw_words(c)
        if not ws:
            continue
        ws = [w.strip('(){}') if not WILD.search(w) else w for w in ws]
        base = [w.rsplit('/', 1)[-1] for w in ws]
        runner = next((i for i, b in enumerate(base) if b in RUNNERS), None)
        if runner is not None and any(w in TEST_WORDS for w in ws[runner + 1:]):
            why.append('full Node suite (includes listed key tests)')     # npm's test aliases; pnpm / yarn / bun test
        if 'node' in base and any(w == '--run=test' or (w == '--run' and ws[i + 1:i + 2] == ['test']) for i, w in enumerate(ws)):
            why.append('full Node suite (includes listed key tests)')
        for i, b in enumerate(base):
            if b != 'cargo':
                continue
            rest = ws[i + 1:]
            rest = rest[:rest.index('--')] if '--' in rest else rest
            sub = next((w for w in rest if not w.startswith(('-', '+'))), None)
            if sub in ('test', 't') and any(w in ('--workspace', '--all') for w in rest):
                why.append('frontier-node workspace tests (test payers, test-beacon key)')
        for i, b in enumerate(base):
            if b == 'solana' and any(not w.startswith('-') for w in ws[i + 1:]) and ws[i + 1:i + 2] != ['help']:
                why.append('solana CLI (transfers, airdrops and deploys sign with a key)')
        if any(could_name(w, BUILD_NAMES) for w in ws):
            why.append('SBF build (cargo-build-sbf may write a program keypair)')
    return why

def demo_smoke_bad(step, env_text=''):
    cmds = shell_commands(str(step.get('run', '')))
    named = lambda c: any(SMOKE_RUN.search(' ' + w) or could_name(w, SMOKE_NAMES) for w in raw_words(c) or [])
    runs = [c for c in cmds if SMOKE_RUN.search(c) or runner_smoke(c) or named(c)]
    bad = []
    for c in runs:
        ws = words(c)
        mjs = ws is not None and any(SMOKE_RUN.search(' ' + w) and w.endswith('.mjs') for w in ws)
        if ws is not None and not mjs and not 'npm' in ws:
            bad.append(c)                              # pnpm / yarn / bun / node --run smoke: refused outright
            continue
        if ws is not None and 'npm' in ws and not mjs:
            # `npm run smoke --pre-join` gives --pre-join to npm, not to smoke.mjs: only words after `--` reach it
            passed = ws[ws.index('--') + 1:] if '--' in ws else []
        else:
            passed = ws or []
        if ws is None or OPAQUE.search(c) or '--pre-join' not in passed or any(f in ws for f in SIGNING_FLAGS):
            bad.append(c)
    if runs and not bad and (any(SIGNING_FLAG.search(c) for c in cmds) or SIGNING_FLAG.search(env_text)):
        bad.append('[--act/--loop/--claim set elsewhere in the step or its env] ' + runs[0])
    return bad

# guard-docs (owner Q-V699-1 = a, r0ze 2026-12-11 03:26, inbox 2026-12-11-0326-r0ze-pp-v703-v705-v699.md; question
# 2026-12-11-0310-verify-pr699-questions.md): a script that IMPORTS a demo smoke is a smoke by another name. #699's
# postjoin-hit-check.mjs (`process.argv.push('--keyless'); await import('./smoke-hit.mjs')`) ran in a pull-request job
# outside the rule above only because its name is not smoke*.mjs. Now every script a command names (a word, or a piece
# of a word, ending .mjs / .cjs / .js / .ts; a glob or brace word that could expand to one) is looked up by its file
# name in the repository, and its relative imports are followed (`import … from`, `export … from`, `import '…'`,
# `import('…')`, `require('…')` with a plain string; through other files, loops included). A file whose imports reach
# a smoke*.mjs is refused, with or without --pre-join (its flags are not the smoke's flags), except the ONE listed
# entry: permutation-gateway/demo/postjoin-hit-check.mjs, run as a plain word (`node postjoin-hit-check.mjs …`), with
# no --act / --loop / --claim in the command, the step or its env, no words the checker cannot read, no other file of
# that name importing a smoke, and only while the file still is what was approved — it adds --keyless itself and the
# only smoke it reaches is smoke-hit.mjs.
# One file named smoke-*.mjs is no smoke: smoke-rel-judge.mjs is smoke.mjs's Relations judge, 34 lines of arithmetic
# over a recorded list, which a key-free Node test imports (permutation-gateway/test/web-frontier-test-gaps-23.test.mjs,
# #404). It is listed below and stays listed only while it holds none of the words import / require / process /
# globalThis / eval / Function / crypto / fetch and no `… from '…'` (so it can start no browser and reach no key); with
# one of them it is a smoke again.
# verify-pr710: (1) the pure part's tripwire also reads `export … from '…'` (a re-export has none of the words above:
# `export * from './smoke-hit.mjs'` in smoke-rel-judge.mjs made every importer of it reach a smoke unseen) and the bare
# globals crypto / fetch (Node has both without an import). (2) The listed entry's shape is its LAST TWO LINES, whole:
# the --keyless push and the import — the push inside a comment, or undone on the same line, is not the approved file.
# (3) A script that computes an import path or starts a process (`import(x)`, `import(new URL(…))`, createRequire,
# node:child_process) AND holds a quoted smoke*.mjs name reaches that smoke: `const S = './smoke-hit.mjs'; await
# import(S)`, `import(new URL('./smoke-hit.mjs', import.meta.url))`, `spawn('node', ['smoke-hit.mjs'])`.
# NOT caught (docs/ci/KEY-FREE-CI.ja.md): a smoke name that stands whole in no quoted string (`import('./smo' +
# 'ke.mjs')`, `import(`./smoke-${n}.mjs`)`), a COPY of a smoke under another name or a symlink to one (it imports no
# smoke: `cp smoke-hit.mjs hit-check.mjs`), a shell script that runs a smoke or an importer, a script named through a
# package.json script other than `smoke`, and a script with another extension or none. Review covers those; an
# importer the workflow does not name (a test a runner finds, a shell script's `node a.mjs`) is still on
# --list-smoke-importers, which the guard's test pins.
ALLOWED_IMPORTER = 'permutation-gateway/demo/postjoin-hit-check.mjs'
ALLOWED_SMOKES = {'smoke-hit.mjs'}
ALLOWED_SHAPE = re.compile(r"(?:\A|\n)process\.argv\.push\('--keyless'\);\nawait import\('\./smoke-hit\.mjs'\);\s*\Z")
PURE_SMOKE_PARTS = {'permutation-gateway/demo/smoke-rel-judge.mjs'}
IMPURE = re.compile(r'\b(import|require|process|globalThis|eval|Function|crypto|fetch)\b')
COMPUTED = re.compile(r'\bimport\s*\(\s*[^\'"`\s)]|\bcreateRequire\b|\bchild_process\b')
QUOTED_SMOKE = re.compile(r'([\'"`])(?:[^\'"`\n]*/)?(smoke(?:-[\w-]+)?\.mjs)\1')
SCRIPT_EXT = ('.mjs', '.cjs', '.js', '.ts')
SCRIPT_TOKEN = re.compile(r'[\w@%+~./-]*\.(?:mjs|cjs|js|ts)(?![\w-])')
SMOKE_FILE = re.compile(r'smoke(-[\w-]+)?\.mjs')
IMPORT = re.compile(r'(?:\bfrom|\bimport|\brequire)\s*\(?\s*([\'"`])([^\'"`\n]+)\1')
PRUNE = ('.git', 'node_modules', 'target')
ROOT = os.path.normpath(os.path.join(_HERE, '..', '..'))
_index, _direct = None, {}

def script_index():
    """file name -> the repository's script files of that name (paths from ROOT, `/`-separated)."""
    global _index
    if _index is None:
        _index = {}
        for d, dirs, files in os.walk(ROOT):
            dirs[:] = sorted(x for x in dirs if x not in PRUNE and not x.startswith('dist'))
            for f in sorted(files):
                if f.endswith(SCRIPT_EXT):
                    _index.setdefault(f, []).append(os.path.relpath(os.path.join(d, f), ROOT).replace(os.sep, '/'))
    return _index

def pure_part(rel):
    if rel not in PURE_SMOKE_PARTS:
        return False
    try:
        text = open(os.path.join(ROOT, rel), encoding='utf-8').read()
        return not IMPURE.search(text) and not IMPORT.search(text)
    except OSError:
        return False

def direct_imports(rel):
    """(smoke file names, other repository scripts) that `rel` imports by a relative path."""
    if rel not in _direct:
        try:
            text = open(os.path.join(ROOT, rel), encoding='utf-8', errors='replace').read()
        except OSError:
            text = ''
        smokes, files = set(), set()
        for _, spec in IMPORT.findall(text):
            if not spec.startswith(('.', '/')):
                continue
            to = os.path.normpath(os.path.join(os.path.dirname(rel), spec)).replace(os.sep, '/')
            name = to.rsplit('/', 1)[-1]
            if SMOKE_FILE.fullmatch(name) and pure_part(to):
                continue
            if SMOKE_FILE.fullmatch(name):
                smokes.add(name)
            else:
                known = script_index().get(name, []) + [x for e in SCRIPT_EXT for x in script_index().get(name + e, [])]
                files.update(x for x in known if x in (to, *(to + e for e in SCRIPT_EXT)))
        if COMPUTED.search(text):                      # a computed import or a child process: the smoke names it holds
            pure = {p.rsplit('/', 1)[-1] for p in PURE_SMOKE_PARTS if pure_part(p)}
            smokes |= {m.group(2) for m in QUOTED_SMOKE.finditer(text)} - pure
        _direct[rel] = (smokes, files)
    return _direct[rel]

def smokes_reached(rel):
    """The smoke file names the imports of `rel` reach, through any number of files."""
    seen, todo, out = {rel}, [rel], set()
    while todo:
        smokes, files = direct_imports(todo.pop())
        out |= smokes
        todo += [f for f in files if f not in seen]
        seen |= files
    return out

def smoke_importers():
    """Every script in the repository (not itself named smoke*.mjs) whose imports reach a smoke."""
    return sorted(rel for name, rels in script_index().items() if not SMOKE_FILE.fullmatch(name) for rel in rels if smokes_reached(rel))

def named_importers(word):
    """{file: smokes} for the repository scripts a word may name (by file name) whose imports reach a smoke."""
    names = {t.rsplit('/', 1)[-1] for t in SCRIPT_TOKEN.findall(word)}
    if WILD.search(word):
        pats = [c.rsplit('/', 1)[-1] for c in braces(word)]
        names |= {n for n in script_index() for c in pats if re.search(r'[A-Za-z0-9]', c) and fnmatch.fnmatchcase(n, c)}
    out = {}
    for n in sorted(names):
        if SMOKE_FILE.fullmatch(n):
            continue                                   # a smoke by its own name: the rule above
        for rel in script_index().get(n, []):
            got = smokes_reached(rel)
            if got:
                out[rel] = got
    return out

def allowed_entry_ok():
    try:
        text = open(os.path.join(ROOT, ALLOWED_IMPORTER), encoding='utf-8').read()
    except OSError:
        return False
    return bool(ALLOWED_SHAPE.search(text)) and smokes_reached(ALLOWED_IMPORTER) == ALLOWED_SMOKES

def smoke_importer_bad(step, env_text=''):
    """Commands of the step that run a script importing a demo smoke, other than the one listed entry run plainly."""
    cmds = shell_commands(str(step.get('run', '')))
    bad, ok = [], []
    for c in cmds:
        raw = raw_words(c)
        hit = {}
        for w in raw if raw is not None else [c]:
            hit.update(named_importers(w))
        if not hit:
            continue
        ws = words(c)
        plain = ws is not None and any(w.rsplit('/', 1)[-1] == ALLOWED_IMPORTER.rsplit('/', 1)[-1] and SCRIPT_TOKEN.fullmatch(w) for w in ws)
        if (set(hit) == {ALLOWED_IMPORTER} and plain and allowed_entry_ok() and not OPAQUE.search(c)
                and not any(f in ws for f in SIGNING_FLAGS) and not SIGNING_FLAG.search(c)):
            ok.append(c)
        else:
            bad.append((', '.join(f'{k} -> {"/".join(sorted(v))}' for k, v in sorted(hit.items())), c))
    env_hit = named_importers(env_text)
    if env_hit:
        bad.append((', '.join(sorted(env_hit)), '[named in the workflow/job/step env or matrix]'))
    if ok and not bad and (any(SIGNING_FLAG.search(c) for c in cmds) or SIGNING_FLAG.search(env_text)):
        bad.append((ALLOWED_IMPORTER, '[--act/--loop/--claim set elsewhere in the step or its env] ' + ok[0]))
    return bad

def lint_only(step):
    if step.get('uses'):
        return False
    lines = [l.strip() for l in str(step.get('run', '')).splitlines()]
    lines = [l for l in lines if l and not l.startswith('#')]
    return bool(lines) and all(LINT_LINE.match(l) for l in lines)

def scalars(x):
    """Every scalar under a YAML value (a job's matrix: its values, include and exclude rows)."""
    if isinstance(x, dict):
        return [s for v in x.values() for s in scalars(v)]
    if isinstance(x, list):
        return [s for v in x for s in scalars(v)]
    return [] if x is None else [str(x)]

def run_defaults(d):
    r = ((d or {}).get('defaults') or {}).get('run') or {}
    return r if isinstance(r, dict) else {}

# Q-TG13-5 part 3 = A: commands the checker does not read are not used in a push/PR job at all — a step's
# `actions/github-script` script, a `docker://` action's args, a shell other than sh/bash, a local action (`./…`), and
# a job that calls another workflow (`jobs.<id>.uses`).
def unread_step(st, shell):
    uses = str(st.get('uses') or '')
    if re.match(r'[\w.-]+/github-script(@|/|$)', uses, re.I):       # owner/repo names are case-insensitive
        return 'actions/github-script runs a script the checker does not read'
    if uses.lower().startswith('docker://'):
        return 'a docker:// action runs args the checker does not read'
    if uses.startswith(('./', '.\\', '/')):
        return 'a local action runs steps the checker does not read'
    sh = st.get('shell', shell)
    if sh is not None:
        ws = raw_words(str(sh)) or ['']
        # verify-pr349: only sh/bash with options and the script path (`bash -e {0}`); `bash -c "python3 {0}"` is not sh.
        # (`-o name` / `-eo pipefail` take a shell option name.)
        # Short options without `c`, and bash's --noprofile / --norc / --posix / --login (no --rcfile: it runs a file).
        odd = [w for i, w in enumerate(ws[1:], 1) if w != '{0}' and w not in ('--noprofile', '--norc', '--posix', '--login')
               and not re.fullmatch(r'[-+][abd-zA-Z]+', w)
               and not (re.fullmatch(r'[-+][abd-zA-Z]*o', ws[i - 1]) and re.fullmatch(r'[a-z]+', w))]
        if os.path.basename(ws[0]) not in ('bash', 'sh') or odd:
            return f'shell `{sh}` is not read as sh'
    return None

def check(path):
    wf = yaml.safe_load(open(path))
    bad = []
    env_of = lambda d: ' '.join(f'{k}={v}' for k, v in ((d or {}).get('env') or {}).items()) if isinstance((d or {}).get('env'), dict) else str((d or {}).get('env') or '')
    for name, job in (wf.get('jobs') or {}).items():
        manual = (job.get('if') or '').strip() == APPROVED_IF
        if name == 'key-tests':
            if not manual:
                bad.append(f'{path}: job key-tests must have exactly `if: {APPROVED_IF}`')
            continue
        if job.get('uses'):
            bad.append(f'{path}: job {name}: calls another workflow (`uses: {job["uses"]}`), which the checker does not read')
        matrix = ' '.join(scalars((job.get('strategy') or {}).get('matrix')))
        dflt = run_defaults(job) or run_defaults(wf)
        shell = run_defaults(job).get('shell', run_defaults(wf).get('shell'))
        for st in job.get('steps') or []:
            label = st.get("name") or str(st.get("run", "") or st.get("uses", ""))[:40]
            text = '\n'.join(str(st.get(k, '')) for k in ('run', 'uses', 'name', 'working-directory'))
            text += '\n' + str(dflt.get('working-directory', '')) + '\n' + matrix
            text += '\n' + '\n'.join(command_words(str(st.get('run', '')))) + '\n' + loose(str(st.get('run', '')))
            for l in demo_smoke_bad(st, ' '.join((env_of(wf), env_of(job), env_of(st), matrix))):
                bad.append(f'{path}: job {name}, step "{st.get("name") or l[:40]}": demo smoke without --pre-join (or with --act/--loop/--claim, or words the checker cannot read) signs: `{l[:120]}`')
            for what, l in smoke_importer_bad(st, ' '.join((env_of(wf), env_of(job), env_of(st), matrix))):
                bad.append(f'{path}: job {name}, step "{st.get("name") or l[:40]}": imports a demo smoke ({what}): only {ALLOWED_IMPORTER} (smoke-hit.mjs --keyless), run plainly and without --act/--loop/--claim, may run outside key-tests: `{l[:120]}`')
            unread = unread_step(st, shell)
            if unread:
                bad.append(f'{path}: job {name}, step "{label}": {unread}')
            waived = lint_only(st)
            whys = [why for pat, why in FORBIDDEN if not (waived and pat == r'svm-tests') and re.search(pat, text)]
            for why in dict.fromkeys(whys + word_rules(str(st.get('run', ''))) + word_rules(loose(str(st.get('run', ''))))):
                bad.append(f'{path}: job {name}, step "{label}": {why}')
    return bad

if __name__ == '__main__':
    args = sys.argv[1:]
    if '--root' in args:                               # the tree to read scripts from (the guard's own tests)
        i = args.index('--root')
        ROOT = os.path.abspath(args[i + 1])
        del args[i:i + 2]
    if '--list-smoke-importers' in args:               # every script whose imports reach a demo smoke, one per line
        print('\n'.join(smoke_importers()))
        sys.exit(0)
    paths = args or ['.github/workflows/ci.yml']
    bad = [b for p in paths for b in check(p)]
    for b in bad:
        print(b, file=sys.stderr)
    print(f'{len(bad)} key-using step(s) outside the manual key-tests job' if bad else 'ok: push/PR jobs are key-free by this check')
    sys.exit(1 if bad else 0)
