// Run from the repository root; uses repository fixtures and deterministic simulations only.
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { loadPage } from './helpers/page-vm.mjs';
import { loadHTA, CORE } from './_hta_load.mjs';
const require = createRequire(import.meta.url);
const AlmTail = require('../../../../shared/upper-tail.js');
const read = p => fs.readFileSync(p, 'utf8');
const p = loadPage('Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html', {
  shared: ['shared/upper-tail.js', 'shared/ma-core.js', 'shared/heterogeneity-ci.js'],
  pick: s => s.includes('function robustBayesianMA('),
  globals: { Plotly: { react() {}, newPlot() {} }, performance: { now: () => 0 } }
});
const legacyFit = p.ctx.robustBayesianMA;
let source = read('Pairwiseai/expert_upgrade_additions.js');
const end = source.lastIndexOf('})();');
source = source.slice(0, end) + ';globalThis.__robma=tcEnhancedRobustBayesianMA;' + source.slice(end);
vm.runInContext(source, p.ctx);
const sets = [
  {name: 'SGLT2_ACM repository fixture', y: [-0.20223491722553177,-0.07413054815017084,-0.06739831125951579,-0.11114279788131043,-0.1304143234987949], v: [0.007629289769856017,0.00901965105875003,0.004676593694537318,0.0053134145950846645,0.04044311573512411]},
  {name: 'eight simulated studies', y: [.3,.1,-.1,.2,.35,.05,-.05,.25], v: [.04,.03,.05,.04,.06,.03,.05,.04]}
];
for (let seed = 1; seed <= 27; seed++) {
  let state = seed;
  const u = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) + .5) / 4294967296;
  const y = [], v = [];
  for (let j = 0; j < 5 + seed % 12; j++) {
    const se = .1 + .3 * u(); v.push(se * se);
    y.push((seed % 7 - 3) * .1 + se * Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u()));
  }
  sets.push({name: `simulation ${seed}`, y, v});
}
// The legacy fallback and Blob worker use five effect models and two null models.
const appSource = read('Pairwiseai/app.js');
const workerAt = appSource.indexOf('function robustBayesianMAWorker(');
const blobAt = appSource.lastIndexOf('new Blob(["', workerAt);
const literal = appSource.slice(blobAt).match(/^new Blob\(\[("(?:[^"\\]|\\.)*")\]/)[1];
const worker = {self:{postMessage(){}}};
vm.runInNewContext(JSON.parse(literal) + ';this.fit=robustBayesianMAWorker;',worker);
for (const engine of ['fallback','worker']) for (const d of sets.slice(0,2)) sets.push({name:engine+' '+d.name,y:d.y,v:d.v,engine});
for (const d of sets) {
  const fit = d.engine === 'fallback' ? legacyFit : d.engine === 'worker' ? worker.fit : p.ctx.__robma;
  const r = fit(d.y, d.v);
  p.ctx.renderRoBMAResults(r);
  Object.assign(d, {bf10:r.bf10, models:r.models.map(m=>({bic:m.bic,hasEffect:m.hasEffect})), rendered:p.el('robmaResults').innerHTML});
  d.displayedBF = d.rendered.match(/BF₁₀<\/div>\s*<div class="stat-card__value">([^<]*)/u)?.[1];
  if (!d.displayedBF) throw Error('Missing rendered ModelAvg Bayes factor');
}
const z = [2,2.2,2.5,3,7,.5,1,-2.1];
const zr = p.ctx.zCurveAnalysis(z.map(yi=>({yi,sei:1})));
const t = loadPage('Truthcert1/TruthCert-PairwisePro-v1.0-production.html', {
  shared: ['shared/upper-tail.js','shared/ma-core.js','shared/heterogeneity-ci.js','Truthcert1/app.min.js'],
  pick:s=>s.includes('function pairwiseStudyYears('), globals:{Plotly:{},performance:{now:()=>0}}
});
vm.runInContext('AppState.settings.dataType="binary";AppState.settings.effectMeasure="RR";',t.ctx);
const rows = [[7,7,0,11],[10,10,3,29]];
rows.push([5,56,0,29]);
const es = t.ctx.pwUsable(t.ctx.convertToEffectSizes(rows.map(([events_t,n_t,events_c,n_c],index)=>({index,name:`S${index}`,valid:true,events_t,n_t,events_c,n_c})),'RR'));
const pool = t.ctx.calculatePooledEstimate(es.map(s=>s.yi),es.map(s=>s.vi),t.ctx.estimateTau2(es.map(s=>s.yi),es.map(s=>s.vi),'DL').tau2);
const { NetworkMetaAnalysis, GRADEAutomationEngine } = loadHTA([...CORE,'engine/nma.js','engine/gradeAutomation.js'],['NetworkMetaAnalysis','GRADEAutomationEngine'],{AlmTail});
const arms = {s1:{A:40,B:20},s2:{C:30,A:45},s3:{C:35,B:15},s4:{C:28,B:22,A:50}};
const networks = [];
for (const multi of [false,true]) {
  const data = Object.entries(arms).flatMap(([study,arm])=>Object.entries(arm).filter(([t])=>multi||study!=='s4'||t!=='C').map(([treatment,events])=>({study,treatment,events,n:study==='s4'?120:100})));
  const e = new NetworkMetaAnalysis({method:'frequentist',model:'fixed',referenceArm:'A'});
  e.setData(data,'binary');
  const consistency = (await e.run()).consistency;
  const higher = e.calculatePScores();
  e.options.rankingDirection = 'lower';
  networks.push({multi,data,consistency,higher,lower:e.calculatePScores()});
}
const grade = new GRADEAutomationEngine();
const absolute = ['RR','OR','HR','RD'].map(measure=>({measure,estimate:measure==='RD'?.1:2,baselineRisk:.4})).map(d=>({...d,text:grade._formatAbsoluteEffect(d)}));
fs.writeFileSync(process.argv[2] || '.repair-r-displays.json',JSON.stringify({sets,z,zr,rows,es,pool,networks,absolute}));
console.log('Captured actual ModelAvg renderer and changed engine outputs.');

