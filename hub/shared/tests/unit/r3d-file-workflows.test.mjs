// Offline regression contracts: execute the application's own scripts/handlers with a stub DOM.
// node --test hub/shared/tests/unit/r3d-file-workflows.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {webcrypto} from 'node:crypto';
const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const read = p => readFileSync(new URL(p, root), 'utf8');
const inline = p => [...read(p).matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join('\n');
const between = (s,a,b) => { assert.ok(s.includes(a) && s.includes(b), 'source anchors exist'); return s.slice(s.indexOf(a),s.indexOf(b)); };
class LocalDate extends Date {
  constructor(...args) { super(...(args.length ? args : ['2031-01-01T01:30:00Z'])); }
  getFullYear(){return 2030;} getMonth(){return 11;} getDate(){return 31;}
}
function env(store = new Map()) {
  const nodes={}, blobs=[], downloads=[], timers=[], revoked=[], notices=[], pending=[];
  function el(id='') {
    return nodes[id] ||= {id,value:'',innerHTML:'',textContent:'',style:{},dataset:{},handlers:{},files:[],
      classList:{add(){},remove(){},toggle(){}},
      addEventListener(k,f){this.handlers[k]=f;}, getAttribute(){return '0';},setAttribute(){},
      appendChild(){},removeChild(){},remove(){},querySelectorAll(){return [];},
      click(){downloads.push(this.download);},reset(){}};
  }
  const c={console,Blob,Date:LocalDate,crypto:{randomUUID:()=> 'test-id'},
    document:{readyState:'complete',getElementById:el,getElementsByName:()=>[],querySelector:el,querySelectorAll:()=>[],createElement:()=>el('created-'+Object.keys(nodes).length),body:el('body'),addEventListener(){}},
    localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},
    URL:{createObjectURL:b=>{blobs.push(b);return 'blob:'+blobs.length;},revokeObjectURL:u=>revoked.push(u)},
    setTimeout:f=>{timers.push(f);return timers.length;},clearTimeout(){},
    FileReader:class {readAsText(f){pending.push(Promise.resolve(typeof f.text==='function'?f.text():f.text).then(t=>{this.result=t;return this.onload();}));}},
    navigator:{},location:{hash:'',origin:'http://127.0.0.1:8000',pathname:'/'},addEventListener(){},
    confirm:()=>true,alert:m=>notices.push(m)};
  c.window=c; vm.createContext(c);
  const run=s=>vm.runInContext(s,c);
  const click=id=>el(id).handlers.click.call(el(id));
  async function upload(id,obj){el(id).files=[{text:JSON.stringify(obj)}];assert.equal(typeof el(id).handlers.change,'function','file import handler exists');el(id).handlers.change.call(el(id));while(pending.length) await pending.shift();}
  return {c,nodes,el,run,click,upload,blobs,downloads,timers,revoked,notices,store};
}

test('F1 reporting-bias JSON retains all fields and imports through restore',async()=>{
  const p=env();p.run(read('shared/ma-core.js'));p.run(read('shared/egger.js'));p.run(inline('reporting-bias/index.html'));
  p.el('eff').value='0.2, 0.1\n0.3, 0.2';p.el('o-proto').value='Outcome A\nOutcome B';p.el('o-pub').value='Outcome A';
  p.run('resp = {w1:"yes"};');p.click('btn-json');
  const out=JSON.parse(await p.blobs[0].text());
  assert.equal(out.fields?.eff,p.el('eff').value);assert.equal(out.fields['o-proto'],p.el('o-proto').value);assert.equal(out.fields['o-pub'],'Outcome A');
  p.el('eff').value='';p.run('resp = {a4:"yes"};');await p.upload('file-import',out);
  assert.equal(p.el('eff').value,out.fields.eff);assert.equal(p.c.resp.w1,'yes');assert.equal(p.c.resp.a4,undefined);
  assert.equal(JSON.parse(p.store.get('reporting-bias-v1')).fields.eff,out.fields.eff);
  const saved=p.el('eff').value;await p.upload('file-import',{bad:true});assert.equal(p.el('eff').value,saved);assert.match(p.el('save-status').textContent,/could not|invalid|does not/i);
});

function board() {
  const p=env();Object.assign(p.c,{state:{entries:[]},importJson:p.el('importJson'),persistAndRender(){},offerUndo(){},notifyError:m=>p.notices.push(m)});
  p.run(between(inline('evidence-board/index.html'),'      document.getElementById("exportJson")','      // Another tab saved:'));
  return p;
}
test('F2 board import reports each clipping/reset and form limits match',async()=>{
  const p=board();await p.upload('importJson',{entries:[{title:'t'.repeat(501),source:'s'.repeat(1001),finding:'f'.repeat(5001),action:'a'.repeat(2001),type:'unknown',confidence:'unknown'}]});
  for(const [field,limit] of Object.entries({title:500,source:1000,finding:5000,action:2000})){
    assert.equal(p.c.state.entries[0][field].length,limit);
    assert.match(p.notices.join(' '),new RegExp(field,'i'));
    assert.match(read('evidence-board/index.html'),new RegExp('id="'+field+'Input"[^>]*maxlength="'+limit+'"'));
  }
  assert.match(p.notices.join(' '),/type.*reset/i);assert.match(p.notices.join(' '),/confidence.*reset/i);
});
test('F2 board export metadata, dated filename and deferred URL cleanup',async()=>{
  const p=board();p.click('exportJson');const out=JSON.parse(await p.blobs[0].text());
  assert.equal(out._schema,'evidence-board-v1');assert.equal(out._savedAt,'2031-01-01T01:30:00.000Z');
  assert.equal(p.downloads[0],'evidence-board-2030-12-31.json');assert.equal(p.revoked.length,0);p.timers.forEach(f=>f());assert.equal(p.revoked.length,1);
});

test('F3 PROSPERO filenames handle non-Latin and trailing punctuation and use local date',async()=>{
  const p=env();p.run(inline('prospero-templater/index.html'));
  for(const [title,slug] of [['研究','review'],['Title!!!','title'],['a'.repeat(59)+' !x','a'.repeat(59)]]){
    p.el('f1').value=title;p.click('btn-download-md');assert.equal(p.downloads.at(-1),slug+'-2030-12-31.md');
    assert.match(await p.blobs.at(-1).text(),/on 2030-12-31/);
  }
});
async function protocol(store){
  const p=env(store);p.run(read('shared/protocol-schema.js'));
  p.el('form').querySelectorAll=selector=>selector==='[data-sec]'?Object.values(p.nodes).filter(n=>n.dataset.sec):[];
  for(const sec of p.c.AlmProtocol.SCHEMA)for(const f of sec.fields)p.el('pf-'+sec.id+'-'+f.key).dataset={sec:sec.id,key:f.key};
  p.run(inline('protocols/index.html'));await new Promise(r=>setImmediate(r));return p;
}
test('F3 protocols generated date and all download dates use local date',async()=>{
  const p=await protocol();for(const id of ['btn-export-html','btn-export-md','btn-export-json']){p.click(id);assert.match(p.downloads.at(-1),/2030-12-31/);}
  assert.match(await p.blobs[0].text(),/on 2030-12-31/);
});
test('F5 protocols draft survives reload and Clear draft removes it',async()=>{
  const store=new Map();const p=await protocol(store);p.el('pf-admin-title').value='Saved protocol';
  p.el('form').handlers.input();p.timers.splice(0).forEach(f=>f());
  const q=await protocol(store);assert.equal(q.el('pf-admin-title').value,'Saved protocol');
  q.click('btn-clear');const r=await protocol(store);assert.equal(r.el('pf-admin-title').value,'');
  assert.match(read('protocols/index.html'),/>Clear draft<\/button>/);
});
test('F5 protocols storage failure is visible and leaves export usable',async()=>{
  const p=await protocol();p.c.localStorage.setItem=()=>{throw Error('full');};p.el('pf-admin-title').value='Unsaved protocol';
  p.el('form').handlers.input();p.timers.splice(0).forEach(f=>f());
  assert.match(p.el('draft-status').textContent,/not saved/i);p.click('btn-export-json');assert.equal(JSON.parse(await p.blobs[0].text()).admin.title,'Unsaved protocol');
});

function review(verification={ok:true,signed:true,chainValid:true,signatureValid:true}){
  const p=env();Object.assign(p.c,{state:{title:'研究',outputs:{},activeTab:'protocol'},STAGES:[{id:'protocol',name:'Protocol'},{id:'search',name:'Search'}],save(){},renderStages(){},renderNav(){},switchTab(){},showVerify(){},
    AlmReviewBundle:{verify:async()=>verification,sign:async proj=>({ok:true,signed:false,bundle:proj})}});
  p.run(between(inline('review-project/index.html'),'    function captureStage(','    function showVerify('));return p;
}
test('F4 verified bundle offers restore via stage capture, preserving unrelated stages',async()=>{
  const p=review();let offers=0;p.c.confirm=()=>{offers++;return true;};p.c.state.outputs.search={keep:true};
  await p.upload('file-open',{extra:{title:'Imported',stages:[{id:'protocol',output:{title:'Protocol data'}},{id:'unknown',output:{bad:true}}]}});
  assert.equal(offers,1);assert.equal(p.c.state.outputs.protocol?.title,'Protocol data');assert.equal(p.c.state.outputs.search.keep,true);assert.equal(p.c.state.outputs.unknown,undefined);
  p.click('btn-sign');await new Promise(r=>setImmediate(r));assert.equal(p.downloads[0],'imported-2030-12-31.reviewbundle.json');
});
test('F4 invalid signatures/chains and declined restore leave outputs unchanged; empty slug falls back',async()=>{
  for(const v of [{ok:false},{ok:true,chainValid:false},{ok:true,signed:true,chainValid:true,signatureValid:false}]){
    const p=review(v);p.c.confirm=()=>{assert.fail('must not offer restore');};await p.upload('file-open',{stages:[{id:'protocol',output:1}]});assert.deepEqual(p.c.state.outputs,{});
  }
  const p=review();p.c.confirm=()=>false;await p.upload('file-open',{extra:{stages:[{id:'protocol',output:1}]}});assert.deepEqual(p.c.state.outputs,{});
  p.c.state.outputs.protocol={};await p.click('btn-sign');assert.equal(p.downloads[0],'review-2030-12-31.reviewbundle.json');
});

function journal(studies, stamp={}) {
  const p=env();p.c.MaStudies={read:()=>studies};
  p.c.MaPooled={read:()=>[{pointEstimate:0.2,ciLo:0.1,ciHi:0.3,k:1,scale:'linear',...stamp}]};
  p.run(read('shared/ma-core.js'));p.run(read('synthesis-journal/synthesis-journal.js'));return p;
}
const article=(studies,stamp)=>journal(studies,stamp).el('article').innerHTML;
const contentHash=h=>h.match(/Content hash: (ALM-[a-f0-9]{16})\b/)?.[1];
test('F6 undated data says year not stated, independent of viewing year',()=>{
  const p=journal([{label:'A',est:0.2,se:0.1}]);
  const html=p.el('article').innerHTML;
  assert.match(html,/living dashboard\), year not stated\./);
  assert.match(html,/\u00a9 year not stated/);assert.doesNotMatch(html,/2030|Article ID/);
  p.c.Date=class extends Date {getFullYear(){return 2040;}};p.click('btnRefresh');
  assert.equal(p.el('article').innerHTML,html);
});
test('F6 source stamps supply the citation year; invalid dates do not',()=>{
  const a=[{label:'A',est:0.2,se:0.1}];
  for(const stamp of [{asOf:'2024-12-31T23:30:00-02:00'},{builtAt:'2024-02-29'}]) {
    const html=article(a,stamp);assert.match(html,/living dashboard\), 2024\./);assert.match(html,/\u00a9 2024/);
  }
  for(const asOf of ['', 'not a date', '2023-02-29', '2024-13-01'])
    assert.match(article(a,{asOf}),/living dashboard\), year not stated\./);
});
test('F6 64-bit content hash is deterministic, order independent and changes with content; PDF uses same article',()=>{
  const a=[{label:'A',est:0.2,se:0.1}],b=[{label:'B',est:0.3,se:0.1}];
  const p=journal(a),html=p.el('article').innerHTML;assert.ok(contentHash(html));
  assert.notEqual(contentHash(html),contentHash(article(b)));assert.equal(contentHash(html),contentHash(article(a)));
  assert.equal(contentHash(html),contentHash(article([{se:0.1,est:0.2,label:'A'}])));
  let printed;p.c.print=()=>{printed=p.el('article').innerHTML;};p.click('btnPrint');
  assert.equal(printed,html);assert.doesNotMatch(printed,/Article ID/);
});

test('F7 umbrella export deduplicates study IDs; duplicate labels warn without merging reviews',async()=>{
  const p=require('../../../../umbrella-overlap/tests/page-harness.cjs')();
  p.nodes['f-data'].value='A: x, x, y\nA: y, z';p.context.__almUmbrellaOverlap.run();p.nodes['btn-export'].handlers.click();
  const out=JSON.parse(await p.blobs[0].text());assert.equal(out.reviews.reduce((n,r)=>n+r.study_ids.length,0),out.result.nTotal);
  assert.equal(out.reviews.length,2);assert.match(p.nodes.result.innerHTML,/duplicate review label/i);assert.match(JSON.stringify(out),/duplicate review label/i);
});

test('F8 README feature claims match the actual pages',()=>{
  for(const app of ['revman-importer','prospero-templater']){
    const md=read(app+'/README.md');assert.doesNotMatch(md,/producedBy|Click.*Cite as|Click.*Verify in R|python -m pytest tests\//);
    const page=read(app+'/index.html');assert.doesNotMatch(page,/producedBy|>[^<]*Cite as|>[^<]*Verify in R/);
  }
  assert.match(read('revman-importer/README.md'),/ma-comparisons-v1/);assert.match(read('revman-importer/index.html'),/MaComparisons.write\(env\)/);
});


test('F4 actual signed and unsigned bundles restore through the page handler',async()=>{
  for(const signed of [true,false]){
    const p=review();p.c.crypto=webcrypto;p.c.TextEncoder=TextEncoder;
    if(signed)p.store.set('truthcert-hmac-key',webcrypto.randomUUID());
    p.run(read('shared/ma-studies-v1.js'));p.run(read('shared/truthcert-export.js'));p.run(read('shared/review-bundle.js'));
    p.c.state.outputs.protocol={question:'Test protocol'};p.c.state.title='Round trip';await p.click('btn-sign');
    const bundle=JSON.parse(await p.blobs[0].text());assert.equal(!!bundle.signature,signed);
    p.c.state.outputs={};p.c.state.title='Empty';await p.upload('file-open',bundle);
    assert.equal(p.c.state.outputs.protocol.question,'Test protocol');assert.equal(p.c.state.title,'Round trip');
  }
});

test('F2 valid older board JSON imports unchanged without a warning',async()=>{
  const p=board();const entry={id:'kept',title:'Title',type:'Review',confidence:'Low',source:'Source',finding:'Finding',action:'Action'};
  await p.upload('importJson',{entries:[entry]});assert.deepEqual(JSON.parse(JSON.stringify(p.c.state.entries)),[entry]);assert.deepEqual(p.notices,[]);
});

test('F5 older autosave restoration updates state and migrates to the specific draft key',async()=>{
  const p=env();p.run(read('shared/protocol-schema.js'));
  for(const sec of p.c.AlmProtocol.SCHEMA)for(const f of sec.fields)p.el('pf-'+sec.id+'-'+f.key).dataset={sec:sec.id,key:f.key};
  p.el('form').querySelectorAll=selector=>selector==='[data-sec]'?Object.values(p.nodes).filter(n=>n.dataset.sec):[];
  p.c.AlmAutosave={install(opts){p.el('pf-admin-title').value='Earlier draft';assert.equal(typeof opts.onRestore,'function');opts.onRestore();}};
  p.run(inline('protocols/index.html'));await new Promise(r=>setImmediate(r));p.click('btn-export-json');
  assert.equal(JSON.parse(await p.blobs[0].text()).admin.title,'Earlier draft');
  const q=await protocol(p.store);assert.equal(q.el('pf-admin-title').value,'Earlier draft');
});

test('F5 a shared protocol does not overwrite the local author draft',async()=>{
  const store=new Map([['protocols-draft-v1',JSON.stringify({admin:{title:'Local'}})]]);
  const p=env(store);p.c.location.hash='#p=shared';p.c.AlmUrlPack={unpack:async()=>({admin:{title:'Shared'}})};p.run(read('shared/protocol-schema.js'));
  p.run(inline('protocols/index.html'));await new Promise(r=>setImmediate(r));p.click('btn-export-json');
  assert.equal(JSON.parse(await p.blobs[0].text()).admin.title,'Shared');assert.equal(JSON.parse(store.get('protocols-draft-v1')).admin.title,'Local');
});

// Run the real Python generator with its real catalog inputs, only in a temporary directory.
test('F8 regeneration preserves corrected claims and restored auto blocks',()=>{
  for(const app of ['revman-importer','prospero-templater']) env().run(inline(app+'/index.html'));
  const script = `
import importlib.util, json, tempfile
from pathlib import Path
spec=importlib.util.spec_from_file_location('readmes','scripts/gen_app_readmes.py')
g=importlib.util.module_from_spec(spec);spec.loader.exec_module(g)
data=g._load_data(); out={}
with tempfile.TemporaryDirectory() as tmp:
 for app in ['revman-importer','prospero-templater']:
  p=Path(tmp)/app;p.write_text((g.ROOT/app/'README.md').read_text(encoding='utf-8'),encoding='utf-8')
  args=(p,app,data['catalog'][app],data['citations'].get(app,[]),data['hero'].get(app))
  lock={};g.process_readme(*args,lock,force=True);first=p.read_text(encoding='utf-8')
  assert g.process_readme(*args,lock)=='SKIP (no change)'
  out[app]=first
print(json.dumps(out))
`;
  const r=spawnSync('python',['-B','-c',script],{cwd:root,encoding:'utf8'});
  assert.equal(r.status,0,r.stderr);
  for(const [app,md] of Object.entries(JSON.parse(r.stdout))){
    assert.doesNotMatch(md,/producedBy|Click.*Cite as|Click.*Verify in R|python -m pytest tests\//);
    assert.equal((md.match(/ALM-AUTO-README-BEGIN/g)||[]).length,1);
    assert.equal(md,read(app+'/README.md'),'checked-in README must match regenerated output');
  }
});
