const m=require('../../shared/fiducial-re.js');
function ex(rows){const y=[],v=[];for(const [e,l,u] of rows){y.push(Math.log(e));const se=(Math.log(u)-Math.log(l))/(2*1.959964);v.push(se*se);}return [y,v];}
const ex1=ex([[0.44,0.32,0.61],[0.60,0.47,0.77]]), ex2=ex([[2.14,1.41,3.24],[7.68,1.92,30.76],[3.02,0.97,9.44]]);
for(const [n,[y,v]] of [['belatacept',ex1],['sipuleucel',ex2]]){
 const f=m.fiducialCI(y,v,{B:100000,seed:1});
 console.log(n,'fid',Math.exp(f.estimate).toFixed(2),Math.exp(f.lo).toFixed(2),Math.exp(f.hi).toFixed(2),'median',Math.exp(f.median).toFixed(2),'exact',(x=>[x.estimate,x.lo,x.hi].map(q=>Math.exp(q).toFixed(3)).join(' '))(m.fiducialExact(y,v)));
 const t=Date.now();const s=m.ssaCI(y,v,{B:2000,seed:1});
 console.log(n,'mle',Math.exp(s.mle).toFixed(2),'m1',Math.exp(s.mod1.lo).toFixed(2),Math.exp(s.mod1.hi).toFixed(2),'m2',Math.exp(s.mod2.lo).toFixed(2),Math.exp(s.mod2.hi).toFixed(2),(Date.now()-t)+'ms');
}
// HKSJ check (DL tau2, t quantile) 
function hksj(y,v,tq){const k=y.length;let w=v.map(x=>1/x),sw=w.reduce((a,b)=>a+b),mu=w.reduce((a,x,i)=>a+x*y[i],0)/sw;const Q=w.reduce((a,x,i)=>a+x*(y[i]-mu)**2,0);const C=sw-w.reduce((a,x)=>a+x*x,0)/sw;const t2=Math.max(0,(Q-(k-1))/C);
 w=v.map(x=>1/(x+t2));sw=w.reduce((a,b)=>a+b);mu=w.reduce((a,x,i)=>a+x*y[i],0)/sw;const q=w.reduce((a,x,i)=>a+x*(y[i]-mu)**2,0)/(k-1);const se=Math.sqrt(q/sw);return [Math.exp(mu),Math.exp(mu-tq*se),Math.exp(mu+tq*se),t2];}
console.log('hksj ex1',hksj(ex1[0],ex1[1],12.706).map(x=>x.toFixed(3)));
console.log('hksj ex2',hksj(ex2[0],ex2[1],4.303).map(x=>x.toFixed(3)));
