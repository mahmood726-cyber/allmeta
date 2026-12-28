// Run from the checkout root before check-r.R. Its generated input can be removed afterwards.
const { writeFileSync } = require('node:fs');
const M = require('../multiverse-view.js');
const data = require('./spec-data.cjs');
const cases = Object.entries(data).map(([name, d]) => ({
  name, ...d, full: M.enumerateFull(d.studies, { minN: d.minN })
}));
writeFileSync('analyse-my-data/tests/r-input.json', JSON.stringify(cases));
console.log('Wrote local R input for ' + cases.reduce((n,d)=>n+d.full.specs.length,0) + ' specifications.');
