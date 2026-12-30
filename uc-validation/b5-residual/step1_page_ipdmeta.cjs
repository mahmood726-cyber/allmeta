// Step 1. Page engines only. (a) km-reconstructor's Guyot engine rebuilds two trials' arms from the stored
// digitised curves + at-risk tables; (b) IPD-Meta-Pro's own survival pipeline (buildValidatedSurvivalFeatureBundle,
// compareRMST, SurvivalAnalysis.coxPH / logRankTest ...) is run on the pooled pseudo-IPD of the two trials.
'use strict';
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..', '..');
const out = path.join(__dirname, 'out');
require(path.join(root, 'shared', 'km-guyot-v1.js'));
const G = globalThis.AlmKmGuyot;
const fx = JSON.parse(fs.readFileSync(path.join(root, 'km-reconstructor', 'tests', 'fixtures', 'b5-two-arm.json'), 'utf8')).pairs;
const TRIALS = ['radiation', 'sim3'];
const parse = t => t.trim().split('\n').map(l => l.split(',').map(Number));
const rows = [];
for (const id of TRIALS) {
  const p = fx.find(x => x.id === id);
  p.arm1.__a = 0; p.arm2.__a = 1;
  for (const a of [p.arm1, p.arm2]) {
    const pts = parse(a.curve_txt).map(r => ({ t: r[0], s: r[1] }));
    const risk = parse(a.risk_txt).map(r => ({ t: r[0], n: r[1] }));
    const res = G.reconstruct(pts, risk, NaN, a.maxy);
    for (const r of res.ipd) rows.push({ study: id, arm: a.__a, time: r.time, status: r.event });
    console.log(id, 'arm', a.__a, 'N', res.ipd.length, 'events', res.ipd.reduce((s, r) => s + r.event, 0));
  }
}
fs.writeFileSync(path.join(out, 'page_reconstructed_ipd.csv'), 'study,arm,time,status\n' + rows.map(r => `${r.study},${r.arm},${r.time},${r.status}`).join('\n') + '\n');

const { loadPage } = require(path.join(root, 'IPD-Meta-Pro', 'dev', 'tests', 'p60_page_loader.cjs'));
const pg = loadPage(path.join(root, 'IPD-Meta-Pro', 'ipd-meta-pro.html'));
const bad = pg.loaded.filter(b => b.status === 'threw');
console.log('script blocks threw:', bad.length, JSON.stringify(bad.slice(0, 3)));
const ipd = rows.map(r => ({ study_id: r.study, treatment: r.arm, time: r.time, event: r.status }));
pg.sandbox.__ipd = ipd;
const bundle = pg.run('buildValidatedSurvivalFeatureBundle(__ipd, {})');
const J = JSON.parse(JSON.stringify(bundle));
fs.writeFileSync(path.join(out, 'page_ipdmeta_bundle.json'), JSON.stringify(J, null, 1));
console.log('bundle keys', Object.keys(J), J.error || '');
// per-study direct calls to the page's own functions (same inputs the bundle used)
pg.sandbox.__rows = ipd;
const strat = JSON.parse(JSON.stringify(pg.run("ipdStratifiedRMST(__rows, {studyVar:'study_id', treatmentVar:'treatment', timeVar:'time', eventVar:'event'})")));
fs.writeFileSync(path.join(out, 'page_ipdmeta_stratified_rmst.json'), JSON.stringify(strat, null, 1));
console.log('ipdStratifiedRMST', JSON.stringify(strat));
const direct = {};
for (const id of TRIALS) {
  const sub = ipd.filter(r => r.study_id === id);
  pg.sandbox.__t = sub.filter(r => r.treatment === 1).map(r => ({ time: r.time, event: r.event }));
  pg.sandbox.__c = sub.filter(r => r.treatment === 0).map(r => ({ time: r.time, event: r.event }));
  pg.sandbox.__tau = strat.tau;
  pg.sandbox.__all = sub.map(r => ({ time: r.time, event: r.event, treatment: r.treatment }));
  const cmp = pg.run("compareRMST(__t, __c, __tau, {timeVar:'time', eventVar:'event'})");
  const cox = pg.run("SurvivalAnalysis.coxPH(__all.map(r=>r.time), __all.map(r=>r.event), __all.map(r=>[r.treatment]))");
  const km1 = pg.run("(function(){var k=calculateKaplanMeier(__t,'time','event',1e9);return {times:k.times,surv:k.survival}})()");
  const lr = pg.run("SurvivalAnalysis.logRankTest(__t.map(r=>r.time), __t.map(r=>r.event), __c.map(r=>r.time), __c.map(r=>r.event))");
  const wil = pg.run("calculateWeightedWilcoxonP(__t, __c, 'time', 'event')");
  const coxS = pg.run("Statistics.coxRegression(__all, 'time', 'event', 'treatment')");
  direct[id] = JSON.parse(JSON.stringify({ tau: strat.tau, rmst: cmp, logrank: lr, wilcoxon: wil, coxRegression: coxS, cox: { beta: cox.beta, se: cox.se, hr: cox.hr, pvals: cox.pvals }, kmTreated: km1 }));
}
fs.writeFileSync(path.join(out, 'page_ipdmeta_direct.json'), JSON.stringify(direct, null, 1));
console.log(JSON.stringify(J.studies.map(s => ({ study: s.study, n: s.n, ev: s.nEvents, rmst_diff: s.rmst_diff, se: s.se, logrank_p: s.logrank_p, wilcoxon_p: s.wilcoxon_p, schoenfeld_p: s.schoenfeld_p })), null, 1), 'tau', J.tau, 'landmarks', J.landmarks, 'horizon', J.horizon);
