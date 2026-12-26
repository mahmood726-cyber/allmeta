// Runs the transitivity page's own code (Load example + Run) in the repo's page harness; dumps full-precision results.
import { loadPage } from '../../hub/shared/tests/unit/helpers/page-vm.mjs';
import { writeFileSync } from 'node:fs';
const p = loadPage('transitivity/index.html', { shared: ['shared/transitivity-v1.js'], pick: s => /assessTransitivity/.test(s) });
p.fire('btn-example');
const T = p.ctx.__lastTransit, R = p.ctx.__lastRep;
const out = {
  source: p.el('f-transit').value, repSource: p.el('f-rep').value,
  transit: T.modifiers.map(m => ({ name: m.name, nodeMeans: m.nodeMeans, spread: m.spread, cv: m.cv, status: m.status })),
  rep: R.modifiers.map(m => ({ name: m.name, trialMean: m.trialMean, targetMean: m.targetMean, diff: m.diff, stdDiff: m.stdDiff, status: m.status }))
};
writeFileSync(new URL('./transitivity_page.json', import.meta.url), JSON.stringify(out, null, 1));
console.log(JSON.stringify(out.transit.map(m => [m.name, m.cv, m.status])), JSON.stringify(out.rep.map(m => [m.name, m.stdDiff, m.status])));
