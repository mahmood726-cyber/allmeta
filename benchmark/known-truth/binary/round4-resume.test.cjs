'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),vm=require('vm'),{EventEmitter}=require('events');
const source=fs.readFileSync(path.join(__dirname,'round4-native.cjs'),'utf8');
const arms=['rma_default','metabin_common','metabin_random','metabin_random_hk'];
const row=(rep,arm)=>`5001 ${rep} ${arm} 0 -1 1`;
function harness(initial){
 const files=new Map(Object.entries(initial)),spawned=[],generated=[];
 const key=p=>path.basename(p);
 const fakeFs={mkdirSync(){},existsSync:()=>true,readdirSync:()=>Object.keys(initial),readFileSync:p=>files.get(key(p)),
  writeFileSync:(p,text)=>files.set(key(p),text),renameSync:(a,b)=>{files.set(key(b),files.get(key(a)));files.delete(key(a));},
  openSync:(p,mode)=>{if(mode==='w')files.set(key(p),'');return p;},closeSync(){}};
 const cp={spawn:(...args)=>{spawned.push(args);const e=new EventEmitter();e.pid=1;queueMicrotask(()=>e.emit('exit',0));return e;}};
 const context={__dirname,console:{log(){},error(){}},process:{env:{RSCRIPT:'test-only'},exitCode:0},
  require:n=>n==='fs'?fakeFs:n==='path'?path:n==='child_process'?cp:n==='./round4-grid.cjs'?[{id:5001}]:n==='./sim.cjs'?{dataset:(c,rep)=>{generated.push(rep);return[{e1:1,n1:10,e0:2,n0:20}];}}:assert.fail('unexpected import '+n)};
 vm.runInNewContext(source,context);return{files,spawned,generated};
}
test('resume keeps complete native datasets and reruns only missing repetitions',async()=>{
 const full=arms.map(a=>row(1,a)),partial=row(2,arms[0]);
 const h=harness({'native-0.txt':['VERSIONS test',...full,partial,''].join('\n')});
 await new Promise(r=>setImmediate(r));
 assert.equal(h.spawned.length,1);assert.deepEqual(h.generated,Array.from({length:99},(_,i)=>i+2));
 assert.equal(h.files.get('native-0.txt'),['VERSIONS test',...full,''].join('\n'));
 assert.ok(h.files.has('native-1.csv'));assert.equal(h.files.get('native-1.txt'),'');
 assert.equal(h.files.get('native-1.csv').split('\n').filter(x=>x.startsWith('5001_001,')).length,0);
});
test('a finished grid starts no native process',()=>{
 const lines=['VERSIONS test'];for(let rep=1;rep<=100;rep++)lines.push(...arms.map(a=>row(rep,a)));
 const h=harness({'native-0.txt':lines.join('\n')+'\n'});
 assert.equal(h.spawned.length,0);assert.equal(h.generated.length,0);
});
test('a process killed before its header can resume without overwriting its shard',()=>{
 const h=harness({'native-0.txt':''});assert.equal(h.generated.length,100);assert.ok(h.files.has('native-1.csv'));
});
test('duplicate native records fail closed',()=>{
 assert.throws(()=>harness({'native-0.txt':['VERSIONS test',row(1,arms[0]),row(1,arms[0]),''].join('\n')}),/Duplicate native row/);
});
test('an unterminated final numeric row is rerun rather than treated as a complete answer',()=>{
 const h=harness({'native-0.txt':['VERSIONS test',...arms.map(a=>row(1,a))].join('\n')});
 assert.equal(h.generated.length,100);assert.equal(h.files.get('native-0.txt'),'VERSIONS test\n');
});
