/* Independent brute-force oracle: no production findTips and no bisection.
 * Enumerate a fine grid, then enumerate 101-point grids in every crossing bracket.
 * Full coarse samples and final brackets are retained. */
async function grid(evaluate,range,threshold){
 const n=range.steps||1024,discrete=!!range.values;
 const xs=discrete?range.values.map((_,i)=>i):Array.from({length:n+1},(_,i)=>range.min+(range.max-range.min)*i/n);
 const samples=xs.map(x=>{const f=evaluate(x);return {x,mu:f.mu,lo:f.lo,hi:f.hi};});
 const points=[],targets=[['estimate',f=>f.mu],['interval',f=>f.lo],['interval',f=>f.hi],['clinical',f=>f.mu-threshold]];
 const add=p=>{if(!points.some(q=>q.kind===p.kind&&Math.abs(q.value-p.value)<1e-9))points.push(p);};
 const states=f=>[Math.sign(f.mu),f.lo<=0&&f.hi>=0,Math.sign(f.mu-threshold)];
 for(let i=1;i<samples.length;i++){
  const a=samples[range.id==='leave'||range.id==='influence'?0:i-1],b=samples[i];
  if(discrete){const sa=states(a),sb=states(b);['estimate','interval','clinical'].forEach((kind,j)=>{if(sa[j]!==sb[j])add({kind,value:b.x});});continue;}
  for(const [kind,g] of targets){
   if(g(a)===0&&g(b)===0||g(a)*g(b)>0)continue;
   if(g(a)===0||g(b)===0){add({kind,value:g(a)===0?a.x:b.x});continue;}
   let lo=a.x,hi=b.x;
   for(let pass=0;pass<5;pass++){
    let left=lo,gl=g(evaluate(left));const width=(hi-lo)/100;
    for(let j=1;j<=100;j++){
     const right=lo+width*j,gr=g(evaluate(right));
     if(gl*gr<=0){lo=left;hi=right;break;}left=right;gl=gr;
    }
   }
   add({kind,value:(lo+hi)/2,bracket:[lo,hi]});
  }
 }
 return {points:points.sort((a,b)=>a.value-b.value),samples};
}
module.exports=grid;
