// Runs the HTA page's own MarkovEngine (HTA/src) headlessly (same vm harness the repo tests use) on markov_simple and a 3-state two-strategy model.
const path=require('path'),fs=require('fs');
const root=path.resolve(__dirname,'../../HTA');
const {harness}=require(path.join(root,'tests/lane-harness.cjs'));
const {MarkovEngine}=harness();
const base=JSON.parse(fs.readFileSync(path.join(root,'reference-models/markov_simple/project.json'),'utf8'));
const out={};
const eng=new MarkovEngine();
function summarize(r){return r;}
// Model A: markov_simple as shipped (trapezoidal half-cycle, 3.5% discount, 10 annual cycles)
out.markov_simple=eng.run(JSON.parse(JSON.stringify(base)));
// Model B: 3-state Well/Sick/Dead, two strategies (standard vs new), annual cycles, 20 years, 3.5% both, trapezoidal
const B={version:'0.1',metadata:{id:'wsd',name:'Well-Sick-Dead'},model:{type:'markov_cohort'},
 settings:{time_horizon:20,cycle_length:1,discount_rate_costs:0.035,discount_rate_qalys:0.035,half_cycle_correction:'trapezoidal',currency:'GBP',starting_age:60},
 parameters:{p_ws:{value:0.15},p_wd:{value:0.02},p_sd:{value:0.12},c_well:{value:500},c_sick:{value:3000},c_trt:{value:0},u_well:{value:0.9},u_sick:{value:0.55}},
 states:{well:{label:'Well',type:'transient',initial_probability:1,cost:'c_well + c_trt',utility:'u_well'},
         sick:{label:'Sick',type:'transient',initial_probability:0,cost:'c_sick',utility:'u_sick'},
         dead:{label:'Dead',type:'absorbing',initial_probability:0,cost:0,utility:0}},
 transitions:{well_to_sick:{from:'well',to:'sick',probability:'p_ws'},well_to_dead:{from:'well',to:'dead',probability:'p_wd'},well_to_well:{from:'well',to:'well',probability:'1 - p_ws - p_wd'},
   sick_to_dead:{from:'sick',to:'dead',probability:'p_sd'},sick_to_sick:{from:'sick',to:'sick',probability:'1 - p_sd'},dead_to_dead:{from:'dead',to:'dead',probability:1}},
 strategies:{standard:{label:'Standard',is_comparator:true},new:{label:'New',parameter_overrides:{p_ws:0.09,c_trt:1200}}}};
out.wsd=eng.runAllStrategies(JSON.parse(JSON.stringify(B)));
out.wsd_project=B;
const A0=JSON.parse(JSON.stringify(base)); A0.settings.discount_rate_costs=0; A0.settings.discount_rate_qalys=0;
out.markov_simple_nodisc=eng.run(A0);
const B0=JSON.parse(JSON.stringify(B)); B0.settings.discount_rate_costs=0; B0.settings.discount_rate_qalys=0;
out.wsd_nodisc=eng.runAllStrategies(B0);
fs.writeFileSync(path.join(__dirname,'hta_page_output.json'),JSON.stringify(out,null,1));
console.log(JSON.stringify(out.markov_simple,null,1).slice(0,1500));
console.log(JSON.stringify(out.wsd,null,1).slice(0,2500));
