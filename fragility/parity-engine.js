/* Page-local opt-in analysis. Independent greedy search; R is a black-box oracle.
 * Uses the existing read-only effect-size and pooling APIs. No clinical data baked in.
 */
(function(root){
  'use strict';
  const methods=['PM','EB','SJ','HS','HE','DL','FE'];
  function options(o={}) {
    const measure=o.measure===undefined?'OR':o.measure;
    const method=o.method===undefined?'DL':o.method;
    const alpha=o.alpha===undefined?.05:o.alpha;
    const nullValue=o.nullValue===undefined?(measure==='RD'?0:1):o.nullValue;
    if(!['OR','RR','RD'].includes(measure)) throw Error('measure: '+measure+' is not OR, RR or RD');
    if(!methods.includes(method)) throw Error('method: '+method+' is not supported');
    if(!Number.isFinite(alpha)||alpha<=0||alpha>=1) throw Error('alpha: '+alpha+' must be between 0 and 1 (exclusive)');
    if(!Number.isFinite(nullValue)||(measure==='RD'?(nullValue < -1 || nullValue > 1):nullValue<=0))
      throw Error('nullValue: '+nullValue+' must be '+(measure==='RD'?'between -1 and 1':'positive'));
    return {measure,method,alpha,nullValue};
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
  function fit(rows,o) {
    const effects=rows.map(s=>root.AlmFragility._escalc(s.e1,s.n1-s.e1,s.e0,s.n0-s.e0,o.measure,false));
    const r=root.AlmMaCore.pool(effects.map(e=>e.yi),effects.map(e=>e.vi),{method:o.method});
    // Lower-tail quantile avoids loss of precision from 1-alpha/2 for small alpha.
    const z=-root.AlmMaCore._qnorm(o.alpha/2);
    const result={est:r.mu,lo:r.mu-z*r.se,hi:r.mu+z*r.se,tau2:r.tau2};
    if(!Object.values(result).every(Number.isFinite)) throw Error('fit: non-finite result for these rows/options');
    return result;
  }
  function pool(rows,o) { return fit(prepare(rows).rows,options(o)); }
  function calculate(input,opts) {
    const prepared=prepare(input), rows=prepared.rows, total=validate(rows), o=options(opts);
    const pooled=fit(rows,o), nv=o.measure==='RD'?o.nullValue:Math.log(o.nullValue);
    const less=pooled.hi<nv, significant=less||pooled.lo>nv;
    const result={options:o,pooled,FI:null,FQ:null,modifications:[],rounded:prepared.rounded,
      status:'Initially non-significant; reverse fragility is not offered.'};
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
  root.FragilityParity=api;
})(typeof window==='undefined'?globalThis:window);
