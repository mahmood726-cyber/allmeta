import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { loadNmaPro, countsRow } from './helpers/nma-pro-vm.mjs';
const require = createRequire(import.meta.url);
const A = require('../../../../shared/analyse-my-data.js');
const P = require('../../../../shared/analysis-plan.js');
const N = require('../../../../shared/analysis-plan-network.js');
const NM = require('../../../../shared/nma-multiarm-v1.js');
const F = loadNmaPro()('FrequentistNMA');
const dir = new URL('../fixtures/rr-boundary/', import.meta.url);
const R = JSON.parse(readFileSync(new URL('reference.json', dir), 'utf8'));
const raw = readFileSync(new URL('armsc.csv', dir), 'utf8');
const table = A.parseTable(raw), det = A.detect(table);
const wide = A.parseTable(readFileSync(new URL('widec.csv', dir), 'utf8'));
const rows = wide.rows.map(r => countsRow(r[0], r[1], +r[2], +r[3], r[4], +r[5], +r[6]));
const close = (got, want, label, tol = 1e-6) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol, `${label}: page ${got}, R ${want}`);
const options = { reference: 'Incremental', effectMeasure: 'RR', estimator: 'REML', smallStudyCorrection: 'none', zeroCellCorrection: 'haldane' };
const read = (text, sm = 'RR') => { const t = A.parseTable(text); return N.read(t, A.detect(t), sm); };

test('RR oracle is tied to the exact supplied counts and labels', () => {
  assert.equal(createHash('md5').update(raw).digest('hex'), R.provenance.input_md5);
  assert.equal(table.rows.length, 26);
  const arms = new Map(table.rows.map(r => [JSON.stringify(r.slice(0, 2)), r.slice(2).map(Number)]));
  for (const s of rows) for (const i of [1, 2]) assert.deepEqual(arms.get(JSON.stringify([s.name, s['treatment'+i]])), [s['events'+i], s['n'+i]]);
  assert.deepEqual(new Set(rows.map(s => s.name)), new Set(R.contrasts.map(s => s.study)));
});

test('front-door RR retains all 12 review studies and matches every REML estimate and CI', () => {
  const plan = P.propose(P.design(table, det));
  for (const [key, val] of Object.entries({ measure: 'RR', reference: 'Incremental', model: 'random', estimator: 'REML' })) P.setOption(plan, 'main', key, val);
  const out = P.run(plan, table, det), main = out.results.find(r => r.id === 'main');
  assert.equal(out.k, R.k, JSON.stringify(main.warn));
  assert.equal(main.error, undefined);
  for (const e of R.effects.filter(e => e.treatment !== 'Incremental')) {
    const got = main.est.find(s => s.label === e.treatment);
    for (const [key, field] of [['mu','estimate'],['lo','lower'],['hi','upper']]) close(Math.exp(got[key]), e[field], `front ${e.treatment} ${field}`);
  }
  close(out.ctx.net().Q, R.Q, 'front Q');
});

test('NMA Pro RR matches the R model, including Orm, Q and the all-event variance', () => {
  const fit = F.analyze(rows, options);
  for (const e of R.effects) {
    const got = fit.effects.effects[e.treatment];
    for (const [key, field] of [['estimate','estimate'],['ci_lower','lower'],['ci_upper','upper']]) close(Math.exp(got[key]), e[field], `Pro ${e.treatment} ${field}`);
  }
  close(fit.heterogeneity.Q, R.Q, 'Pro Q');
  const i = fit.processed.findIndex(s => s.name === 'Abdelaziz 2024');
  const v = R.contrasts.find(s => s.study === 'Abdelaziz 2024').se ** 2;
  close(fit.processed[i].vi, v, 'all-event variance', 1e-12);
  close(fit.matrices.V[i][i], v, 'matrix uses the R variance, not a floor', 1e-12);
});

test('two-arm front-door RR leaves out only all-zero studies; OR still excludes all-event studies', () => {
  for (const b of R.boundary.RR) {
    const text = `study,treatment,events,n\n${b.id},A,${b.e1},${b.n1}\n${b.id},B,${b.e2},${b.n2}`;
    const r = read(text);
    if (b.id === 'both_zero') { assert.equal(r.S.length, 0); assert.match(r.notes.join(' '), /no events/); continue; }
    assert.equal(r.S.length, 1, b.id);
    const c = N.contrasts(r)[0];
    close(-c.est, b.yi, b.id+' front effect', 1e-12); close(c.se, b.se, b.id+' front SE', 1e-12);
    if (b.id.startsWith('both_all')) assert.equal(read(text, 'OR').S.length, 0);
  }
});

test('NMA Pro boundary contrasts agree with meta; metafor pairwise convention stays unchanged', () => {
  for (const sm of ['RR','OR','RD']) for (const b of R.boundary[sm]) {
    const got = F.calcEffects([countsRow(b.id, 'A', b.e1, b.n1, 'B', b.e2, b.n2)], sm, 'haldane')[0];
    close(got.yi, b.yi, `${sm} ${b.id} Pro effect`, 1e-12); close(got.se, b.se, `${sm} ${b.id} Pro SE`, 1e-12);
    const pairwise = A._escalcBinary(b.e1,b.n1-b.e1,b.e2,b.n2-b.e2,sm);
    close(pairwise.yi,b.escalc_yi,`${sm} ${b.id} metafor effect`,1e-12);
    close(pairwise.vi,b.escalc_vi,`${sm} ${b.id} metafor variance`,1e-12);
  }
});

test('multi-arm boundary RR contrasts use the pair-specific R rule', () => {
  for (const m of R.multi) {
    const csv = 'study,treatment,events,n\n'+m.arms.map(a => [a.study,a.treatment,a.events,a.n].join(',')).join('\n');
    const r = read(csv);
    const unsupported = m.model.result.error;
    if (unsupported) { assert.equal(r.S.length, 0); assert.match(r.notes.join(" "), /netmeta can fail on the zero arm variance/); }
    else assert.equal(r.S.length, 1, csv);
    const cs = N.contrasts(r);
    for (const b of unsupported ? [] : m.contrasts) {
      const got = cs.find(c => c.t1 === b.treatment1 && c.t2 === b.treatment2);
      close(-got.est,b.yi,'multi front effect',1e-12); close(got.se,b.se,'multi front SE',1e-12);
    }
    const ps = m.contrasts.map(b => { const a=m.arms.find(a=>a.treatment===b.treatment1), c=m.arms.find(a=>a.treatment===b.treatment2); return countsRow(a.study,a.treatment,a.events,a.n,c.treatment,c.events,c.n); });
    const effects=F.calcEffects(ps,'RR','haldane');
    effects.forEach((e,i)=>{close(e.yi,m.contrasts[i].yi,'multi Pro effect',1e-12);close(e.se,m.contrasts[i].se,'multi Pro SE',1e-12);});
    const matrices=F.buildMatrices(effects,'A',{effectMeasure:'RR',zeroCellCorrection:'haldane'});
    // Three pair variances uniquely determine their covariance, also for an all-event shared arm.
    close(matrices.V[0][1],(m.contrasts[0].se**2+m.contrasts[1].se**2-m.contrasts[2].se**2)/2,'multi Pro covariance',1e-12);
    if (!unsupported) {
      const base=m.model.base, expected=m.model.contrast_covariance;
      const extra=[0,2,4].map(i=>countsRow(base[i].study,base[i].treatment,base[i].events,base[i].n,base[i+1].treatment,base[i+1].events,base[i+1].n));
      const fit=F.analyze([...ps,...extra],{...options,reference:'A'});
      ['A','B','C'].forEach((t,i)=>{close(fit.effects.effects[t].estimate,expected.effects[i],'multi Pro '+t);close(fit.effects.effects[t].se,expected.se[i],'multi Pro SE '+t);});
      close(fit.heterogeneity.Q,expected.Q,'multi Pro Q');
      const allCsv=csv+'\n'+base.map(a=>[a.study,a.treatment,a.events,a.n].join(',')).join('\n');
      const front=NM.analyse(N.contrasts(read(allCsv)),{method:'REML',ref:'A'});
      assert.equal(front.ok,true,front.error);
      const ref=front.treatments.indexOf('A');
      ['A','B','C'].forEach((t,i)=>close(front.random.TE[front.treatments.indexOf(t)][ref],expected.effects[i],'multi front '+t));
    }

  }
});

test('existing contrast-input route independently reproduces the R target', () => {
  const fit = NM.analyse(R.contrasts.map(c => ({study:c.study,t1:c.treatment2,t2:c.treatment1,est:c.yi,se:c.se})),{method:'REML',ref:'Incremental',given:true});
  assert.equal(fit.ok,true,fit.error);
  const ref=fit.treatments.indexOf('Incremental');
  for(const e of R.effects) close(Math.exp(fit.random.TE[fit.treatments.indexOf(e.treatment)][ref]),e.estimate,'contrast '+e.treatment);
});
