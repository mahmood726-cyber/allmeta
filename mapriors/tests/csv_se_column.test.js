// node mapriors/tests/csv_se_column.test.js [page]
// Requirement: a CSV column headed se / sei / stderr / sem holds a STANDARD ERROR of the mean, not an SD. The import
// used to read it as the SD (alias list sd: [... 'se','sei','stderr'...]), so the study was weighted by sd/sqrt(n) with
// the SE standing in for sd: every such study was too precise by a factor sqrt(n), with no warning.
// Rule (parser rule, Mahmood 9 Dec): the header names the quantity, so it is certain evidence; the SD is
// recovered as se*sqrt(n) and the import says so. A real sd column always wins over an se column.
// Expected values are the identity sd = se*sqrt(n) (the one RBesT/metafor use: se = sd/sqrt(n)), computed here
// independently of the page.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const page = path.resolve(process.argv[2] || path.join(__dirname, '..', 'index.html'));
const src = fs.readFileSync(page, 'utf8');
// reuse the minimal DOM of strict_cells.test.js: load its harness part (everything before the first check)
const h = fs.readFileSync(path.join(__dirname, 'strict_cells.test.js'), 'utf8');
const cut = h.indexOf('function csv(type, text)');
const end = h.indexOf('\n', h.indexOf('status: getById', cut)) + 1;
const harness = h.slice(0, end).replace("process.argv[2] || path.join(__dirname, '..', 'index.html')", JSON.stringify(page));
const api = new Function('require', '__dirname', 'process', harness + '\nreturn { csv, getById, run, studies };')(require, __dirname, process);
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL ' + m); } else console.log('ok   ' + m); };
const near = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));

for (const hdr of ['se', 'sei', 'stderr', 'SE', 'Std. Error', 'std error', 'std.error', 'stderr_mean', 'control_std_err', 'mean_stderr', 'baseline_standard_error']) {
  const r = api.csv('continuous', `trial,mean,${hdr},n\nA,10,0.5,100\nB,12,1,25\n`);
  ok(r.studies.length === 2 && near(r.studies[0].sd, 0.5 * 10) && near(r.studies[1].sd, 1 * 5), `header ${hdr}: sd = se*sqrt(n) (got ${r.studies.map(s => s.sd)})`);
  ok(/standard error/i.test(api.getById('csvImportNotice').textContent), `header ${hdr}: import says se was converted`);
}
let r = api.csv('continuous', 'trial,mean,sd,n\nA,10,5,100\n');
ok(r.studies[0].sd === 5 && api.getById('csvImportNotice').textContent === '', 'sd column read as sd, no notice');
r = api.csv('continuous', 'trial,mean,se,sd,n\nA,10,0.5,7,100\n');
ok(r.studies[0].sd === 7, 'sd column wins over se column');
r = api.csv('continuous', 'trial,mean,std_err,n\nA,10,0.5,100\n');
ok(r.studies.length === 1 && near(r.studies[0].sd, 5), 'std_err is a standard error, not an sd');
r = api.csv('binary', 'trial,events,n,response\nA,3,10,1\n');
ok(r.studies.length === 1 && r.studies[0].events === 3, 'binary file with a "response" column unaffected');
r = api.csv('continuous', 'trial,mean,se,n\nA,10,0.5,100\nB,11,abc,50\n');
ok(r.studies.length === 1 && /abc|not loaded/.test(r.status), 'bad se cell still named, row not loaded');
// both an SD and an SE column: the SD column is used (main's reading), whatever the SD header is called
for (const [sdh, seh] of [['Std. Dev.', 'Std. Error'], ['stddev', 'std_err'], ['std_dev', 'se'], ['control_sd', 'se'], ['Standard Deviation', 'Standard Error'], ['sd', 'se']]) {
  const q = api.csv('continuous', `trial,mean,${sdh},${seh},n\nA,10,4.92,0.7,100\n`);
  ok(q.studies.length === 1 && q.studies[0].sd === 4.92, `SD "${sdh}" beside SE "${seh}": sd column used (got ${q.studies.map(s => s.sd)})`);
}
{ const q = api.csv('continuous', 'trial,mean,Standard Deviation,n\nA,10,4.92,100\n');
  ok(q.studies.length === 1 && q.studies[0].sd === 4.92, '"Standard Deviation" header loads'); }
console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
