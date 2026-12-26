// How the rehearsal's older and broken releases differ from the one that runs (rehearse.mjs otherReleases): file → its other text.
// test/release-files.test.mjs looks that every edit still finds its text: without that only a whole rehearsal would show it.
const UNITS = 'scripts/devnet/production/systemd';
/** The older one's residents do not know the option that this one's unit gives them: with the wrong unit they are dead. */
export const OLDER = Object.freeze({
  [`${UNITS}/wylls-ai-supervisor.service`]: (t) => t.replace(/ --stay-on-halt$/m, ''),
  'scripts/devnet/ai-supervisor.mjs': (t) => t.replace('/^--stay-on-halt', '/^--not-invented-yet'),
});
/** Its herald's unit fails before the program starts. */
export const BROKEN = Object.freeze({ [`${UNITS}/wylls-herald.service`]: (t) => t.replace(/^ExecStart=/m, 'ExecStartPre=/usr/bin/false\nExecStart=') });
/** The terms or the privacy page with an answer in each blank: a release with one left is refused (pageProblems in release-files.mjs), and the operator's answers are not the rehearsal's to wait for. */
export const filledIn = (html) => html.replace(/<mark data-blank[^>]*>[^<]*<\/mark>/g, 'made up');
