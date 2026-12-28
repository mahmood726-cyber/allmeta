// Parts 2 and 3 on the effect + SE inputs of the 94-review re-run: how many have several effects per study, and how much wider is the cluster-robust interval; how many have few studies.
const fs=require('fs'),path=require('path');const R=__dirname+'/../../shared/';
require(R+'stats-qt.js');require(R+'rve-eigen.js');global.AlmRVE=require(R+'rve.js');
const A=require(R+'analyse-my-data.js'),S=require(R+'analysis-safeguards.js');
const root=process.argv[2]||'/home/user/runs94/runs';const best={};
(function w(d){for(const f of fs.readdirSync(d)){const p=path.join(d,f);if(fs.statSync(p).isDirectory())w(p);else if(/\.(csv|tsv)$/i.test(f)&&!/results|btn-csv|MANIFEST|all_gaps/.test(f)){let t;try{t=A.parseTable(fs.readFileSync(p,'utf8'))}catch(e){return}
 if(!t.rows||t.rows.length<2)continue;let det;try{det=A.detect(t)}catch(e){continue}
 if(det.type!=='effect-se'||det.mapping.se===undefined||t.headers.some(h=>/^(loo_|rstudent|cooks|dffits|hat$|weight_percent)/i.test(h)))continue;
 const rev=p.replace(root+'/','').split('/')[0];if(!best[rev]||best[rev].t.rows.length<t.rows.length)best[rev]={t,det}}}})(root);
let n=0,multi=0,few=0;const rat=[];
for(const [rev,{t,det}] of Object.entries(best)){n++;const fx=A.toEffects(t,det,{});if(fx.studies.length<2)continue;const back=v=>fx.scale==='log'?Math.exp(v):v;
 const an=A.analyse(fx,{});const c=S.clusterCheck(fx.studies,{back:x=>x});const f=S.fewStudies(fx.studies);
 if(c){multi++;const ok=c.fits.filter(x=>!x.error);if(ok.length){const w=(ok[ok.length-1].hi-ok[ok.length-1].lo)/(an.hi-an.lo);rat.push(w);console.log(rev,c.effects+' effects/'+c.studies+' studies','CR2 width/independent width='+w.toFixed(2),'df='+ok[ok.length-1].df.toFixed(1))}else console.log(rev,'cluster-robust failed:',c.fits[0].error)}
 if(f){few++;console.log(rev,'k='+f.k,'HK width/z width='+((f.hk.hi-f.hk.lo)/(f.wald.hi-f.wald.lo)).toFixed(2))}}
console.log({reviewsWithEffectSE:n,withSeveralEffectsPerStudy:multi,withFewStudies:few,medianWidthRatio:rat.sort((a,b)=>a-b)[rat.length>>1]});
