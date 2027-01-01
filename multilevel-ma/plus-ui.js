(function(){
  'use strict';
  const mount=document.getElementById('alm-plus');
  const labels={rows:'Effect rows',clusters:'Clusters',logLik:'REML log-likelihood','robust.estimate':'Estimate','robust.se':'CR2 standard error','robust.df':'Satterthwaite degrees of freedom','robust.t':'t statistic','robust.p':'Two-sided p-value','robust.lower':'95% CI lower','robust.upper':'95% CI upper'};
  const names=['Between-study variance','Within-study variance'];
  const DECIMAL=/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  // A profile limit that the bounded search did not reach is reported as unavailable, never
  // as the search bound itself. See plus-engine.js (SEARCH_DOUBLINGS, the searchBound option)
  // and validate/README-plus.md.
  const NOT_ESTIMABLE='not estimable (> upper search bound)';
  // A robust p-value below the smallest positive double is stored as 0 (e.g. 320 studies, t = 758). It is not 0:
  // print a bound, as the likelihood and correlated-effects panels do. The JSON export keeps the stored number.
  const P_BOUND='< 1e-300';
  // Table cells show 10 significant digits (validate/ compares p-values at 1e-9 absolute); the JSON export keeps full precision.
  const shown=value=>Number.isFinite(value)?String(Number(value.toPrecision(10))):String(value);
  const display=(value,key)=>value===null?NOT_ESTIMABLE:value===0&&key==='robust.p'?P_BOUND:shown(value);
  function quantities(r){
    const out={rows:r.rows,clusters:r.clusters,logLik:r.logLik};
    if(r.robust.status!=='unavailable')for(const [key,v] of Object.entries(r.robust))out['robust.'+key]=v;
    r.profiles.forEach((p,j)=>{for(const key of ['estimate','lower','upper'])out[`profile.${j}.${key}`]=p[key];for(let i=0;i<p.x.length;i++){out[`profile.${j}.x.${i}`]=p.x[i];out[`profile.${j}.ll.${i}`]=p.ll[i];}});
    return out;
  }
  function label(key){const p=key.split('.');return labels[key]||(names[+p[1]]+' '+({estimate:'estimate',lower:'95% profile CI lower',upper:'95% profile CI upper',x:'profile variance',ll:'profile log-likelihood'}[p[2]])+(p.length===4?' (mark '+(+p[3]+1)+')':''));}
  const node=(tag,text,parent)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(parent)parent.append(n);return n;};
  function plot(doc,p,j){
    const ns='http://www.w3.org/2000/svg';
    const svg=doc.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 600 300');svg.setAttribute('role','img');svg.setAttribute('aria-label',names[j]+' profile likelihood');
    svg.style.cssText='display:block;width:600px;max-width:100%;height:auto;background:white;color:#172030;overflow:visible;font:12px Arial,sans-serif;fill:#172030;stroke:none';
    const add=(tag,attrs,text)=>{const el=doc.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));if(text!==undefined)el.textContent=text;svg.append(el);return el;};
    const xmin=0,xmax=Math.max(...p.x),ymin=Math.min(...p.ll),ymax=Math.max(...p.ll),yr=Math.max(ymax-ymin,1e-12);
    const x=v=>75+490*(v-xmin)/(xmax-xmin),y=v=>245-200*(v-ymin)/yr;
    add('path',{d:'M75 45V245H565',fill:'none',stroke:'#172030','stroke-width':1});
    add('polyline',{points:p.x.map((v,i)=>`${x(v)},${y(p.ll[i])}`).join(' '),fill:'none',stroke:'#2457a6','stroke-width':2});
    p.x.forEach((v,i)=>add('circle',{cx:x(v),cy:y(p.ll[i]),r:3,fill:'#2457a6',stroke:'none'}));
    const text=(xx,yy,s,anchor='middle')=>add('text',{x:xx,y:yy,fill:'#172030',stroke:'none','font-size':12,'font-family':'Arial, sans-serif','font-weight':'normal','text-anchor':anchor},s);
    text(300,20,names[j]);text(320,290,'Variance');text(75,265,'0');text(565,265,xmax.toPrecision(5));text(68,248,ymin.toPrecision(5),'end');text(68,49,ymax.toPrecision(5),'end');text(75,36,'REML log-likelihood','start');
    return svg;
  }
  function render(r,target=document.getElementById('alm-plus-output')){
    target.replaceChildren();
    if(r.status!=='ok'){const p=node('p',r.reason,target);p.dataset.refusal='';p.setAttribute('role','alert');return;}
    node('h3','CR2 cluster-robust inference',target);
    if(r.robust.status==='unavailable'){const p=node('p',r.robust.reason,target);p.dataset.robustUnavailable='';}
    const wrap=node('div',undefined,target);wrap.style.overflowX='auto';const table=node('table',undefined,wrap);node('caption',r.robust.status==='unavailable'?'REML variance profiles (10 significant digits; the JSON export keeps full precision)':'CR2 cluster-robust inference for the pooled effect (10 significant digits; the JSON export keeps full precision)',table);const head=node('tr',undefined,node('thead',undefined,table));for(const h of ['Quantity','Value'])node('th',h,head).scope='col';
    const tbody=node('tbody',undefined,table);
    for(const [key,value] of Object.entries(quantities(r)).filter(([k])=>!/^profile\.[01]\.(x|ll)\./.test(k))){const tr=node('tr',undefined,tbody);node('th',label(key),tr).scope='row';const td=node('td',display(value,key),tr);td.dataset.quantity=key;}
    r.profiles.forEach((p,j)=>{const figure=node('figure',undefined,target);figure.style.margin='1rem 0';figure.append(plot(document,p,j));node('figcaption',names[j]+': the other component is re-estimated at each point. The interval uses the profile likelihood-ratio cutoff.',figure);});
    const details=node('details',undefined,target);node('summary','Profile coordinates',details);
    const pwrap=node('div',undefined,details);pwrap.style.overflowX='auto';const pt=node('table',undefined,pwrap);
    for(const [key,value] of Object.entries(quantities(r)).filter(([k])=>/^profile\.[01]\.(x|ll)\./.test(k))){const tr=node('tr',undefined,pt);node('th',label(key),tr).scope='row';const td=node('td',display(value,key),tr);td.dataset.quantity=key;}
  }
  function rows(){
    // Strict parsing for extras: do not silently discard malformed input rows.
    // Decimal and exponent forms only. Number() also accepts hexadecimal, binary and octal
    // literals ('0x1F' -> 31), so a pasted radix literal would be analysed instead of refused;
    // the same pattern is used by the meta-regression extras parser.
    const lines=document.getElementById('src').value.trim().split(/\r?\n/).filter(x=>x.trim());
    // Fields are split, refused and warned on as the page's own parser does (index.html splitRows, the same code
    // below): a row the page warns on is computed as the page reads it, with the warning beside the extras' status.
    warnings=[];
    const split=splitRows(lines), commas=decimalCommas(split);
    return lines.map((line,i)=>{
      const {sep,other}=split[i]; let a=split[i].parts;
      if(sep!==',')a=a.map((x,j)=>j===1||j===2?x.replace(',','.'):x);
      if(a[0]&&DECIMAL.test(a[1])&&commas[i])throw Error(`Row ${i+1}: ${a.length} columns: numbers split at a decimal comma (effect ${a[1]}, SE ${a[2]}, then "${a.slice(3).join(', ')}"); use "." for decimals or separate the fields with ";"`);
      if(a.length<3||!a[0]||!a[1]||!a[2]||!DECIMAL.test(a[1])||!DECIMAL.test(a[2])||!Number.isFinite(Number(a[1]))||!Number.isFinite(Number(a[2]))||Number(a[2])<=0)throw Error(`Row ${i+1}: need a study label, a finite effect and a positive standard error`);
      if(other)warnings.push(`row ${i+1} read as study "${a[0]}", effect ${a[1]}, SE ${a[2]}; it could also be study "${other[0]}", effect ${other[1]}, SE ${other[2]}; use one separator that is not in the labels`);
      else if(sep===','&&a.length>=4&&((/^[-+]?\d+$/.test(a[1])&&DECIMAL.test(a[3]))||(/^\d+$/.test(a[2])&&/^\d+$/.test(a[3]))))warnings.push(`row ${i+1} read as effect ${a[1]}, SE ${a[2]}, label "${a.slice(3).join(', ')}"; if a decimal comma was meant, use "." or separate fields with ";"`);
      return {cluster:a[0],y:Number(a[1]),v:Number(a[2])**2};});
  }
  // As index.html commaSigns and decimalCommas: rows whose numbers were split at a decimal comma.
  function commaSigns(p) {
    const digits = x => /^\d+$/.test(x || '');
    if (/^[-+]?0$/.test(p[1]) && /^0\d+$/.test(p[2]) && /^\d*\.\d+$/.test(p[3] || '')) return 2;
    if (!digits(p[2]) || !digits(p[3])) return 0;
    if (Number(p[2]) === 0) return 2;
    if (!/^[-+]?\d+$/.test(p[1])) return 0;
    const zeroEffect = Number(p[1]) === 0, zeroSe = p[2][0] === '0', pair = p.length === 5 && digits(p[4]), zeroPair = pair && p[3] === '0';
    if (zeroSe ? zeroEffect || pair : zeroEffect && zeroPair) return 2;
    return zeroSe || zeroPair ? 1 : 0;
  }
  function decimalCommas(split) {
    const s = split.map(x => x.parts[0] === '' && x.parts.length === 1 ? null : x.sep === ',' ? commaSigns(x.parts) : 0);
    const rows = s.filter(x => x !== null), settled = rows.includes(2) || (rows.length > 1 && !rows.includes(0));
    return s.map(x => x === 2 || (x === 1 && settled));
  }
  function splitRows(lines) {
    var cut = function (line, s) { return line.split(s).map(function (x) { return x.trim(); }); };
    var reads = function (p, s) {
      var n = function (x) { return DECIMAL.test(s === ',' ? x : x.replace(',', '.')); };
      return p.length >= 3 && !!p[0] && n(p[1]) && n(p[2]);
    };
    var all = lines.map(function (line) {
      var parts = {}, ok = [], wide = [];
      [',', ';', '\t'].forEach(function (s) {
        if (line.indexOf(s) < 0) return;
        parts[s] = cut(line, s);
        if (parts[s].length >= 3) wide.push(s);
        if (reads(parts[s], s)) ok.push(s);
      });
      return { parts: parts, ok: ok, wide: wide };
    });
    var votes = { ',': 0, ';': 0, '\t': 0 };
    all.forEach(function (r) { if (r.ok.length === 1 && r.wide.length === 1) votes[r.ok[0]]++; });
    var used = [',', ';', '\t'].filter(function (s) { return votes[s] > 0; }).sort(function (x, y) { return votes[y] - votes[x]; });
    var lead = used.length && (used.length === 1 || votes[used[0]] > votes[used[1]]) ? used[0] : null;
    return all.map(function (r, i) {
      var sep = r.ok[0], other = null;
      if (r.ok.length > 1) {
        sep = lead && r.ok.indexOf(lead) >= 0 ? lead : r.ok[0];
        other = r.ok.filter(function (s) { return s !== sep; })[0];
      } else if (r.ok.length === 1 && used.length === 1 && used[0] !== sep && r.wide.indexOf(used[0]) >= 0) sep = used[0];
      if (!sep) sep = r.wide[0] || [',', ';', '\t'].filter(function (s) { return r.parts[s]; })[0];
      return sep ? { sep: sep, parts: r.parts[sep], other: other ? r.parts[other] : null } : { sep: ',', parts: [lines[i].trim()], other: null };
    });
  }
  let warnings=[];
  function warnText(){return warnings.length?' Check '+warnings.length+' row(s): '+warnings.slice(0,5).join('; ')+(warnings.length>5?'; …':'')+'.':'';}
  let result=null,source=null;
  node('h2','Cluster-robust inference and variance profiles',mount);
  node('p','Intercept-only three-level REML with diagonal sampling variances. CR2 uses study clusters and Satterthwaite degrees of freedom. Variance intervals are 95% profile-likelihood intervals. These extras fit the current input separately.',mount);
  const hint=node('p','Uses the rows in the Effect sizes box above (study, effect, SE, optional label). Each row is one effect; rows with the same study form one cluster. Needs at least two studies and at least one study with two or more effects.',mount);hint.id='alm-plus-hint';
  const controls=node('div',undefined,mount);controls.setAttribute('role','group');controls.setAttribute('aria-label','Extras controls');controls.style.cssText='display:flex;flex-wrap:wrap;gap:.5rem';
  const example=node('button','Load example and calculate',controls);example.type='button';example.id='alm-plus-example';example.setAttribute('aria-describedby','alm-plus-hint');
  const run=node('button','Calculate extras',controls);run.type='button';run.id='alm-plus-run';run.setAttribute('aria-describedby','alm-plus-hint');
  const download=node('button','Export extras (JSON)',controls);download.type='button';download.id='alm-plus-export';download.disabled=true;
  const status=node('p','Ready.',mount);status.setAttribute('role','status');status.setAttribute('aria-live','polite');status.id='alm-plus-status';
  node('div',undefined,mount).id='alm-plus-output';
  node('div',undefined,mount).id='alm-plus-validate';
  function calculate(){
    source=document.getElementById('src').value;
    try {result=AlmMultilevelPlusEngine.fit(rows());render(result);status.textContent=(result.robust.status==='unavailable'?'Variance profiles calculated. '+result.robust.reason:'Extras calculated.')+warnText();download.disabled=false;return result;}
    catch(e){result=null;download.disabled=true;render({status:'refused',reason:e.message});status.textContent='Extras refused: '+e.message;throw e;}
  }
  run.onclick=()=>{status.textContent='Calculating extras… large inputs can take a minute or more.';run.disabled=true;setTimeout(()=>{try{calculate();}catch{}finally{run.disabled=false;}},0);};
  // One click: restore the page's built-in example rows, refit the original analysis, then the extras.
  example.onclick=()=>{const src=document.getElementById('src');src.value=src.defaultValue;src.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('btn-run')?.click();run.onclick();};
  function exportText(){if(!result||source!==document.getElementById('src').value)throw Error('Extras out of date — calculate again');return JSON.stringify({model:'Three-level REML; diagonal sampling V',inference:result.robust.status==='unavailable'?result.robust.reason:'CR2; Satterthwaite; 95% confidence',...result,producedBy:window.AlmBuildInfo||null},null,2)+'\n';}
  download.onclick=()=>{try{const url=URL.createObjectURL(new Blob([exportText()],{type:'application/json'}));const a=node('a');a.href=url;a.download='multilevel-extras.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),0);}catch(e){status.textContent=e.message;}};
  function stale(){if(source!==null&&source!==document.getElementById('src').value){result=null;source=null;download.disabled=true;document.getElementById('alm-plus-output').replaceChildren();status.textContent='Extras out of date — calculate again';}}
  document.getElementById('src').addEventListener('input',stale);setInterval(stale,150);
  function capture(){return {result,source,status:status.textContent,html:document.getElementById('alm-plus-output').innerHTML,disabled:download.disabled};}
  function restore(s){result=s.result;source=s.source;status.textContent=s.status;document.getElementById('alm-plus-output').innerHTML=s.html;download.disabled=s.disabled;}
  window.AlmMultilevelPlus={quantities,label,display,notEstimable:NOT_ESTIMABLE,plot,render,rows,warnings:()=>warnings.slice(),calculate,exportText,capture,restore};
})();
