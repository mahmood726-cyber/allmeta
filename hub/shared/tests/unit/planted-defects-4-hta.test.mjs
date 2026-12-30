import test from 'node:test';
import assert from 'node:assert/strict';
import {loadHTA, CORE} from './_hta_load.mjs';
const {PartitionedSurvivalEngine:E} = loadHTA([...CORE,'engine/partitioned_survival.js'],['PartitionedSurvivalEngine']);
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} versus ${b}`);
const project={settings:{time_horizon:3,cycle_length:1,discount_rate_costs:0,discount_rate_qalys:0},
  parameters:{os_distribution:'exponential',os_params:{rate:0.2},pfs_distribution:'exponential',pfs_params:{rate:0.4},c_pfs:100,c_progressed:40,u_pfs:1,u_progressed:0.6}};

test('PD4 HTA: a fractional horizon includes its final cycle and extrapolation uses a ratio of years',()=>{
  const r=new E().run({...project,settings:{...project.settings,time_horizon:2.25}});
  assert.equal(r.cycles,3); assert.equal(r.trace.time.at(-1),3);
  assert.equal(r.extrapolation_info.extrapolation_ratio,2.25/2);
});
test('PD4 HTA: comparative costs, QALYs, life years, ICER and net benefit are intervention minus comparator',()=>{
  const r=new E().runComparative(project,{os_hr:0.6,pfs_hr:0.6,c_pfs:150},{}), a=r.intervention,b=r.comparator,d=r.incremental;
  near(d.costs,a.total_costs-b.total_costs); near(d.qalys,a.total_qalys-b.total_qalys); near(d.life_years,a.life_years-b.life_years);
  assert.ok(d.costs>0 && d.qalys>0 && d.life_years>0); near(d.icer,d.costs/d.qalys); near(d.nmb_20k,20000*d.qalys-d.costs);
});
test('PD4 HTA: exact 0.001 QALY contact remains inside the comparative materiality tolerance',()=>{
  // Exact-output dependency double isolates a decimal threshold from integration rounding.
  const e=new E(); e.run=(_,o)=>({total_costs:o.cost,total_qalys:o.qaly,life_years:1});
  const d=e.runComparative({}, {cost:1,qaly:0.001},{cost:0,qaly:0}).incremental;
  assert.equal(d.icer,null); assert.equal(d.dominance,'none');
});
test('PD4 HTA: a median at the horizon is reached, and an unreached median stays null',()=>{
  const e=new E(); near(e.findMedianSurvival(t=>1-t/4,2),2);
  assert.equal(e.findMedianSurvival(t=>1-t/4,1),null);
});
