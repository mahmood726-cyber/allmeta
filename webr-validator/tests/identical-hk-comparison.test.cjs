const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const c={AlmMaCore:require('../../shared/ma-core.js')};c.window=c;vm.createContext(c);
vm.runInContext(src.slice(src.indexOf('    function browserFit('),src.indexOf('    // ---- R script generation')),c);
vm.runInContext(src.slice(src.indexOf('    function compare('),src.indexOf('    function fmt(')),c);
test('identical effects agree with native R despite floating-point HK residuals',()=>{const b=c.browserFit(Array.from({length:3},()=>({est:.1,v:.2*.2})),'REML','knha');const r={estimate:.09999999999999995,se:0,ci_lb:.09999999999999995,ci_ub:.09999999999999995,tau2:0,I2:0,QE:0,pi_lb:.09999999999999995,pi_ub:.09999999999999995};assert.equal(c.compare(b,r).allMatch,true);});
test('tiny genuine effect and variance errors still fail',()=>{const b=c.browserFit([{est:1e-6,v:1e-14},{est:2e-6,v:2e-14},{est:3e-6,v:1e-14}],'REML','knha');for(const k of ['estimate','se','tau2'])assert.equal(c.compare(b,{...b,[k]:b[k]*1.1}).allMatch,false);});
