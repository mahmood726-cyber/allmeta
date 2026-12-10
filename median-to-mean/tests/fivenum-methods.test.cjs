// B8: metafor::conv.fivenum methods beyond Luo/Wan/Shi -- hozo2005, wan2014, walter2007, bland2015, luo2016, shi2020,
// dist = "lnorm", test = TRUE/FALSE, transf -- for many studies with a Shi et al. (2023) skewness flag per study.
// R reference: tests/fixtures/fivenum-methods-oracle.json, written by tests/fixtures/fivenum-methods-oracle.R
// (R 4.5.1, metafor 4.8-0 in webR). Tolerance: |page - R| <= 1e-10 * max(1, |R|); NA must match NA.
// On origin/main the engine and the panel do not exist, so every test here fails.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const ROOT=path.resolve(__dirname,'..');
const oracle=require('./fixtures/fivenum-methods-oracle.json');
const TOL=1e-10;
const load=()=>({E:require(path.join(ROOT,'fivenum-engine.js')),B:require(path.join(ROOT,'fivenum-batch.js'))});
const same=(a,b,what)=>{
 if(b===null)return assert.ok(a!==a,what+': R gives NA, page gives '+a);
 assert.ok(Math.abs(a-b)<=TOL*Math.max(1,Math.abs(b)),what+': page '+a+' R '+b);
};
const byId=Object.fromEntries(oracle.studies.map(s=>[s.id,s]));

test('fixture covers all three summaries, n < 5, ties, no-case patterns and every implemented method',()=>{
 assert.match(oracle.source,/metafor 4\.8/);
 const ids=oracle.studies.map(s=>s.id).join(' ');
 for(const k of ['c1-','c2-','c3-','n-below-5','c3-q1-eq-median','c2-all-tied','no-case-q1-max'])assert.ok(ids.includes(k),k);
 const methods=new Set(oracle.runs.flatMap(r=>r.method));
 for(const m of ['default','hozo2005','wan2014','walter2007','bland2015','luo2016','shi2020'])assert.ok(methods.has(m),m);
});

for(const run of oracle.runs) test('conv.fivenum '+run.id+' (method '+run.method.join('/')+', dist '+run.dist+', test '+run.test+', transf '+run.transf+') matches R for '+run.rows.length+' studies',()=>{
 const {E}=load();
 const studies=run.rows.map(r=>Object.assign({},byId[r.id],{dist:run.dist}));
 const res=E.fivenumRows(studies,{method:run.method.length===1?run.method[0]:run.method,test:run.test,transf:run.transf});
 assert.deepEqual(res.warnings,run.warnings);
 run.rows.forEach((r,i)=>{
  const o=res.rows[i];
  for(const k of ['mean','sd','tval','crit'])same(o[k],r[k],r.id+' '+k);
  assert.equal(o.sig,r.sig,r.id+' sig');
 });
});

test('per-study dist vector (norm and lnorm in one call) matches R',()=>{
 const {E}=load(), m=oracle.mixed;
 const res=E.fivenumRows(m.studies.map((id,i)=>Object.assign({},byId[id],{dist:m.dist[i]})),{test:false});
 res.rows.forEach((o,i)=>{same(o.mean,m.mean[i],'mean '+i);same(o.sd,m.sd[i],'sd '+i);same(o.tval,m.tval[i],'tval '+i);});
});

test('convFivenum stops on an unordered row or a non-positive log-normal value with R\'s message',()=>{
 const {E}=load();
 const msg=id=>oracle.errors.find(e=>e.id===id).message;
 assert.throws(()=>E.convFivenum([{min:1,q1:2,median:3,q3:4,max:5,n:20},{min:1,q1:5,median:4,q3:6,max:9,n:20}]),e=>e.message===msg('unordered'));
 assert.throws(()=>E.convFivenum([{min:1,median:3,max:5,n:20,dist:'lnorm'},{min:0,median:4,max:9,n:20,dist:'lnorm'}]),e=>e.message===msg('lnorm-nonpositive'));
 assert.throws(()=>E.convFivenum([{min:1,median:3,max:5,n:20}],{method:'blue'}),/metaBLUE/);
});

test('Walter-Yao expected range: the QUADPACK dqagi port reproduces R integrate() for '+oracle.walter.n.length+' values of n',()=>{
 const {E}=load();
 oracle.walter.n.forEach((n,i)=>{
  const v=E.expectedRange(n), r=oracle.walter.value[i];
  assert.ok(Math.abs(v-r)<=1e-12*Math.max(1,Math.abs(r)),'n '+n+': page '+v+' R '+r);
 });
});

test('panel: CSV of studies -> per-study estimates and skewness flags, as R (hozo2005, test = TRUE)',()=>{
 const {B}=load();
 const run=oracle.runs.find(r=>r.id==='walter2007');
 const ids=['los-days','crp','age','c1-skew-n10','c3-q1-eq-median','n-below-5','no-case-q1-max'];
 const f=x=>x===null?'':String(x);
 const csv='study,n,min,q1,median,q3,max\n'+ids.map(id=>{const s=byId[id];return [id,s.n,f(s.min),f(s.q1),f(s.median),f(s.q3),f(s.max)].join(',');}).join('\n');
 const p=B.parseStudies(csv);
 assert.equal(p.rowErrors.length,0); assert.equal(p.studies.length,ids.length);
 const res=B.analyse(p.studies,{meanMethod:'walter2007',sdMethod:'walter2007',dist:'norm',test:false});
 res.rows.forEach((o,i)=>{
  const r=run.rows.find(x=>x.id===ids[i]);
  for(const k of ['mean','sd','tval','crit'])same(o[k],r[k],ids[i]+' '+k);
  assert.equal(o.flag,r.sig===null?'not assessed':r.sig?'significant skewness':'no significant skewness');
 });
 const row=id=>res.rows[ids.indexOf(id)];
 assert.match(row('crp').notes.join(' '),/Walter & Yao 2007 is not defined for the q1, median, q3 summary/);
 assert.match(row('n-below-5').notes.join(' '),/n < 5/);
 assert.match(row('no-case-q1-max').notes.join(' '),/no estimate/);
 // test = TRUE leaves significantly skewed studies without estimates but keeps the flag
 const t=B.analyse(p.studies,{meanMethod:'default',sdMethod:'default',dist:'norm',test:true});
 const sk=t.rows.find(r=>r.study==='c1-skew-n10');
 assert.equal(sk.sig,true); assert.ok(sk.mean!==sk.mean && sk.sd!==sk.sd);
 assert.match(sk.notes.join(' '),/significant skewness/);
 assert.match(B.toCSV(t),/"c1-skew-n10",10,0.4,NA,2.2,NA,19.5,1,norm,NA,NA,[0-9.]+,[0-9.]+,TRUE/);
});

test('panel parser honours CSV quoting: a quoted study name with the delimiter keeps every number in its column',()=>{
 const {B}=load();
 const want={n:84,min:1,q1:3,median:5,q3:9,max:41};
 const check=(st,name)=>{assert.equal(st.study,name);for(const k in want)assert.equal(st[k],want[k],name+' '+k);};
 const c=B.parseStudies('study,n,min,q1,median,q3,max\n"Smith, 2020",84,1,3,5,9,41\n"The ""A"" trial, 2019",84,1,3,5,9,41\n  "Lee, J" ,84,1,3,5,9,41\n"84",84,"1",3,5,9,41');
 assert.deepEqual(c.rowErrors,[]);
 check(c.studies[0],'Smith, 2020'); check(c.studies[1],'The "A" trial, 2019'); check(c.studies[2],'Lee, J'); check(c.studies[3],'84');
 const s=B.parseStudies('study;n;min;q1;median;q3;max\n"Smith; 2020";84;1;3;5;9;41');
 assert.deepEqual(s.rowErrors,[]); check(s.studies[0],'Smith; 2020');
 const t=B.parseStudies('study\tn\tmin\tq1\tmedian\tq3\tmax\n"Smith\t2020"\t84\t1\t3\t5\t9\t41');
 assert.deepEqual(t.rowErrors,[]); check(t.studies[0],'Smith\t2020');
 // the R script and the CSV download carry the name intact
 const res=B.analyse(c.studies,{test:false});
 assert.match(B.rScript(res),/study <- c\("Smith, 2020", "The \\"A\\" trial, 2019"/);
 assert.match(B.toCSV(res),/\r\n"Smith, 2020",84,1,3,5,9,41,3,/);
 assert.match(B.toCSV(res),/\r\n"The ""A"" trial, 2019",84,/);
});

test('panel parser: an unquoted comma in a study name, a broken quote or a quoted decimal comma is refused on that row, never shifted',()=>{
 const {B}=load();
 const p=B.parseStudies('study,n,min,q1,median,q3,max\nSmith, 2020,84,1,3,5,9,41\nB,84,1,3,5,9,41\n"Lee, 2021,84,1,3,5,9,41\n"Kim" x,84,1,3,5,9,41\nC,84,1,"3,5",5,9,41\nn,min,median,max');
 assert.deepEqual(p.studies.map(s=>s.study),['B']);
 assert.equal(p.studies[0].n,84); assert.equal(p.studies[0].max,41);
 const m=p.rowErrors.map(e=>e.line+' '+e.message);
 assert.equal(m.length,5);
 assert.match(m[0],/^2 Line 2: 8 fields, header has 7.*study name.*double quotes/);
 assert.match(m[1],/^4 Line 4: .*closing double quote/);
 assert.match(m[2],/^5 Line 5: .*after a closing double quote/);
 assert.match(m[3],/^6 Line 6, q1: decimal comma '3,5' refused/);
 assert.match(m[4],/^7 Line 7: 4 fields, header has 7/);
});

test('panel parser: rows with certain errors are refused and reported, the rest are analysed',()=>{
 const {B}=load();
 const p=B.parseStudies('study;n;min;median;max;dist\nA;20;1;3;9;\nB;20;1;2,5;9;\nC;;1;3;9;\nD;20;1;x;9;\nE;20;1;3;9;gamma\nF;20;1;3;9;lnorm');
 assert.deepEqual(p.studies.map(s=>s.study),['A','F']);
 assert.equal(p.rowErrors.length,4);
 assert.match(p.rowErrors[0].message,/Line 3, median: decimal comma/);
 assert.match(p.rowErrors[1].message,/Line 4: n is required/);
 assert.match(p.rowErrors[2].message,/Line 5, median: 'x' is not a number/);
 assert.match(p.rowErrors[3].message,/dist must be norm or lnorm/);
 assert.match(B.parseStudies('n,foo\n1,2').error,/unknown column 'foo'/);
 const lnorm=B.analyse(p.studies,{meanMethod:'hozo2005',sdMethod:'hozo2005',dist:'norm',test:false});
 assert.deepEqual(lnorm.method,['luo/wan/shi','luo/wan/shi']);   // conv.fivenum switches method when any dist is lnorm
 assert.match(lnorm.warnings[0],/Switching to method='luo\/wan\/shi'/);
 // unordered row: refused on that row only (R stops the whole call, the page says so)
 const u=B.analyse(B.parseStudies('n,min,median,max\n20,1,3,9\n20,5,3,9').studies,{test:false});
 assert.ok(Number.isFinite(u.rows[0].mean)); assert.match(u.rows[1].notes.join(' '),/Refused: Found 'min <= q1/);
});

test('page: panel and engine scripts are wired, and the original estimates are unchanged',()=>{
 const html=fs.readFileSync(path.join(ROOT,'index.html'),'utf8');
 for(const id of ['fm-open','fm-panel','fm-input','fm-mean','fm-sd','fm-dist','fm-test','fm-transf','fm-run','fm-body','fm-status'])assert.ok(html.includes('id="'+id+'"'),id);
 assert.ok(html.indexOf('src="fivenum-engine.js"')<html.indexOf('src="fivenum-batch.js"'));
 const {page}=require('./page-harness.cjs');
 const def=require('./fixtures/default-page.json');
 const snap=page().snapshot();
 assert.equal(snap.results.estimates.length,def.results.estimates.length);
 snap.results.estimates.forEach((e,i)=>{const d=def.results.estimates[i];assert.equal(e.source,d.source);
  assert.ok(Math.abs(e.mean-d.mean)<=1e-12&&Math.abs(e.sd-d.sd)<=1e-12,e.source);});
});

test('the downloaded R check script re-runs conv.fivenum with the analysed data',()=>{
 const {B}=load();
 const res=B.analyse(B.parseStudies('study,n,min,q1,median,q3,max\nA,84,1,3,5,9,41\nB,212,,4.2,11.5,38,').studies,{meanMethod:'wan2014',sdMethod:'wan2014',test:true});
 const s=B.rScript(res);
 assert.match(s,/conv\.fivenum\(min = min, q1 = q1, median = median, q3 = q3, max = max, n = n, dist = dist,/);
 assert.match(s,/method = c\("wan2014", "wan2014"\), test = TRUE, transf = TRUE/);
 assert.match(s,/max <- c\(41, NA\)/);
});
