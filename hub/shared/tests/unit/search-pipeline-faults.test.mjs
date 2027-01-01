// Offline regression tests execute the pages' own JavaScript with a stub DOM.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const root = new URL('../../../../', import.meta.url);
const html = name => fs.readFileSync(new URL(name+'/index.html',root),'utf8');
function harness() {
 const els={}, store={}, messages=[];
 const el=id=>els[id] ||= {value:'',checked:false,textContent:'',innerHTML:'',style:{},addEventListener(){},getElementsByTagName(){return id==='results'?[el('tbody')]:[];}};
 const ctx=vm.createContext({document:{getElementById:el},window:{},console:{log:m=>messages.push(m)},localStorage:{getItem:k=>store[k]??null,setItem:(k,v)=>store[k]=v,removeItem:k=>delete store[k]},sessionStorage:{getItem:()=>null},AbortController,confirm:()=>true,alert:m=>messages.push(m)});
 return {ctx,el,store,messages,run:s=>vm.runInContext(s,ctx)};
}
function search() {
 const h=harness(); let s=html('search').match(/<script>\s*([\s\S]*?)<\/script>/)[1];
 s=s.replace('    attach();',`window.api={loadFromDesign,fetchEPMC,fetchCrossref,fetchOpenAlex,fetchCTgov,doSearch,doSnowball,renderResults,srEnvelope,setRecords:r=>records=r};`);
 h.run(s); h.api=h.ctx.window.api; h.dedup=h.ctx.window.__almSearch.dedup;
 h.el('f-query').value='test'; h.el('f-max').value='25'; return h;
}
const rec=(title,extra={})=>({title,source:'EuropePMC',authors:[],year:'2020',doi:'',abstract:'',...extra});
test('PICO splits and, leaves long phrases unquoted, makes C/O optional',()=>{
 const h=harness(),s=html('pico');
 h.run(s.slice(s.indexOf('    function val('),s.indexOf('    function drawWheel('))+'\nfunction drawWheel(){}');
 for(const [k,v] of Object.entries({frame:'PICOS',P:'adults with heart failure and reduced ejection fraction',I:'drug',C:'placebo',O:'mortality'}))h.el(k).value=v;
 h.run('render()'); assert.match(h.el('bool').textContent,/\(adults with heart failure and reduced ejection fraction\)/);
 h.el('P').value='head and neck cancer; foot and mouth';h.run('render()');assert.match(h.el('bool').textContent,/\(head and neck cancer OR "foot and mouth"\)/);
 assert.doesNotMatch(h.el('bool').textContent,/placebo|mortality/);
 h.el('optional-co').checked=true;h.run('render()');assert.match(h.el('bool').textContent,/placebo/);
});
test('Design default uses P/I and same long-term splitting rule',()=>{
 const h=search();h.store['sr-project-v1']=JSON.stringify({pico:{population:'adults with heart failure and reduced ejection fraction',intervention:'drug',comparator:'placebo',outcome:'mortality'}});
 h.api.loadFromDesign();assert.equal(h.el('f-query').value,'(adults with heart failure and reduced ejection fraction) AND (drug)');
});
test('fuzzy pairs stay visible and every merge names its survivor',()=>{
 const h=search();
 for(const [a,b] of [['older men','older women'],['Long-term','Short-term'],['systematic review','systematic review protocol']]) {
 const rs=[rec('Treatment outcomes after intensive therapy in adults with cardiovascular disease and hypertension in primary care: '+a),rec('Treatment outcomes after intensive therapy in adults with cardiovascular disease and hypertension in primary care: '+b)];
 h.dedup(rs);assert.equal(rs.filter(r=>!r.dup).length,2);assert.ok(rs.some(r=>r.possibleDuplicates?.length));
 h.api.setRecords(rs);h.api.renderResults();assert.match(h.el('tbody').innerHTML,/Possible duplicate/);
 }
 const rs=[rec('same',{id:'a',doi:'10.test/a'}),rec('other',{id:'b',doi:'10.test/a'})];h.dedup(rs);assert.equal(rs[1].dupOf,'a');
 h.api.setRecords(rs);h.api.renderResults();assert.match(h.el('tbody').innerHTML,/Merged with.*same/);
});
test('exact title needs year or nonempty first author and keeps meaningful words',()=>{
 const h=search();
 assert.equal(h.dedup([rec('Same title',{year:''}),rec('Same title',{year:''})]).filter(r=>!r.dup).length,2);
 assert.equal(h.dedup([rec('Same title'),rec('SAME TITLE.')]).filter(r=>!r.dup).length,1);
 assert.equal(h.dedup([rec('Same title',{year:'',authors:['Smith J']}),rec('Same title',{year:'',authors:['Smith J']})]).filter(r=>!r.dup).length,1);
 assert.equal(h.dedup([rec('Treatment with drug'),rec('Treatment without drug')]).filter(r=>!r.dup).length,2);
});
for(const [name,id,json] of [['fetchEPMC','epmc',{hitCount:100,resultList:{result:[{title:'one'}]}}],['fetchCrossref','crossref',{message:{'total-results':100,items:[{title:['one']}]}}],['fetchOpenAlex','openalex',{meta:{count:100},results:[{title:'one'}]}],['fetchCTgov','ctgov',{totalCount:100,studies:[{}]}]])test(name+' exposes total and capped warning',async()=>{
 const h=search();let url;h.ctx.fetch=async u=>(url=u,{ok:true,json:async()=>json});
 h.el('s-'+id).checked=true;await h.api.doSearch();await new Promise(setImmediate);
 assert.match(h.el('c-'+id).textContent,/showing 1 of 100/);assert.match(h.el('st-'+id).textContent,/limit|partial|not all/i);
 if(id==='ctgov')assert.match(url,/countTotal=true/);
});
test('snowball reports coverage and failures and labels citation records',async()=>{
 const h=search();h.api.setRecords(Array.from({length:26},(_,i)=>rec('seed '+i,{oaId:'W'+i,source:'OpenAlex'})));
 let n=0;h.ctx.fetch=async()=>{if(++n===2)throw Error('offline fixture failure');return {ok:true,json:async()=>n===1?{results:[{referenced_works:['W100']}]}:{results:[{id:'W200',title:'citation'}]}};};
 await h.api.doSnowball();await new Promise(setImmediate);assert.match(h.el('msg').innerHTML,/25 of 26/);assert.match(h.el('msg').innerHTML,/1 batch/);assert.match(h.el('msg').innerHTML,/6 of 26/);
 assert.ok(h.api.srEnvelope().records.some(r=>r.source==='Citation searching'));
});
test('search envelope carries raw per-source counts and removed duplicates',()=>{
 const h=search();h.api.setRecords(h.dedup([rec('one',{doi:'10.test/a'}),rec('one',{doi:'10.test/a',source:'Crossref'}),rec('citation',{source:'Citation searching'})]));
 const e=h.api.srEnvelope();assert.equal(e.perSource.EuropePMC,1);assert.equal(e.perSource.Crossref,1);assert.equal(e.perSource['Citation searching'],1);assert.equal(e.dupsRemovedInSearch,1);
});
test('AI key is masked and query hint is honest',()=>{
 assert.match(html('search'),/type="password" id="ai-key"/);assert.doesNotMatch(html('search'),/each maps boolean its own way/);
});
test('publication-type mappings require exact names',()=>{
 const s=html('search-translator'),h=harness();h.run(s.slice(s.indexOf('    const MESH_TO_EMTREE'),s.indexOf('    function countTokens('))+'\nthis.translate=translate;this.warnings=warnings;');
 const r=h.ctx.translate('"Randomized Controlled Trial"[pt] NOT "Non-randomized controlled trial"[pt]');
 assert.match(r.embase,/NOT 'Non-randomized controlled trial':ti,ab/);assert.ok(h.ctx.warnings.some(w=>w.includes('Unmapped publication type')));
});
function prisma(){const h=harness(),s=html('prisma-screen');h.run(s.slice(s.indexOf('    function effectiveTag('),s.indexOf('    function cohensKappa(')));return h;}
test('TA include is sought but not assessed or included',()=>{
 const h=prisma();const c=h.ctx.computeCounts([{tag1:'include',stage:'title_abstract'}]);assert.equal(c.sought,1);assert.equal(c.assessed,0);assert.equal(c.included,0);assert.equal(c.pendingRetrieval,1);
});
function prismaPush(records){const h=prisma(),s=html('prisma-screen');const start=s.indexOf('    function onPushPrisma('),end=s.indexOf('\n    function ',start+10);h.run(s.slice(start,end));h.ctx.readState=()=>({});h.ctx.parseRecords=()=>({records});h.ctx.blocked=()=>false;h.run('var PRISMA_FLOW_KEY="prisma-flow-v1";');return h;}
test('unresolved PRISMA decisions block push with a count',()=>{const h=prismaPush([{tag1:'',tag2:'',stage:'title_abstract'}]);h.ctx.onPushPrisma();assert.equal(h.store['prisma-flow-v1'],undefined);assert.match(h.messages.join(' '),/1 unresolved/);});
test('PRISMA push preserves existing counts when confirmation declined',()=>{const h=prismaPush([{tag1:'include',stage:'full_text'}]);h.store['prisma-flow-v1']='manual';h.ctx.confirm=()=>false;h.ctx.onPushPrisma();assert.equal(h.store['prisma-flow-v1'],'manual');});
function screenFn(h,name,next){const s=html('screen');h.run(s.slice(s.indexOf('    function '+name+'('),s.indexOf(next,s.indexOf('    function '+name+'('))));}
test('Screen consumes handoff only after saved import and preserves provenance',()=>{
 const h=harness();Object.assign(h.ctx,{S:{records:[],title:'',incTerms:[],excTerms:[]},addRecords:r=>h.ctx.S.records.push(...r),normalizeImported:r=>r,clean:s=>s,$:h.el,save:()=>true,toast:()=>{}});
 h.run('var SR_RECORDS_KEY="sr-records-v1",SR_PROJECT_KEY="sr-project-v1";');screenFn(h,'importFromSearch','    // ---- import flow');
 h.store['sr-records-v1']=JSON.stringify({records:[rec('one')],perSource:{EuropePMC:2},dupsRemovedInSearch:1});h.ctx.importFromSearch();
 assert.equal(h.store['sr-records-v1'],undefined);assert.equal(h.ctx.S.dupsRemovedInSearch,1);assert.equal(h.ctx.S.perSource.EuropePMC,2);
});
test('Screen PRISMA uses database/register provenance and search removals',()=>{
 const h=harness();Object.assign(h.ctx,{S:{records:[],perSource:{EuropePMC:2,'CT.gov':1},dupsRemovedInSearch:1},W:{flow:()=>({identified:2,duplicates:0,screened:2,reasons:{}})},workflowMessage:()=>{},dupsToCheck:()=>[]});h.run('var PRISMA_FLOW_KEY="prisma-flow-v1";');screenFn(h,'pushPrisma','    // ================= collaboration');h.ctx.pushPrisma();const p=JSON.parse(h.store['prisma-flow-v1']);assert.equal(p.db,2);assert.equal(p.reg,1);assert.equal(p.removed,1);
});

// Additional guards use synthetic records and the actual two-stage workflow.
const workflowSource=fs.readFileSync(new URL('screen/workflow.js',root),'utf8');
test('Design preserves quotes and parenthesized alternatives and can opt into C/O',()=>{
 const h=search();h.store['sr-project-v1']=JSON.stringify({pico:{population:'"heart and lung disease", adults',intervention:'aspirin (ASA, acetylsalicylic acid)',comparator:'usual care',outcome:'mortality'}});
 h.el('optional-co').checked=true;h.api.loadFromDesign();
 assert.match(h.el('f-query').value,/"heart and lung disease" OR adults/);
 assert.match(h.el('f-query').value,/aspirin \(ASA, acetylsalicylic acid\)/);
 assert.match(h.el('f-query').value,/AND \("usual care"\) AND \(mortality\)$/);
});
test('a missing source total is unknown, not fabricated from the fetched count',async()=>{
 const h=search();h.ctx.fetch=async()=>({ok:true,json:async()=>({resultList:{result:[{title:'one'}]}})});h.el('s-epmc').checked=true;
 h.api.doSearch();await new Promise(setImmediate);assert.equal(h.el('c-epmc').textContent,'showing 1 of unknown');
});
test('failed Screen save retains the Search envelope',()=>{
 const h=harness();Object.assign(h.ctx,{S:{records:[],title:'',incTerms:[],excTerms:[]},addRecords:r=>h.ctx.S.records.push(...r),normalizeImported:r=>r,$:h.el,save:()=>false,toast:()=>{}});
 h.run('var SR_RECORDS_KEY="sr-records-v1",SR_PROJECT_KEY="sr-project-v1";');screenFn(h,'importFromSearch','    // ---- import flow');
 const raw=JSON.stringify({records:[rec('one')],perSource:{EuropePMC:1},dupsRemovedInSearch:0});h.store['sr-records-v1']=raw;h.ctx.importFromSearch();assert.equal(h.store['sr-records-v1'],raw);
});
test('actual Search-to-Screen workflow separates citations and preserves search removals',()=>{
 const a=search();const rs=a.dedup([rec('Database paper',{id:'db',doi:'10.test/one'}),rec('Database paper',{id:'dup',source:'Crossref',doi:'10.test/one'}),rec('Registry',{id:'reg',source:'CT.gov'}),rec('Citation',{id:'cite',source:'Citation searching'})]);
 a.api.setRecords(rs);const env=a.api.srEnvelope();const h=harness();h.run(workflowSource);
 // workflow.js exposes its browser API on globalThis.
 h.ctx.W=h.ctx.ScreenWorkflow;
 Object.assign(h.ctx,{S:{records:[],title:'',incTerms:[],excTerms:[],mode:'single',stage:'ta',audit:[]},$ :h.el,clean:s=>String(s??''),freshId:()=> 'fixture-id',splitAuthors:()=>[],addRecords:r=>h.ctx.S.records.push(...r),save:()=>true,toast:()=>{},workflowMessage:m=>h.messages.push(m),dupsToCheck:()=>[]});
 screenFn(h,'dec','    function splitCSVLine(');
 h.run('var SR_RECORDS_KEY="sr-records-v1",SR_PROJECT_KEY="sr-project-v1",PRISMA_FLOW_KEY="prisma-flow-v1";');screenFn(h,'importFromSearch','    // ---- import flow');screenFn(h,'pushPrisma','    // ================= collaboration');
 h.store['sr-records-v1']=JSON.stringify(env);h.ctx.importFromSearch();assert.equal(h.ctx.S.records.length,3);
 for(const r of h.ctx.S.records){h.ctx.W.decide(h.ctx.S,r,'include','',{stage:'ta'});h.ctx.W.evidence(h.ctx.S,r,{retrieval:'retrieved'});h.ctx.W.decide(h.ctx.S,r,'include','',{stage:'ft'});}
 h.ctx.pushPrisma();const p=JSON.parse(h.store['prisma-flow-v1']);
 assert.equal(p.db,2);assert.equal(p.reg,1);assert.equal(p.removed,1);assert.equal(p.screened,2);assert.equal(p.assessed,2);assert.equal(p.citations,1);assert.equal(p.otherAssessed,1);assert.equal(p.reports,3);
 h.store['prisma-flow-v1']='hand entered';h.ctx.confirm=()=>false;h.ctx.pushPrisma();assert.equal(h.store['prisma-flow-v1'],'hand entered');
});

test('Design keeps newline-separated alternatives',()=>{
 const h=search();h.store['sr-project-v1']=JSON.stringify({pico:{population:'adults\nchildren',intervention:'drug'}});h.api.loadFromDesign();assert.equal(h.el('f-query').value,'(adults OR children) AND (drug)');
});

// Follow-up fixtures are constructed inputs, not research records.
for (const app of ['pico', 'search']) test(app + ' quotes long parenthesized synonym lists', () => {
 const h = app === 'search' ? search() : harness();
 const population = 'adults with type 2 diabetes (T2DM, NIDDM), hypertension';
 const intervention = 'aspirin (ASA, acetylsalicylic acid) or clopidogrel';
 if (app === 'search') {
  h.store['sr-project-v1'] = JSON.stringify({pico:{population,intervention}});
  h.api.loadFromDesign();
 } else {
  const s=html('pico');h.run(s.slice(s.indexOf('    function val('),s.indexOf('    function drawWheel('))+'\nfunction drawWheel(){}');
  h.el('frame').value='PICO';h.el('P').value=population;h.el('I').value=intervention;h.run('render()');
 }
 const result = app === 'search' ? h.el('f-query').value : h.el('bool').textContent;
 assert.ok(result.includes('"adults with type 2 diabetes (T2DM, NIDDM)" OR hypertension'), result);
 assert.ok(result.includes('"aspirin (ASA, acetylsalicylic acid)" OR clopidogrel'), result);
});
function parsedPrisma(text) {
 const h=prismaPush([]),s=html('prisma-screen');
 h.run(s.slice(s.indexOf('    function normTag('),s.indexOf('    function effectiveTag(')));
 h.ctx.readState=()=>({data:text});return h;
}
test('stage-free CSV includes are assessed and can push single-stage counts',()=>{
 const h=parsedPrisma('id,title,tag1,tag2\n1,Fixture include,include,include\n2,Fixture exclude,exclude,exclude');
 const parsed=h.ctx.parseRecords(h.ctx.readState().data);assert.equal(parsed.warnings.length,0);
 const c=h.ctx.computeCounts(parsed.records);assert.equal(c.pendingRetrieval,0);assert.equal(c.included,1);assert.equal(c.assessed,1);
 h.ctx.onPushPrisma();assert.equal(JSON.parse(h.store['prisma-flow-v1']).studies,1);
 h.store['prisma-flow-v1']='manual';h.ctx.confirm=()=>false;h.ctx.onPushPrisma();assert.equal(h.store['prisma-flow-v1'],'manual');
});
test('explicit TA or a full-text record makes TA includes pending',()=>{
 for(const csv of ['1,Fixture,include,,title_abstract','1,Fixture,include\n2,Other fixture,include,,full_text']) {
  const h=parsedPrisma(csv),c=h.ctx.computeCounts(h.ctx.parseRecords(csv).records);
  assert.equal(c.pendingRetrieval,1);h.ctx.onPushPrisma();assert.equal(h.store['prisma-flow-v1'],undefined);assert.match(h.messages.join(' '),/full-text assessment/);
 }
});
test('stage-free maybe still blocks push',()=>{
 const h=parsedPrisma('1,Fixture,maybe');h.ctx.onPushPrisma();assert.equal(h.store['prisma-flow-v1'],undefined);assert.match(h.messages.join(' '),/unresolved/);
});
for(const [a,b] of [['randomised','randomized'],['haemoglobin','hemoglobin'],['oedema','edema'],['paediatric','pediatric'],['anaemia','anemia'],['tumour','tumor'],['The effect of X','Effect of X'],['A trial','Trial'],['An intervention','Intervention']]) test('dedup equivalence: '+a,()=>{
 const h=search();
 const pair=extra=>[rec(a,{...extra,source:'EuropePMC'}),rec(b,{...extra,source:'Crossref'})];
 assert.equal(h.dedup(pair({})).filter(r=>!r.dup).length,1);
 assert.equal(h.dedup(pair({year:'',authors:['Fixture author']})).filter(r=>!r.dup).length,1);
 assert.equal(h.dedup(pair({year:'',authors:[]})).filter(r=>!r.dup).length,2);
 assert.equal(h.dedup([rec(a,{year:'2020',authors:['One']}),rec(b,{year:'2021',authors:['Two']})]).filter(r=>!r.dup).length,2);
});
test('dedup preserves with/without, no/not, and non- negation',()=>{
 const h=search();for(const [a,b] of [['with','without'],['no benefit','benefit'],['not effective','effective'],['non-randomised','randomized']])
 assert.equal(h.dedup([rec('Trial '+a),rec('Trial '+b)]).filter(r=>!r.dup).length,2);
});

test('single-stage CSV and JSON round trips preserve implicit stage',async()=>{
 const h=parsedPrisma('1,Fixture,include'),s=html('prisma-screen');
 h.run(s.slice(s.indexOf('    function onDownloadCsv('),s.indexOf('    // Load example and Import')));
 h.ctx.Blob=Blob;let blob;h.ctx.downloadBlob=b=>blob=b;h.ctx.onDownloadCsv();
 const csv=await blob.text();assert.equal(h.ctx.computeCounts(h.ctx.parseRecords(csv).records).included,1);
 h.run(s.slice(s.indexOf('    function onImportJson('),s.indexOf('    function ',s.indexOf('    function onImportJson(')+10)));
 let imported;h.ctx.replaceData=t=>imported=t;
 h.ctx.FileReader=class {readAsText(file){this.result=file.text;this.onload();}};
 h.ctx.onImportJson({name:'fixture.json',text:JSON.stringify({records:h.ctx.parseRecords('1,Fixture,include').records})});
 assert.equal(h.ctx.computeCounts(h.ctx.parseRecords(imported).records).included,1);
});

test('Search phrase quoting protects punctuation without double quoting',()=>{
 const h=harness(),s=html('search');h.run(s.slice(s.indexOf('    function quoteIfPhrase('),s.indexOf('    function expandQuery(')));
 for(const term of ['aspirin (ASA, acetylsalicylic acid)','x(y)','x,y','long phrase with five words (synonym)'])assert.equal(h.ctx.quoteIfPhrase(term),'"'+term+'"');
 assert.equal(h.ctx.quoteIfPhrase('"already quoted (synonym)"'),'"already quoted (synonym)"');
 assert.equal(h.ctx.quoteIfPhrase('long phrase with five words'),'long phrase with five words');
});
