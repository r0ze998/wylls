// fix-race-side-check-classic-hint-1223 (D-fix-demo-sideways-goal-card-overlap-1223-7): race-side-check.mjs is a check of
// the CLASSIC demo — its goal card has the race line from the first turn. Since solo-war-p6 a build made without
// `--default-mode classic` plays the WAR at the bare address; the war has no race line at the start, and the check then
// ran every view to its end: 112 FAIL lines ("R1 the race line is there", "R2 …", …), none of them naming the cause.
// This is the one question the check asks the page before it measures anything: which mode did it start in?
// Pure (no browser, no file): the page's own answer goes in, the words for the person at the terminal come out.

/** The build that race-side-check.mjs (and CI's walletless-demo job) expects. */
export const CLASSIC_BUILD = 'node build.mjs --out dist-pages --default-mode classic';

/**
 * `mode`: the page's `__wyllsDemo.mode` ({war, mode, defaultMode, …} — boot.mjs / warmode.mjs), or null when the page
 * has no such handle (a build from before solo-war-p6: classic only). `dir`: the --dir the check was given.
 * → null when the page started in the classic demo (the check goes on, unchanged); else the lines to print before
 * stopping (exit 2), naming `--default-mode classic`.
 */
export function modeProblem(mode, { dir = 'dist-pages' } = {}) {
  if (!mode || typeof mode !== 'object') return null;
  if (mode.war !== true && mode.mode !== 'war') return null;
  const dflt = mode.defaultMode ?? 'war';
  return [
    `race-side-check: the page in ${dir} started in WAR mode (the build's default mode: ${dflt}).`,
    'This check measures the race line of the CLASSIC demo\'s goal card; the war has no race line at the start,',
    'so every view would fail (R1 "the race line is there", then R2–R10) without saying why. Nothing was measured.',
    'Build the classic demo and run the check on it:',
    `  ${CLASSIC_BUILD}`,
    '  node race-side-check.mjs --dir dist-pages',
    '(CI\'s walletless-demo job builds dist-pages the same way: .github/workflows/ci.yml, "--default-mode classic".)',
  ];
}
