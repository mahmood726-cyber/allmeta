const {test}=require('node:test'); const assert=require('node:assert/strict');
const {ReportingStandards}=require('../src/engine/reporting');
const {PSAEngine}=require('./lane-harness.cjs').harness();
const {HeadroomAnalysisEngine}=require('../src/engine/headroomAnalysis');
const {MultiStateModelEngine}=require('../src/engine/multiStateModel');
const {PartitionedSurvival}=require('../src/engine/frontierMeta');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,`${a} != ${b}`);
test('PSA prose uses current summary, WTP and currency; percentiles are per-draw',()=>{
 const summary=PSAEngine.prototype.computeSummary.call(Object.create(PSAEngine.prototype),[100,200],[1,1],[100,200],{wtp_thresholds:[10000]});
 const psa={summary,iterations:2,primary_wtp:10000,settings_snapshot:{currency:'USD'}};
 const report=new ReportingStandards();
 for(const text of [report.describePSAResults(psa),report.generateExecutiveSummary({settings:{currency:'USD'},strategies:{}},{psa})]) {
  assert.match(text,/USD 10,000/);assert.match(text,/100(?:\.0)?%/); assert.doesNotMatch(text,/30,000|credible interval|NA/);
 }
 const text=report.describePSAResults(psa); assert.match(text,/per-draw ICER/i);
 // Linear interpolation of the two ordered per-draw ratios.
 assert.match(text,/102.5/);assert.match(text,/197.5/);
});
test('PSA missing probability is unavailable, never invented zero',()=>{
 const text=new ReportingStandards().describePSAResults({summary:{},primary_wtp:10000});
 assert.doesNotMatch(text,/0\.0%/); assert.match(text,/unavailable/i);
});
for(const [dc,dq] of [[100,-1],[-100,1],[-100,-1],[100,1],[0,0]])test(`headroom decides by NMB for ${dc},${dq}`,()=>{
 const r=new HeadroomAnalysisEngine({maxIter:100}).sensitivityToPrice(()=>({cost:dc,qaly:dq,comparatorCost:0,comparatorQaly:0}),{},'price',[0,0],30000,0)[0];
 assert.equal(r.costEffective,30000*dq-dc>=0);near(r.nmb,30000*dq-dc);
 assert.equal(r.dominant,dc<=0 && dq>=0 && (dc<0 || dq>0));
 assert.equal(r.dominated,dc>=0 && dq<=0 && (dc>0 || dq<0));
});
function config(){return {states:[{name:'alive',initial:1},{name:'dead',initial:0,absorbing:true}],transitions:[],rewards:{alive:{cost:100,qaly:1}},timeHorizon:1.5,cycleLength:1,discountRateCosts:0,discountRateOutcomes:0};}
test('multi-state truncates the final reward interval',()=>{const r=new MultiStateModelEngine().run(config());near(r.totalCosts,100*1.5);near(r.totalQalys,1*1.5);near(r.perCycle.at(-1).time,1.5);});
test('multi-state final transition uses fractional duration',()=>{const c=config();c.transitions=[{from:'alive',to:'dead',rate:.2}];const r=new MultiStateModelEngine().run(c);near(r.stateTrace.at(-1)[0],Math.exp(-.2*1.5));});
test('multi-state refuses individually invalid initial probabilities',()=>{const c=config();c.states[0].initial=1.2;c.states[1].initial=-.2;assert.equal(new MultiStateModelEngine().validate(c).valid,false);assert.throws(()=>new MultiStateModelEngine().run(c),/initial/i);});
for(const halfCycleCorrection of [false,true])test('partitioned survival truncates final interval, HCC '+halfCycleCorrection,()=>{
 const seen=[];const curve=t=>{seen.push(t);return 1;};
 const r=new PartitionedSurvival().runPartitionedSurvival(curve,curve,1.5,1,{discountRate:0,halfCycleCorrection,utilities:{preProg:1,postProg:0},costs:{preProg:100,postProg:0}});
 near(r.totals.totalCost,100*1.5);near(r.totals.totalQALY,1.5);assert.ok(Math.max(...seen)<=1.5);
});
