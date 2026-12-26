// Runs the HTA page's own MarkovEngine (HTA/src, same vm harness the repo tests use) on models transcribed from heemod's own
// vignette "i_reproduction" (Reproducing exact results from DMHEE; Briggs' HIV model, and the total-hip-replacement model),
// plus markov_simple and a Well-Sick-Dead model, each under the page's three within-cycle settings (trapezoidal, start, end).
// Time mapping: heemod model_time t (t = 1..N) for a TRANSITION a_{t-1} -> a_t is the page's context cycle t-1; for a STATE VALUE
// applied to time point t ('end') it is page cycle t; for 'beginning' (heemod) a state value at model_time t is applied to a_{t-1}, page cycle t-1 -> cycle+1.
const path=require('path'),fs=require('fs');
const root=path.resolve(__dirname,'../../HTA');
const {harness}=require(path.join(root,'tests/lane-harness.cjs'));
const {MarkovEngine}=harness();
const eng=new MarkovEngine();
const clone=o=>JSON.parse(JSON.stringify(o));
const out={models:{}};

// ---------- DMHEE (Briggs HIV): states A,B,C,D; mono (zidovudine) vs comb (zidovudine+lamivudine), 20 cycles, cost discounted 6% (first=TRUE),
// life-years undiscounted; heemod vignette uses method="end". Combination: rr 0.509 for model_time<=2 (transition), lamivudine cost for model_time<=2 (state value).
const dm = {version:'0.1',metadata:{id:'dmhee',name:'DMHEE HIV (heemod vignette)'},model:{type:'markov_cohort'},
 settings:{time_horizon:20,cycle_length:1,discount_rate_costs:0.06,discount_rate_qalys:0,half_cycle_correction:'end',currency:'GBP',starting_age:50},
 parameters:{rr:{value:1},cost_lami:{value:0},
   cost_zido:{value:2278}},
 states:{A:{label:'A',type:'transient',initial_probability:1,cost:'2756 + cost_zido + cost_lami',utility:1},
         B:{label:'B',type:'transient',initial_probability:0,cost:'3052 + cost_zido + cost_lami',utility:1},
         C:{label:'C',type:'transient',initial_probability:0,cost:'9007 + cost_zido + cost_lami',utility:1},
         D:{label:'Dead',type:'absorbing',initial_probability:0,cost:0,utility:0}},
 transitions:{
   a_b:{from:'A',to:'B',probability:'350/1734*rr'},a_c:{from:'A',to:'C',probability:'116/1734*rr'},a_d:{from:'A',to:'D',probability:'17/1734*rr'},
   a_a:{from:'A',to:'A',probability:'1 - rr*(350+116+17)/1734'},
   b_c:{from:'B',to:'C',probability:'512/1258*rr'},b_d:{from:'B',to:'D',probability:'15/1258*rr'},b_b:{from:'B',to:'B',probability:'1 - rr*(512+15)/1258'},
   c_d:{from:'C',to:'D',probability:'437/1749*rr'},c_c:{from:'C',to:'C',probability:'1 - rr*437/1749'},
   d_d:{from:'D',to:'D',probability:1}},
 strategies:{mono:{label:'mono',is_comparator:true},comb:{label:'comb',parameter_overrides:{rr:'if(cycle <= 1, 0.509, 1)',cost_lami:'if(cycle <= 2, 2086.5, 0)'}}}};
// ---------- Hip replacement (second model of the same vignette): 5 states, 60 cycles, method="beginning", age/sex dependent mortality
// lookup (table transcribed from the vignette), Weibull revision hazard. utilities discounted 1.5%, costs 6%.
const hipLambda = Math.exp(-5.490935 + (-0.0367022)*60 + 0.768536*0);
const hip = {version:'0.1',metadata:{id:'hip',name:'Hip replacement (heemod vignette)'},model:{type:'markov_cohort'},
 settings:{time_horizon:60,cycle_length:1,discount_rate_costs:0.06,discount_rate_qalys:0.015,half_cycle_correction:'start',currency:'GBP',starting_age:61},
 parameters:{ lambda:{value:'exp(-5.490935 + (-0.0367022)*60 + 0.768536*0)'}, gamma:{value:'exp(0.3740968)'}, c_primary:{value:394},
   // heemod model_time t = page cycle + 1 for a transition; page 'age' = starting_age(61) + cycle = 60 + model_time = vignette age
   mr:{value:'if(age >= 85, 0.1548, if(age >= 75, 0.0535, if(age >= 65, 0.0193, if(age >= 55, 0.0067, 0.0026))))'},
   rr_t:{value:'1 - exp(lambda * (cycle ^ gamma - (cycle + 1) ^ gamma))'}},
 states:{P:{label:'PrimaryTHR',type:'transient',initial_probability:1,cost:'c_primary',utility:0},
         S:{label:'SuccessP',type:'transient',initial_probability:0,cost:0,utility:0.85},
         R:{label:'RevisionTHR',type:'transient',initial_probability:0,cost:5294,utility:0.30},
         Q:{label:'SuccessR',type:'transient',initial_probability:0,cost:0,utility:0.75},
         X:{label:'Death',type:'absorbing',initial_probability:0,cost:0,utility:0}},
 transitions:{p_s:{from:'P',to:'S',probability:'1 - 0.02'},p_x:{from:'P',to:'X',probability:0.02},
   s_s:{from:'S',to:'S',probability:'1 - rr_t - mr'},s_r:{from:'S',to:'R',probability:'rr_t'},s_x:{from:'S',to:'X',probability:'mr'},
   r_q:{from:'R',to:'Q',probability:'1 - 0.02 - mr'},r_x:{from:'R',to:'X',probability:'0.02 + mr'},
   q_r:{from:'Q',to:'R',probability:0.04},q_q:{from:'Q',to:'Q',probability:'1 - 0.04 - mr'},q_x:{from:'Q',to:'X',probability:'mr'},
   x_x:{from:'X',to:'X',probability:1}},
 strategies:{standard:{label:'standard',is_comparator:true},np1:{label:'np1',parameter_overrides:{rr_t:'1 - exp(lambda * exp(-1.344474) * (cycle ^ gamma - (cycle + 1) ^ gamma))',c_primary:579}}}};
// ---------- markov_simple and Well-Sick-Dead (as in validation/b7)
const ms = JSON.parse(fs.readFileSync(path.join(root,'reference-models/markov_simple/project.json'),'utf8'));
const B={version:'0.1',metadata:{id:'wsd',name:'Well-Sick-Dead'},model:{type:'markov_cohort'},
 settings:{time_horizon:20,cycle_length:1,discount_rate_costs:0.035,discount_rate_qalys:0.035,half_cycle_correction:'trapezoidal',currency:'GBP',starting_age:60},
 parameters:{p_ws:{value:0.15},p_wd:{value:0.02},p_sd:{value:0.12},c_well:{value:500},c_sick:{value:3000},c_trt:{value:0},u_well:{value:0.9},u_sick:{value:0.55}},
 states:{well:{label:'Well',type:'transient',initial_probability:1,cost:'c_well + c_trt',utility:'u_well'},
         sick:{label:'Sick',type:'transient',initial_probability:0,cost:'c_sick',utility:'u_sick'},
         dead:{label:'Dead',type:'absorbing',initial_probability:0,cost:0,utility:0}},
 transitions:{well_to_sick:{from:'well',to:'sick',probability:'p_ws'},well_to_dead:{from:'well',to:'dead',probability:'p_wd'},well_to_well:{from:'well',to:'well',probability:'1 - p_ws - p_wd'},
   sick_to_dead:{from:'sick',to:'dead',probability:'p_sd'},sick_to_sick:{from:'sick',to:'sick',probability:'1 - p_sd'},dead_to_dead:{from:'dead',to:'dead',probability:1}},
 strategies:{standard:{label:'Standard',is_comparator:true},new:{label:'New',parameter_overrides:{p_ws:0.09,c_trt:1200}}}};

// FINDING (not tuned): an override of parameter a does NOT reach a base parameter b defined as an expression in a (buildContext evaluates base
// expressions in STEP 2 before overrides in STEP 3). The vignette models therefore override the derived expressions (rr, cost_lami, rr_t) directly. See override_propagation_probe.cjs.
const methods={trapezoidal:'trapezoidal',start:'start',end:'end'};
// heemod's cost_lami = ifelse(model_time <= 2, 2086.5, 0) is a value of a CYCLE (model_time 1 and 2). The page evaluates state values at TIME POINTS, so the
// same two cycles of lamivudine are expressed per setting: 'end' time points 1,2 (cycle<=2 keeps it); 'start' time points 0,1 (cycle<=1); 'trapezoidal' weights
// 1/2,1,1/2 on time points 0,1,2, so the value is L,L,L/2 there (cycle<=1: L; cycle 2: L/2). The unmapped model (cycle<=2 everywhere) is kept as dmhee_unmapped.
const lamiMap={end:'if(cycle <= 2, 2086.5, 0)',start:'if(cycle <= 1, 2086.5, 0)',trapezoidal:'if(cycle <= 1, 2086.5, if(cycle <= 2, 2086.5 / 2, 0))'};
function runAll(id,proj,discOverride,mapFn){
  out.models[id]={};
  for(const [mname,hc] of Object.entries(methods)){
    const p=clone(proj); p.settings.half_cycle_correction=hc; if(mapFn) mapFn(p,mname);
    if(discOverride){p.settings.discount_rate_costs=discOverride.c;p.settings.discount_rate_qalys=discOverride.q;}
    const r=eng.runAllStrategies(p);
    const o={}; for(const [s,v] of Object.entries(r.strategies)) o[s]={total_costs:v.total_costs,total_qalys:v.total_qalys,life_years:v.life_years,warnings:v.warnings};
    const inc=r.incremental&&r.incremental.comparisons&&r.incremental.comparisons[0];
    out.models[id][mname]={strategies:o,incremental:inc?{inc_costs:inc.incremental_costs,inc_qalys:inc.incremental_qalys,icer:inc.icer}:null};
  }
}
const mapDm=(p,m)=>{p.strategies.comb.parameter_overrides.cost_lami=lamiMap[m];};
runAll('dmhee',dm,null,mapDm); runAll('dmhee_unmapped',dm); runAll('hip',hip); runAll('wsd',B);
// markov_simple is a single strategy
out.models.markov_simple={};
for(const [mname,hc] of Object.entries(methods)){const p=clone(ms);p.settings.half_cycle_correction=hc;const r=eng.run(p);out.models.markov_simple[mname]={strategies:{only:{total_costs:r.total_costs,total_qalys:r.total_qalys,life_years:r.life_years}},incremental:null};}
// no-discount variants of the vignette models, to separate within-cycle method from discounting convention
runAll('dmhee_nodisc',dm,{c:0,q:0},mapDm); runAll('hip_nodisc',hip,{c:0,q:0});
out.hipLambda=hipLambda;
fs.writeFileSync(path.join(__dirname,'hta_vignette_page_output.json'),JSON.stringify(out,null,1));
for(const id of Object.keys(out.models)) for(const m of Object.keys(out.models[id])){const s=out.models[id][m].strategies; console.log(id,m,Object.entries(s).map(([k,v])=>k+': c='+v.total_costs.toFixed(4)+' q='+v.total_qalys.toFixed(6)+(v.warnings&&v.warnings.length?' WARN '+v.warnings.length:'')).join(' | '));}
