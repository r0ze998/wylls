// blanks.mjs REPO OUT : (the terms and the privacy page wait for the owner's words, and a release with a blank is refused: "made up", in this copy only.) OUT = the rule set hash, from the repository
import fs from 'node:fs';
const R = process.argv[2], { filledIn } = await import(`${R}/scripts/devnet/production/bootstrap/rehearsal/other-releases.mjs`), { PAGE_DIR } = await import(`${R}/scripts/devnet/production/release-files.mjs`);
for (const f of ['terms.html', 'privacy.html'].map((x) => `${R}/${PAGE_DIR}/${x}`)) if (fs.existsSync(f)) fs.writeFileSync(f, filledIn(fs.readFileSync(f, 'utf8')));
const { PRESETS } = await import(`${R}/permutation-gateway/client/src/frontier/abi-v2-presets.mjs`); fs.writeFileSync(process.argv[3], `${PRESETS.ruleset_hash_v3}\n`);
