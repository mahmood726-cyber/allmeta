(function(){
  'use strict';
  const fmt=x=>typeof x==='number'&&isFinite(x)?String(Number(x.toPrecision(6))):String(x); // shown to 6 significant digits; the JSON export keeps full precision
  const region=document.createElement('section');
  region.className='panel';region.style.margin='1.5rem';
  region.setAttribute('aria-label','Optional interval and data handling sensitivity');
  // Only static markup; all input and computed output use textContent.
  region.innerHTML='<details><summary>Optional interval and data handling sensitivity</summary>'+
    '<p>Separate DL analysis of the counts and measure above. Explicit Run only. Initially non-significant results have no FI; reverse fragility is not offered.</p>'+
    '<label>Interval/test <select id="b2-test"><option value="z">z</option><option value="t">t</option><option value="knha">Knapp-Hartung</option><option value="adhoc">Knapp-Hartung with variance floor</option></select></label>'+
    '<label>Double-zero / all-event rows <select id="b2-drop"><option value="false">Keep</option><option value="true">Exclude</option></select></label>'+
    '<label>Continuity correction <input id="b2-add" type="number" value="0.5" step="any"></label>'+
    '<label>Apply correction <select id="b2-to"><option value="only0">Only rows with a zero cell</option><option value="all">All rows</option><option value="if0all">All rows if any zero cell</option><option value="none">None</option></select></label>'+
    '<label>Fixed tau squared (blank = estimate DL) <input id="b2-tau" type="number" step="any"></label>'+
    '<button type="button" class="primary" id="b2-run">Run alternate analysis</button> '+
    '<button type="button" id="b2-export" disabled>Download alternate JSON</button>'+
    '<pre id="b2-result" role="status" style="white-space:pre-wrap;overflow-wrap:anywhere">Choose settings and run.</pre></details>';
  document.body.appendChild(region);
  const get=id=>document.getElementById(id);
  let record=null;
  function invalidate(){record=null;get('b2-export').disabled=true;get('b2-result').textContent='Input changed. Run alternate analysis.';}
  for(const id of ['data','measure','b2-test','b2-drop','b2-add','b2-to','b2-tau']) {
    get(id).addEventListener('input',invalidate);get(id).addEventListener('change',invalidate);
  }
  get('btn-example').addEventListener('click',invalidate);
  get('b2-run').addEventListener('click',()=>{
    invalidate();
    try {
      const parsed=FragilityParity.parse(get('data').value);
      const opts={measure:get('measure').value,method:'DL',test:get('b2-test').value,drop00:get('b2-drop').value==='true'};
      if(!get('b2-add').value.trim())throw Error('add: empty value');
      opts.add=Number(get('b2-add').value);
      opts.to=get('b2-to').value;
      if(get('b2-tau').value.trim())opts.tau2=Number(get('b2-tau').value);
      const r=FragilityParityB2.calculate(parsed.studies,opts);
      record={schema:'fragility-alternate-v2',sourceText:get('data').value,studies:parsed.studies,labels:parsed.labels,...r};
      const transform=x=>fmt(opts.measure==='RD'?x:Math.exp(x));
      get('b2-result').textContent=[
        `DL; ${opts.measure}; test ${r.options.test}; 95% confidence interval`,
        `Pooled: ${transform(r.pooled.est)} [${transform(r.pooled.lo)}, ${transform(r.pooled.hi)}]`,
        `Original pooled p-value: ${fmt(r.pooled.pval)}`,
        ...r.pooled.audit.map(a=>`Row ${a.row} (${parsed.labels[a.row-1]}): ${a.reason}; correction ${a.correction}`),
        `Tau squared: ${fmt(r.pooled.tau2)}; FI: ${r.FI===null?'not computed':r.FI}; FQ: ${r.FQ===null?'not computed':fmt(r.FQ)}`,
        r.status,...r.rounded,...r.modifications.map(m=>`Row ${m.study} (${parsed.labels[m.study-1]}): ${m.arm} ${m.dir>0?'+1':'-1'} event`)
      ].join('\n');get('b2-export').disabled=false;
    }catch(e){get('b2-result').textContent='Not computed: '+e.message;}
  });
  get('b2-export').addEventListener('click',()=>{
    if(!record)return;
    const url=URL.createObjectURL(new Blob([JSON.stringify(record,null,2)],{type:'application/json;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='fragility-alternate.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
  });
})();
