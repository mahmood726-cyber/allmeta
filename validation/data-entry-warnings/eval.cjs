const fs=require('fs'),path=require('path');
const R=__dirname+'/../../';
const A=require(R+'shared/analyse-my-data.js'),D=require(R+'shared/data-checks.js');
const root=process.argv[2]||'/home/user/runs94/runs'; // folder holding runs/<review id>/*.csv from the 94-review re-run
let seed=12345;const rnd=()=>{seed=(seed*1664525+1013904223)%4294967296;return seed/4294967296};
const files=[];(function w(d){for(const f of fs.readdirSync(d)){const p=path.join(d,f);fs.statSync(p).isDirectory()?w(p):/\.(csv|tsv)$/i.test(f)&&!/results|btn-csv|MANIFEST|all_gaps/.test(f)&&files.push(p)}})(root);
// one effect-se file per review: the largest k<=1200 (same data appears many times per review)
const byRev={};
for(const p of files){let t;try{t=A.parseTable(fs.readFileSync(p,'utf8'))}catch(e){continue}
 if(!t.rows||t.rows.length<6||t.rows.length>1200)continue;let det;try{det=A.detect(t)}catch(e){continue}
 if(det.type!=='effect-se'||det.mapping.se===undefined||t.headers.some(h=>/^(loo_|rstudent|cooks|dffits|hat$|weight_percent)/i.test(h)))continue;
 const rev=p.replace(root+'/','').split('/')[0];
 if(!byRev[rev]||byRev[rev].t.rows.length<t.rows.length)byRev[rev]={p,t,det};}
const revs=Object.keys(byRev);console.log('reviews with effect+SE input:',revs.length);
function recs(t,det){const m=det.mapping;const fx=A.toEffects(t,det,{});const num=x=>Number(String(x).replace(',','.'));
 return fx.studies.map(st=>{const r=t.rows[st.row-1];return {row:st.row,label:st.label,est:num(r[m.est]),se:num(r[m.se]),ratio:fx.scale==='log'}})}
function newF(t,det){const rc=recs(t,det);return D.check('effect-se',rc).map(f=>({code:f.code,rows:f.rows.map(i=>rc[i-1].row)}))}
function oldF(t,det){return A.validate(t,det).map(f=>({code:f.code,rows:f.rows||[]}))}
// clean data: any NEW code (SE_SCALE_ODD, DUPLICATE_STUDY, EFFECT_OUTLIER) on real inputs
const fp={};let cleanK=0;
for(const r of revs){const nf=newF(byRev[r].t,byRev[r].det),of=oldF(byRev[r].t,byRev[r].det);
 cleanK+=byRev[r].t.rows.length;
 const codes=[...new Set(nf.map(x=>x.code))];const oc=[...new Set(of.map(x=>x.code))];
 console.log(r,'k='+byRev[r].t.rows.length,'new:',nf.map(x=>x.code+'['+x.rows.slice(0,4)+(x.rows.length>4?'+'+(x.rows.length-4):'')+']').join(' ')||'-','| old:',oc.join(',')||'-');
 codes.forEach(c=>fp[c]=(fp[c]||0)+1);}
console.log('reviews flagged by new code:',fp);
// planted errors
const SC={
 variance:(t,m,i)=>{const v=Number(String(t.rows[i][m.se]).replace(',','.'));t.rows[i][m.se]=String(v*v)},
 se_div10:(t,m,i)=>{t.rows[i][m.se]=String(Number(String(t.rows[i][m.se]).replace(',','.'))/10)},
 se_x10:(t,m,i)=>{t.rows[i][m.se]=String(Number(String(t.rows[i][m.se]).replace(',','.'))*10)},
 est_se_swapped:(t,m,i)=>{const a=t.rows[i][m.est];t.rows[i][m.est]=t.rows[i][m.se];t.rows[i][m.se]=a},
 duplicate:(t,m,i,j)=>{t.rows[i][m.est]=t.rows[j][m.est];t.rows[i][m.se]=t.rows[j][m.se];for(let c=0;c<t.rows[i].length;c++)if(c!==m.label&&c!==m.est&&c!==m.se&&/^[-\d.]+$/.test(t.rows[j][c]||''))t.rows[i][c]=t.rows[j][c];},
 est_x10:(t,m,i)=>{t.rows[i][m.est]=String(Number(String(t.rows[i][m.est]).replace(',','.'))*10)},
};
const res={};
for(const sc of Object.keys(SC)){res[sc]={n:0,old:0,neu:0};}
for(const r of revs){const {t:t0,det}=byRev[r];if(t0.rows.length<8)continue;const m=det.mapping;
 const ratioScale=recs(t0,det)[0]&&recs(t0,det)[0].ratio;
 for(const sc of Object.keys(SC)){
  for(let rep=0;rep<5;rep++){
   const t=JSON.parse(JSON.stringify(t0));const rc0=recs(t0,det);const pick=Math.floor(rnd()*rc0.length);let j=Math.floor(rnd()*rc0.length);if(j===pick)j=(j+1)%rc0.length;
   const ri=rc0[pick].row-1,rj=rc0[j].row-1;
   const baseOld=oldF(t0,det),baseNew=newF(t0,det);
   try{SC[sc](t,m,ri,rj)}catch(e){continue}
   let o,n;try{o=oldF(t,det);n=newF(t,det)}catch(e){continue}
   const hit=(L,base)=>L.some(f=>(f.rows.includes(ri+1)||(sc==='duplicate'&&f.rows.includes(rj+1)))&&!base.some(b=>b.code===f.code&&(b.rows.includes(ri+1)||(sc==='duplicate'&&b.rows.includes(rj+1)))));
   res[sc].n++;const ho=hit(o,baseOld),hn=hit(o,baseOld)||hit(n,baseNew);
   if(ho)res[sc].old++;if(hn)res[sc].neu++;
  }}}
console.log(JSON.stringify(res,null,1));
