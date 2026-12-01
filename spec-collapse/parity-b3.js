/* Optional explicit-side L0 trim-and-fill; DL, normal 95% intervals.
 * Duval & Tweedie rank estimator, using the existing pooling/ranking primitives.
 * Kept local: two-study and convergence handling do not change the multiverse. */
(function(root){
 'use strict';
 const base=root.AlmSpecParity || require('./parity-b1.js');
 const core=root.AlmMaCore || require('../shared/ma-core.js');
 const tf=root.AlmTrimFill || require('../shared/trimfill.js');
 function analyze(text,side) {
  const parsed=base.parse(text),rows=parsed.rows,k=rows.length;
  if(k<2) throw new Error(`Row ${rows[0].row}: trim-and-fill requires at least two studies (k=${k}).`);
  // R match.arg accepts unambiguous prefixes.
  if(typeof side!=='string'||!side.length||!['left','right'].some(s=>s.startsWith(side))) throw new Error(`Invalid side value: ${side}; use left or right.`);
  side=['left','right'].find(s=>s.startsWith(side));
  const sign=side==='left'?1:-1;
  const ordered=rows.map(s=>({z:sign*s.est,v:s.se*s.se,row:s.row})).sort((a,b)=>a.z-b.z);
  const pool=d=>core.pool(d.map(s=>s.z),d.map(s=>s.v),{method:'DL'});
  let count=0,center=0,converged=false;
  for(let iteration=0;iteration<100;iteration++) {
   if(count>=k) break;
   const trimmed=ordered.slice(0,k-count);
   // Preserve an exactly constant effect instead of introducing a signed
   // roundoff residual through weighted summation (which changes rank counts).
   center=trimmed.every(s=>s.z===trimmed[0].z)?trimmed[0].z:pool(trimmed).mu;
   const residuals=ordered.map(s=>s.z-center),ranks=tf._rankAbsFirst(residuals,false);
   const sum=ranks.reduce((a,r,i)=>a+(residuals[i]>0?r:0),0);
   const next=Math.max(0,Math.round((4*sum-k*(k+1))/(2*k-1)));
   if(next===count){converged=true;break;} count=next;
  }
  if(!converged) throw new Error(`Rows ${rows.map(s=>s.row).join(', ')}: trim-and-fill did not converge within 100 iterations for side ${side}.`);
  const imputed=count?ordered.slice(k-count).map(s=>({yi:sign*(2*center-s.z),vi:s.v,sourceRow:s.row})):[];
  const fit=core.pool(rows.map(s=>s.est).concat(imputed.map(s=>s.yi)),rows.map(s=>s.se*s.se).concat(imputed.map(s=>s.vi)),{method:'DL'});
  for(const key of ['mu','se','ciLo','ciHi','tau2']) if(!Number.isFinite(fit[key])) throw new Error(`Rows ${rows.map(s=>s.row).join(', ')}: non-finite ${key}; check input values.`);
  return {...fit,k0:count,side,imputed,omitted:parsed.omitted,rows};
 }
 root.AlmSpecParityB3={analyze};
 if(typeof module!=='undefined'&&module.exports) module.exports=root.AlmSpecParityB3;
 if(typeof document==='undefined') return;
 const panel=document.createElement('section');
 panel.setAttribute('aria-label','Optional explicit-side trim-and-fill');
 panel.className='panel';panel.style.margin='1rem';
 panel.innerHTML='<details><summary>Optional explicit-side trim-and-fill</summary><p>Sensitivity analysis only: L0 trim-and-fill with a separate DL fit and normal 95% interval, using the current study text (effect, SE, optional label). Left/right identifies the side with presumed missing studies on the input analysis scale. Does not alter the multiverse or other panels.</p><label>Missing-study side <select id="b3-side"><option value="left">Left</option><option value="right">Right</option></select></label><button type="button" id="b3-run">Run explicit-side trim-and-fill</button><p id="b3-status" role="status" aria-live="polite"></p><div id="b3-output"></div></details>';
 document.getElementById('parity-output').parentNode.insertBefore(panel,null);
 const get=id=>document.getElementById(id),output=get('b3-output'),status=get('b3-status');
 function invalidate(){output.textContent='';status.textContent='Inputs changed. Press Run explicit-side trim-and-fill to refresh.';}
 for(const id of ['data','b3-side']) for(const event of ['input','change']) get(id).addEventListener(event,invalidate);
 get('btn-example').addEventListener('click',invalidate);
 get('b3-run').addEventListener('click',()=>{
  output.textContent='';
  try {
   const out=analyze(get('data').value,get('b3-side').value);
   status.textContent=`Missing-study side: ${out.side}; observed studies: ${out.rows.length}; imputed: ${out.k0}.`+(out.omitted.length?` Omitted NA rows: ${out.omitted.join(', ')}.`:'');
   output.textContent=`Adjusted effect ${out.mu}; SE ${out.se}; 95% CI [${out.ciLo}, ${out.ciHi}]; tau-squared ${out.tau2}.`;
  } catch(e){status.textContent=e.message;}
 });
})(typeof window!=='undefined'?window:globalThis);
