/* Opt-in study output only. Does not modify batch 1 or any likelihood. */
(function(root){
  'use strict';
  const api={};
  api.studyEffects=function(rows,add=0.5,to='only0'){
    if(typeof add!=='number'||!Number.isFinite(add))throw Error(`Correction amount: invalid value ${add}`);
    if(!['only0','all','if0all','none'].includes(to))throw Error(`Correction policy: invalid value ${to}`);
    const cells=rows.map((r,i)=>{
      const v=[r.events_T,r.n_T,r.events_C,r.n_C];
      v.forEach((n,j)=>{if(n!==null&&(!Number.isFinite(n)||n<0))throw Error(`Row ${i+1}, ${['events_T','n_T','events_C','n_C'][j]}: invalid value ${n}`);});
      if(v.some(n=>n===null))return null;
      if(v[0]>v[1]||v[2]>v[3])throw Error(`Row ${i+1}: events exceed total (${v.join(', ')})`);
      return [v[0],v[1]-v[0],v[2],v[3]-v[2]];
    });
    const anyZero=cells.some(v=>v&&v.includes(0)&&!((v[0]===0&&v[2]===0)||(v[1]===0&&v[3]===0)));
    const effects=cells.map((v,i)=>{
      const base={row:i+1,label:rows[i].label,yi:null,vi:null,correctionApplied:0,status:'missing count'};
      if(!v)return base;
      if((v[0]===0&&v[2]===0)||(v[1]===0&&v[3]===0))return {...base,status:'excluded: double-zero or double-full (drop00 = TRUE)'};
      const applied=(to==='all'||(to==='only0'&&v.includes(0))||(to==='if0all'&&anyZero))?add:0;
      const [a,b,c,d]=v.map(n=>n+applied);
      const yi=Math.log(a/b)-Math.log(c/d),vi=1/a+1/b+1/c+1/d;
      const validEffect=Number.isFinite(yi),validVariance=validEffect&&Number.isFinite(vi)&&vi>=0;
      return {...base,yi:validEffect?yi:null,vi:validVariance?vi:null,correctionApplied:applied,status:validVariance?'available':'undefined effect/variance after correction'};
    });
    if(!effects.some(r=>r.yi!==null&&r.vi!==null))throw Error(`Correction amount ${add}, policy ${to}: no usable study effects for rows 1..${rows.length}`);
    return effects;
  };
  api.parse=function(text){
    const rows=[];
    String(text).split(/\r\n|\r|\n/).forEach((line,i)=>{
      if(!line.trim()||line.trim().startsWith('#'))return;
      const p=line.split(',').map(x=>x.trim());
      if(/^label,events_T,n_T,events_C,n_C$/i.test(p.join(',')))return;
      if(p.length!==5)throw Error(`Row ${i+1}: expected label, events_T, n_T, events_C, n_C; got ${line}`);
      const v=p.slice(1).map((s,j)=>{
        if(s===''||s==='NA')return null;
        const n=Number(s);if(!Number.isFinite(n)||n<0)throw Error(`Row ${i+1}, ${['events_T','n_T','events_C','n_C'][j]}: invalid value ${s}`);
        return n;
      });
      rows.push({label:p[0],events_T:v[0],n_T:v[1],events_C:v[2],n_C:v[3]});
    });
    if(!rows.length)throw Error('No study rows supplied');
    return rows;
  };
  api.responseResiduals=function(effects,theta){
    if(typeof theta!=='number'||!Number.isFinite(theta))throw Error(`Pooled log OR: invalid value ${theta}`);
    return effects.map(r=>({...r,residual:r.yi===null?null:r.yi-theta}));
  };
  function mount(){
    const doc=root.document,section=doc.createElement('section');
    section.className='panel';section.setAttribute('aria-label','Optional study correction tools');
    function el(tag,text,parent){const e=doc.createElement(tag);if(text)e.textContent=text;parent.appendChild(e);return e;}
    const details=el('details','',section);
    el('summary','Optional study corrections',details);
    el('p','Study-output corrections only; no likelihood fit or inverse-variance comparator is changed. Double-zero and double-full rows are excluded as in rma.glmm(drop00=TRUE). Undefined values are shown explicitly. Fractional counts are supported; NA or blank counts mark a missing row. Labels cannot contain commas.',details);
    const ta=el('textarea','',el('label','Study data: label, events_T, n_T, events_C, n_C ',details));ta.rows=8;
    const copy=el('button','Copy current Studies',details);copy.type='button';
    const amount=el('input','',el('label','Correction amount ',details));amount.type='text';amount.value='0.5';
    const policy=el('select','',el('label','Correction policy ',details));
    [['only0','only0: rows containing a zero cell'],['all','all: every eligible row'],['if0all','if0all: every eligible row if any has a zero'],['none','none: no correction']].forEach(([v,s])=>{el('option',s,policy).value=v;});
    const pooled=el('input','',el('label','Fitted pooled log OR (optional, for response residuals) ',details));pooled.type='text';
    el('p','For intercept-only response residuals, enter the fitted pooled log OR for these same studies from your analysis or R. This panel does not refit a model. Residual = corrected study log OR minus that coefficient; not a Pearson or studentized residual.',details);
    const run=el('button','Calculate study effects',details);run.type='button';
    const status=el('p','',details);status.setAttribute('role','status');
    const box=el('div','',details);
    function clear(){box.replaceChildren();status.textContent='Inputs changed. Calculate study effects to refresh.';}
    copy.addEventListener('click',()=>{ta.value=doc.getElementById('src').value;clear();});
    details.addEventListener('input',clear);details.addEventListener('change',clear);
    run.addEventListener('click',()=>{
      box.replaceChildren();status.textContent='';
      try{
        if(!amount.value.trim())throw Error('Correction amount: invalid blank value');
        let rows=api.studyEffects(api.parse(ta.value),Number(amount.value),policy.value);
        const residuals=pooled.value.trim()!=='';
        if(residuals)rows=api.responseResiduals(rows,Number(pooled.value));
        const table=el('table','',box);el('caption','Study log OR and sampling variance; correction is added to all four cells of affected rows.',table);
        const head=el('tr','',el('thead','',table));
        ['Row','Study','Log OR','Variance','Added per cell','Status',...(residuals?['Response residual']:[])].forEach(s=>{el('th',s,head).scope='col';});
        const body=el('tbody','',table);
        rows.forEach(r=>{const tr=el('tr','',body);[r.row,r.label,r.yi??'NA',r.vi??'NA',r.correctionApplied,r.status,...(residuals?[r.residual??'NA']:[])].forEach(v=>el('td',String(v),tr));});
      }catch(e){status.textContent=e.message;}
    });
    doc.body.appendChild(section);
  }
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else {root.AlmRareParityB2=api;if(root.document.readyState==='loading')root.document.addEventListener('DOMContentLoaded',mount);else mount();}
})(typeof window!=='undefined'?window:globalThis);
