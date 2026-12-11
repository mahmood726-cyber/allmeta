const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
function harness(readSource) {
  const context = vm.createContext({console, performance, setTimeout, clearTimeout,
    document: {addEventListener() {}, getElementById(){return null;}, querySelectorAll(){return [];}}});
  context.window = context;
  const core = ['utils/kahan.js','utils/pcg32.js','utils/lifetable.js','utils/omanGuidance.js',
    'parser/expression.js','validator/schema.js','validator/semantic.js','validator/validator.js',
    'engine/markov.js','engine/psa.js','ui/outputFormat.js','ui/app.js'];
  for (const f of core.filter(f => f !== 'ui/outputFormat.js' || fs.existsSync(path.join(__dirname,'../src',f)))) vm.runInContext(readSource ? readSource(f) : fs.readFileSync(path.join(__dirname,'../src',f),'utf8'),context,{filename:f});
  return vm.runInContext('({HTAApp, MarkovEngine, PSAEngine, EVPICalculator, ExpressionParser, HTAValidator})',context);
}
function project(settings={}) {
  return {version:'0.1',metadata:{id:'synthetic',name:'Synthetic boundary test'},model:{type:'markov_cohort'},
    settings:{time_horizon:2,cycle_length:1,discount_rate_costs:0,discount_rate_qalys:0,...settings},
    parameters:{c:{value:1}},states:{alive:{label:'Alive',initial_probability:1,cost:'c',utility:1}},
    transitions:{},strategies:{control:{label:'Control',is_comparator:true},a:{label:'A',parameter_overrides:{c:2}}}};
}
module.exports = {harness,project};
