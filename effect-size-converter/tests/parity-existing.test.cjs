// Replay the existing R-derived Python fixture corpus without a browser or network.
// No expected numbers are added or re-generated here.
'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const {spawnSync}=require('node:child_process');
const parser=String.raw`
import ast,json,sys
from pathlib import Path
scope={}
def value(x):
    if isinstance(x,ast.Name): return scope[x.id]
    if isinstance(x,(ast.List,ast.Tuple)): return [value(y) for y in x.elts]
    if isinstance(x,ast.Dict): return {value(k):value(v) for k,v in zip(x.keys,x.values)}
    return ast.literal_eval(x)
for s in ast.parse(Path(sys.argv[1]).read_text(encoding='utf-8')).body:
    if isinstance(s,ast.Assign) and len(s.targets)==1 and isinstance(s.targets[0],ast.Name):
        try: scope[s.targets[0].id]=value(s.value)
        except (ValueError,KeyError,TypeError): pass
print(json.dumps({k:scope[k] for k in ['CASES','REFUSALS','FIELDS','FAMILY'] if k in scope}))
`;
for(const file of ['test_es_plus.py','test_es_plus_b2.py']) {
  const p=spawnSync('python',['-c',parser,path.join(__dirname,file)],{encoding:'utf8'});
  assert.equal(p.status,0,p.stderr);const corpus=JSON.parse(p.stdout);
  assert.ok(corpus.CASES.length>0);
  const context={window:{},document:{readyState:'loading',addEventListener(){}}};vm.createContext(context);
  for(const f of ['../../shared/effect-size-accuracy.js','../es-plus.js','../parity-b3.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,f),'utf8'),context);
  const engine=context.window.AlmEsPlus;
  const inputs=(m,vals)=>Object.fromEntries(vals.map((v,i)=>Array.isArray(v)?[v[0],v[1]===''?NaN:Number(v[1])]:[corpus.FIELDS[corpus.FAMILY[m]][i],v]));
  corpus.CASES.forEach(([m,vals,expected],i)=>test(`${file} existing R fixture ${i}: ${m}`,()=>{
    const r=engine.compute(m,inputs(m,vals));
    for(const [k,want] of Object.entries(expected)) {
      const got=k.startsWith('bt.')?r.bt[k.slice(3)]:r[{'ci.lb':'lb','ci.ub':'ub'}[k]||k];
      assert.ok(Math.abs(got-want)<=1e-9*Math.max(1,Math.abs(want)),`${k}: ${got} != ${want}`);
    }
  }));
  corpus.REFUSALS.forEach(([m,vals],i)=>test(`${file} existing refusal ${i}: ${m}`,()=>{
    assert.throws(()=>engine.compute(m,inputs(m,vals)),{name:'RangeError'});
  }));
}
