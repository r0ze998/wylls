// test-gaps-30 (#420 follow-up): the verdict on one lockfile's `npm audit --json` report, as CI messages. Pure (no npm, no
// network): scripts/ci/audit-lockfile.mjs runs npm and prints this; scripts/ci/audit-lockfile.test.mjs drives it on fixtures.
//
// Why a verdict of its own: CI's receipt job ran a bare `npm audit --audit-level=moderate` as its LAST step, after the Rust
// build, and a new advisory (GHSA-37g9-w4hg-h9qr, ws, #420) turned every branch red with npm's full table and no hint which
// lockfile or what to run. A registry outage also exits 1 there, which reads the same as a finding. Here:
//   0 — nothing at or above the level (lower ones counted);
//   1 — a finding: one `::error` line per advisory (GHSA id, title, package, the lockfile's installed versions, the
//       vulnerable range, the fix command);
//   2 — the audit did not run (npm error report, not JSON, no `vulnerabilities`): fail closed, said as "not a finding".
export const LEVELS = Object.freeze(['info', 'low', 'moderate', 'high', 'critical']);
const rank = s => LEVELS.indexOf(String(s));

/** The versions the lockfile installs for `nodes` (npm audit's `node_modules/...` paths); unknown ones as '?'. */
function versionsOf(lock, nodes) {
  const pk = lock?.packages ?? {};
  return [...new Set((nodes ?? []).map(n => pk[n]?.version ?? '?'))];
}
const ghsa = url => /GHSA-[0-9a-z]{4}-[0-9a-z]{4}-[0-9a-z]{4}/i.exec(String(url ?? ''))?.[0] ?? null;

/**
 * `report`: the parsed `npm audit --json` output (or the raw text); `lock`: the parsed package-lock.json (installed
 * versions); `dir`: the package directory (for messages); `level`: the --audit-level. → { code, lines }.
 */
export function auditVerdict(report, { lock = null, dir = '.', level = 'moderate' } = {}) {
  const lockPath = `${dir.replace(/\/$/, '')}/package-lock.json`;
  const noRun = why => ({ code: 2, lines: [`::error file=${lockPath}::npm audit could not run for ${dir} (${why}). This is not a finding: the audit has no answer, so the job fails closed. Re-run the job; if it keeps failing, check registry.npmjs.org.`] });
  if (rank(level) < 0) return noRun(`unknown --audit-level ${JSON.stringify(level)}`);
  let j = report;
  if (typeof j === 'string') { try { j = JSON.parse(j); } catch { return noRun('its output is not JSON'); } }
  if (!j || typeof j !== 'object') return noRun('empty output');
  if (j.error) return noRun(String(j.message || j.error.summary || j.error.code || 'npm error').slice(0, 300));
  if (!j.vulnerabilities || typeof j.vulnerabilities !== 'object' || !j.metadata?.vulnerabilities) return noRun('no vulnerabilities report in its output');
  const lines = [];
  // every advisory (an object in `via`) at or above the level, once per GHSA/package
  const seen = new Set();
  for (const v of Object.values(j.vulnerabilities)) {
    for (const a of v.via ?? []) {
      if (!a || typeof a !== 'object' || rank(a.severity) < rank(level)) continue;
      const id = ghsa(a.url) ?? `npm advisory ${a.source}`, key = `${id} ${a.name}`;
      if (seen.has(key)) { continue; }
      seen.add(key);
      const ranges = v.via.filter(b => b && typeof b === 'object' && (ghsa(b.url) ?? `npm advisory ${b.source}`) === id).map(b => b.range);
      const installed = versionsOf(lock, v.nodes);
      const fix = v.fixAvailable === true ? `run \`npm audit fix --package-lock-only\` in ${dir} and commit package-lock.json`
        : v.fixAvailable && typeof v.fixAvailable === 'object' ? `the fix needs ${v.fixAvailable.name}@${v.fixAvailable.version}${v.fixAvailable.isSemVerMajor ? ' (a semver-major change: edit package.json)' : ''} in ${dir}`
          : 'npm found no fixed version: pin around it or record an exception';
      lines.push(`::error file=${lockPath}::${id} (${a.severity}) "${a.title}" in ${a.name} ${installed.join(', ')} — vulnerable ${[...new Set(ranges)].join(' || ')}. Fix: ${fix}. ${a.url ?? ''}`.trim());
    }
  }
  const m = j.metadata.vulnerabilities;
  const below = LEVELS.filter(l => rank(l) < rank(level) && m[l]).map(l => `${m[l]} ${l}`);
  // a count at or above the level with no advisory line (npm's shape changed): still a finding, said plainly
  const atOrAbove = LEVELS.filter(l => rank(l) >= rank(level)).reduce((n, l) => n + (Number(m[l]) || 0), 0);
  if (!lines.length && atOrAbove) lines.push(`::error file=${lockPath}::npm audit counts ${atOrAbove} vulnerabilit${atOrAbove === 1 ? 'y' : 'ies'} at or above ${level} in ${dir} but names no advisory; run \`npm audit\` in ${dir}.`);
  if (lines.length) return { code: 1, lines: [...lines, `npm audit ${dir}: ${lines.length} advisor${lines.length === 1 ? 'y' : 'ies'} at or above ${level}${below.length ? ` (also ${below.join(', ')}, below the level)` : ''}.`] };
  return { code: 0, lines: [`npm audit ${dir}: nothing at or above ${level}${below.length ? ` (${below.join(', ')} below it)` : ''}.`] };
}
