#!/usr/bin/env python3
"""scripts/ci/flag-off.py (test-gaps-13): the guard itself.

  python3 scripts/tests/test_flag_off.py      (needs PyYAML and Python 3.11+ tomllib, as `flag-off.py check` does)

Every way a later change could turn ⑪(b) `declarative-effects` (#317), the ⑥ chain link (#329), its test-only Rust
mirror `creation-experimental` (frontier-abi, item6-slice2), the herald's `creation-records` (item6-slice3), the
verifier's `creation-rules` (item6-slice4) or ⑪(b)'s page preview `ext-preview` (frontier-wasm, item11b-slice4) on,
or take the guard
out of ci.yml, is made on a small copy of the tree in a temp dir, and the real script must name it. No build, no key,
no network; nothing in the checkout is written.
"""
import os, shutil, subprocess, sys, tempfile, unittest

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
CI = '.github/workflows/ci.yml'
RULES, MOD = 'permutation-rules/Cargo.toml', 'permutation-rules/src/frontier/mod.rs'
EFFECTS = 'permutation-rules/src/frontier/effects.rs'
CHAIN = 'workstreams/06-creation/src/chainlink/'
POISON = '        run: python3 scripts/ci/flag-off.py poison rust\n'
ABI, ABI_LIB, CREATION = 'frontier-abi/Cargo.toml', 'frontier-abi/src/lib.rs', 'frontier-abi/src/creation.rs'
PARITY = 'frontier-abi/tests/creation_parity.rs'
WASM_TOML, WASM_LIB, PREVIEW = 'frontier-wasm/Cargo.toml', 'frontier-wasm/src/lib.rs', 'frontier-wasm/src/preview.rs'
LOG_PARITY = 'frontier-abi/tests/creation_log_parity.rs'
HERALD_TOML, HERALD_LIB = 'frontier-node/crates/herald/Cargo.toml', 'frontier-node/crates/herald/src/lib.rs'
HERALD_SRV, HERALD_CREATION = 'frontier-node/crates/herald/src/server.rs', 'frontier-node/crates/herald/src/creation.rs'
VERIFY_TOML, VERIFY_LIB = 'frontier-node/crates/verify/Cargo.toml', 'frontier-node/crates/verify/src/lib.rs'
VERIFY_RULES, VERIFY_TEST = 'frontier-node/crates/verify/src/creation_rules.rs', 'frontier-node/crates/verify/tests/creation_rules.rs'
VE_SRC, VE_TEST = 'frontier-node/crates/verify/src/ext_effects.rs', 'frontier-node/crates/verify/tests/ext_effects.rs'
# ⑪(b) slice 5: the localnet extension lane
LANE_TOML, LANE_MOD, LANE_SRC = 'permutation-frontier/Cargo.toml', 'permutation-frontier/src/proc/mod.rs', 'permutation-frontier/src/proc/ext.rs'
LANE_ABI_SRC, LANE_TEST = 'frontier-abi/src/ext_lane.rs', 'permutation-frontier/svm-tests/tests/ext_lane.rs'
LANE_SVM_TOML = 'permutation-frontier/svm-tests/Cargo.toml'


def tracked():
    out = subprocess.run(['git', 'ls-files', '-z'], cwd=ROOT, capture_output=True, check=True).stdout
    return [f for f in out.decode().split('\0') if f]


def wanted(f):
    return (f.endswith('Cargo.toml') or f.startswith('.github/workflows/') or f.startswith(CHAIN)
            or f.startswith('scripts/build-') or f.startswith('workstreams/06-creation/proto/')
            or f in (MOD, EFFECTS, ABI_LIB, CREATION, PARITY, LOG_PARITY, HERALD_LIB, HERALD_SRV, HERALD_CREATION,
                     VERIFY_LIB, VERIFY_RULES, VERIFY_TEST, VE_SRC, VE_TEST,
                     LANE_MOD, LANE_SRC, LANE_ABI_SRC, LANE_TEST,
                     WASM_LIB, PREVIEW, 'scripts/play-local.sh', 'scripts/ci/flag-off.py', 'workstreams/06-creation/src/registry.mjs',
                     'permutation-server/web/frontier/app.mjs', 'permutation-gateway/demo/package.json'))


def git(d, *a):
    subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', *a], cwd=d, check=True, capture_output=True)


class Tree(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.base = tempfile.mkdtemp(prefix='flag-off-test-')
        cls.proto = os.path.join(cls.base, 'proto')
        for f in filter(wanted, tracked() + ['scripts/ci/flag-off.py']):
            os.makedirs(os.path.dirname(os.path.join(cls.proto, f)), exist_ok=True)
            shutil.copyfile(os.path.join(ROOT, f), os.path.join(cls.proto, f))
        git(cls.proto, 'init', '-q'); git(cls.proto, 'add', '-A'); git(cls.proto, 'commit', '-qm', 'x')

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.base, ignore_errors=True)

    def setUp(self):
        self.d = os.path.join(self.base, self.id().split('.')[-1])
        shutil.copytree(self.proto, self.d)

    def read(self, f):
        with open(os.path.join(self.d, f), encoding='utf-8') as h:
            return h.read()

    def write(self, f, s):
        os.makedirs(os.path.dirname(os.path.join(self.d, f)), exist_ok=True)
        with open(os.path.join(self.d, f), 'w', encoding='utf-8') as h:
            h.write(s)
        git(self.d, 'add', '-A')

    def sub(self, f, old, new, count=1):
        s = self.read(f)
        self.assertGreaterEqual(s.count(old), 1, f'{f} has {old!r}')
        self.write(f, s.replace(old, new, count))

    def run_script(self, *a, env=None, cwd=None):
        e = {k: v for k, v in os.environ.items() if k != 'CI'}
        e.update(env or {})
        p = subprocess.run([sys.executable, os.path.join(self.d, 'scripts/ci/flag-off.py'), *a], cwd=cwd or self.d, capture_output=True, text=True, env=e, timeout=120)
        return p.returncode, p.stdout + p.stderr

    def named(self, want):
        """The check fails with `want` in a finding; then the copy is put back for the next case."""
        code, out = self.run_script('check')
        self.assertEqual(code, 1, out)
        self.assertIn(want, out)
        git(self.d, 'reset', '-q', '--hard')

    def job(self, name):
        """(start, end) of a job's text in ci.yml."""
        s = self.read(CI)
        i = s.index(f'\n  {name}:\n')
        import re
        m = re.compile(r'\n  [a-z0-9-]+:\n').search(s, i + 5)
        return i, (m.start() if m else len(s))

    def sub_job(self, name, old, new):
        s, (i, j) = self.read(CI), self.job(name)
        self.assertIn(old, s[i:j], f'job {name}')
        self.write(CI, s[:i] + s[i:j].replace(old, new, 1) + s[j:])


class Static(Tree):
    def test_the_copy_and_the_real_tree_pass(self):
        code, out = self.run_script('check')
        self.assertEqual(code, 0, out)
        p = subprocess.run([sys.executable, os.path.join(ROOT, 'scripts/ci/flag-off.py'), 'check'], capture_output=True, text=True)
        self.assertEqual(p.returncode, 0, p.stdout + p.stderr)

    def test_a_manifest_cannot_turn_the_rust_feature_on(self):
        self.sub(RULES, 'default = []', 'default = ["declarative-effects"]'); self.named('feature `default` turns declarative-effects on')
        self.sub(RULES, 'land-preview = []', 'land-preview = ["declarative-effects"]'); self.named('feature `land-preview` turns')
        self.sub(RULES, 'declarative-effects = []', 'declarative-effects = ["std"]'); self.named('may only be the empty definition')
        self.sub('permutation-frontier/Cargo.toml', '"permutation-rules/land-preview"', '"permutation-rules/land-preview", "permutation-rules/declarative-effects"')
        self.named('permutation-frontier/Cargo.toml: feature `land-preview` turns')
        dep = 'permutation-rules = { path = "../permutation-rules" }'
        self.sub('permutation-frontier/Cargo.toml', dep, dep.replace(' }', ', features = ["declarative-effects"] }')); self.named('[dependencies] permutation-rules turns')
        for table in ('build-dependencies', 'dev-dependencies', "target.'cfg(target_os = \"solana\")'.dependencies", 'workspace.dependencies'):
            self.write('x/Cargo.toml', f'[package]\nname = "x"\n[{table}]\npermutation-rules = {{ path = "../permutation-rules", features = ["declarative-effects"] }}\n')
            self.named('x/Cargo.toml: [')
        # ⑪(b) slice 2: ext-kernel (the real tree, checked by the first test) may; its neighbour may not.
        self.sub('workstreams/11-extensions/creation-bridge/Cargo.toml', '[dependencies]', '[dependencies]\nrules2 = { package = "permutation-rules", path = "../../../permutation-rules", features = ["declarative-effects"] }')
        self.named('creation-bridge/Cargo.toml: [dependencies] rules2 turns')
        self.sub('workstreams/11-extensions/ext-kernel/Cargo.toml', '[lints.rust]', '[build-dependencies]\nrules2 = { package = "permutation-rules", path = "../../../permutation-rules", features = ["declarative-effects"] }\n\n[lints.rust]')
        self.named('ext-kernel/Cargo.toml: [build-dependencies] rules2 turns')

    def test_only_its_workstream_may_depend_on_ext_kernel(self):
        dep = 'permutation-rules = { path = "../permutation-rules" }'
        self.sub('permutation-frontier/Cargo.toml', dep, dep + '\nwylls-ext-kernel = { path = "../workstreams/11-extensions/ext-kernel" }')
        self.named('permutation-frontier/Cargo.toml: [dependencies] wylls-ext-kernel is wylls-ext-kernel')
        self.write('x/Cargo.toml', '[package]\nname = "x"\n[dev-dependencies]\nek = { package = "wylls-ext-kernel", path = "../y" }\n')
        self.named('x/Cargo.toml: [dev-dependencies] ek is wylls-ext-kernel')
        self.write('x/Cargo.toml', '[package]\nname = "x"\n[dependencies]\nk = { path = "../workstreams/11-extensions/ext-kernel/" }\n')
        self.named('x/Cargo.toml: [dependencies] k is wylls-ext-kernel')

    def test_no_shipped_crate_reaches_ext_kernel_through_its_workstream(self):
        # test-gaps-17 (verify-pr358 F1): creation-bridge depends on ext-kernel, so it carries the feature too
        dep = 'permutation-rules = { path = "../permutation-rules" }'
        self.sub('permutation-frontier/Cargo.toml', dep, dep + '\nwylls-creation-bridge = { path = "../workstreams/11-extensions/creation-bridge" }')
        self.named('permutation-frontier/Cargo.toml: [dependencies] wylls-creation-bridge is a workstreams/11-extensions/ crate')
        self.write('x/Cargo.toml', '[package]\nname = "x"\n[dependencies]\ncb = { package = "wylls-creation-bridge", version = "0.1" }\n')
        self.named('x/Cargo.toml: [dependencies] cb is a workstreams/11-extensions/ crate')
        self.write('x/Cargo.toml', '[package]\nname = "x"\n[dependencies]\nwylls-creation-bridge = "0.1"\n')
        self.named('x/Cargo.toml: [dependencies] wylls-creation-bridge is a workstreams/11-extensions/ crate')
        self.write('x/y/Cargo.toml', '[package]\nname = "y"\n[target.\'cfg(unix)\'.dev-dependencies]\nz = { path = "../../workstreams/11-extensions/./creation-bridge/" }\n')
        self.named("x/y/Cargo.toml: [target.cfg(unix).dev-dependencies] z is a workstreams/11-extensions/ crate")

    def test_the_cfg_stays_on_the_module(self):
        self.sub(MOD, '#[cfg(feature = "declarative-effects")]\n', ''); self.named('must stand once, directly under its cfg')
        self.sub(MOD, '#[cfg(feature = "declarative-effects")]', '#[cfg(any(feature = "declarative-effects", feature = "land-preview"))]'); self.named('must stand once')
        self.sub(MOD, '#[cfg(feature = "declarative-effects")]', '#[cfg(not(feature = "declarative-effects"))]'); self.named('must stand once')
        self.write(MOD, self.read(MOD) + '\n#[cfg(feature = "declarative-effects")]\npub const X: u8 = 1;\n'); self.named('must stand once')

    def test_no_script_source_or_workflow_names_it(self):
        self.sub('scripts/build-frontier.sh', '"") ;;\n    rights', '"") args+=(--features permutation-rules/declarative-effects) ;;\n    rights'); self.named('scripts/build-frontier.sh: names the flag-off feature')
        self.write('scripts/x.sh', 'cargo build --all-features\n'); self.named('--all-features')
        self.write('.cargo/config.toml', '[alias]\nb = "build --features declarative-effects"\n'); self.named('.cargo/config.toml: names')
        self.write('permutation-frontier/src/x.rs', '#[cfg(feature = "declarative-effects")] fn f() {}\n'); self.named('permutation-frontier/src/x.rs: names')
        self.sub_job('frontier-wasm', 'cargo fmt -- --check', 'cargo fmt -- --check\n          cargo build --features permutation-rules/declarative-effects'); self.named('job frontier-wasm names declarative-effects')
        self.sub_job('frontier-node', 'cargo fmt', 'cargo check --all-features\n          cargo fmt'); self.named('job frontier-node: --all-features')
        self.write('.github/workflows/new.yml', 'on: push\njobs:\n  a:\n    runs-on: x\n    steps:\n      - run: cargo build --features declarative-effects\n'); self.named('new.yml: job a names')

    def test_no_workflow_level_key_names_a_flag_off_feature(self):
        # test-gaps-18: a workflow's own env/defaults reach every job (RUSTFLAGS --cfg turns the cfg on in every crate);
        # before, only each job's own text was read, so these passed `check`
        for wf in ('ci.yml', 'doctrine-balance.yml', 'pages-demo.yml'):
            for feat in ('creation-rules', 'creation-records', 'ext-preview', 'creation-experimental', 'declarative-effects'):
                self.sub(f'.github/workflows/{wf}', '\njobs:\n', f'\nenv:\n  RUSTFLAGS: --cfg feature="{feat}"\njobs:\n')
                self.named(f'{wf}: the workflow\'s own keys (env, defaults, …) name {feat}')
        self.sub(CI, '\njobs:\n', '\ndefaults:\n  run:\n    shell: bash -c "cargo test --features creation-rules; {0}"\njobs:\n'); self.named('ci.yml: the workflow\'s own keys (env, defaults, …) name creation-rules')
        self.sub(CI, '\njobs:\n', '\nenv:\n  CARGO_BUILD_FLAGS: --all-features\njobs:\n'); self.named("ci.yml: the workflow's own keys: --all-features")

    def test_the_chain_link_stays_in_its_prototype_and_off(self):
        self.sub('permutation-server/web/frontier/app.mjs', '\n', "\nimport '../../../workstreams/06-creation/src/chainlink/flag.mjs';\n"); self.named('app.mjs: names the ⑥ chain link outside')
        self.write('permutation-gateway/demo/src/x.mjs', 'export const M = "PSF6CENT";\n'); self.named('demo/src/x.mjs: names the ⑥ chain link outside')
        self.write('scripts/x.sh', 'export WYLLS_CREATION_CHAINLINK=1\n'); self.named('scripts/x.sh: names the ⑥ chain link outside')
        self.sub('workstreams/06-creation/src/registry.mjs', '\nimport ', '\nimport { LinkedRegistry } from "./chainlink/linked.mjs";\nimport '); self.named('registry.mjs: imports src/chainlink')
        self.sub(CHAIN + 'flag.mjs', 'env[FLAG_ENV] === "1"', 'env[FLAG_ENV]'); self.named('three exact')
        self.sub(CHAIN + 'flag.mjs', '  return false;\n}', '  return true;\n}'); self.named('three exact')
        self.sub_job('creation06', 'runs-on: ubuntu-24.04', 'runs-on: ubuntu-24.04\n    env:\n      WYLLS_CREATION_CHAINLINK: "1"'); self.named('job creation06 turns the ⑥ chain link on')

    def test_the_creation_mirror_stays_test_only(self):
        self.sub(ABI, 'creation-experimental = []', 'creation-experimental = ["land-preview"]'); self.named('creation-experimental may only be the empty definition in frontier-abi')
        self.sub(ABI, 'default = []', 'default = ["creation-experimental"]'); self.named('frontier-abi/Cargo.toml: feature `default` turns creation-experimental on')
        self.write('x/Cargo.toml', '[package]\nname = "x"\n[features]\ncreation-experimental = []\n'); self.named('x/Cargo.toml: [features] creation-experimental may only be')
        dep = 'frontier-abi = { path = "../frontier-abi" }'
        self.sub('permutation-frontier/Cargo.toml', dep, dep.replace(' }', ', features = ["creation-experimental"] }')); self.named('[dependencies] frontier-abi turns creation-experimental on')
        self.sub('frontier-node/crates/verify/Cargo.toml', '"frontier-abi/land-preview",', '"frontier-abi/land-preview", "frontier-abi/creation-experimental",')
        self.named('verify/Cargo.toml: feature `')
        self.write('x/Cargo.toml', '[package]\nname = "x"\n[dev-dependencies]\nfrontier-abi = { path = "../frontier-abi", features = ["creation-experimental"] }\n'); self.named('x/Cargo.toml: [dev-dependencies] frontier-abi turns creation-experimental on')
        self.sub(ABI_LIB, '#[cfg(feature = "creation-experimental")]\n', ''); self.named('`pub mod creation;` must stand once')
        self.sub(ABI_LIB, '#[cfg(feature = "creation-experimental")]', '#[cfg(any(test, feature = "creation-experimental"))]'); self.named('`pub mod creation;` must stand once')
        self.write(ABI_LIB, self.read(ABI_LIB) + '\n#[cfg(feature = "creation-experimental")]\npub const X: u8 = 1;\n'); self.named('`pub mod creation;` must stand once')
        self.sub(PARITY, '#![cfg(feature = "creation-experimental")]', ''); self.named('the whole test crate must stand under')
        self.write('permutation-frontier/src/x.rs', '#[cfg(feature = "creation-experimental")] fn f() {}\n'); self.named('permutation-frontier/src/x.rs: names the flag-off feature creation-experimental')
        self.write('frontier-node/crates/herald/src/x.rs', 'const M: &[u8; 8] = b"PSF6CENT";\n'); self.named('herald/src/x.rs: names the ⑥ chain link outside')
        self.write('.cargo/config.toml', '[alias]\nb = "build --features frontier-abi/creation-experimental"\n'); self.named('.cargo/config.toml: names a flag-off feature')
        self.sub_job('frontier-node', 'cargo fmt', 'cargo test --features frontier-abi/creation-experimental\n          cargo fmt'); self.named('job frontier-node names creation-experimental')
        self.sub_job('frontier-previews', 'poison-bites cargo check --locked -p frontier-abi --features creation-experimental', 'true'); self.named('no longer proves that the poison stops a creation-experimental build')
        self.sub_job('frontier-previews', '--features creation-experimental --test creation_parity', '--test creation_parity'); self.named('no longer runs the creation-experimental parity test')

    def test_the_page_preview_stays_out_of_the_shipped_modules(self):
        # item11b-slice4: frontier-wasm's one feature = exactly permutation-rules/declarative-effects, never by default
        self.sub(WASM_TOML, 'default = []', 'default = ["ext-preview"]'); self.named('frontier-wasm/Cargo.toml: feature `default` turns ext-preview on')
        self.sub(WASM_TOML, 's1 = ["cq"]', 's1 = ["cq", "ext-preview"]'); self.named('feature `s1` turns ext-preview on')
        self.sub(WASM_TOML, 's1 = ["cq"]', 's1 = ["cq", "permutation-rules/declarative-effects"]'); self.named('feature `s1` turns declarative-effects on')
        self.sub(WASM_TOML, 'ext-preview = ["permutation-rules/declarative-effects"]', 'ext-preview = ["permutation-rules/declarative-effects", "cq"]')
        self.named('ext-preview may only be frontier-wasm')
        self.write('x/Cargo.toml', '[package]\nname = "x"\n[features]\next-preview = ["permutation-rules/declarative-effects"]\n'); self.named('x/Cargo.toml: [features] ext-preview may only be')
        self.write('x/Cargo.toml', '[package]\nname = "x"\n[dependencies]\nfrontier-wasm = { path = "../frontier-wasm", features = ["ext-preview"] }\n'); self.named('x/Cargo.toml: [dependencies] frontier-wasm turns ext-preview on')
        # the gate: once, last, directly on the module, and no preview name in the shipped export list
        self.sub(WASM_LIB, '#[cfg(feature = "ext-preview")]\n', ''); self.named('`pub mod preview;` must stand once, last')
        self.sub(WASM_LIB, '#[cfg(feature = "ext-preview")]', '#[cfg(any(feature = "ext-preview", feature = "s1"))]'); self.named('`pub mod preview;` must stand once, last')
        self.write(WASM_LIB, self.read(WASM_LIB) + '\npub const X: u8 = 1;\n'); self.named('`pub mod preview;` must stand once, last')
        self.sub(WASM_LIB, '    accrual_at,\n', '    accrual_at,\n    preview_x,\n'); self.named('no shipped export may be a preview one')
        # no script, page or workflow job outside frontier-previews names it
        self.sub('scripts/build-wasm.sh', 'FEATURE_ARGS=(--lib)', 'FEATURE_ARGS=(--lib --features ext-preview)'); self.named('scripts/build-wasm.sh: names the ⑪(b) page preview')
        self.sub('permutation-server/web/frontier/app.mjs', '\n', "\nconst d = wasm.ext_describe;\n"); self.named('app.mjs: names the ⑪(b) page preview')
        self.write('permutation-gateway/demo/x.mjs', "copy('frontier-preview.wasm')\n"); self.named('demo/x.mjs: names the ⑪(b) page preview')
        self.sub_job('frontier-wasm', 'cargo fmt -- --check', 'cargo fmt -- --check\n          cargo clippy --features ext-preview'); self.named('job frontier-wasm names ext-preview')
        self.sub_job('frontier-wasm-reference', 'scripts/build-wasm.sh --check --reference', 'scripts/build-wasm-preview.sh --out x'); self.named('job frontier-wasm-reference names build-wasm-preview')
        # and frontier-previews keeps its parity step and its positive control
        self.sub_job('frontier-previews', 'poison-bites cargo +1.95.0 check', 'true cargo +1.95.0 check'); self.named('no longer proves that the poison stops a ext-preview build')
        self.sub_job('frontier-previews', 'node frontier-wasm/tests/ext-preview-wasm.mjs', 'true'); self.named('parity step `tests/ext-preview-wasm.mjs`')
        self.sub_job('frontier-previews', '--features ext-preview --test ext_preview)', '--test ext_preview)'); self.named('parity step `--features ext-preview --test ext_preview)`')

    def test_the_herald_creation_feature_stays_test_only(self):
        # item6-slice3: herald `creation-records` is the one bridge to creation-experimental, with exactly that list
        bridge = 'creation-records = ["frontier-abi/creation-experimental"]'
        self.sub(HERALD_TOML, bridge, bridge.replace(']', ', "land-preview"]')); self.named('creation-records must be exactly')
        self.sub(HERALD_TOML, 'default = []', 'default = ["creation-records"]'); self.named('herald/Cargo.toml: feature `default` turns creation-records on')
        self.sub(HERALD_TOML, 'rights-records = []', 'rights-records = ["frontier-abi/creation-experimental"]'); self.named('feature `rights-records` turns creation-experimental on')
        self.write('x/Cargo.toml', '[package]\nname = "x"\n[dependencies]\nherald = { path = "../h", features = ["creation-records"] }\n'); self.named('x/Cargo.toml: [dependencies] herald turns creation-records on')
        self.sub('scripts/play-local.sh', 'expedition-records-experimental --bin frontier-herald"', 'expedition-records-experimental,creation-records --bin frontier-herald"')
        self.named('scripts/play-local.sh: names the test-only herald feature creation-records')
        self.sub(HERALD_LIB, '#[cfg(feature = "creation-records")]\npub mod creation;', 'pub mod creation;'); self.named('herald/src/lib.rs: `pub mod creation;` must stand once')
        self.sub(HERALD_SRV, '    #[cfg(feature = "creation-records")]\n    let r = r.merge', '    let r = r.merge'); self.named('the creation routes must be merged once')
        self.sub(LOG_PARITY, '#![cfg(feature = "creation-experimental")]', ''); self.named('creation_log_parity.rs: the whole test crate must stand under')
        self.sub_job('frontier-node', 'cargo fmt', 'cargo test --features creation-records\n          cargo fmt'); self.named('job frontier-node names creation-records')
        self.sub_job('frontier-node', 'cargo test --locked -p herald --test creation\n', ''); self.named('frontier-node no longer runs the herald creation test without the feature')
        self.sub_job('frontier-node-creation', '--features creation-records --test creation', '--test creation'); self.named('no longer runs the herald creation-records tests')
        self.sub_job('frontier-node-creation', 'poison-bites cargo', 'cargo'); self.named('no longer proves that the poison stops a creation-records herald')
        self.sub_job('frontier-previews', '--features creation-experimental --test creation_log_parity', '--test creation_log_parity'); self.named('no longer runs the creation-experimental record-body parity test')

    def test_the_verifier_creation_rules_stay_test_only(self):
        # item6-slice4: verify `creation-rules` is the second bridge to creation-experimental, with exactly that list
        bridge = 'creation-rules = ["frontier-abi/creation-experimental"]'
        self.sub(VERIFY_TOML, bridge, bridge.replace(']', ', "wide-world-experimental"]')); self.named('creation-rules must be exactly')
        self.sub(VERIFY_TOML, 'playable-lane = [\n', 'playable-lane = [\n    "creation-rules",\n'); self.named('verify/Cargo.toml: feature `playable-lane` turns creation-rules on')
        self.sub(VERIFY_TOML, 'mutate-v1 = []', 'mutate-v1 = ["frontier-abi/creation-experimental"]'); self.named('feature `mutate-v1` turns creation-experimental on')
        self.write('x/Cargo.toml', '[package]\nname = "x"\n[dependencies]\nverify = { path = "../v", features = ["creation-rules"] }\n'); self.named('x/Cargo.toml: [dependencies] verify turns creation-rules on')
        self.sub('scripts/play-local.sh', 'expedition-records-experimental --bin frontier-herald"', 'expedition-records-experimental --bin frontier-herald" # creation-rules')
        self.named('scripts/play-local.sh: names the test-only verifier feature creation-rules')
        self.sub(VERIFY_LIB, '#[cfg(feature = "creation-rules")]\npub mod creation_rules;', 'pub mod creation_rules;'); self.named('verify/src/lib.rs: `pub mod creation_rules;` must stand once')
        self.sub(VERIFY_LIB, 'pub mod creation_rules;', 'pub mod creation_rules;\n#[cfg(feature = "creation-rules")]\npub use creation_rules::judge;'); self.named('verify/src/lib.rs: `pub mod creation_rules;` must stand once')
        self.sub(VERIFY_TEST, '#![cfg(feature = "creation-rules")]', ''); self.named('tests/creation_rules.rs: the whole test crate must stand under')
        self.sub_job('frontier-node', 'cargo fmt', 'cargo test -p verify --features creation-rules\n          cargo fmt'); self.named('job frontier-node names creation-rules')
        self.sub_job('frontier-node-creation', '--features creation-rules --test creation_rules', '--test creation_rules'); self.named('no longer runs the verifier creation-rules tests')
        self.sub_job('frontier-node-creation', 'poison-bites cargo +1.95.0 check --locked --manifest-path frontier-node/Cargo.toml -p verify', 'cargo +1.95.0 check --locked --manifest-path frontier-node/Cargo.toml -p verify')
        self.named('no longer proves that the poison stops a creation-rules verifier')

    def test_the_verifier_ext_effects_stay_test_only(self):
        # item11b-slice3: verify `ext-effects` = exactly permutation-rules/declarative-effects, never turned on
        ve = 'ext-effects = ["permutation-rules/declarative-effects"]'
        self.sub(VERIFY_TOML, ve, ve.replace(']', ', "playable-lane"]')); self.named('ext-effects may only be the verifier')
        self.sub(VERIFY_TOML, 'playable-lane = [\n', 'playable-lane = [\n    "ext-effects",\n'); self.named('verify/Cargo.toml: feature `playable-lane` turns ext-effects on')
        self.sub(VERIFY_TOML, 'mutate-v1 = []', 'mutate-v1 = ["permutation-rules/declarative-effects"]'); self.named('feature `mutate-v1` turns declarative-effects on')
        self.write('x/Cargo.toml', '[package]\nname = "x"\n[features]\next-effects = ["permutation-rules/declarative-effects"]\n'); self.named('x/Cargo.toml: [features] ext-effects may only be')
        self.write('x/Cargo.toml', '[package]\nname = "x"\n[dependencies]\nverify = { path = "../v", features = ["ext-effects"] }\n'); self.named('x/Cargo.toml: [dependencies] verify turns ext-effects on')
        self.write('x/Cargo.toml', '[package]\nname = "x"\n[features]\nall = ["verify?/ext-effects"]\n'); self.named('feature `all` turns ext-effects on')
        self.sub('scripts/play-local.sh', 'expedition-records-experimental --bin frontier-herald"', 'expedition-records-experimental --bin frontier-herald" # ext-effects')
        self.named('scripts/play-local.sh: names the test-only verifier feature ext-effects')
        # the gate: once, last, directly on the module
        self.sub(VERIFY_LIB, '#[cfg(feature = "ext-effects")]\npub mod ext_effects;', 'pub mod ext_effects;'); self.named('`pub mod ext_effects;` must stand once, last')
        self.write(VERIFY_LIB, self.read(VERIFY_LIB) + 'pub const X: u8 = 1;\n'); self.named('`pub mod ext_effects;` must stand once, last')
        self.sub(VE_TEST, '#![cfg(feature = "ext-effects")]', ''); self.named('tests/ext_effects.rs: the whole test crate must stand under')
        # CI: only the feature jobs name it; HERALD_JOB keeps its tests and positive control
        self.sub_job('frontier-node', 'cargo fmt', 'cargo test -p verify --features ext-effects\n          cargo fmt'); self.named('job frontier-node names ext-effects')
        self.sub_job('frontier-node-creation', '--features ext-effects --test ext_effects', '--test ext_effects'); self.named('no longer runs the verifier ext-effects tests')
        self.sub_job('frontier-node-creation', '-p verify --features ext-effects\n', '-p verify\n'); self.named('no longer proves that the poison stops a ext-effects verifier')

    def test_the_localnet_extension_lane_stays_localnet_only(self):
        # item11b-slice5: permutation-frontier `ext-lane-experimental` = exactly its three items, turned on only by
        # `localnet-ext-sbf` (exactly the land lane + it), nothing turns that on; frontier-abi `ext-lane` stays empty
        lane = '    "permutation-rules/declarative-effects",\n]\n# The localnet land lane'
        self.sub(LANE_TOML, lane, '    "permutation-rules/declarative-effects",\n    "land-preview",\n]\n# The localnet land lane')
        self.named('[features] ext-lane-experimental must be exactly')
        sbf = 'localnet-ext-sbf = ["localnet-land-sbf", "ext-lane-experimental"]'
        self.sub(LANE_TOML, sbf, 'localnet-ext-sbf = ["localnet-coexist-sbf", "ext-lane-experimental"]'); self.named('[features] localnet-ext-sbf must be exactly')
        self.sub(LANE_TOML, 'devnet-playable-sbf = ["expedition-dispatch-experimental", "land-preview"]',
                 'devnet-playable-sbf = ["expedition-dispatch-experimental", "land-preview", "ext-lane-experimental"]')
        self.named('feature `devnet-playable-sbf` turns ext-lane-experimental on')
        self.sub(LANE_TOML, 'devnet-playable-sbf = ["expedition-dispatch-experimental", "land-preview"]',
                 'devnet-playable-sbf = ["expedition-dispatch-experimental", "land-preview", "localnet-ext-sbf"]')
        self.named('feature `devnet-playable-sbf` turns localnet-ext-sbf on')
        self.sub(LANE_TOML, 'devnet-playable-sbf = ["expedition-dispatch-experimental", "land-preview"]',
                 'devnet-playable-sbf = ["expedition-dispatch-experimental", "land-preview", "frontier-abi/ext-lane"]')
        self.named('feature `devnet-playable-sbf` turns frontier-abi/ext-lane on')
        self.sub(ABI, 'ext-lane = []', 'ext-lane = ["permutation-rules/declarative-effects"]'); self.named('[features] ext-lane must be exactly []')
        self.sub(LANE_SVM_TOML, 'ext-lane = ["frontier-abi/ext-lane", "permutation-rules/declarative-effects"]',
                 'ext-lane = ["frontier-abi/ext-lane", "permutation-rules/declarative-effects", "frontier-abi/land-preview"]')
        self.named('svm-tests/Cargo.toml: [features] ext-lane must be exactly')
        self.write('x/Cargo.toml', '[package]\nname = "x"\n[features]\next-lane-experimental = []\n'); self.named('x/Cargo.toml: [features] ext-lane-experimental may only be defined in')
        self.write('x/Cargo.toml', '[package]\nname = "x"\n[dependencies]\npermutation-frontier = { path = "../p", features = ["localnet-ext-sbf"] }\n')
        self.named('x/Cargo.toml: [dependencies] permutation-frontier turns localnet-ext-sbf on')
        self.sub('scripts/play-local.sh', 'expedition-records-experimental --bin frontier-herald"', 'expedition-records-experimental --bin frontier-herald" # localnet-ext-sbf')
        self.named('scripts/play-local.sh: names the localnet extension lane')
        # the gates
        self.sub(LANE_MOD, '#[cfg(feature = "ext-lane-experimental")]\npub mod ext;', 'pub mod ext;'); self.named('`pub mod ext;` must stand once')
        self.sub(ABI_LIB, '#[cfg(feature = "ext-lane")]\npub mod ext_lane;', 'pub mod ext_lane;'); self.named('`pub mod ext_lane;` must stand once, last')
        self.sub(LANE_TEST, '#![cfg(feature = "ext-lane")]', ''); self.named('tests/ext_lane.rs: the whole test crate must stand under')
        # not a shipped feature set (frontier-program does not type-check it on the poisoned tree), but every OTHER
        # lane script still is
        self.write('scripts/build-frontier-localnet-ext2-sbf.sh', 'cargo-build-sbf --features localnet-ext2-sbf -- --locked\n'); self.named('shipped feature set `localnet-ext2-sbf` is not checked')

    def test_ci_keeps_the_poison_first_in_every_shipping_job(self):
        for name in ('program', 'frontier-program', 'frontier-node', 'frontier-wasm', 'frontier-wasm-reference', 'prize-program', 'exec-native'):
            self.sub_job(name, POISON, '        run: "true"\n'); self.named(f'job {name} does not poison')
        self.sub_job('frontier-wasm', POISON, POISON + '        continue-on-error: true\n'); self.named('may not be conditional or allowed to fail')
        self.sub_job('frontier-wasm', POISON, POISON + "        if: github.event_name == 'push'\n"); self.named('may not be conditional')
        # ci-throughput: only the path gate may stand on the job; any other job `if:` is refused
        self.sub_job('frontier-wasm', "    if: needs.changes.outputs.code == 'true'\n", "    if: github.event_name == 'push'\n"); self.named('may not be conditional')
        self.sub_job('frontier-wasm', "    if: needs.changes.outputs.code == 'true'\n", "    if: needs.changes.outputs.code == 'true' || false\n"); self.named('may not be conditional')
        self.sub_job('frontier-wasm', "    needs: changes\n", "    needs: [changes]\n"); self.named('may not be conditional')
        self.sub_job('frontier-wasm', 'poison rust\n', 'poison rust || true\n'); self.named('must start with')
        self.sub_job('frontier-wasm', 'poison rust\n', 'poison js\n'); self.named('must start with')
        self.sub_job('frontier-wasm', '      - uses: actions/checkout@v7\n', '      - uses: actions/checkout@v7\n      - name: early\n        run: scripts/build-wasm.sh --check\n'); self.named('"early" builds before the poison')
        self.sub_job('frontier-node', 'cargo fmt', 'git checkout -- .\n          cargo fmt'); self.named('a later step restores the checkout')
        self.sub_job('walletless-demo', 'flag-off.py same-tree dist dist-flag-off', 'flag-off.py same-tree dist dist'); self.named('does not compare the poisoned bundle')
        self.sub_job('walletless-demo', 'poison rust js', 'poison rust'); self.named('job walletless-demo: the poison step must start with')
        self.sub_job('frontier-program', ' devnet-playable-sbf ', ' '); self.named('shipped feature set `devnet-playable-sbf` is not checked')
        self.sub('scripts/build-frontier.sh', '""|trace|', '""|world4-sbf|trace|'); self.named('shipped feature set `world4-sbf` is not checked')
        self.write('scripts/build-frontier-world4-sbf.sh', 'cargo-build-sbf --features world4-lane-sbf -- --locked\n'); self.named('shipped feature set `world4-lane-sbf` is not checked')
        self.sub_job('frontier-previews', 'flag-off.py poison-bites ', 'flag-off.py '); self.named('no longer proves that the poison stops')


class Poison(Tree):
    def test_poison_replaces_every_source_only_in_ci_and_only_clean_files(self):
        code, out = self.run_script('poison')
        self.assertNotEqual(code, 0); self.assertIn('CI only', out)
        self.assertNotIn('POISON', self.read(EFFECTS))
        self.write(EFFECTS, self.read(EFFECTS) + '// my work\n')
        code, out = self.run_script('poison', 'rust', '--force')
        self.assertNotEqual(code, 0); self.assertIn('has changes; not touched', out); self.assertIn('// my work', self.read(EFFECTS))
        git(self.d, 'reset', '-q', '--hard')
        code, out = self.run_script('poison', 'rust', env={'CI': 'true'})
        self.assertEqual(code, 0, out)
        self.assertTrue(self.read(EFFECTS).startswith('compile_error!("WYLLS-FLAG-OFF-POISON'))
        self.assertTrue(self.read(CREATION).startswith('compile_error!("WYLLS-FLAG-OFF-POISON: creation-experimental'))
        self.assertEqual(self.read(PREVIEW), 'compile_error!("WYLLS-FLAG-OFF-POISON: ext-preview is merged OFF");\n')
        self.assertTrue(self.read(HERALD_CREATION).startswith('compile_error!("WYLLS-FLAG-OFF-POISON: creation-experimental'))
        self.assertTrue(self.read(VERIFY_RULES).startswith('compile_error!("WYLLS-FLAG-OFF-POISON: creation-experimental'))
        self.assertIn('#![cfg(feature = "creation-rules")]', self.read(VERIFY_TEST))  # (cfg'd out, not poisoned)
        self.assertEqual(self.read(VE_SRC), 'compile_error!("WYLLS-FLAG-OFF-POISON: ext-effects is test-only");\n')
        self.assertIn('#![cfg(feature = "ext-effects")]', self.read(VE_TEST))
        self.assertEqual(self.read(LANE_SRC), 'compile_error!("WYLLS-FLAG-OFF-POISON: ext-lane-experimental is localnet-only");\n')
        self.assertEqual(self.read(LANE_ABI_SRC), 'compile_error!("WYLLS-FLAG-OFF-POISON: ext-lane-experimental is localnet-only");\n')
        self.assertIn('#![cfg(feature = "ext-lane")]', self.read(LANE_TEST))
        self.assertIn('#![cfg(feature = "creation-experimental")]', self.read(PARITY))  # (the test crate stays: it is cfg'd out)
        self.assertNotIn('POISON', self.read(CHAIN + 'flag.mjs'))
        code, out = self.run_script('poison', 'rust', 'js', env={'CI': 'true'})
        self.assertEqual(code, 0, out)
        names = sorted(os.listdir(os.path.join(self.d, CHAIN)))
        # (verify-pr331: at least these; a source a later ⑥ slice adds is poisoned too, without an edit here)
        self.assertLessEqual({'catalog.mjs', 'flag.mjs', 'linked.mjs', 'localchain.mjs', 'record.mjs'}, set(names))
        for n in names:
            self.assertIn('throw new Error("WYLLS-FLAG-OFF-POISON', self.read(CHAIN + n))

    def test_a_moved_source_fails_instead_of_poisoning_nothing(self):
        os.rename(os.path.join(self.d, EFFECTS), os.path.join(self.d, EFFECTS + '2'))
        code, out = self.run_script('poison', 'rust', env={'CI': 'true'})
        self.assertNotEqual(code, 0); self.assertIn('no such file', out)

    def test_poison_bites_needs_the_poison_message_and_a_failure(self):
        sh = lambda s: ('poison-bites', 'sh', '-c', s)
        code, out = self.run_script(*sh('echo WYLLS-FLAG-OFF-POISON; exit 1'))
        self.assertNotEqual(code, 0); self.assertIn('the tree is not poisoned', out)
        self.run_script('poison', 'rust', env={'CI': 'true'})
        self.assertEqual(self.run_script(*sh('echo WYLLS-FLAG-OFF-POISON >&2; exit 101'))[0], 0)
        for s in ('echo WYLLS-FLAG-OFF-POISON; exit 0', 'echo another error; exit 101'):
            code, out = self.run_script(*sh(s))
            self.assertNotEqual(code, 0); self.assertIn('the guard proves nothing', out)

    def test_same_tree(self):
        a, b = os.path.join(self.d, 'a'), os.path.join(self.d, 'b')
        for d in (a, b):
            os.makedirs(os.path.join(d, 's'))
            for i in range(120):
                with open(os.path.join(d, 's', f'{i}.js'), 'w') as f:
                    f.write(str(i))
        code, out = self.run_script('same-tree', a, b)
        self.assertEqual(code, 0, out); self.assertIn('120 files, byte-identical', out)
        with open(os.path.join(b, 's', '7.js'), 'w') as f: f.write('8')
        code, out = self.run_script('same-tree', a, b); self.assertNotEqual(code, 0); self.assertIn('differs: s/7.js', out)
        with open(os.path.join(b, 's', '7.js'), 'w') as f: f.write('7')
        with open(os.path.join(b, 'extra'), 'w') as f: f.write('')
        code, out = self.run_script('same-tree', a, b); self.assertNotEqual(code, 0); self.assertIn('differs: extra', out)
        os.remove(os.path.join(b, 'extra'))
        for d in (a, b):
            with open(os.path.join(d, 'copied.mjs'), 'w') as f: f.write('// WYLLS-FLAG-OFF-POISON')
        code, out = self.run_script('same-tree', a, b); self.assertNotEqual(code, 0); self.assertIn('carries the flag-off poison', out)
        os.makedirs(os.path.join(self.d, 'e1')); os.makedirs(os.path.join(self.d, 'e2'))
        code, out = self.run_script('same-tree', os.path.join(self.d, 'e1'), os.path.join(self.d, 'e2')); self.assertNotEqual(code, 0); self.assertIn('not a bundle', out)


if __name__ == '__main__':
    unittest.main(verbosity=2)
