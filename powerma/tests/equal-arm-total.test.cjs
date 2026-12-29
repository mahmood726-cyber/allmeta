const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const els={},values={outcome:'continuous',alpha:.05,power:.8,ratio:1,i2:0,d2:0,md:.2,'sd-c':1,p0:.15,rrr:.2};
const c={document:{getElementById(id){return els[id]||=( {value:String(values[id]??''),style:{},innerHTML:'',addEventListener(){},insertAdjacentHTML(){}});},querySelector(){return null},addEventListener(){},readyState:'complete'},setTimeout(){}};c.window=c;vm.createContext(c);
for(const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g))if(m[1].includes('__almPowerMA'))vm.runInContext(m[1],c);
test('equal allocation total sums the two rounded arm sizes',()=>{const r=c.__almPowerMA('continuous',{alpha:.05,power:.8,ratio:1,md:.2,sdC:1});assert.equal(r.nPerArm,393);assert.equal(r.totalN,786);assert.match(els['tbl-body'].innerHTML,/>786</);});
