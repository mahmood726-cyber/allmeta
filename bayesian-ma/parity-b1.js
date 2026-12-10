/* Opt-in conditional tools. Independent normal precision algebra; no integrated fit. */
(function (root) {
  'use strict';
  const api = {}, features = [];
  const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function number(raw, name) {
    if (String(raw).trim()==='' || !Number.isFinite(Number(raw))) throw new Error(name+' = '+raw+': expected a finite number.');
    return Number(raw);
  }
  function validRows(rows) {
    if (!rows.length) throw new Error('No study rows.');
    rows.forEach((r,i) => {
      const prefix='Row '+(i+1)+' ('+r.label+'): ';
      number(r.est,prefix+'estimate'); number(r.se,prefix+'SE');
      if (!(r.se>0)) throw new Error(prefix+'SE = '+r.se+': must be positive.');
    });
  }
  function parse(text) {
    const rows=[];
    String(text).split(/\r?\n/).forEach((line,i)=>{
      if(!line.trim() || line.trim().startsWith('#')) return;
      const p=line.split(/\s*[,\t]\s*/);
      if(!rows.length && /^(label|study)$/i.test(p[0]) && /^(estimate|est|yi)$/i.test(p[1]) && /^se$/i.test(p[2])) return;
      if(p.length<3) throw new Error('Line '+(i+1)+': expected label, estimate, SE.');
      rows.push({label:p.slice(0,-2).join(', '),est:number(p.at(-2),'Line '+(i+1)+' estimate'),se:number(p.at(-1),'Line '+(i+1)+' SE')});
    });
    validRows(rows); return rows;
  }
  function posterior(rows,o) {
    validRows(rows);
    const tau=number(o.tau,'tau'); if(tau<0) throw new Error('tau = '+tau+': must be nonnegative.');
    let precision=0, weighted=0;
    if(!o.flat) {
      const sd=number(o.priorSD,'Prior SD'), mu=number(o.mu0,'Prior mean');
      if(!(sd>0)) throw new Error('Prior SD = '+sd+': must be positive.');
      precision=1/(sd*sd); weighted=mu*precision;
    }
    for(const r of rows) {const w=1/(r.se*r.se+tau*tau); precision+=w; weighted+=w*r.est;}
    const out={mean:weighted/precision,sd:1/Math.sqrt(precision)};
    if(!Number.isFinite(out.mean) || !Number.isFinite(out.sd) || !(out.sd>0)) throw new Error('Inputs exceed supported floating-point range.');
    return out;
  }
  function display(x) {return Number.isFinite(x) ? String(x) : x===Infinity ? 'Infinity' : x===-Infinity ? '-Infinity' : 'undefined';}
  function row(label,value) {return '<p><strong>'+escape(label)+':</strong> '+escape(value)+'</p>';}
  function mount(document) {
    const section=document.createElement('section'); section.setAttribute('aria-label','Optional conditional tools');
    section.id='parity-tools';
    section.innerHTML='<details><summary>Optional conditional tools</summary><p>Uses the current study input above, with separate settings below. These results condition on a fixed tau; they do not integrate heterogeneity uncertainty. Run explicitly after changing inputs.</p>'+
      '<label><input id="px-flat" type="checkbox"> Exact flat effect prior</label> '+
      '<label>Prior mean <input id="px-mu0" type="number" value="0" step="any"></label> '+
      '<label>Prior SD <input id="px-priorSD" type="number" value="1" step="any"></label> '+
      '<label>Fixed tau (not tau squared) <input id="px-tau" type="number" value="0" step="any" min="0"></label>'+features.map(f=>f.fields||'').join('')+
      '<button type="button" id="px-run">Run optional tools</button><div id="px-result" aria-live="polite"></div></details>';
    document.body.appendChild(section);
    const get=id=>document.getElementById(id);
    get('px-run').addEventListener('click',()=>{
      const target=get('px-result'); target.textContent='';
      try {
        const rows=parse(get('f-data').value), o={};
        for(const key of ['tau','mu0','priorSD']) o[key]=get('px-'+key).value;
        o.flat=get('px-flat').checked;
        const post=posterior(rows,o);
        const output=row('Conditional posterior mean',display(post.mean))+features.map(f=>f.render({get,rows,o,post})).join('');
        target.innerHTML=output;
      } catch(e) {target.textContent=e.message;}
    });
    // A saved R fit does not know its input has changed; this panel invalidates its own output.
    const invalidate=()=>{get('px-result').textContent='Inputs changed. Run optional tools again.';};
    section.addEventListener('input',invalidate); get('f-data').addEventListener('input',invalidate);
  }
  Object.assign(api,{posterior,parse,escape,mount,features});

  // Independent inverse-normal rational approximation (double precision).
  function qnorm(p) {
    p=number(p,'probability');
    if(p<0 || p>1) throw new Error('probability = '+p+': expected 0 through 1.');
    if(p===0) return -Infinity; if(p===1) return Infinity;
    const a=[-39.69683028665376,220.9460984245205,-275.9285104469687,138.357751867269,-30.66479806614716,2.506628277459239];
    const b=[-54.47609879822406,161.5858368580409,-155.6989798598866,66.80131188771972,-13.28068155288572];
    const c=[-.007784894002430293,-.3223964580411365,-2.400758277161838,-2.549732539343734,4.374664141464968,2.938163982698783];
    const d=[.007784695709041462,.3224671290700398,2.445134137142996,3.754408661907416];
    const poly=(co,x)=>co.reduce((v,z)=>v*x+z,0);
    if(p<.02425 || p>1-.02425) {
      const q=Math.sqrt(-2*(p<.5?Math.log(p):Math.log1p(-p)));
      const x=poly(c,q)/(poly(d,q)*q+1); return p<.5?x:-x;
    }
    const q=p-.5,r=q*q; return poly(a,r)*q/(poly(b,r)*r+1);
  }
  function interval(post,level) {
    level=number(level,'Interval level');
    if(level<0 || level>1) throw new Error('Interval level = '+level+': expected 0 through 1.');
    const z=-qnorm((1-level)/2);
    return [post.mean-z*post.sd,post.mean+z*post.sd];
  }
  Object.assign(api,{qnorm,interval});
  features.push({fields:'<label>Central interval level (0–1) <input id="px-level" type="number" value="0.95" step="any" min="0" max="1"></label>',
    render:({get,post})=>row('Conditional central interval',interval(post,get('px-level').value).map(display).join(' to '))});


  api.posteriorSD=post=>post.sd;
  features.push({render:({post})=>row('Conditional posterior SD',display(api.posteriorSD(post)))});


  api.quantile=(post,p)=>post.mean+post.sd*qnorm(p);
  features.push({fields:'<label>Quantile probability (0–1) <input id="px-probability" type="number" value="0.5" step="any" min="0" max="1"></label>',
    render:({get,post})=>row('Conditional quantile',display(api.quantile(post,get('px-probability').value)))});


  api.exponentiated=(post,level)=>[post.mean,...interval(post,level)].map(Math.exp);
  features.push({fields:'<label><input id="px-exponentiate" type="checkbox"> Exponentiate log-scale effect and interval</label>',
    render:({get,post})=>get('px-exponentiate').checked ? row('Conditional ratio median and central interval (only meaningful for log effects; not a ratio mean)',api.exponentiated(post,get('px-level').value).map(display).join(', ')) : ''});


  api.studyForest=rows=>{
    validRows(rows); const z=qnorm(.975);
    return rows.map(r=>({label:r.label,mean:r.est,lower:r.est-z*r.se,upper:r.est+z*r.se}));
  };
  api.forestSvg=rows=>{
    const data=api.studyForest(rows), lo=Math.min(...data.map(r=>r.lower)), hi=Math.max(...data.map(r=>r.upper));
    if(!Number.isFinite(lo) || !Number.isFinite(hi) || !(hi>lo)) throw new Error('Study intervals exceed supported plot range.');
    const x=v=>220+440*(v-lo)/(hi-lo), height=70+data.length*30;
    return '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Study-only forest plot with normal 95 percent intervals, no pooling" viewBox="0 0 720 '+height+'" style="width:100%;max-width:900px"><title>Study-only forest plot: normal 95% intervals on input effect scale</title>'+data.map((r,i)=>{
      const y=30+i*30;
      return '<text x="5" y="'+(y+4)+'">'+escape(r.label)+'</text><line x1="'+x(r.lower)+'" x2="'+x(r.upper)+'" y1="'+y+'" y2="'+y+'" stroke="currentColor"/><circle cx="'+x(r.mean)+'" cy="'+y+'" r="4" fill="currentColor"/>';
    }).join('')+'<text x="220" y="'+(height-15)+'">'+escape(lo.toPrecision(5))+'</text><text x="660" text-anchor="end" y="'+(height-15)+'">'+escape(hi.toPrecision(5))+'</text></svg>'+
      '<table><caption>Study-only normal 95% intervals (input effect scale)</caption><thead><tr><th>Study</th><th>Estimate</th><th>Lower</th><th>Upper</th></tr></thead><tbody>'+data.map(r=>'<tr>'+[r.label,r.mean,r.lower,r.upper].map(v=>'<td>'+escape(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
  };
  features.push({fields:'<label><input id="px-forest" type="checkbox"> Study-only forest plot (95%, input effect scale)</label>',
    render:({get,rows})=>get('px-forest').checked?api.forestSvg(rows):''});


  function informationInputs(n,se) {
    if(!n.length || n.length!==se.length) throw new Error('Sample-size vector length must match study rows.');
    n.forEach((v,i)=>{number(v,'Row '+(i+1)+' n'); if(!(v>0)) throw new Error('Row '+(i+1)+' n = '+v+': must be positive.');});
    se.forEach((v,i)=>{number(v,'Row '+(i+1)+' SE'); if(v===0) throw new Error('Row '+(i+1)+' SE = '+v+': must be nonzero.');});
  }
  api.uisd=(n,se)=>{
    informationInputs(n,se);
    return Math.sqrt(n.reduce((a,b)=>a+Number(b),0)/se.reduce((a,b)=>a+1/(b*b),0));
  };
  function sizes(get) {
    const text=get('px-sizes').value.trim();
    return text?text.split(/[\s,;]+/).map((v,i)=>number(v,'Row '+(i+1)+' n')):null;
  }
  features.push({fields:'<label>Optional sample sizes, in study-row order <input id="px-sizes" type="text" placeholder="One n per study; no header"></label><p>UISD assumes SE = unit SD / sqrt(n). Use the same information unit in every row (for example, total participants); the interpretation can be heuristic for contrast measures. Fractional effective sample sizes are accepted. Leave blank to omit UISD.</p>',
    render:({get,rows})=>{const n=sizes(get); return n?row('Pooled unit information SD',display(api.uisd(n,rows.map(r=>r.se)))):'';}});


  api.individualUISD=(n,se)=>{informationInputs(n,se); return n.map((v,i)=>Math.sqrt(v)*Math.abs(se[i]));};
  features.push({render:({get,rows})=>{
    const n=sizes(get); if(!n) return '';
    return '<table><caption>Individual unit information SDs</caption><thead><tr><th>Study</th><th>n</th><th>UISD</th></tr></thead><tbody>'+api.individualUISD(n,rows.map(r=>r.se)).map((v,i)=>'<tr><td>'+escape(rows[i].label)+'</td><td>'+escape(n[i])+'</td><td>'+escape(display(v))+'</td></tr>').join('')+'</tbody></table>';
  }});

  // FEATURE INSERTION
  if(typeof module!=='undefined' && module.exports) module.exports=api;
  else {root.BayesParity=api; root.document.addEventListener('DOMContentLoaded',()=>mount(root.document));}
})(typeof window!=='undefined'?window:globalThis);
