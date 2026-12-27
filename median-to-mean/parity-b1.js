/* Opt-in Box-Cox calculation. Independent implementation of the quantile-symmetry
 * criterion and transformed Luo/Wan estimates (McGrath et al., 2020).
 * Uses existing page primitives, never modifies the original calculator. */
(function (root) {
  'use strict';
  function create(math) {
    // Bounded Brent minimization; the public R optimize default tolerance.
    function minimize(f, lo, hi) {
      const golden=(3-Math.sqrt(5))/2, tol=Math.pow(2,-13);
      let x=lo+golden*(hi-lo), w=x, v=x, fx=f(x), fw=fx, fv=fx, d=0, e=0;
      for(let iter=0;iter<200;iter++) {
        const mid=(lo+hi)/2, t=Math.sqrt(Number.EPSILON)*Math.abs(x)+tol/3;
        if(Math.abs(x-mid)<=2*t-(hi-lo)/2) return x;
        let p=0,q=0,r=0;
        if(Math.abs(e)>t) {
          r=(x-w)*(fx-fv);q=(x-v)*(fx-fw);p=(x-v)*q-(x-w)*r;q=2*(q-r);
          if(q>0)p=-p;else q=-q;
          r=e;e=d;
          if(Math.abs(p)<Math.abs(q*r/2)&&p>q*(lo-x)&&p<q*(hi-x)) {
            d=p/q;const u=x+d;if(u-lo<2*t||hi-u<2*t)d=x<mid?t:-t;
          } else {e=x<mid?hi-x:lo-x;d=golden*e;}
        } else {e=x<mid?hi-x:lo-x;d=golden*e;}
        const u=x+(Math.abs(d)>=t?d:(d>0?t:-t)), fu=f(u);
        if(fu<=fx) {if(u<x)hi=x;else lo=x;v=w;fv=fw;w=x;fw=fx;x=u;fx=fu;}
        else {if(u<x)lo=u;else hi=u;if(fu<=fw||w===x){v=w;fv=fw;w=u;fw=fu;}else if(fu<=fv||v===x||v===w){v=u;fv=fu;}}
      }
      throw new Error('row 1: quantile optimization did not converge');
    }
    function parameters(input) {
      const required=['med.val','n'];
      const range=input['min.val']!==undefined||input['max.val']!==undefined;
      const iqr=input['q1.val']!==undefined||input['q3.val']!==undefined;
      if(range)required.push('min.val','max.val');if(iqr)required.push('q1.val','q3.val');
      if(!range&&!iqr)throw new Error('row 1: quantile input requires a range or both q1.val and q3.val');
      for(const key of required)if(typeof input[key]!=='number'||!Number.isFinite(input[key]))throw new Error(`row 1: ${key}=${String(input[key])} must be a finite number`);
      const n=input.n;if(n<3||n>1e6)throw new Error(`row 1: n=${n} must be between 3 and 1000000`);
      const fields=[...(range?['min.val']:[]),...(iqr?['q1.val']:[]),'med.val',...(iqr?['q3.val']:[]),...(range?['max.val']:[])];
      for(let j=0;j<fields.length;j++) {
        const k=fields[j];
        if(input[k]<0)throw new Error(`row 1: quantile ${k}=${input[k]} is negative`);
        if(j&&input[k]<input[fields[j-1]])throw new Error(`row 1: quantile ${k}=${input[k]} is below ${fields[j-1]}=${input[fields[j-1]]}`);
      }
      if(input[fields[0]]===input[fields.at(-1)])throw new Error(`row 1: quantile ${fields[0]}=${input[fields[0]]}; all quantiles are equal`);
      // With the median at 0 the lower quantiles are 0 too, the symmetry criterion is 0/0 and estmeansd stops.
      if(input['med.val']===0)throw new Error('row 1: quantile med.val=0; a zero median cannot be fitted by the Box-Cox method');
      const pairs=[...(range?[['min.val','max.val']]:[]),...(iqr?[['q1.val','q3.val']]:[])];
      // With every upper quantile at the median the criterion is the same number at every lambda: optimize() ends at an
      // arbitrary point that differs between implementations, so there is no fit to report.
      const median=input['med.val'];
      if(pairs.every(([a,b])=>input[a]!==median&&input[b]===median))throw new Error(`row 1: quantile ${pairs.map(([,b])=>b).join(' and ')} equals med.val=${median}; the Box-Cox power cannot be identified from these quantiles, so no mean or SD is given`);
      // Both quantiles of a pair at the median: 0/0, and estmeansd stops with an error.
      const both=pairs.find(([a,b])=>input[a]===median&&input[b]===median);
      if(both)throw new Error(`row 1: quantile ${both.join(' and ')} equal med.val=${median}; the Box-Cox power cannot be identified from these quantiles, so no mean or SD is given (estmeansd stops with an error)`);
      // With a lower quantile at the median the criterion is infinite at every lambda. estmeansd still reports the end of
      // its search interval; the same numbers are shown, with a warning.
      const tied=pairs.map(([a])=>a).filter(a=>input[a]===median);
      const warning=tied.length?`quantile ${tied.join(' and ')} equals med.val=${median}, so the Box-Cox power cannot be identified. These are the numbers estmeansd returns, but they depend only on its search interval; do not use them.`:'';
      function transform(x,l){return l===0?Math.log(x):Math.expm1(l*Math.log(x))/l;}
      function objective(l){
        const m=transform(input['med.val'],l);
        let sum=0;
        for(const [a,b] of pairs){
          const low=transform(input[a],l);
          if(!Number.isFinite(low))return Number.MAX_VALUE; // log or negative power of a zero quantile: as R's optimize()
          const ratio=(transform(input[b],l)-m)/(m-low);sum+=(ratio-1)**2;
        }
        return Number.isFinite(sum)?sum:Number.MAX_VALUE;
      }
      const shape=Math.max(0,minimize(objective,-2,3));
      const y={};for(const k of fields)y[k]=transform(input[k],shape);
      const scenario=range?(iqr?'C1':'C2'):'C3';
      const args=[scenario,n,y['min.val'],y['q1.val'],y['med.val'],y['q3.val'],y['max.val']];
      const location=math.luoMean(...args),scale=math.wan(...args).sd;
      if(!Number.isFinite(location)||!Number.isFinite(scale)||scale<=0)throw new Error('row 1: quantile values produce a non-finite location or nonpositive scale');
      return warning?{location,scale,shape,warning}:{location,scale,shape};
    }
    function integrate(f,a,b) {
      const mid=(a+b)/2,fa=f(a),fm=f(mid),fb=f(b),whole=(b-a)*(fa+4*fm+fb)/6;
      function split(a,b,fa,fm,fb,whole,tol,depth){
        const m=(a+b)/2,fl=f((a+m)/2),fr=f((m+b)/2),left=(m-a)*(fa+4*fl+fm)/6,right=(b-m)*(fm+4*fr+fb)/6,delta=left+right-whole;
        if(Math.abs(delta)<=15*tol)return left+right+delta/15;
        if(!depth)throw new Error('row 1: quantile inverse integration did not converge');
        return split(a,m,fa,fl,fm,left,tol/2,depth-1)+split(m,b,fm,fr,fb,right,tol/2,depth-1);
      }
      return split(a,b,fa,fm,fb,whole,1e-9*Math.max(1,Math.abs(whole)),30);
    }
    function boxCox(input) {
      const {location,scale,shape,warning}=parameters(input);
      let mean,sd;
      if(shape<0.01) {mean=Math.exp(location+scale*scale/2);sd=mean*Math.sqrt(Math.expm1(scale*scale));}
      else {
        const bound=Math.min(12,(location+1/shape)/scale);
        const density=z=>Math.exp(-z*z/2)/Math.sqrt(2*Math.PI);
        const inverse=z=>Math.pow(Math.max(0,1+shape*(location+scale*z)),1/shape);
        // t^6 removes the fractional-power cusp at the lower support boundary.
        const integral=f=>{
          const g=t=>{if(t===0)return 0;const z=-bound+2*bound*t**6;return f(z)*12*bound*t**5;};
          let total=0;for(let i=0;i<32;i++)total+=integrate(g,i/32,(i+1)/32);return total;
        };
        const mass=integral(density);
        mean=integral(z=>inverse(z)*density(z))/mass;
        const variance=integral(z=>(inverse(z)-mean)**2*density(z))/mass;
        sd=Math.sqrt(variance);
      }
      if(!Number.isFinite(mean)||!Number.isFinite(sd))throw new Error('row 1: quantile values overflow the inverse Box-Cox moments');
      const result={'est.mean':mean,'est.sd':sd,location,scale,shape};
      if(warning)result.warning=warning;
      return result;
    }
    return {boxCox,parameters};
  }
  function wire(document, api) {
    const get=id=>document.getElementById(id);
    const mount=get('bc-parity');
    if(!mount)return;
    function add(parent,tag,id,text){const node=document.createElement(tag);if(id)node.id=id;node.textContent=text||'';parent.appendChild(node);return node;}
    // Static HTML supplies IDs; every computed value/error is assigned through textContent.
    const panel=get('bc-panel'),out=get('bc-output'),download=get('bc-download');
    panel.hidden=true;download.disabled=true;
    let last=null;
    get('bc-open').addEventListener('click',()=>{panel.hidden=!panel.hidden;get('bc-open').setAttribute('aria-expanded',String(!panel.hidden));});
    function clear(){last=null;download.disabled=true;out.textContent='Inputs changed. Run Box-Cox to update these results.';}
    for(const field of ['scenario','n','a','q1','m','q3','b']){
      get(field).addEventListener('input',clear);get(field).addEventListener('change',clear);
    }
    // CSV import can change fields programmatically; compare the inputs again before download.
    function inputs(){
      const scenario=get('scenario').value;
      const fields={n:'n','med.val':'m'};
      if(scenario==='C1'||scenario==='C2'){fields['min.val']='a';fields['max.val']='b';}
      if(scenario==='C1'||scenario==='C3'){fields['q1.val']='q1';fields['q3.val']='q3';}
      const input={};for(const [key,id] of Object.entries(fields)){const text=get(id).value.trim();input[key]=text===''||Number.isNaN(Number(text))?text:Number(text);}
      return input;
    }
    get('bc-run').addEventListener('click',()=>{
      last=null;download.disabled=true;
      try{
        const input=inputs(),result=api.boxCox(input);
        last={method:'McGrath Box-Cox',reference:'estmeansd 1.0.1, avoid.mc=TRUE, preserve.tail=FALSE',input,result};
        out.textContent=`Estimated mean: ${result['est.mean']}\nEstimated SD: ${result['est.sd']}\nLocation (transformed): ${result.location}\nScale (transformed): ${result.scale}\nLambda: ${result.shape}`+(result.warning?`\nWarning: ${result.warning}`:'');
        download.disabled=false;
      }catch(error){out.textContent=error.message;}
    });
    download.addEventListener('click',()=>{
      if(!last)return;
      if(JSON.stringify(inputs())!==JSON.stringify(last.input)){clear();return;}
      const url=URL.createObjectURL(new Blob([JSON.stringify(last,null,2)+'\n'],{type:'application/json'}));
      const link=add(document.body,'a',null,'');link.href=url;link.download='median-to-mean-boxcox.json';link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
    });
  }
  if(typeof module==='object'&&module.exports)module.exports={create,wire};
  else {root.M2MParity=create(root);wire(root.document,root.M2MParity);}
})(typeof window==='object'?window:globalThis);
