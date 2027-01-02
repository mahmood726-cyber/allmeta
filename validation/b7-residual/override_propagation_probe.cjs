// Minimal demonstration that a strategy override of parameter `a` does not reach a derived base parameter b = 2*a.
const path=require('path');const root=path.resolve(__dirname,'../../HTA');
const {harness}=require(path.join(root,'tests/lane-harness.cjs'));const {MarkovEngine}=harness();const eng=new MarkovEngine();
const proj={version:'0.1',metadata:{id:'ov',name:'ov'},model:{type:'markov_cohort'},
 settings:{time_horizon:1,cycle_length:1,discount_rate_costs:0,discount_rate_qalys:0,half_cycle_correction:'start',currency:'GBP',starting_age:50},
 parameters:{a:{value:100},b:{value:'2 * a'}},
 states:{s:{label:'S',type:'transient',initial_probability:1,cost:'b',utility:1}},
 transitions:{ss:{from:'s',to:'s',probability:1}},strategies:{base:{label:'base',is_comparator:true},ov:{label:'ov',parameter_overrides:{a:300}}}};
const r=eng.runAllStrategies(proj);
console.log('one cycle, state cost = b = 2*a. base a=100 -> expect 200; override a=300 -> expect 600');
console.log('base cost',r.strategies.base.total_costs,'| override cost',r.strategies.ov.total_costs);
