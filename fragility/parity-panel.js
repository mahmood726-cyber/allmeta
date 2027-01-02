(function(){
  'use strict';
  const region=document.createElement('section');
  region.className='panel'; region.setAttribute('aria-label','Optional fragility sensitivity analysis');
  region.style.margin='1.5rem';
  // Static markup only. All input-dependent output uses textContent.
  region.innerHTML='<details><summary>Optional fragility sensitivity analysis</summary>'+
    '<p>Uses the study counts and effect measure above. Results here are separate from the original DL analysis. Initially non-significant results have no FI here; reverse fragility is not offered.</p>'+
    '<label>Significance level (alpha; confidence level = 100 × (1 − alpha)%) <input id="parity-alpha" type="number" step="any" value="0.05"></label>'+
    '<label>Pooling estimator <select id="parity-method"></select></label>'+
    '<label>Null effect on the selected OR/RR/RD scale (blank = OR/RR 1; RD 0) <input id="parity-null" type="number" step="any"></label>'+
    '<button type="button" class="primary" id="parity-run">Run sensitivity analysis</button> '+
    '<button type="button" class="ghost" id="parity-export" disabled>Download sensitivity JSON</button> '+
    '<button type="button" class="ghost" id="parity-exact" disabled title="Searches every allocation of changes smaller than the greedy FI">Search for the exact minimum FI</button>'+
    '<pre id="parity-result" role="status" style="white-space:pre-wrap;overflow-wrap:anywhere">Choose settings and run.</pre></details>';
  document.body.appendChild(region);
  const get=id=>document.getElementById(id);
  for(const method of FragilityParity.methods) {
    const opt=document.createElement('option'); opt.value=method; opt.textContent=method; get('parity-method').appendChild(opt);
  }
  get('parity-method').value='DL';
  let record=null;
  function invalidate() {
    record=null; get('parity-export').disabled=true; get('parity-exact').disabled=true;
    get('parity-result').textContent='Input changed. Run sensitivity analysis.';
  }
  for(const id of ['data','measure','parity-alpha','parity-method','parity-null']) {
    get(id).addEventListener('input',invalidate); get(id).addEventListener('change',invalidate);
  }
  get('btn-example').addEventListener('click',invalidate);
  get('parity-run').addEventListener('click',()=>{
    invalidate();
    try {
      const parsed=FragilityParity.parse(get('data').value);
      if(!get('parity-alpha').value.trim()) throw Error('alpha: empty value');
      const opts={measure:get('measure').value,method:get('parity-method').value,alpha:Number(get('parity-alpha').value)};
      if(get('parity-null').value.trim()) opts.nullValue=Number(get('parity-null').value);
      const r=FragilityParity.calculate(parsed.studies,opts);
      record={schema:'fragility-sensitivity-v1',sourceText:get('data').value,studies:parsed.studies,labels:parsed.labels,...r};
      const transform=x=>opts.measure==='RD'?x:Math.exp(x);
      get('parity-result').textContent=[
        `${opts.method}; ${opts.measure}; ${Number((100*(1-opts.alpha)).toPrecision(8))}% confidence interval; null ${r.options.nullValue}`,
        `Pooled: ${transform(r.pooled.est)} [${transform(r.pooled.lo)}, ${transform(r.pooled.hi)}]`,
        `Tau²: ${r.pooled.tau2}; FI: ${r.FI===null?'not computed':r.FI}; FQ: ${r.FQ===null?'not computed':r.FQ}`,
        r.status,...r.rounded,...r.modifications.map(m=>`Row ${m.study} (${parsed.labels[m.study-1]}): ${m.arm} ${m.dir>0?'+1':'−1'} event`)
      ].join('\n');
      get('parity-export').disabled=false; get('parity-exact').disabled=r.FI===null||!window.FragilityExact;
    } catch(e) {get('parity-result').textContent='Not computed: '+e.message;}
  });
  get('parity-exact').addEventListener('click',()=>{
    if(!record) return;
    const el=get('parity-result'), keep=el.textContent;
    el.textContent=keep+'\n\nSearching for the exact minimum...';
    setTimeout(()=>{
      try {
        const x=FragilityExact.exactFI(record.studies,{measure:record.options.measure,method:record.options.method,alpha:record.options.alpha,nullValue:record.options.nullValue},{maxEvals:2e6});
        record.exact={greedyFI:x.greedyFI,exactFI:x.exactFI,proven:x.proven,searchedUpTo:x.searchedUpTo,evaluations:x.evaluations,modifications:x.modifications,anyDirection:x.anyDirection,towardNullFI:x.towardNullFI};
        el.textContent=keep+'\n\n'+(x.proven
          ?`Exact minimum FI: ${x.exactFI} (greedy FI ${x.greedyFI}${x.exactFI<x.greedyFI?'; the greedy path overstated fragility by '+(x.greedyFI-x.exactFI):'; greedy was already minimal'}). ${x.evaluations} allocations checked.`+(x.anyDirection&&x.anyDirection.smaller?` Changes toward the null alone need ${x.towardNullFI}; this smaller set includes a change away from the null, which widens the interval by raising the between-study variance.`:x.anyDirection&&!x.anyDirection.complete?` This is the minimum among changes toward the null; sets that include a change away from the null were searched only up to size ${x.anyDirection.searchedUpTo}.`:'')+x.modifications.map(m=>`\nRow ${m.study} (${record.labels[m.study-1]}): ${m.arm} ${m.dir>0?'+':'−'}${m.n===undefined?1:m.n} event(s)`).join('')
          :x.status);
      } catch(e) {el.textContent=keep+'\n\nExact search not computed: '+e.message;}
    },20);
  });
  get('parity-export').addEventListener('click',()=>{
    if(!record) return;
    const url=URL.createObjectURL(new Blob([JSON.stringify(record,null,2)],{type:'application/json;charset=utf-8'}));
    const a=document.createElement('a'); a.href=url; a.download='fragility-sensitivity.json'; a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1500);
  });
})();
