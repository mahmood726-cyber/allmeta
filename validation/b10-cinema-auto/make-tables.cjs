// Prints the full domain tables for the fixture networks (markdown) and writes domain-tables.json.
// Ranges of equivalence are ILLUSTRATIVE user inputs (0.8-1.25 on the ratio scale; +/-0.2 for the HbA1c MD), not clinical recommendations.
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.resolve(__dirname, '..', '..');
const A = require(path.join(root, 'shared/cinema-auto.js')), E = require(path.join(root, 'shared/cinema-nma-engine.js'));
const R = JSON.parse(fs.readFileSync(path.join(root, 'tests/fixtures/b4-nma-inconsistency-reference.json'), 'utf8'));
const load = (f, n) => { const w = {}; vm.runInNewContext(fs.readFileSync(path.join(root, f), 'utf8'), { window: w }); return w[n]; };
const inco = load('nma-inconsistency/plus-examples.js', 'AlmIncoExamples'), nma = load('nma/example-datasets.js', 'NMA_EXAMPLES');
const senn = nma.Senn2013.data.split('\n').map(l => { const p = l.split(',').map(s => s.trim()); return [p[1], p[2], p[3], p[4], p[0]].join(','); }).join('\n');
const lr = { lo: Math.log(0.8), hi: Math.log(1.25) };
const nets = [
  ['Baker2009 COPD exacerbations, log OR (two-arm subset)', inco.find(e => e.id === 'Baker2009').text, lr, 'range 0.8-1.25 (ratio)'],
  ['Linde2015 depression remission, log OR (two-arm subset)', inco.find(e => e.id === 'Linde2015').text, lr, 'range 0.8-1.25 (ratio)'],
  ['Senn2013 diabetes HbA1c, MD %', senn, { lo: -0.2, hi: 0.2 }, 'range -0.2 to 0.2'],
  ['b4 netmeta fixture (4 treatments, 9 studies)', R.rows.map(r => [r.A, r.B, r.te, r.se, r.study].join(',')).join('\n'), { lo: -0.2, hi: 0.2 }, 'range -0.2 to 0.2']
];
const T = { none: 'No', some: 'Some', major: 'Major', null: 'n/a' };
const out = []; const json = [];
for (const [name, text, range, rtxt] of nets) {
  const rows = E.parse(text); const res = A.compute(E, rows, { range });
  json.push({ network: name, range, tauMethod: res.tauMethod, tau2: res.tau2, nStudies: res.nStudies, comparisons: res.comparisons });
  out.push(`### ${name}\n\n${res.nStudies} studies, ${res.comparisons.length} comparisons, ${rtxt}, tau² (${res.tauMethod}) = ${res.tau2.toFixed(4)}, PI df = ${res.piDf}, global p = ${Number.isFinite(res.global.p) ? res.global.p.toFixed(3) : 'NA'}\n`);
  out.push('| Comparison (a vs b) | Evidence | Effect (95% CI) | 95% PI | Imprecision | Heterogeneity | Incoherence (source, p) |\n|---|---|---|---|---|---|---|');
  for (const c of res.comparisons) out.push(`| ${c.key} | ${c.evidence} | ${c.est.toFixed(2)} (${c.ci.lower.toFixed(2)}, ${c.ci.upper.toFixed(2)}) | ${c.pi ? `(${c.pi.lower.toFixed(2)}, ${c.pi.upper.toFixed(2)})` : 'n/a'} | ${T[c.imprecision.rating]} | ${T[c.heterogeneity.rating]} | ${T[c.incoherence.rating]} (${c.incoherence.source}, ${Number.isFinite(c.incoherence.p) ? c.incoherence.p.toFixed(3) : 'NA'}) |`);
  out.push('');
}
fs.writeFileSync(path.join(__dirname, 'domain-tables.json'), JSON.stringify(json, null, 1));
fs.writeFileSync(path.join(__dirname, 'domain-tables.md'), out.join('\n'));
console.log(out.join('\n'));
