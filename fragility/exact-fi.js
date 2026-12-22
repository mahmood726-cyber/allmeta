/* Exact minimum fragility index for the page-local fragility analysis.
 * The greedy procedure (fragility::frag.ma and FragilityParity.calculate) returns an upper bound on the minimum
 * number of single-patient event-status changes needed to flip significance. This module searches every allocation
 * of m changes over the 2k study-arm cells, in the same direction the greedy search uses, for m = 1, 2, ... up to
 * greedy FI - 1. If none flips, the greedy FI is the exact minimum; otherwise the first m that flips is.
 * A bounded search fails closed: if the evaluation budget runs out, the result says "not proven" and reports the
 * levels fully searched. It never reports an unproven minimum.
 */
(function(root){
  'use strict';
  function exactFI(input, opts, search) {
    const P=root.FragilityParity;
    const maxEvals=search&&search.maxEvals!==undefined?search.maxEvals:2e6;
    const g=P.calculate(input,opts);
    const out={greedyFI:g.FI,exactFI:null,exact:false,proven:false,searchedUpTo:0,evaluations:0,modifications:null,pooled:g.pooled,options:g.options,status:g.status};
    if(g.FI===null) return out;
    const o=g.options, rows=P.prepare(input).rows, k=rows.length;
    const nv=o.measure==='RD'?o.nullValue:Math.log(o.nullValue);
    const p0=P.pool(rows,o), less=p0.hi<nv;
    const cells=[];
    for(let i=0;i<k;i++) for(const arm of ['control','treatment']) {
      const key=arm==='control'?'e0':'e1', nk=arm==='control'?'n0':'n1';
      const dir=(arm==='control'?-1:1)*(less?1:-1);
      const cap=dir<0?rows[i][key]:rows[i][nk]-rows[i][key];
      if(cap>0) cells.push({i,key,dir,cap,arm});
    }
    const work=rows.map(s=>({...s}));
    let evals=0, found=null, aborted=false;
    function flips() {
      evals++;
      let p; try { p=P.pool(work,o); } catch(e) { return false; }
      return less?p.hi>=nv:p.lo<=nv;
    }
    function dfs(c,left) {
      if(found||aborted) return;
      if(left===0) {
        if(evals>=maxEvals) {aborted=true; return;}
        if(flips()) found=cells.map(x=>({study:x.i+1,arm:x.arm,dir:x.dir,n:Math.abs(work[x.i][x.key]-rows[x.i][x.key])})).filter(x=>x.n>0);
        return;
      }
      if(c===cells.length) return;
      const cell=cells[c];
      // cells after this one must be able to absorb what is left
      let rest=0; for(let j=c+1;j<cells.length;j++) rest+=cells[j].cap;
      for(let take=Math.min(cell.cap,left);take>=0&&!found&&!aborted;take--) {
        if(left-take>rest) break;
        work[cell.i][cell.key]=rows[cell.i][cell.key]+cell.dir*take;
        dfs(c+1,left-take);
      }
      work[cell.i][cell.key]=rows[cell.i][cell.key];
    }
    for(let m=1;m<g.FI&&!found&&!aborted;m++) {
      dfs(0,m);
      if(!found&&!aborted) out.searchedUpTo=m;
    }
    out.evaluations=evals;
    if(found) {
      out.exactFI=out.searchedUpTo+1; out.exact=true; out.proven=true; out.modifications=found;
    } else if(!aborted) {
      out.exactFI=g.FI; out.exact=true; out.proven=true; out.searchedUpTo=g.FI-1; out.modifications=g.modifications;
    } else {
      out.status='Exact search not completed within the evaluation budget; greedy FI '+g.FI+' is an upper bound; no change set of size up to '+out.searchedUpTo+' flips significance.';
    }
    return out;
  }
  const api={exactFI};
  if(typeof module!=='undefined'&&module.exports) module.exports=api;
  root.FragilityExact=api;
})(typeof window==='undefined'?globalThis:window);
