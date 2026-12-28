// Run from the repo root, then run check-r.R. Only synthetic/page example data.
const fs = require('node:fs');
const path = require('node:path');
const RW = require('../rob-weighted.js');
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const effects = RW.parseEffects(JSON.parse(html.match(/const EXAMPLE_EFFECTS = (".*");/)[1])).rows;
const ratings = JSON.parse(html.match(/example: (".*"),/)[1]).split('\n')
  .filter(line => line && !line.startsWith('#')).map(line => {
    const [label, ...ratings] = line.split(/,\s*/); return { label, ratings };
  });
const examples = [{ name: 'page-example', domains: ['D1', 'D2', 'D3', 'D4', 'D5', 'Overall'],
  studies: RW.join(ratings, effects).studies }];
for (const n of [3, 6, 10, 20]) {
  for (const heterogeneity of [0, 0.4]) {
    examples.push({ name: `synthetic-${n}-${heterogeneity}`, domains: ['Overall'],
      studies: Array.from({ length: n }, (_, i) => ({ label: `Trial ${i + 1}`,
        ratings: [['low', 'some', 'high'][i % 3]],
        yi: 0.3 + (i % 3 === 2 ? 0.4 : 0) + heterogeneity * Math.sin(i * 2.3),
        vi: (0.08 + (i % 7) * 0.04) ** 2 })) });
  }
}
const cases = examples.flatMap(input => ['DL', 'REML'].map(method => {
  const weighted = RW.weightedSummary(input.studies, input.domains, { method });
  const strat = RW.stratify(input.studies, input.domains, { method });
  const prompt = RW.gradeSuggestion(weighted, strat);
  return { ...input, method, weighted, strat, prompt };
}));
fs.writeFileSync(path.join(__dirname, 'weighted-r-actual.json'), JSON.stringify(cases));
console.log(`Wrote ${cases.length} synthetic fits for independent R verification.`);
