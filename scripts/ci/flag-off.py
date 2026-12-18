#!/usr/bin/env python3
"""Flag-off guard (test-gaps-13): the features merged OFF stay out of everything that ships.

Guarded: ⑪(b) `declarative-effects` (#317), the ⑥ chain link JS (#329) and its test-only Rust mirror, frontier-abi
`creation-experimental` (item6-slice2), the herald's test-only `creation-records` (item6-slice3) and the verifier's
test-only `creation-rules` (item6-slice4), the two features allowed to turn `creation-experimental` on, and ⑪(b)'s
page preview, frontier-wasm `ext-preview` (item11b-slice4: it turns `declarative-effects` on, and only
scripts/build-wasm-preview.sh builds it, into a scratch module), and ⑪(b)'s verifier check VE, verify `ext-effects`
(item11b-slice3, TEST-ONLY: the other crate that turns `declarative-effects` on), and ⑪(b)'s LOCALNET-ONLY program
lane, permutation-frontier `ext-lane-experimental` / `localnet-ext-sbf` (item11b-slice5: 0xE8–0xED; its .so is built
only by scripts/build-frontier-localnet-ext-sbf.sh, never shipped).

  python3 scripts/ci/flag-off.py check              static rules (who may name or enable a flag; CI wiring)
  python3 scripts/ci/flag-off.py poison [rust|js]   replace every flag-off source by one that cannot be built or loaded
  python3 scripts/ci/flag-off.py poison-bites ...   run the command; succeed only if it FAILS on the poison message
  python3 scripts/ci/flag-off.py same-tree A B      two directories hold the same files with the same bytes

Why poison and not only hashes. A flag-off module that nothing links adds no byte to a program, a WASM kernel or a
bundle even with its flag ON, so a hash alone cannot say the flag is off; and the program's .so cannot be built in a
push/PR job at all (KEY-FREE-CI: cargo-build-sbf only in key-tests). So the push/PR jobs that build what ships run
`poison` right after checkout, then do exactly what they did before:
  - a build that reads a flag-off source (feature turned on in any manifest, by unification or by a cfg that was
    dropped; a JS import; a copy into the bundle) stops on the poison, or carries its marker;
  - a build that passes did not read it, so its output is what the same tree gives without the feature. The WASM jobs
    compare theirs with the committed modules' hashes, the rules job with the ruleset hash goldens, the demo job with
    the bundle it built before the poison (same-tree): all byte for byte.
`poison` edits the checkout: it runs only when CI=true, or with --force on files git shows as unmodified
(undo: `git checkout -- <file>` for each file it names).
"""
import hashlib, os, posixpath, re, subprocess, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
MARK = 'WYLLS-FLAG-OFF-POISON'

RUST_FEATURE = 'declarative-effects'                                  # ⑪(b), #317: permutation-rules, off by default
RUST_SOURCES = ['permutation-rules/src/frontier/effects.rs']
# ⑥ chain link slice 2: the Rust mirror of the JS layouts, frontier-abi `creation`, test-only (host tests only)
CREATION_FEATURE = 'creation-experimental'
CREATION_TOML = 'frontier-abi/Cargo.toml'
CREATION_SOURCES = ['frontier-abi/src/creation.rs', 'frontier-node/crates/herald/src/creation.rs',
                    'frontier-node/crates/verify/src/creation_rules.rs']
CREATION_GATE_FILE = 'frontier-abi/src/lib.rs'
# the files that may say the feature's name or the ⑥ chain link's (the mirror, its gate, its parity test and vectors)
CREATION_NAMERS = {
    'frontier-abi/src/creation.rs', 'frontier-abi/src/lib.rs', 'frontier-abi/tests/creation_parity.rs',
    'frontier-abi/vectors/creation-rust.txt', 'scripts/ci/flag-off.py', 'scripts/tests/test_flag_off.py',
    'frontier-abi/tests/creation_log_parity.rs', 'frontier-abi/vectors/creation-log-rust.txt',
}
# ⑪(b) slice 4: the page preview (ext_describe, ext_dry_run), frontier-wasm `ext-preview` = exactly
# permutation-rules/declarative-effects. Off in the three committed modules; scripts/build-wasm-preview.sh builds it into
# a scratch module for the frontier-previews job only.
PREVIEW_FEATURE = 'ext-preview'
PREVIEW_TOML = 'frontier-wasm/Cargo.toml'
PREVIEW_ITEMS = ['permutation-rules/' + RUST_FEATURE]
PREVIEW_SOURCES = ['frontier-wasm/src/preview.rs']
PREVIEW_GATE_FILE = 'frontier-wasm/src/lib.rs'
PREVIEW_NAMERS = {
    'frontier-wasm/src/lib.rs', 'frontier-wasm/src/preview.rs', 'frontier-wasm/tests/ext_preview.rs',
    'frontier-wasm/tests/ext-preview-wasm.mjs', 'scripts/build-wasm-preview.sh',
    'scripts/ci/flag-off.py', 'scripts/tests/test_flag_off.py',
}
PREVIEW_NAMES = ('ext-preview', 'ext_preview', 'ext_describe', 'ext_dry_run', 'frontier-preview.wasm', 'build-wasm-preview')
# ⑥ chain link slice 3: the herald's index + manifest store, `creation-records` (TEST-ONLY). It is the ONE feature that
# may turn creation-experimental on, with exactly this list; nothing may turn it on in turn, and only these files (plus
# ⑥'s workstream, docs and the FEATURE_JOBS of ci.yml) may name it, so no script that builds a herald (play-local,
# devnet, stack) can ship it.
HERALD_FEATURE = 'creation-records'
HERALD_TOML = 'frontier-node/crates/herald/Cargo.toml'
HERALD_BRIDGE = ['frontier-abi/creation-experimental']
HERALD_GATE_FILE = 'frontier-node/crates/herald/src/lib.rs'
HERALD_NAMERS = {
    'frontier-node/crates/herald/src/creation.rs', 'frontier-node/crates/herald/src/lib.rs',
    'frontier-node/crates/herald/src/server.rs', 'frontier-node/crates/herald/src/conquest.rs',
    'frontier-node/crates/herald/tests/creation.rs', 'scripts/ci/flag-off.py', 'scripts/tests/test_flag_off.py',
}
# the job that runs the herald's feature tests (key-free, loopback only) and proves the poison stops a flag-on herald
HERALD_JOB = 'frontier-node-creation'
# ⑥ chain link slice 4: the verifier's native rules C1–C3 from the record log, `creation-rules` (TEST-ONLY): the second
# bridge to creation-experimental, with exactly this list; nothing may turn it on, only these files (plus ⑥'s
# workstream, docs and the FEATURE_JOBS) may name it, and the same job (HERALD_JOB) runs its tests and poison-bites.
VERIFY_FEATURE = 'creation-rules'
VERIFY_TOML = 'frontier-node/crates/verify/Cargo.toml'
VERIFY_BRIDGE = ['frontier-abi/creation-experimental']
VERIFY_GATE_FILE = 'frontier-node/crates/verify/src/lib.rs'
VERIFY_TEST = 'frontier-node/crates/verify/tests/creation_rules.rs'
VERIFY_NAMERS = {
    'frontier-node/crates/verify/src/creation_rules.rs', VERIFY_GATE_FILE, VERIFY_TEST,
    'scripts/ci/flag-off.py', 'scripts/tests/test_flag_off.py',
}
# ⑪(b) slice 3: the verifier's native check VE of declarative-extension histories, `ext-effects` (TEST-ONLY) = exactly
# permutation-rules/declarative-effects. Only the verifier may define it, nothing may turn it on, only these files (plus
# workstreams/11-extensions, docs and the FEATURE_JOBS) may name it, and HERALD_JOB runs its tests and poison-bites.
VE_FEATURE = 'ext-effects'
VE_ITEMS = ['permutation-rules/' + RUST_FEATURE]
VE_SOURCES = ['frontier-node/crates/verify/src/ext_effects.rs']
VE_TEST = 'frontier-node/crates/verify/tests/ext_effects.rs'
VE_NAMERS = {VE_SOURCES[0], VERIFY_GATE_FILE, VE_TEST, 'scripts/ci/flag-off.py', 'scripts/tests/test_flag_off.py'}
# ⑪(b) slice 5: the LOCALNET-ONLY extension lane (0xE8–0xED). permutation-frontier `ext-lane-experimental` = exactly
# LANE_ITEMS is the one program feature that turns declarative-effects on; only `localnet-ext-sbf` (= exactly
# LANE_SBF_ITEMS) turns it on and nothing turns that on; frontier-abi `ext-lane` is the empty definition, turned on only
# by those and by the LiteSVM harness's TEST-ONLY `ext-lane` (= exactly LANE_SVM_ITEMS; its one test needs it). Its .so
# is built only by LANE_SCRIPT (key-tests, through svm-tests/run.sh): not a shipped feature set, so the poisoned
# frontier-program job does not type-check it. Its sources are poisoned with the kernel's.
LANE_FEATURE = 'ext-lane-experimental'
LANE_TOML = 'permutation-frontier/Cargo.toml'
LANE_ITEMS = ['program', 'frontier-abi/ext-lane', 'permutation-rules/' + RUST_FEATURE]
LANE_SBF = 'localnet-ext-sbf'
LANE_SBF_ITEMS = ['localnet-land-sbf', LANE_FEATURE]
LANE_ABI = 'ext-lane'
LANE_ABI_TOML = 'frontier-abi/Cargo.toml'
LANE_SVM_TOML = 'permutation-frontier/svm-tests/Cargo.toml'
LANE_SVM_ITEMS = ['frontier-abi/ext-lane', 'permutation-rules/' + RUST_FEATURE]
LANE_SCRIPT = 'scripts/build-frontier-localnet-ext-sbf.sh'
LANE_SOURCES = ['permutation-frontier/src/proc/ext.rs', 'frontier-abi/src/ext_lane.rs']
LANE_TEST = 'permutation-frontier/svm-tests/tests/ext_lane.rs'
LANE_NAMERS = {
    'permutation-frontier/src/lib.rs', 'permutation-frontier/src/proc/mod.rs', 'permutation-frontier/src/markers.rs',
    'frontier-abi/src/lib.rs', LANE_SCRIPT, LANE_TEST, 'permutation-frontier/svm-tests/run.sh',
    'scripts/ci/flag-off.py', 'scripts/tests/test_flag_off.py', *LANE_SOURCES,
}
JS_DIR = 'workstreams/06-creation/src/chainlink'                      # ⑥ chain link, #329: off unless exactly "1"
JS_SWITCHES = ('WYLLS_CREATION_CHAINLINK', 'wylls.creation.chainlink', 'chainlink=')
# what only ⑥'s chain link says (permutation-server's own `chainlink` module, the legacy game's, is something else)
JS_NAMES = JS_SWITCHES + ('src/chainlink/', 'PSF6CENT', 'PSF6CVER', 'chainLinkEnabled', 'LinkedRegistry')

PATH_GATE = re.compile(r"needs\.changes\.outputs\.(code|sim|demo) == 'true'")
# The push/PR jobs that build what ships, and which kinds they poison. `check` holds ci.yml to this table: the poison
# step comes before the job's first build, has no `if:`, and may not fail softly.
POISONED_JOBS = {
    'program': ['rust'],                    # rules tests (ruleset hash goldens), v9 program, server
    'frontier-program': ['rust'],           # ABI, the Frontier program with every shipped feature set
    'frontier-node': ['rust'],              # keeper, herald, verifier, operator, play-local builds
    'frontier-wasm': ['rust'],              # the three kernels = the Linux hash recorded for the committed modules
    'frontier-wasm-reference': ['rust'],    # the three kernels = the committed modules, byte for byte
    'prize-program': ['rust'],
    'exec-native': ['rust'],
    'walletless-demo': ['rust', 'js'],      # after the first bundle; the second must equal it
}
# The only jobs that may build the feature, as host tests.
FEATURE_JOBS = {'frontier-previews', 'workstream-crates', 'frontier-node-creation'}
# The Frontier program's shipped feature sets that frontier-program checks on the poisoned tree (the sets
# scripts/build-frontier*.sh pass to cargo-build-sbf; `check` compares the two lists).
SHIPPED_FEATURES_STEP = 'Flag-off: every program feature set the build scripts ship compiles without the flag-off sources'


def git_files():
    out = subprocess.run(['git', 'ls-files', '-z'], cwd=ROOT, capture_output=True, check=True).stdout
    return [f for f in out.decode().split('\0') if f]


def js_sources():
    return sorted(f for f in git_files() if f.startswith(JS_DIR + '/') and f.endswith('.mjs'))


def text(rel, root=None):
    try:
        with open(os.path.join(root or ROOT, rel), encoding='utf-8') as f:
            return f.read()
    except (UnicodeDecodeError, FileNotFoundError, IsADirectoryError):
        return ''


# ------------------------------------------------------------------ static rules

def toml_rules(rel, data, ext_pkgs=frozenset()):
    """Findings for one parsed Cargo.toml."""
    bad, own = [], rel == 'permutation-rules/Cargo.toml'
    for name, items in (data.get('features') or {}).items():
        # ⑪(b) slice 5: the localnet extension lane's three definitions, each exact
        lane = {(LANE_TOML, LANE_FEATURE): LANE_ITEMS, (LANE_TOML, LANE_SBF): LANE_SBF_ITEMS,
                (LANE_SVM_TOML, LANE_ABI): LANE_SVM_ITEMS, (LANE_ABI_TOML, LANE_ABI): []}
        if (rel, name) in lane:
            if items != lane[(rel, name)]:
                bad.append(f'{rel}: [features] {name} must be exactly {lane[(rel, name)]}')
            continue
        if name in (LANE_FEATURE, LANE_SBF):
            bad.append(f'{rel}: [features] {name} may only be defined in {LANE_TOML}')
        for it in items:
            if it.split('/')[-1] in (LANE_FEATURE, LANE_SBF) or it.split('?/')[-1] in (LANE_FEATURE, LANE_SBF):
                bad.append(f'{rel}: feature `{name}` turns {it} on (only {LANE_SBF} may, in {LANE_TOML})')
            if it.endswith('/' + LANE_ABI) or it.endswith('?/' + LANE_ABI):
                bad.append(f'{rel}: feature `{name}` turns {it} on')
        if name == VE_FEATURE:
            if rel != VERIFY_TOML or items != VE_ITEMS:
                bad.append(f'{rel}: [features] {VE_FEATURE} may only be the verifier\'s `{VE_FEATURE} = {VE_ITEMS}`')
            continue
        for it in items:
            if it.split('/')[-1] == VE_FEATURE or it.split('?/')[-1] == VE_FEATURE:
                bad.append(f'{rel}: feature `{name}` turns {VE_FEATURE} on')
        if name == PREVIEW_FEATURE:
            if rel != PREVIEW_TOML or items != PREVIEW_ITEMS:
                bad.append(f'{rel}: [features] {PREVIEW_FEATURE} may only be frontier-wasm\'s `{PREVIEW_FEATURE} = {PREVIEW_ITEMS}`')
            continue
        for it in items:
            if it.split('/')[-1] == PREVIEW_FEATURE:
                bad.append(f'{rel}: feature `{name}` turns {PREVIEW_FEATURE} on')
        if name == CREATION_FEATURE:
            if rel != CREATION_TOML or items:
                bad.append(f'{rel}: [features] {CREATION_FEATURE} may only be the empty definition in frontier-abi')
            continue
        if name == HERALD_FEATURE and rel == HERALD_TOML:
            if items != HERALD_BRIDGE:
                bad.append(f'{rel}: [features] {HERALD_FEATURE} must be exactly {HERALD_BRIDGE}')
            continue
        if name == VERIFY_FEATURE and rel == VERIFY_TOML:
            if items != VERIFY_BRIDGE:
                bad.append(f'{rel}: [features] {VERIFY_FEATURE} must be exactly {VERIFY_BRIDGE}')
            continue
        for it in items:
            if it.split('/')[-1] == VERIFY_FEATURE or it.split('?/')[-1] == VERIFY_FEATURE:
                bad.append(f'{rel}: feature `{name}` turns {VERIFY_FEATURE} on')
            if it.split('/')[-1] == CREATION_FEATURE:
                bad.append(f'{rel}: feature `{name}` turns {CREATION_FEATURE} on')
            if it.split('/')[-1] == HERALD_FEATURE or it.split('?/')[-1] == HERALD_FEATURE:
                bad.append(f'{rel}: feature `{name}` turns {HERALD_FEATURE} on')
        if name == RUST_FEATURE:
            if not own or items:
                bad.append(f'{rel}: [features] {RUST_FEATURE} may only be the empty definition in permutation-rules')
            continue
        for it in items:
            if it.split('/')[-1] == RUST_FEATURE:
                bad.append(f'{rel}: feature `{name}` turns {RUST_FEATURE} on')

    def deps(table, where, dev):
        for dep, spec in (table or {}).items():
            for lf in (LANE_ABI, LANE_FEATURE, LANE_SBF):
                if isinstance(spec, dict) and lf in (spec.get('features') or []):
                    bad.append(f'{rel}: [{where}] {dep} turns {lf} on (only the features {LANE_TOML} / {LANE_SVM_TOML} define may)')
            if isinstance(spec, dict) and PREVIEW_FEATURE in (spec.get('features') or []):
                bad.append(f'{rel}: [{where}] {dep} turns {PREVIEW_FEATURE} on')
            if isinstance(spec, dict) and VE_FEATURE in (spec.get('features') or []):
                bad.append(f'{rel}: [{where}] {dep} turns {VE_FEATURE} on')
            if isinstance(spec, dict) and CREATION_FEATURE in (spec.get('features') or []):
                bad.append(f'{rel}: [{where}] {dep} turns {CREATION_FEATURE} on')
            if isinstance(spec, dict) and HERALD_FEATURE in (spec.get('features') or []):
                bad.append(f'{rel}: [{where}] {dep} turns {HERALD_FEATURE} on')
            if isinstance(spec, dict) and VERIFY_FEATURE in (spec.get('features') or []):
                bad.append(f'{rel}: [{where}] {dep} turns {VERIFY_FEATURE} on')
            if isinstance(spec, dict) and RUST_FEATURE in (spec.get('features') or []):
                # ⑪(b) slice 2: ext-kernel's interpreter IS the kernel's (exec::run_entry wraps effects::run), so the
                # host prototype turns the feature on for its library too; nothing else may.
                if not (rel == EXT_KERNEL_TOML and where in ('dependencies', 'dev-dependencies')):
                    bad.append(f'{rel}: [{where}] {dep} turns {RUST_FEATURE} on')
            # ... and so whatever depends on ext-kernel gets the feature: only its own workstream's crates may.
            path = spec.get('path', '') if isinstance(spec, dict) else ''
            pkg = spec.get('package', dep) if isinstance(spec, dict) else dep
            if (pkg == EXT_KERNEL_PKG or path.rstrip('/').endswith('ext-kernel')) and not rel.startswith(EXT_KERNEL_USERS):
                bad.append(f'{rel}: [{where}] {dep} is {EXT_KERNEL_PKG}, which turns {RUST_FEATURE} on')
            # test-gaps-17 (verify-pr358 F1): ... and so does any crate of that workstream that depends on ext-kernel
            # (creation-bridge): no crate outside it may depend on ANY crate in it, by path or by package name.
            elif not rel.startswith(EXT_KERNEL_USERS):
                into = path and posixpath.normpath(posixpath.join(posixpath.dirname(rel), path)) + '/'
                if (into and into.startswith(EXT_KERNEL_USERS)) or pkg in ext_pkgs:
                    bad.append(f'{rel}: [{where}] {dep} is a {EXT_KERNEL_USERS} crate, which gets {RUST_FEATURE} through {EXT_KERNEL_PKG}')
    def tables(d, prefix):
        deps(d.get('dependencies'), prefix + 'dependencies', False)
        deps(d.get('build-dependencies'), prefix + 'build-dependencies', False)
        deps(d.get('dev-dependencies'), prefix + 'dev-dependencies', True)
    tables(data, '')
    tables(data.get('workspace') or {}, 'workspace.')
    for cfg, d in (data.get('target') or {}).items():
        tables(d, f'target.{cfg}.')
    for section in ('package', 'workspace'):
        meta = ((data.get(section) or {}).get('metadata') or {})
        if RUST_FEATURE in repr(meta):
            bad.append(f'{rel}: [{section}.metadata] names {RUST_FEATURE}')
        if PREVIEW_FEATURE in repr(meta):
            bad.append(f'{rel}: [{section}.metadata] names {PREVIEW_FEATURE}')
        if VE_FEATURE in repr(meta):
            bad.append(f'{rel}: [{section}.metadata] names {VE_FEATURE}')
        if CREATION_FEATURE in repr(meta):
            bad.append(f'{rel}: [{section}.metadata] names {CREATION_FEATURE}')
        if HERALD_FEATURE in repr(meta):
            bad.append(f'{rel}: [{section}.metadata] names {HERALD_FEATURE}')
        if VERIFY_FEATURE in repr(meta):
            bad.append(f'{rel}: [{section}.metadata] names {VERIFY_FEATURE}')
    return bad


# ⑪(b) slice 2: the one crate besides permutation-rules that turns the feature on in [dependencies], and where the
# crates that may depend on it live (host prototypes, built only by the workstream-crates job).
EXT_KERNEL_TOML = 'workstreams/11-extensions/ext-kernel/Cargo.toml'
EXT_KERNEL_PKG = 'wylls-ext-kernel'
EXT_KERNEL_USERS = 'workstreams/11-extensions/'

# Files that may say the Rust feature's name, besides Cargo.toml (parsed above), ci.yml (per job, below) and docs.
RUST_NAMERS = {
    'permutation-rules/src/frontier/effects.rs', 'permutation-rules/src/frontier/mod.rs',
    'permutation-rules/tests/frontier_shared.rs',
    'scripts/ci/flag-off.py', 'scripts/tests/test_flag_off.py',
}
RUST_NAMER_DIR = 'workstreams/11-extensions/ext-kernel/tests/'         # the host tests of the feature itself (verify-pr331)
JS_NAMERS = {'scripts/ci/flag-off.py', 'scripts/tests/test_flag_off.py', 'scripts/ci/node-key-reviewed.txt'}
JS_IMPORTERS = {'workstreams/06-creation/proto/app.mjs', 'workstreams/06-creation/proto/e2e-chainlink.mjs'}
SKIP_TEXT = re.compile(r'\.(md|png|jpe?g|webp|gif|wasm|gz|so|bin|ico|woff2?|mp3|ogg|wav|pdf|lock)$', re.I)


def static_findings(root=None, files=None, workflows=None):
    import tomllib
    root = root or ROOT
    files = files if files is not None else git_files()
    bad = []
    # the package names of the crates under workstreams/11-extensions/ (a dependency by name alone reaches them too)
    ext_pkgs = set()
    for rel in files:
        if rel.startswith(EXT_KERNEL_USERS) and rel.endswith('Cargo.toml'):
            try:
                name = ((tomllib.loads(text(rel, root)).get('package') or {}).get('name'))
            except tomllib.TOMLDecodeError:
                name = None
            if name:
                ext_pkgs.add(name)
    for rel in files:
        if rel.endswith('Cargo.toml') or rel.endswith('.cargo/config.toml') or rel.endswith('.cargo/config'):
            src = text(rel, root)
            if rel.endswith('Cargo.toml'):
                try:
                    bad += toml_rules(rel, tomllib.loads(src), frozenset(ext_pkgs))
                except tomllib.TOMLDecodeError as e:
                    bad.append(f'{rel}: unreadable ({e})')
            elif RUST_FEATURE in src or CREATION_FEATURE in src or HERALD_FEATURE in src or VERIFY_FEATURE in src \
                    or PREVIEW_FEATURE in src or VE_FEATURE in src:
                bad.append(f'{rel}: names a flag-off feature')
            continue
        if SKIP_TEXT.search(rel) or rel.startswith('docs/') or rel.startswith('.github/workflows/'):
            continue
        src = text(rel, root)
        if (RUST_FEATURE in src or RUST_FEATURE.replace('-', '_') in src) and rel not in RUST_NAMERS and not rel.startswith(RUST_NAMER_DIR):
            bad.append(f'{rel}: names the flag-off feature {RUST_FEATURE}')
        if (CREATION_FEATURE in src or CREATION_FEATURE.replace('-', '_') in src) and rel not in CREATION_NAMERS \
                and not rel.startswith('workstreams/06-creation/'):
            bad.append(f'{rel}: names the flag-off feature {CREATION_FEATURE}')
        if rel not in PREVIEW_NAMERS and any(n in src for n in PREVIEW_NAMES):
            bad.append(f'{rel}: names the ⑪(b) page preview ({PREVIEW_FEATURE}); only {sorted(PREVIEW_NAMERS)} may')
        if HERALD_FEATURE in src and rel not in HERALD_NAMERS and not rel.startswith('workstreams/06-creation/'):
            bad.append(f'{rel}: names the test-only herald feature {HERALD_FEATURE}')
        if VERIFY_FEATURE in src and rel not in VERIFY_NAMERS and not rel.startswith('workstreams/06-creation/'):
            bad.append(f'{rel}: names the test-only verifier feature {VERIFY_FEATURE}')
        if VE_FEATURE in src and rel not in VE_NAMERS and not rel.startswith(EXT_KERNEL_USERS):
            bad.append(f'{rel}: names the test-only verifier feature {VE_FEATURE}')
        if (LANE_FEATURE in src or LANE_SBF in src) and rel not in LANE_NAMERS and not rel.startswith(EXT_KERNEL_USERS):
            bad.append(f'{rel}: names the localnet extension lane ({LANE_FEATURE} / {LANE_SBF}); only {sorted(LANE_NAMERS)} may')
        if re.search(r'(^|\s)--all-features(\s|$)', src, re.M) and re.search(r'\.(sh|mjs|js|py|json|ya?ml)$', rel) and rel not in RUST_NAMERS:
            bad.append(f'{rel}: --all-features turns every flag-off feature on')
        in06 = rel.startswith('workstreams/06-creation/')
        if not in06 and rel not in JS_NAMERS and rel not in CREATION_NAMERS and any(n in src for n in JS_NAMES):
            bad.append(f'{rel}: names the ⑥ chain link outside workstreams/06-creation')
        if in06 and not rel.startswith(JS_DIR + '/') and not rel.startswith('workstreams/06-creation/test/chainlink-') \
                and rel not in JS_IMPORTERS and re.search(r'''(from|import)\s*\(?\s*["'][^"']*chainlink/''', src):
            bad.append(f'{rel}: imports src/chainlink (only {sorted(JS_IMPORTERS)} and test/chainlink-* may)')
        if in06 and rel.endswith('package.json') and any(s in src for s in JS_SWITCHES):
            bad.append(f'{rel}: turns the ⑥ chain link on')
    # the one cfg line, directly on the one module line
    mod = text('permutation-rules/src/frontier/mod.rs', root)
    gate = f'#[cfg(feature = "{RUST_FEATURE}")]\npub mod effects;\n'
    if mod.count(gate) != 1 or mod.count(RUST_FEATURE) != 1 or len(re.findall(r'\bmod effects\b', mod)) != 1:
        bad.append('permutation-rules/src/frontier/mod.rs: `pub mod effects;` must stand once, directly under its cfg, and nothing else may read the feature')
    wlib = text(PREVIEW_GATE_FILE, root)
    pgate = f'#[cfg(feature = "{PREVIEW_FEATURE}")]\npub mod preview;\n'
    if wlib.count(pgate) != 1 or wlib.count(PREVIEW_FEATURE) != 1 or len(re.findall(r'\bmod preview\b', wlib)) != 1 \
            or not wlib.endswith(pgate) or 'preview' in wlib[wlib.find('exports!('):wlib.find(');', wlib.find('exports!('))]:
        bad.append(f'{PREVIEW_GATE_FILE}: `pub mod preview;` must stand once, last, directly under its cfg (no line of the shipped kernels moves), and no shipped export may be a preview one')
    lib = text(CREATION_GATE_FILE, root)
    cgate = f'#[cfg(feature = "{CREATION_FEATURE}")]\npub mod creation;\n'
    if lib.count(cgate) != 1 or lib.count(CREATION_FEATURE) != 1 or len(re.findall(r'\bmod creation\b', lib)) != 1:
        bad.append(f'{CREATION_GATE_FILE}: `pub mod creation;` must stand once, directly under its cfg, and nothing else may read the feature')
    for ptest in ('frontier-abi/tests/creation_parity.rs', 'frontier-abi/tests/creation_log_parity.rs'):
        parity = text(ptest, root)
        if parity and not parity.lstrip().split('\n#![cfg', 1)[-1].startswith(f'(feature = "{CREATION_FEATURE}")]'):
            bad.append(f'{ptest}: the whole test crate must stand under #![cfg(feature = "{CREATION_FEATURE}")]')
    hlib = text(HERALD_GATE_FILE, root)
    hgate = f'#[cfg(feature = "{HERALD_FEATURE}")]\npub mod creation;\n'
    if hlib and (hlib.count(hgate) != 1 or hlib.count(HERALD_FEATURE) != 1 or len(re.findall(r'\bmod creation\b', hlib)) != 1):
        bad.append(f'{HERALD_GATE_FILE}: `pub mod creation;` must stand once, directly under its cfg, and nothing else may read the feature')
    hsrv = text('frontier-node/crates/herald/src/server.rs', root)
    if hsrv and (hsrv.count('crate::creation::') != 1
                 or f'#[cfg(feature = "{HERALD_FEATURE}")]\n    let r = r.merge(crate::creation::mount());' not in hsrv):
        bad.append('frontier-node/crates/herald/src/server.rs: the creation routes must be merged once, directly under their cfg')
    vlib = text(VERIFY_GATE_FILE, root)
    vgate = f'#[cfg(feature = "{VERIFY_FEATURE}")]\npub mod creation_rules;\n'
    if vlib and (vlib.count(vgate) != 1 or vlib.count(VERIFY_FEATURE) != 1 or len(re.findall(r'\bmod creation_rules\b', vlib)) != 1):
        bad.append(f'{VERIFY_GATE_FILE}: `pub mod creation_rules;` must stand once, directly under its cfg, and nothing else may read the feature')
    egate = f'#[cfg(feature = "{VE_FEATURE}")]\npub mod ext_effects;\n'
    if vlib and (vlib.count(egate) != 1 or vlib.count(VE_FEATURE) != 1 or len(re.findall(r'\bmod ext_effects\b', vlib)) != 1
                 or not vlib.endswith(egate)):
        bad.append(f'{VERIFY_GATE_FILE}: `pub mod ext_effects;` must stand once, last, directly under its cfg, and nothing else may read the feature')
    etest = text(VE_TEST, root)
    if etest and not etest.lstrip().split('\n#![cfg', 1)[-1].startswith(f'(feature = "{VE_FEATURE}")]'):
        bad.append(f'{VE_TEST}: the whole test crate must stand under #![cfg(feature = "{VE_FEATURE}")]')
    vtest = text(VERIFY_TEST, root)
    if vtest and not vtest.lstrip().split('\n#![cfg', 1)[-1].startswith(f'(feature = "{VERIFY_FEATURE}")]'):
        bad.append(f'{VERIFY_TEST}: the whole test crate must stand under #![cfg(feature = "{VERIFY_FEATURE}")]')
    # ⑪(b) slice 5: the lane's two module lines, each once, directly under its cfg (the ABI's last)
    pmod = text('permutation-frontier/src/proc/mod.rs', root)
    lgate = f'#[cfg(feature = "{LANE_FEATURE}")]\npub mod ext;\n'
    if pmod and (pmod.count(lgate) != 1 or pmod.count(f'"{LANE_FEATURE}"') != 1 or len(re.findall(r'\bmod ext\b', pmod)) != 1):
        bad.append(f'permutation-frontier/src/proc/mod.rs: `pub mod ext;` must stand once, directly under its cfg')
    agate = f'#[cfg(feature = "{LANE_ABI}")]\npub mod ext_lane;\n'
    if lib and (lib.count(agate) != 1 or lib.count(f'"{LANE_ABI}"') != 1 or not lib.endswith(agate)):
        bad.append(f'{CREATION_GATE_FILE}: `pub mod ext_lane;` must stand once, last, directly under its cfg')
    ltest = text(LANE_TEST, root)
    if ltest and not ltest.lstrip().split('\n#![cfg', 1)[-1].startswith(f'(feature = "{LANE_ABI}")]'):
        bad.append(f'{LANE_TEST}: the whole test crate must stand under #![cfg(feature = "{LANE_ABI}")]')
    flag = text(JS_DIR + '/flag.mjs', root)
    if flag.count('=== "1"') != 3 or len(re.findall(r'return true;', flag)) != 3 or not flag.rstrip().endswith('return false;\n}'):
        bad.append(f'{JS_DIR}/flag.mjs: three exact `=== "1"` switches and `return false` at the end')
    bad += workflow_findings(root, files if workflows is None else workflows)
    return bad


BUILDS = re.compile(r'\b(cargo|build-wasm\.sh|build-frontier|build-prize|build-program|npm|npx|node build\.mjs|\w[\w-]*\.sh)\b')
POISON_LINE = re.compile(r'^python3 scripts/ci/flag-off\.py poison ([a-z ]+)$')


def shipped_feature_sets(root, files):
    """Feature lists scripts/build-frontier.sh accepts (what it hands to cargo-build-sbf)."""
    src = text('scripts/build-frontier.sh', root)
    sets = set()
    case = src[src.index('case "$feature" in'):]
    case = case[:case.index('esac')]
    for m in re.finditer(r'^\s*(""\|)?([a-z0-9|-]+)\)', case, re.M):
        sets |= set(m.group(2).split('|'))
    for f in sorted(f for f in files if re.fullmatch(r'scripts/build-frontier-[\w-]+\.sh', f) and f != LANE_SCRIPT):   # (each lane's own script; ⑪(b)'s ext lane is flag-on, never shipped)
        sets |= set(re.findall(r'--features[ =]"?([a-z0-9,-]+)', text(f, root)))
    if 'rights-test-beacon' in sets:                                  # a script name for two cargo features
        sets.remove('rights-test-beacon')
        sets |= set(re.findall(r'rights-test-beacon\) args\+=\(--features "([a-z,-]+)"\)', src)) or {'rights-test-beacon'}
    return sets


def workflow_findings(root, files):
    import yaml
    bad = []
    for rel in sorted(f for f in files if f.startswith('.github/workflows/')):
        src = text(rel, root)
        wf = yaml.safe_load(src) or {}
        for name, job in (wf.get('jobs') or {}).items():
            whole = yaml.safe_dump(job, allow_unicode=True)
            for feat in (RUST_FEATURE, CREATION_FEATURE, HERALD_FEATURE, VERIFY_FEATURE, VE_FEATURE, *PREVIEW_NAMES):
                if feat in whole and not (rel.endswith('/ci.yml') and name in FEATURE_JOBS):
                    bad.append(f'{rel}: job {name} names {feat} (only {sorted(FEATURE_JOBS)} build it, as host tests)')
            if '--all-features' in whole:
                bad.append(f'{rel}: job {name}: --all-features')
            if any(s in whole for s in JS_SWITCHES):
                bad.append(f'{rel}: job {name} turns the ⑥ chain link on')
        if any(s in yaml.safe_dump(wf.get('env') or {}) for s in JS_SWITCHES):
            bad.append(f'{rel}: env turns the ⑥ chain link on')
        # test-gaps-18: the workflow's own keys (env, defaults, …) reach every job — `RUSTFLAGS: --cfg feature="…"` turns
        # a flag-off cfg on in every crate of every job, shipped ones included — so none may name a flag-off feature
        # (only a FEATURE_JOBS job may, in its own steps)
        top = yaml.safe_dump({k: v for k, v in wf.items() if k != 'jobs'}, allow_unicode=True)
        for feat in (RUST_FEATURE, CREATION_FEATURE, HERALD_FEATURE, VERIFY_FEATURE, *PREVIEW_NAMES):
            if feat in top:
                bad.append(f'{rel}: the workflow\'s own keys (env, defaults, …) name {feat}: they reach every job')
        if '--all-features' in top:
            bad.append(f'{rel}: the workflow\'s own keys: --all-features')
        if not rel.endswith('/ci.yml'):
            continue
        jobs = wf.get('jobs') or {}
        for name, kinds in POISONED_JOBS.items():
            steps = (jobs.get(name) or {}).get('steps') or []
            at = [i for i, s in enumerate(steps) if 'flag-off.py poison ' in str(s.get('run', ''))]
            if not at:
                bad.append(f'{rel}: job {name} does not poison the flag-off sources')
                continue
            s = steps[at[0]]
            first = str(s.get('run', '')).strip().splitlines()[0].strip()
            m = POISON_LINE.match(first)
            if not m or sorted(m.group(1).split()) != sorted(kinds):
                bad.append(f'{rel}: job {name}: the poison step must start with `python3 scripts/ci/flag-off.py poison {" ".join(kinds)}`')
            # ci-throughput (12-08): the one job-level `if:` allowed is the pull-request path gate — `needs: changes` and
            # `if: needs.changes.outputs.<code|sim|demo> == 'true'` (scripts/ci/changed-paths.mjs: on push to main and on
            # manual runs every output is true, and a pull request that changes a poisoned source, permutation-rules/,
            # frontier-abi/, frontier-node/ or the web sources still runs the job). Anything else stays refused.
            job_if = jobs[name].get('if')
            gated = job_if is not None and PATH_GATE.fullmatch(str(job_if).strip()) and jobs[name].get('needs') == 'changes'
            if s.get('if') is not None or s.get('continue-on-error') or s.get('working-directory') or (jobs[name].get('continue-on-error')) or (job_if is not None and not gated):
                bad.append(f'{rel}: job {name}: the poison step (and its job) may not be conditional or allowed to fail')
            before = [b for b in steps[:at[0]] if BUILDS.search(re.sub(r'rustup [^\n]*', '', str(b.get('run', ''))))]
            allowed = 1 if name == 'walletless-demo' else 0      # the demo's first bundle is the one compared against
            if len(before) > allowed:
                bad.append(f'{rel}: job {name}: "{before[allowed].get("name")}" builds before the poison')
            after = '\n'.join(str(b.get('run', '')) + str(b.get('uses', '')) for b in steps[at[0] + 1:])
            if re.search(r'git (checkout|restore|reset|stash)|actions/checkout', after):
                bad.append(f'{rel}: job {name}: a later step restores the checkout')
        demo = '\n'.join(str(s.get('run', '')) for s in (jobs.get('walletless-demo') or {}).get('steps') or [])
        if 'flag-off.py same-tree dist dist-flag-off' not in demo:
            bad.append(f'{rel}: job walletless-demo does not compare the poisoned bundle with the first one')
        step = [s for s in (jobs.get('frontier-program') or {}).get('steps') or [] if s.get('name') == SHIPPED_FEATURES_STEP]
        run = str(step[0].get('run', '')) if step else ''
        for want in sorted(shipped_feature_sets(root, files)):
            if not re.search(rf'(^|\s){re.escape(want)}(\s|$)', run, re.M):
                bad.append(f'{rel}: frontier-program: shipped feature set `{want}` is not checked on the poisoned tree')
        prev = '\n'.join(str(s.get('run', '')) for s in (jobs.get('frontier-previews') or {}).get('steps') or [])
        if not re.search(rf'flag-off\.py poison-bites cargo [^\n]*--features {RUST_FEATURE}', prev):
            bad.append(f'{rel}: frontier-previews no longer proves that the poison stops a flag-on build')
        if not re.search(rf'flag-off\.py poison-bites cargo [^\n]*--features {CREATION_FEATURE}', prev):
            bad.append(f'{rel}: frontier-previews no longer proves that the poison stops a {CREATION_FEATURE} build')
        if not re.search(rf'flag-off\.py poison-bites cargo \+1\.95\.0 check [^\n]*--manifest-path frontier-wasm/Cargo\.toml [^\n]*--features {PREVIEW_FEATURE}', prev):
            bad.append(f'{rel}: frontier-previews no longer proves that the poison stops a {PREVIEW_FEATURE} build')
        for want in (f'--features {PREVIEW_FEATURE} --test ext_preview)', 'scripts/build-wasm-preview.sh --out', 'tests/ext-preview-wasm.mjs'):
            if want not in prev:
                bad.append(f'{rel}: frontier-previews no longer runs the {PREVIEW_FEATURE} parity step `{want}`')
        if f'--features {CREATION_FEATURE} --test creation_parity' not in prev:
            bad.append(f'{rel}: frontier-previews no longer runs the {CREATION_FEATURE} parity test')
        if f'--features {CREATION_FEATURE} --test creation_log_parity' not in prev:
            bad.append(f'{rel}: frontier-previews no longer runs the {CREATION_FEATURE} record-body parity test')
        hj = jobs.get(HERALD_JOB) or {}
        hrun = '\n'.join(str(s.get('run', '')) for s in hj.get('steps') or [])
        if f'--features {HERALD_FEATURE} --test creation' not in hrun:
            bad.append(f'{rel}: job {HERALD_JOB} no longer runs the herald {HERALD_FEATURE} tests')
        if not re.search(rf'flag-off\.py poison-bites cargo [^\n]*-p herald [^\n]*--features {HERALD_FEATURE}', hrun):
            bad.append(f'{rel}: job {HERALD_JOB} no longer proves that the poison stops a {HERALD_FEATURE} herald')
        if f'--features {VERIFY_FEATURE} --test creation_rules' not in hrun:
            bad.append(f'{rel}: job {HERALD_JOB} no longer runs the verifier {VERIFY_FEATURE} tests')
        if not re.search(rf'flag-off\.py poison-bites cargo [^\n]*-p verify [^\n]*--features {VERIFY_FEATURE}', hrun):
            bad.append(f'{rel}: job {HERALD_JOB} no longer proves that the poison stops a {VERIFY_FEATURE} verifier')
        if f'--features {VE_FEATURE} --test ext_effects' not in hrun:
            bad.append(f'{rel}: job {HERALD_JOB} no longer runs the verifier {VE_FEATURE} tests')
        if not re.search(rf'flag-off\.py poison-bites cargo [^\n]*-p verify [^\n]*--features {VE_FEATURE}', hrun):
            bad.append(f'{rel}: job {HERALD_JOB} no longer proves that the poison stops a {VE_FEATURE} verifier')
        node = '\n'.join(str(s.get('run', '')) for s in (jobs.get('frontier-node') or {}).get('steps') or [])
        if 'cargo test --locked -p herald --test creation' not in node:
            bad.append(f'{rel}: job frontier-node no longer runs the herald creation test without the feature (poisoned tree)')
    return bad


# ------------------------------------------------------------------ poison

def poison(kinds, force):
    if os.environ.get('CI') != 'true' and not force:
        sys.exit('flag-off poison edits the checkout: CI only (or --force on a clean file)')
    todo = []
    if 'rust' in kinds:
        todo += [(f, f'compile_error!("{MARK}: {RUST_FEATURE} is merged OFF");\n') for f in RUST_SOURCES]
        todo += [(f, f'compile_error!("{MARK}: {CREATION_FEATURE} is test-only");\n') for f in CREATION_SOURCES]
        todo += [(f, f'compile_error!("{MARK}: {PREVIEW_FEATURE} is merged OFF");\n') for f in PREVIEW_SOURCES]
        todo += [(f, f'compile_error!("{MARK}: {VE_FEATURE} is test-only");\n') for f in VE_SOURCES]
        todo += [(f, f'compile_error!("{MARK}: {LANE_FEATURE} is localnet-only");\n') for f in LANE_SOURCES]
    if 'js' in kinds:
        todo += [(f, f'// {MARK}\nthrow new Error("{MARK}: the ⑥ chain link is merged OFF, but this code loads it");\n') for f in js_sources()]
    for rel, body in todo:
        p = os.path.join(ROOT, rel)
        if not os.path.isfile(p):
            sys.exit(f'{rel}: no such file (moved? update scripts/ci/flag-off.py)')
        if MARK in text(rel):
            continue
        if subprocess.run(['git', 'diff', '--quiet', 'HEAD', '--', rel], cwd=ROOT).returncode != 0:
            sys.exit(f'{rel}: has changes; not touched')
        with open(p, 'w', encoding='utf-8') as f:
            f.write(body)
        print(f'poisoned {rel}')


def poison_bites(cmd):
    if MARK not in text(RUST_SOURCES[0]):
        sys.exit('poison-bites: the tree is not poisoned')
    p = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
    out = p.stdout + p.stderr
    if p.returncode == 0 or MARK not in out:
        print(out[-4000:], file=sys.stderr)
        sys.exit(f'poison-bites: the flag-on build did not stop on the poison (exit {p.returncode}); the guard proves nothing')
    print('poison-bites: the flag-on build stops on the poison')


def tree(d):
    out = {}
    for base, _, names in os.walk(d):
        for n in names:
            p = os.path.join(base, n)
            with open(p, 'rb') as f:
                b = f.read()
            if MARK.encode() in b:
                sys.exit(f'{p}: carries the flag-off poison (a flag-off source was copied into the output)')
            out[os.path.relpath(p, d)] = hashlib.sha256(b).hexdigest()
    return out


def same_tree(a, b):
    ta, tb = tree(a), tree(b)
    if len(ta) < 100:
        sys.exit(f'{a}: only {len(ta)} files; not a bundle')
    diff = sorted(f for f in ta.keys() | tb.keys() if ta.get(f) != tb.get(f))
    for f in diff[:20]:
        print(f'differs: {f}  {ta.get(f, "absent")[:12]} / {tb.get(f, "absent")[:12]}', file=sys.stderr)
    if diff:
        sys.exit(f'{len(diff)} file(s) differ between {a} and {b}: the output depends on a flag-off source')
    agg = hashlib.sha256(''.join(f'{h}  {f}\n' for f, h in sorted(ta.items())).encode()).hexdigest()
    print(f'same-tree: {len(ta)} files, byte-identical, aggregate sha256 {agg}')


if __name__ == '__main__':
    cmd, args = (sys.argv[1] if len(sys.argv) > 1 else ''), sys.argv[2:]
    if cmd == 'check' and not args:
        bad = static_findings()
        for b in bad:
            print(b, file=sys.stderr)
        print(f'{len(bad)} flag-off finding(s)' if bad else 'ok: the flag-off features are named and enabled only where allowed')
        sys.exit(1 if bad else 0)
    elif cmd == 'poison':
        force = '--force' in args
        kinds = [a for a in args if a != '--force'] or ['rust', 'js']
        if set(kinds) - {'rust', 'js'}:
            sys.exit('poison [rust] [js] [--force]')
        poison(kinds, force)
    elif cmd == 'poison-bites' and args:
        poison_bites(args)
    elif cmd == 'same-tree' and len(args) == 2:
        same_tree(*args)
    else:
        sys.exit(__doc__)
