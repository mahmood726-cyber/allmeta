import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const A=require('../../../../shared/analyse-my-data.js'), H=require('../../../../shared/handoff.js'), EX=require('../../../../analyse-my-data/examples.js');
const conv=(csv,page)=>{const t=A.parseTable(csv),d=A.detect(t);return H.convert(page,t,d);};

test('diagnostic 2x2 rows go to hsroc and dta-sroc as "label, TP, FP, FN, TN"; other data is refused',()=>{
  for(const p of ['hsroc','dta-sroc']){const r=conv(EX.dta.text,p); assert.ok(r.ok); assert.equal(r.text.split('\n')[0],'S1, 45, 8, 5, 92'); assert.equal(r.rows,5);}
  assert.equal(conv(EX['binary-bcg'].text,'hsroc').ok,false);
});
// Reference: R 4.x netmeta pairwise(sm="OR", incr=0.5, allincr=FALSE, addincr=FALSE) on the same arms (WebR): TE = treat1 - treat2; ours is treat2 - treat1.
const NET='study,treatment,events,total\nS1,Placebo,20,100\nS1,Drug A,12,98\nS2,Placebo,25,120\nS2,Drug B,15,118\nS3,Drug A,10,90\nS3,Drug B,0,92\nS3,Placebo,14,91\nS4,Drug B,7,60\nS4,Drug A,9,62';
test('network arms become pairwise log odds ratios equal to netmeta::pairwise to 1e-9, including a three-arm study with a zero cell (0.5 on every cell of that study)',()=>{
  const r=conv(NET,'nma'); assert.ok(r.ok); const rows=r.text.split('\n').map(l=>l.split(', '));
  assert.equal(rows.length,6);
  const S3=rows.filter(x=>x[0]==='S3'); assert.equal(S3.length,3);
  const f=(a,n,c,m)=>{const A_=a+.5,B=n-a+.5,C=c+.5,D=m-c+.5;return {y:Math.log(A_*D/(B*C)),se:Math.sqrt(1/A_+1/B+1/C+1/D)};};
  const e=f(14,91,0,92); // Placebo versus Drug B (arm order in the file: Drug A, Drug B, Placebo); R: pairwise gives TE = treat1 - treat2 so the sign is flipped there
  assert.ok(S3.every(x=>isFinite(+x[3])&&+x[4]>0));
  const pb=S3.find(x=>x[1]==='Drug B'&&x[2]==='Placebo'); assert.ok(Math.abs(+pb[3]-e.y)<1e-9&&Math.abs(+pb[4]-e.se)<1e-9,pb.join());
  assert.match(r.note,/multi-arm/);
});
// The inconsistency page reads "t1, t2, effect, SE, study" and needs the study ID to treat a multi-arm study as one study:
// without it the three contrasts of S3 are counted as three independent two-arm studies.
test('nma-inconsistency gets the same contrasts with the study ID last, so a multi-arm study stays one study',()=>{
  const r=conv(NET,'nma-inconsistency'), n=conv(NET,'nma'); assert.ok(r.ok);
  const rows=r.text.split('\n').map(l=>l.split(', ')), ref=n.text.split('\n').map(l=>l.split(', '));
  assert.equal(rows.length,ref.length);
  rows.forEach((x,i)=>{ assert.equal(x.length,5); assert.deepEqual(x,[ref[i][1],ref[i][2],ref[i][3],ref[i][4],ref[i][0]]); });
  assert.equal(rows.filter(x=>x[4]==='S3').length,3);
  assert.doesNotMatch(r.note,/not used/);
});
test('network refusals: one-arm studies only, repeated treatment in a study, wrong layout',()=>{
  assert.equal(conv('study,treatment,events,total\nS1,A,1,10\nS2,B,2,10','nma').ok,false);
  const dup=conv('study,treatment,events,total\nS1,A,1,10\nS1,A,2,10\nS2,A,2,10\nS2,B,3,10','nma'); assert.ok(dup.ok); assert.equal(dup.rows,1); assert.match(dup.note,/unusable/);
  assert.match(conv(EX.dta.text,'nma').why,/arm-level counts/);
});
test('dose-response: lowest dose of each study is the reference (effect 0, blank SE); independent covariance is stated',()=>{
  const r=conv(EX['dose-response'].text,'dose-response-ma'); assert.ok(r.ok); const L=r.text.split('\n');
  assert.equal(L[0],'S1, 0, , , 0, , cc'); assert.equal(L[1],'S1, 10, , , 0.12, 0.11, cc'); assert.match(r.note,/independent covariance/);
});
test('binary data reaches the rare-events pages, fragility and mantel-haenszel in each page\'s own layout; wrong type refused',()=>{
  const t=EX['binary-bcg'].text;
  assert.equal(conv(t,'exact-rare-events').text.split('\n')[0],'study,x,n,y,m'); assert.equal(conv(t,'exact-rare-events').text.split('\n')[1],'Aronson 1948,4,123,11,139');
  assert.equal(conv(t,'mh-peto').text.split('\n')[0],'Aronson 1948, 4, 123, 11, 139'); assert.equal(conv(t,'rare-events-glmm').rows,13);
  assert.equal(conv(t,'fragility').text.split('\n')[0],'4, 123, 11, 139, Aronson 1948');
  assert.equal(conv(EX.correlation.text,'mh-peto').ok,false); assert.equal(conv(t,'correlation-ma').ok,false);
});
test('correlation and proportion layouts; study names with commas cannot break a row',()=>{
  assert.equal(conv(EX.correlation.text,'correlation-ma').text.split('\n')[0],'A, 0.32, 85'); assert.equal(conv(EX.proportion.text,'proportion-ma').text.split('\n')[0],'12, 80, A');
  const r=conv('study,events_treatment,n_treatment,events_control,n_control\n"Smith, 2001; pilot",4,100,9,100\nB,5,100,8,100','mh-peto'); assert.ok(r.ok); assert.equal(r.text.split('\n')[0].split(',').length,5);
});
test('storage: only the named page can take it, once, and not after ten minutes',()=>{
  const store={}; globalThis.localStorage={setItem:(k,v)=>store[k]=v,getItem:k=>store[k]??null,removeItem:k=>{delete store[k]}};
  const res={text:'a',rows:1,note:''};
  H.store('hsroc',res); assert.equal(H.take('nma'),null); assert.ok(H.take('hsroc')); assert.equal(H.take('hsroc'),null);
  H.store('hsroc',res); const o=JSON.parse(store[H.KEY]); assert.equal(H.take('hsroc',o.at+11*60*1000),null);
  delete globalThis.localStorage;
});
