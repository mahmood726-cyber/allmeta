import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import H from '../../shared/nma-hammock.js';
import {fixtures, verify} from './review-oracle.mjs';
const folder = pathToFileURL(path.resolve(process.argv[2] || '.codex-scratch/hammock-adversarial') + path.sep), report = [];
fs.mkdirSync(folder, {recursive: true});
for (const f of fixtures) {
  try { report.push({fixture: f.id, pass: true, ...verify(H, f)}); }
  catch (e) { report.push({fixture: f.id, pass: false, error: e.message}); }
  const a = H.analyse(f.samples, {treatments: f.names, lowerIsBetter: f.lower, topHierarchies: 8});
  for (const variant of ['rank', 'treatment']) for (const highlight of ['none', 'frequency', 'metrics']) {
    const id = `${f.id}-${variant}-${highlight}`;
    fs.writeFileSync(new URL(`${id}.svg`, folder), H.render(a, {variant, highlight}));
    fs.writeFileSync(new URL(`${id}.json`, folder), JSON.stringify({analysis: a, variant, highlight}));
  }
  for (const [id, reduction] of [['top', a.topK({k: 1, metric: 'EV'})], ['subset', a.subset(f.names.slice(0, 2))]]) {
    fs.writeFileSync(new URL(`${f.id}-${id}.svg`, folder), H.render(reduction, {highlight: 'frequency'}));
    fs.writeFileSync(new URL(`${f.id}-${id}.json`, folder), JSON.stringify({analysis: reduction, variant: 'rank', highlight: 'frequency'}));
  }
}
fs.writeFileSync(new URL('numerical-report.json', folder), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));

if (report.some(r => !r.pass)) process.exitCode = 1;
