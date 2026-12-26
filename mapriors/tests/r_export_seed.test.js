// node mapriors/tests/r_export_seed.test.js [page]
// [B6] Requirement (KNOWN_BUGS_FOR_ALLMETA_LANE E8): every R script the page writes for RBesT (the "Export R Code"
// script of RBesT-model mode, exportR, also the appendix of that mode's report) sets a seed before gMAP(), so running it twice
// gives the same MAP prior and ESS. gMAP draws its MCMC seed from R's random number generator; on main no seed was
// set and two runs of the exported script gave robust Morita ESS 411.67 and 479.99.
'use strict';
const fs = require('fs'), path = require('path');
const page = path.resolve(process.argv[2] || path.join(__dirname, '..', 'index.html'));
const html = fs.readFileSync(page, 'utf8');
let pass = 0, fail = 0;
const ok = (name, cond, info) => { if (cond) pass++; else fail++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' :: ' + info)); };
// Every place that writes 'library(RBesT)' into a script must write set.seed(...) after it and before gMAP(.
const sites = [...html.matchAll(/library\(RBesT\)/g)].map(m => m.index);
// The report appendix in quick mode is now the metafor script of the analysis it reports, so one RBesT script is left.
ok('E0 the page writes one RBesT script (exportR)', sites.length === 1, 'found ' + sites.length);
sites.forEach((at, n) => {
  const seg = html.slice(at, html.indexOf('gMAP(', at));
  ok('E' + (n + 1) + ' RBesT script ' + (n + 1) + ' sets a seed before gMAP()', /set\.seed\(\s*\d+\s*\)/.test(seg), JSON.stringify(seg.slice(0, 160)));
});
console.log(pass + '/' + (pass + fail) + ' passed');
process.exit(fail ? 1 : 0);
