/* Page-local opt-in analysis. Independent greedy search; R is a black-box oracle.
 * Uses the existing read-only effect-size and pooling APIs. No clinical data baked in.
 */
(function(root){
  'use strict';
  const methods=['PM','EB','SJ','HS','HE','DL','FE'];
  function options(o={}) {
    const base=root.FragilityParity.options(o);
    const test=o.test===undefined?'z':o.test;
    if(!['z','t','knha','adhoc'].includes(test)) throw Error('test: '+test+' is not supported');
    const drop00=o.drop00===undefined?false:o.drop00;
    if(typeof drop00!=='boolean') throw Error('drop00: '+drop00+' must be true or false');
    const add=o.add===undefined?.5:o.add;
    if(!Number.isFinite(add)) throw Error('add: '+add+' must be finite');
    const to=o.to===undefined?'only0':o.to;
    if(!['all','only0','if0all','none'].includes(to))throw Error('to: '+to+' is not all, only0, if0all or none');
    const tau2=o.tau2;
    if(tau2!==undefined&&!Number.isFinite(tau2))throw Error('tau2: '+tau2+' must be finite');
    return {...base,test,drop00,add,to,...(tau2===undefined?{}:{tau2:Math.max(0,tau2),requestedTau2:tau2})};
  }
  function validate(rows) {
    if(!Array.isArray(rows)||rows.length<2) throw Error('rows: at least two studies are required');
    let n=0;
    rows.forEach((s,i)=>{
      for(const key of ['e1','n1','e0','n0']) if(!Number.isSafeInteger(s[key])||s[key]<0)
        throw Error(`row ${i+1}, ${key}: ${s[key]} must be a non-negative safe integer`);
      for(const arm of ['0','1']) if(s['e'+arm]>s['n'+arm])
        throw Error(`row ${i+1}, e${arm}/n${arm}: ${s['e'+arm]}/${s['n'+arm]} requires events <= total`);
      n+=s.n1+s.n0;
      if(!Number.isSafeInteger(n)) throw Error(`row ${i+1}: cumulative sample size ${n} exceeds exact integer range`);
    });
    return n;
  }
  function prepare(input) {
    if(!Array.isArray(input)) throw Error('rows: expected an array');
    const rounded=[];
    const rows=input.map((s,i)=>{
      const row={...s};
      for(const key of ['e1','n1','e0','n0']) {
        const value=s[key];
        if(!Number.isFinite(value)||value<0) throw Error(`row ${i+1}, ${key}: ${value} must be finite and non-negative`);
        const floor=Math.floor(value);
        row[key]=value-floor===.5?(floor%2===0?floor:floor+1):Math.round(value);
        if(row[key]!==value) rounded.push(`Row ${i+1}, ${key}: ${value} rounded to ${row[key]} (R ties-to-even).`);
      }
      return row;
    });
    validate(rows);
    return {rows,rounded};
  }
  function parse(text) {
    const studies=[],labels=[];
    text.split(/\r?\n/).forEach((line,i)=>{
      if(!line.trim()||line.trim().startsWith('#')) return;
      const match=/^([^,\t]*)[,\t]([^,\t]*)[,\t]([^,\t]*)[,\t]([^,\t]*)(?:[,\t]([\s\S]*))?$/.exec(line);
      if(!match) throw Error(`line ${i+1}: expected e1,n1,e0,n0; received ${line}`);
      const row={};
      ['e1','n1','e0','n0'].forEach((key,j)=>{
        const raw=match[j+1].trim();
        if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw)) throw Error(`line ${i+1}, ${key}: invalid value "${raw}"`);
        row[key]=Number(raw);
      });
      studies.push(row);
      let label=(match[5]||'').trim();
      if(/^"[\s\S]*"$/.test(label)) label=label.slice(1,-1).replace(/""/g,'"');
      labels.push(label||`Study ${studies.length}`);
    });
    return {studies,labels};
  }
  function effectsFor(rows,o) {
    // Excluded rows must not trigger if0all correction in the retained studies.
    const anyZero=rows.some(s=>!(o.drop00&&((s.e1===0&&s.e0===0)||(s.e1===s.n1&&s.e0===s.n0)))&&[s.e1,s.n1-s.e1,s.e0,s.n0-s.e0].includes(0));
    const audit=[];
    const effects=rows.map((s,i)=>{
      let a=s.e1,b=s.n1-s.e1,c=s.e0,d=s.n0-s.e0;
      const entry={row:i+1,included:false,correction:0,reason:''};audit.push(entry);
      if(o.drop00&&((a===0&&c===0)||(b===0&&d===0))){entry.reason='Excluded double-zero/all-event row';return null;}
      if(o.to==='all'||(o.to==='only0'&&[a,b,c,d].includes(0))||(o.to==='if0all'&&anyZero)){a+=o.add;b+=o.add;c+=o.add;d+=o.add;entry.correction=o.add;}
      let yi,vi;
      if(o.measure==='RD') {yi=a/(a+b)-c/(c+d);vi=a*b/(a+b)**3+c*d/(c+d)**3;}
      else if(o.measure==='RR') {yi=Math.log((a/(a+b))/(c/(c+d)));vi=1/a-1/(a+b)+1/c-1/(c+d);}
      else {yi=Math.log(a*d/(b*c));vi=1/a+1/b+1/c+1/d;}
      if(!Number.isFinite(yi)||!Number.isFinite(vi)){entry.reason='Omitted non-finite effect or variance';return null;}
      if(vi<=0)throw Error(`row ${i+1}: sampling variance ${vi} is not positive for ${o.measure}`);
      entry.included=true;entry.reason=entry.correction?'Continuity correction applied to all four cells':'Uncorrected';
      return {yi,vi};
    }).filter(Boolean);
    effects.audit=audit;
    return effects;
  }
  function _lnGammaMC(x) {
    var c = [76.18009172947146, -86.50532032941677, 24.01409824083091,
      -1.231739572450155, 1.208650973866179e-3, -5.395239384953e-6];
    var y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t);
    var s = 1.000000000190015;
    for (var j = 0; j < 6; j++) { y++; s += c[j] / y; }
    return -t + Math.log(2.5066282746310005 * s / x);
  }
  function _betacf(a, b, x) {
    var FPMIN = 1e-300, qab = a + b, qap = a + 1, qam = a - 1;
    var c = 1, d = 1 - qab * x / qap;
    if (Math.abs(d) < FPMIN) d = FPMIN; d = 1 / d; var h = d;
    for (var m = 1; m <= 300; m++) {
      var m2 = 2 * m;
      var aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
      c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
      c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d; var del = d * c; h *= del;
      if (Math.abs(del - 1) < 1e-14) break;
    }
    return h;
  }
  function _betai(a, b, x) {
    if (x <= 0) return 0; if (x >= 1) return 1;
    var bt = Math.exp(_lnGammaMC(a + b) - _lnGammaMC(a) - _lnGammaMC(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? bt * _betacf(a, b, x) / a : 1 - bt * _betacf(b, a, 1 - x) / b;
  }
  function _tcdf(t, df) {
    var x = df / (df + t * t), ib = 0.5 * _betai(df / 2, 0.5, x);
    return t >= 0 ? 1 - ib : ib;
  }
  // Numerical Recipes erfc approximation, evaluated directly in the upper tail.
  function normalTwoTail(z) {
    const x=Math.abs(z)/Math.SQRT2,t=1/(1+.5*x);
    return Math.min(1,t*Math.exp(-x*x-1.26551223+t*(1.00002368+t*(.37409196+t*(.09678418+t*(-.18628806+t*(.27886807+t*(-1.13520398+t*(1.48851587+t*(-.82215223+t*.17087277))))))))));
  }
  function fit(rows,o) {
    const effects=effectsFor(rows,o);
    if(!effects.length) throw Error('fit: all rows excluded by drop00');
    const r=root.AlmMaCore.pool(effects.map(e=>e.yi),effects.map(e=>e.vi),{method:o.method,tau2:o.tau2});
    const df=effects.length-1;
    let se=r.se;
    if(o.test==='knha'||o.test==='adhoc') {
      const q=effects.reduce((sum,e)=>sum+(e.yi-r.mu)**2/(e.vi+r.tau2),0)/df;
      se*=Math.sqrt(o.test==='adhoc'?Math.max(1,q):q);
    }
    const crit=o.test==='z'?-root.AlmMaCore._qnorm(o.alpha/2):-root.AlmMaCore._qt(o.alpha/2,df);
    const result={est:r.mu,lo:r.mu-crit*se,hi:r.mu+crit*se,tau2:r.tau2};
    if(!Object.values(result).every(Number.isFinite)) throw Error('fit: non-finite result for these rows/options');
    const nv=o.measure==='RD'?o.nullValue:Math.log(o.nullValue);
    const stat=Math.abs((r.mu-nv)/se);
    result.pval=o.test==='z'?normalTwoTail(stat):2*_tcdf(-stat,df);
    result.audit=effects.audit;
    return result;
  }
  function pool(rows,o) { return fit(prepare(rows).rows,options(o)); }
  function calculate(input,opts) {
    const prepared=prepare(input), rows=prepared.rows, total=validate(rows), o=options(opts);
    const pooled=fit(rows,o), nv=o.measure==='RD'?o.nullValue:Math.log(o.nullValue);
    const less=pooled.hi<nv, significant=less||pooled.lo>nv;
    const result={options:o,pooled,FI:null,FQ:null,modifications:[],steps:[],rounded:prepared.rounded,
      status:'Initially non-significant; reverse fragility is not offered.'};
    if(o.requestedTau2<0)result.rounded.push(`tau2: ${o.requestedTau2} constrained to 0, as in metafor.`);
    if(!significant) return result;
    // Direction and candidate ordering follow the public Atal greedy procedure.
    // A bounded search fails closed: a truncated path is never reported as a FI.
    for(let step=0;step<100000;step++) {
      let best=null;
      for(const arm of ['control','treatment']) {
        const key=arm==='control'?'e0':'e1', nk=arm==='control'?'n0':'n1';
        const dir=(arm==='control'?-1:1)*(less?1:-1);
        for(let i=0;i<rows.length;i++) {
          if(rows[i][key]+dir<0||rows[i][key]+dir>rows[i][nk]) continue;
          const trial=rows.map(s=>({...s})); trial[i][key]+=dir;
          const p=fit(trial,o), bound=less?p.hi:p.lo, flip=less?bound>=nv:bound<=nv;
          if(!best||flip||(less?bound>best.bound:bound<best.bound)) best={trial,bound,flip,study:i+1,arm,dir};
          if(flip) break;
        }
        if(best&&best.flip) break;
      }
      if(!best) {result.status='Significance cannot be altered.'; return result;}
      rows.splice(0,rows.length,...best.trial);
      result.modifications.push({study:best.study,arm:best.arm,dir:best.dir});
      result.steps.push({audit:fit(rows,o).audit});
      if(best.flip) {
        result.FI=result.modifications.length; result.FQ=result.FI/total;
        result.status='Significance altered to non-significance.';
        return result;
      }
    }
    throw Error('Search exceeded 100000 modifications; FI not computed.');
  }
  const api={calculate,pool,options,methods,parse,prepare};
  if(typeof module!=='undefined'&&module.exports) module.exports=api;
  root.FragilityParityB2=api;
})(typeof window==='undefined'?globalThis:window);
