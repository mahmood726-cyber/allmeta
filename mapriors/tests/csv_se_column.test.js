// node mapriors/tests/csv_se_column.test.js [page]
// Requirement: a CSV column headed se / sei / stderr / sem holds a STANDARD ERROR of the mean, not an SD. The import
// used to read it as the SD (alias list sd: [... 'se','sei','stderr'...]), so the study was weighted by sd/sqrt(n) with
// the SE standing in for sd: every such study was too precise by a factor sqrt(n), with no warning.
// Rule (parser rule, Mahmood 9 Dec): the header names the quantity, so it is certain evidence; the SD is
// recovered as se*sqrt(n) and the import says so. An exact SD name wins over SE; an exact SE name wins over an SD word match.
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
// both an exact SD and an SE column: the exact SD name wins, including normalized spellings
for (const [sdh, seh] of [['Std. Dev.', 'Std. Error'], ['stddev', 'std_err'], ['std_dev', 'se'], ['Standard Deviation', 'Standard Error'], ['sd', 'se']]) {
  const q = api.csv('continuous', `trial,mean,${sdh},${seh},n\nA,10,4.92,0.7,100\n`);
  ok(q.studies.length === 1 && q.studies[0].sd === 4.92, `SD "${sdh}" beside SE "${seh}": sd column used (got ${q.studies.map(s => s.sd)})`);
}
{ const q = api.csv('continuous', 'trial,mean,Standard Deviation,n\nA,10,4.92,100\n');
  ok(q.studies.length === 1 && q.studies[0].sd === 4.92, '"Standard Deviation" header loads'); }
// ordinary columns whose letters happen to contain sd / std are not an SD
for (const [col, val] of [['first_dose', 20], ['patients_dosed', 97], ['last_date', 2019], ['trials design', 2], ['USD', 3]]) {
  let q = api.csv('continuous', `trial,${col},mean,se,n\nA,${val},10,0.5,100\n`);
  ok(q.studies.length === 1 && near(q.studies[0].sd, 5), `"${col}" beside se: sd from se (got ${q.studies.map(s => s.sd)})`);
  q = api.csv('continuous', `trial,mean,${col},Std. Error,n\nA,10,${val},0.5,100\n`);
  ok(q.studies.length === 1 && near(q.studies[0].sd, 5), `"${col}" beside Std. Error: sd from se (got ${q.studies.map(s => s.sd)})`);
  q = api.csv('continuous', `trial,mean,${col},n\nA,10,${val},100\n`);
  api.run('clearAll();'); q = api.csv('continuous', `trial,mean,${col},n\nA,10,${val},100\n`);
  ok(q.studies.length === 0, `"${col}" alone is not an sd column: nothing loaded`);
}
ok(api.csv('continuous', 'trial,Mean,stdDev,n\nA,10,4.92,100\n').studies[0]?.sd === 4.92, 'camelCase stdDev is an sd');
ok(api.csv('continuous', 'trial,mean,Std Deviation,n\nA,10,4.92,100\n').studies[0]?.sd === 4.92, 'Std Deviation is an sd');
// order: exact SD, exact SE, one SD word, one SE word; ambiguity at a word-match step refuses
{ let q = api.csv('continuous', 'trial,age_mean,age_sd,mean,sd,n\nA,60,9,10,5,100\n');
  ok(q.studies[0]?.sd === 5 && q.studies[0].mean === 10, 'exact "sd" beats age_sd (got ' + q.studies.map(s => s.sd) + ')');
  q = api.csv('continuous', 'trial,mean,baseline_sd,sd,n\nA,10,9,5,100\n');
  ok(q.studies[0]?.sd === 5, 'exact "sd" beats baseline_sd');
  q = api.csv('continuous', 'trial,mean,age_se,se,n\nA,10,9,0.5,100\n');
  ok(q.studies[0] && near(q.studies[0].sd, 5), 'exact "se" beats age_se (got ' + q.studies.map(s => s.sd) + ')');
  q = api.csv('continuous', 'trial,mean,control_sd,se,n\nA,10,4.92,0.7,100\n');
  ok(q.studies[0] && near(q.studies[0].sd, 7) && /control_sd/.test(api.getById('csvImportNotice').textContent) && /not used/.test(api.getById('csvImportNotice').textContent), 'control_sd beside exact se: se used (superseded rule), notice says control_sd not used');
  api.run('clearAll();'); q = api.csv('continuous', 'trial,age_sd,mean,se,n\nA,9,10,0.5,100\n');
  ok(q.studies[0] && near(q.studies[0].sd, 5), 'age_sd beside exact se: sd 5 from se');
  api.run('clearAll();'); q = api.csv('continuous', 'trial,mean,control_sd,treated_sd,se,n\nA,10,4,5,0.5,100\n');
  ok(q.studies[0] && near(q.studies[0].sd, 5), 'two SD-word columns beside exact se: se used, no refusal');
  api.run('clearAll();'); q = api.csv('binary', 'trial,events,n,age_mean,age_sd,bmi_sd\nA,3,10,60,9,4\n');
  ok(q.studies.length === 1 && q.studies[0].events === 3 && q.studies[0].n === 10, 'binary file with two unused SD-like columns loads');
  api.run('clearAll();'); q = api.csv('continuous', 'trial,mean,standard_error_flag,n\nA,10,2,100\n');
  ok(q.studies.length === 0, '"standard_error_flag" is not an SE column (got ' + q.studies.map(s => s.sd) + ')');
  api.run('clearAll();'); q = api.csv('continuous', 'trial,mean,se,n\nA,10,1e308,100\nB,10,0.5,100\n');
  ok(q.studies.length === 1 && /too large/.test(q.status), 'se 1e308: row refused with a message, not counted as imported (' + q.status + ')');
  api.run('clearAll();'); q = api.csv('continuous', 'trial,mean,se,n\nA,10,0.5,100\n');
  ok(!/\.\.$/.test(api.getById('csvImportNotice').textContent), 'notice does not end with ..');
  api.run('clearAll();'); q = api.csv('binary', 'trial,deaths,n\nA,3,10\n');
  ok(q.studies.length === 0 && !/events .*not a number/.test(api.getById('csvImportNotice').textContent + q.status), '"trial" is not read as the events column');
  api.run('clearAll();'); q = api.csv('continuous', 'trial,mean,control_sd,treated_sd,n\nA,10,4,5,100\n');
  ok(q.studies.length === 0 && /control_sd/.test(api.getById('csvImportNotice').textContent) && /treated_sd/.test(api.getById('csvImportNotice').textContent), 'two SD-word candidates: refused, both named');
  api.run('clearAll();'); q = api.csv('continuous', 'trial,mean,control_std_err,treated_std_err,n\nA,10,.4,.5,100\n');
  ok(q.studies.length === 0 && /refused/.test(api.getById('csvImportNotice').textContent), 'two SE-word candidates: refused');
  q = api.csv('continuous', 'trial,mean,control_std_err,n\nA,10,0.5,100\n');
  ok(q.studies[0] && near(q.studies[0].sd, 5) && /control_std_err/.test(api.getById('csvImportNotice').textContent), 'one SE-word candidate: converted, named');
  for (const h of ['sd1', 'SDs']) { q = api.csv('continuous', `trial,mean,${h},n\nA,10,4.92,100\n`);
    ok(q.studies[0]?.sd === 4.92, `"${h}" loads as SD as on main`); } }
// unclear SE-like headers are never an SD; whole-word short aliases
for (const h of ['std_err_1', 'std_err_of_mean', 'Std. Error (arm 1)', 'std_error_flag']) {
  api.run('clearAll();'); const q = api.csv('continuous', `trial,mean,${h},n\nA,10,2,100\n`);
  const t = api.getById('csvImportNotice').textContent;
  if (h === 'std_err_of_mean') ok(q.studies[0] && near(q.studies[0].sd, 20), `"${h}" is a clear SE (got ${q.studies.map(s => s.sd)})`);
  else ok(q.studies.length === 0 && /refused/.test(t) && t.includes(h), `"${h}" is not read as SD: refused and named`);
}
{ api.run('clearAll();'); let q = api.csv('continuous', 'trial,mean,std_err_1,sd,n\nA,10,2,4,100\n');
  ok(q.studies[0]?.sd === 4, 'std_err_1 beside sd: sd used');
  api.run('clearAll();'); q = api.csv('binary', 'record_id,events,n\nA,3,10\n');
  ok(q.studies[0]?.trial === 'A', '"record_id" is the study name (got ' + q.studies.map(s => s.trial) + ')');
  api.run('clearAll();'); q = api.csv('continuous', 'trial,sd,avg,N analysed\nA,4,10,100\n');
  ok(q.studies[0]?.n === 100 && q.studies[0].mean === 10, '"N analysed" is n, avg is mean');
  api.run('clearAll();'); q = api.csv('continuous', 'study,mean_change,sd_change,n_control\nA,1.5,4,100\n');
  ok(q.studies[0]?.n === 100 && q.studies[0].sd === 4 && q.studies[0].mean === 1.5, 'mean_change, sd_change, n_control load');
  api.run('clearAll();'); q = api.csv('binary', 'author,cases,participants\nA,3,10\n');
  ok(q.studies[0]?.n === 10 && q.studies[0].events === 3, 'participants is n');
  for (const nm of ['subjects', 'randomised', 'randomized']) { api.run('clearAll();'); q = api.csv('binary', `trial,events,${nm}\nA,3,10\n`); ok(q.studies[0]?.n === 10, `${nm} is n`); } }
{ api.run('clearAll();'); let q = api.csv('binary', 'study,n_events,n_total\nA,3,10\n');
  ok(q.studies[0]?.events === 3 && q.studies[0].n === 10, 'n_events/n_total: n is 10, not the events column (got ' + q.studies.map(s => s.n) + ')');
  api.run('clearAll();'); q = api.csv('binary', 'study,events,n_screened,n_randomised\nA,3,500,10\n');
  const t = api.getById('csvImportNotice').textContent;
  ok(q.studies.length === 0 && /refused/.test(t) && t.includes('n_screened') && t.includes('n_randomised'), 'two n-word columns, no exact n: refused and named');
  api.run('clearAll();'); q = api.csv('binary', 'study,events,n,n_screened\nA,3,10,500\n');
  ok(q.studies[0]?.n === 10, 'exact n beside n_screened: n used'); }
{ api.run('clearAll();'); const q = api.csv('continuous', 'trial,avg_effect,sd_of_mean,n\nA,10,5,100\n');
  ok(q.studies[0]?.mean === 10 && q.studies[0].sd === 5, 'sd_of_mean is the SD only; mean from avg_effect (got ' + q.studies.map(s => s.mean + '/' + s.sd) + ')'); }
console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
