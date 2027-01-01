// Compares the page's MAPEngine to rbest_ref.json (RBesT 1.12.2 gMAP, 4 chains x 20000). Usage: node compare.js
const fs=require('fs'),path=require('path'),vm=require('vm');
const html=fs.readFileSync(path.join(__dirname,'..','..','index.html'),'utf8').split('\n');
const s=html.findIndex(l=>l.startsWith('var MAPEngine = (() => {')),e=html.findIndex((l,i)=>i>s&&l.startsWith('})();'));
const ctx={console,Math};vm.createContext(ctx);vm.runInContext(html.slice(s,e+1).join('\n')+';this.E=MAPEngine;',ctx);const E=ctx.E;
const ref=JSON.parse(fs.readFileSync(path.join(__dirname,'rbest_ref.json'),'utf8'));
const DD=JSON.parse(fs.readFileSync(path.join(__dirname,'data.json'),'utf8'));
const rows=[];let pass=0,tot=0;
function chk(name,q,app,r,tol){tot++;const ok=Math.abs(app-r)<=tol;if(ok)pass++;rows.push(`${ok?'PASS':'FAIL'} ${name} ${q}: app ${app.toPrecision(6)} R ${r.toPrecision(6)} diff ${(app-r).toExponential(2)} tol ${tol.toExponential(2)}`);}
function run(name,opts){const r=ref[name],g=E.gMAP(opts),p=g.predictive,b=g.beta;const bin=opts.family==='binomial';
 const m=(k)=>4*r.pred['mcse_'+k]+1e-6;
 chk(name,'pred.mean',p.mean,r.pred.mean,m('mean'));chk(name,'pred.sd',p.sd,r.pred.sd,m('sd'));
 ['q2_5','q50','q97_5'].forEach((k,i)=>chk(name,k,p[k],r.pred.q[i],4*r.pred.mcse_q[i]+1e-6));
 chk(name,'tau.mean',g.tau.mean,r.tau.mean,0.02*Math.max(1,r.tau.mean));chk(name,'tau.median',g.tau.median,r.tau.median,0.02*Math.max(1,r.tau.median));
 chk(name,'beta.mean',b.mean,r.beta.mean,0.01*Math.max(1,Math.abs(r.beta.mean)));
 const mix=E.fitMixture(g,{draws:80000});const sm=E.summary(mix);chk(name,'mixfit.mean',sm.mean,r.pred.mean,4*r.pred.mcse_mean+0.01*r.pred.sd);
 rows.push(`  ${name} predictive keys: ${Object.keys(p).join(',')}; K=${mix.fit.K}`);
 const sig=opts.sigma;
 {const M=r.map_mix,rm={family:bin?'beta':'normal',sigma:sig,comps:M.w.map((w,i)=>bin?{w,a:M.a[i],b:M.b[i]}:{w,m:M.m[i],s:M.s[i]})};const rr=E.robustify(rm,.2,bin?.5:E.summary(rm).mean,1,sig);
  for(const [k,m1,x] of [['moment_map','moment',rm],['morita_map','morita',rm],['elir_map','elir',rm],['moment_rob','moment',rr],['morita_rob','morita',rr],['elir_rob','elir',rr]]){let v;try{v=E.ess(x,m1,sig);}catch(e){v=NaN;}tot++;const R=r.ess[k],ok=Math.abs(v/R-1)<=1e-4;if(ok)pass++;rows.push(`${ok?'PASS':'FAIL'} ${name} A2 identical-mixture ess ${k}: app ${v.toPrecision(8)} R ${R.toPrecision(8)} ratio ${(v/R).toFixed(6)} (tol 1e-4)`);}}
const rob=E.robustify(mix,.2,bin?.5:sm.mean,1,sig);
 for(const [k,m1,rk,rob_] of [['moment_map','moment',null,mix],['morita_map','morita',null,mix],['moment_rob','moment',null,rob],['morita_rob','morita',null,rob]]){let v;try{v=E.ess(rob_,m1,sig);}catch(x){v=NaN;}tot++;const R=r.ess[k],ok=Math.abs(v/R-1)<=0.10;if(ok)pass++;rows.push(`${ok?'PASS':'FAIL'} ${name} ess ${k}: app ${v.toPrecision(5)} R ${R.toPrecision(5)} ratio ${(v/R).toFixed(3)} (tol 10%)`);}
}
const mk=a=>a.map(d=>({r:d.r,n:d.n}));
for(const nm of ['AS','colitis','transplant'])run(nm,{family:'binomial',data:mk(DD[nm]),tauScale:1,betaMean:0,betaSD:2});
run('crohn',{family:'normal',data:DD.crohn.map(d=>({y:d.y,se:88/Math.sqrt(d.n)})),tauScale:44,betaMean:0,betaSD:88,sigma:88});
console.log(rows.join('\n'));console.log(`\n${pass}/${tot} checks pass`);process.exit(pass===tot?0:1);
