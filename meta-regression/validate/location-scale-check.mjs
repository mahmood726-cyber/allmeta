// Generate temporary input for location-scale-check.R, from this checkout's root:
// node meta-regression/validate/location-scale-check.mjs meta-regression/validate/.location-scale-check.json
import { readFileSync, writeFileSync } from 'node:fs';
import L from '../../shared/location-scale.js';
import { simulatedCases } from '../tests/location-scale-simulated.mjs';

const ref = JSON.parse(readFileSync(new URL('../../validation/location-scale-lrt/reference.json', import.meta.url), 'utf8'));
const cases = [...simulatedCases(), ...ref.cases.filter(c => ['simulated 24', 'simulated 30'].includes(c.id))];
const results = cases.map(input => {
  // The page accepts SE, then squares it to obtain vi.
  const c = { ...input, v: input.v.map(v => Math.sqrt(v) ** 2) };
  const X = c.x.map(x => [1, x]);
  const fit = L.fit(c.y, c.v, X, X), test = L.scaleTest(c.y, c.v, X, X, fit);
  return { ...c, fit, test };
});
writeFileSync(process.argv[2], JSON.stringify(results));
console.log(`Wrote ${results.length} synthetic fits for an independent R check.`);
