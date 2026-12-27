import fs from 'node:fs';
const [a,b]=process.argv.slice(2);
const rd=p=>{let t=fs.readFileSync(p,'utf8').replace(/^\uFEFF/,'');return JSON.parse(t)};
let A,B;try{A=rd(a);B=rd(b)}catch(e){console.log('PARSE_ERROR '+e.message.slice(0,120));process.exit(2)}
let shp=[];let n=0,nd=0,maxabs=0,maxrel=0,strdiff=[],shape=0;
function w(x,y,p){
  if(typeof x==='number'&&typeof y==='number'){n++;const d=Math.abs(x-y);const r=d/Math.max(1e-300,Math.abs(x),Math.abs(y));if(d>1e-9&&r>1e-9){nd++;}if(d>maxabs)maxabs=d;if(d>1e-12&&r>maxrel)maxrel=r;return}
  if(x===null||y===null||typeof x!==typeof y){ if(x!==y){shape++;shp.push(p+" "+JSON.stringify(x)+" | "+JSON.stringify(y));} else n++; return}
  if(Array.isArray(x)){ if(x.length!==y.length){shape++;shp.push(p+" len "+x.length+" | "+y.length);return} x.forEach((v,i)=>w(v,y[i],p+'['+i+']'));return}
  if(typeof x==='object'){const ks=new Set([...Object.keys(x),...Object.keys(y)]);for(const k of ks){if(!(k in x)||!(k in y)){shape++;shp.push(p+"."+k+" missing in "+((k in x)?"rerun":"stored"));continue}w(x[k],y[k],p+'.'+k)}return}
  if(x!==y)strdiff.push(p+': '+String(x).slice(0,70)+' | '+String(y).slice(0,70));
}
w(A,B,'');
console.log(JSON.stringify({numbers:n,numDiffer_gt1em9:nd,maxAbsDiff:maxabs,maxRelDiff:maxrel,shapeMismatch:shape,stringDiffs:strdiff.length,strSample:strdiff.slice(0,3),shapeSample:shp.slice(0,4)}));
