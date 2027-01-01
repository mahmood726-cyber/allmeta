import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadHTA, CORE, readFixture } from './_hta_load.mjs';

const { SurvivalAnalysisEngine, GompertzDistribution, ExponentialDistribution, WeibullDistribution } =
  loadHTA(['engine/survival.js'], ['SurvivalAnalysisEngine', 'GompertzDistribution', 'ExponentialDistribution', 'WeibullDistribution']);
const ref = readFixture('hta-survival-boundary-waning-reference.json');
const engine = new SurvivalAnalysisEngine();
const copies = loadHTA([...CORE,'engine/evppi.js','engine/nma.js','engine/editorialRevisions.js',
  'engine/advancedStatistics.js','engine/partitioned_survival.js','engine/modelAveraging.js'],
  ['SurvivalModelSelection','BayesianModelAveraging','PartitionedSurvivalEngine','ModelAveragingEngine']);
const close = (got, expected, label) => assert.ok(Number.isFinite(got) && Math.abs(got-expected) <= 1e-6,
  `${label}: got ${got}, R ${expected}`);

test('H024 exact input: Gompertz shape 1e-16 has H(1)=1, not zero', () => {
  const r = ref.gompertz.find(r => r.a === 1e-16 && r.t === 1);
  const d = new GompertzDistribution(r.a,r.b);
  close(d.cumHazard(r.t),r.H,'H');
  close(d.survival(r.t),r.s,'S');
  close(d.density(r.t),r.density,'density');
});

test('H024 zero and near-zero shapes: survival, hazard, density and likelihood match R', () => {
  for (const r of ref.gompertz) {
    const d = new GompertzDistribution(r.a,r.b);
    for (const [method,key] of [['cumHazard','H'],['survival','s'],['hazard','h'],['density','density']])
      close(d[method](r.t),r[key],`${r.a},${r.t}: ${method}`);
    close(d.evalLogLikelihood(ref.events,r.a,r.b),r.ll,`${r.a}: logLik`);
    close(d.calculateLogLikelihood(ref.events),r.ll,`${r.a}: fitted logLik`);
  }
});

for(const name of Object.keys(copies)) test(`H024 Gompertz formula copy: ${name}`, () => {
  const engine = new copies[name]();
  for(const r of ref.copies) {
    const got = name === 'PartitionedSurvivalEngine' ? engine.gompertzSurvival(r.t,r.a,r.b)
      : name === 'ModelAveragingEngine' ? engine._survivalFunction('gompertz',{eta:r.a,b:r.b},r.t)
      : engine._survivalFunction(r.t,{shape:r.a,rate:r.b},'gompertz');
    close(got,r.s,`${name}: ${JSON.stringify(r)}`);
  }
});

test('H025 exact input: linear waning integrates the hazard, retaining accrued benefit', () => {
  const d = engine.applyHazardRatio(new ExponentialDistribution(1),.5,
    {waning:{startTime:1,endTime:3,pattern:'linear'}});
  for(const r of ref.waning.filter(r=>r.shape===1 && r.hr===.5 && r.pattern==='linear' && r.start===1)) {
    close(d.survival(r.t),r.s,`S(${r.t})`);
    close(d.hazard(r.t),r.hazard,`h(${r.t})`);
  }
});

test('H025 linear/exponential waning, beneficial/harmful HRs and Weibull baselines match independent integration', () => {
  for(const r of ref.waning) {
    const base = r.shape === 1 ? new ExponentialDistribution(1) : new WeibullDistribution(1,r.shape);
    const d = engine.applyHazardRatio(base,r.hr,{waning:{startTime:r.start,endTime:r.end,pattern:r.pattern}});
    const label = JSON.stringify(r);
    close(d.survival(r.t),r.s,`${label}: S`);
    close(d.cumHazard(r.t),r.H,`${label}: H`);
    if(r.hazard !== null) close(d.hazard(r.t),r.hazard,`${label}: h`);
  }
});

test('constant HR and pre-waning survival retain the original power transformation', () => {
  const base = new ExponentialDistribution(1);
  for(const hr of [.5,1,2]) for(const t of [0,.1,1,4]) {
    assert.equal(engine.applyHazardRatio(base,hr).survival(t),Math.pow(base.survival(t),hr));
    assert.equal(engine.applyHazardRatio(base,hr,{waning:{startTime:5,endTime:7,pattern:'linear'}}).survival(t),Math.pow(base.survival(t),hr));
  }
});

test('waning refuses invalid schedules or an unevaluable cumulative hazard', () => {
  const base = new ExponentialDistribution(1);
  for(const waning of [{startTime:1,endTime:1},{startTime:2,endTime:1},{startTime:-1,endTime:2},{startTime:0,endTime:Infinity},{startTime:0,endTime:2,pattern:'unknown'}])
    assert.throws(()=>engine.applyHazardRatio(base,.5,{waning}),/waning/i);
  const d = engine.applyHazardRatio({survival:()=>0,hazard:()=>1},.5,{waning:{startTime:1,endTime:3,pattern:'linear'}});
  assert.throws(()=>d.survival(2),/cumulative hazard/i);
});
