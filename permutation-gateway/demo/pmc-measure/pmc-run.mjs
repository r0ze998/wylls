// node permutation-gateway/demo/pmc-measure/pmc-run.mjs <on|off> <strategy> <seedFrom> <seedTo> <out.json> [nations=0,1,2,3,4,5]
import { writeFileSync } from 'node:fs';
import { game } from './pmc-base.mjs';
const [mode, strategy, a, z, out, nat = '0,1,2,3,4,5'] = process.argv.slice(2);
const nations = nat.split(',').map(Number), res = [];
const paths = { science: true, economy: true, exploration: true, diplomacy: true };
for (let seed = Number(a); seed <= Number(z); seed++) for (const nation of nations) {
  const t = Date.now();
  const sciOpts = strategy === 'science-mixed' ? { pre: [0, 3, 0] } : null;
  const r = await game({ nation, strategy: strategy === 'science-mixed' ? 'science' : strategy, sciOpts, turns: 220, seed, world: 'page', plots: true, pathPace: 'normal', mapChanges: mode === 'on' ? (process.env.PMC_SET ? JSON.parse(process.env.PMC_SET) : true) : false, ...paths });
  delete r.events; delete r.waves; if (r.dip) { delete r.dip.log; delete r.dip.sessions; } if (r.exp) delete r.exp.log;
  r.mode = mode; r.set = process.env.PMC_SET ?? null; r.plan = strategy; r.ms = Date.now() - t;
  res.push(r);
  console.log(`${mode} ${strategy} s${seed} ${r.nation} → ${r.result} ${r.by ?? ''} ${r.paths ?? ''} t${r.turns} [${(r.ms / 1000).toFixed(1)} s] mc=${JSON.stringify(r.mc)}`);
  writeFileSync(out, JSON.stringify(res));
}
