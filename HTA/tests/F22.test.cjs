const {test}=require('node:test');const assert=require('node:assert/strict');const {harness,project}=require('./lane-harness.cjs');
test('text report states effective engine age and discounts',()=>{
 const {HTAApp,MarkovEngine}=harness();const app=Object.create(HTAApp.prototype);const p=project();delete p.settings.discount_rate_costs;
 Object.assign(app,{project:p,engines:{markov_cohort:new MarkovEngine()}});
 const text=app.generateNICEReport();assert.match(text,/Starting Age: 50 years/);assert.match(text,/Discount Rate \(Costs\): 3.0%/);
});
test('report consumes EVPI and convergence fields and describes settings without compliance claims',()=>{
 const {HTAApp,MarkovEngine,PSAEngine}=harness();const app=Object.create(HTAApp.prototype);
 Object.assign(app,{project:project({starting_age:0,perspective:'Health system'}),engines:{markov_cohort:new MarkovEngine()},
  psaResults:{summary:{},iterations:200,convergence:new PSAEngine().checkConvergence(Array(200).fill(0),Array(200).fill(1),[],1)},
  evpiResults:{timeHorizon:10,optimalStrategy:'intervention'}});
 const text=app.generateNICEReport();
 assert.match(text,/Time Horizon: 10 years/);
 assert.match(text,/Starting Age: 0 years/);
 assert.match(text,/Cost Standard Error: \w+ 0.00/);
 assert.match(text,/QALY Standard Error: 0.000000/);
 assert.match(text,/Perspective: Health system/);
 assert.match(text,/6. CONFIGURED SETTINGS \(not a compliance assessment\)/);
 assert.doesNotMatch(text,/COMPLIANT|NaN|Cost CV:|QALY CV:/);
});
