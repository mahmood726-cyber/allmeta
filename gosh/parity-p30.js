/* Optional GOSH sampling workspace. No mutation of the original analysis/plot.
 * Uniform nonempty subsets: P(size=s)=choose(k,s)/(2^k-1).
 * Mulberry32 is reproducible here, but does not reproduce R's random stream.
 */
(function () {
  'use strict';
  function probabilities(k) {
    if (!Number.isInteger(k) || k < 2 || k > 100) throw Error('Study count '+k+': supported range is 2 to 100.');
    var p = Math.pow(2,-k), a=[];
    for(var s=1;s<=k;s++) { p*= (k-s+1)/s; a.push(p/(1-Math.pow(2,-k))); }
    return a;
  }
  function random(seed) {
    var state=seed>>>0;
    return function () { state=(state+0x6D2B79F5)>>>0; var t=state;
      t=Math.imul(t^(t>>>15),t|1); t^=t+Math.imul(t^(t>>>7),t|61);
      return ((t^(t>>>14))>>>0)/4294967296; };
  }
  // Independent Bernoulli inclusion, rejecting only the empty set, gives the
  // same conditional binomial distribution and uniform membership within size.
  function members(k, next) {
    var a; do { a=[]; for(var i=0;i<k;i++) if(next()<0.5) a.push(i); } while(!a.length);
    return a;
  }
  function fit(rows,model,pool) {
    if(!['FE','DL'].includes(model)) throw Error('Model '+model+': choose FE or DL.');
    rows.forEach(function(r,i){if(!Number.isFinite(r.te)||!Number.isFinite(r.se)||r.se<=0) throw Error('Row '+(i+1)+': invalid effect '+r.te+' or SE '+r.se+'.');});
    return pool(rows,model);
  }
  function options(k,draws) {
    probabilities(k);
    if(!Number.isFinite(draws)) throw Error('Draws '+draws+': enter a finite number.');
    // R rounds ties to even before checking subsets >= 2.
    var n=Math.floor(draws), fraction=draws-n;
    n=fraction<0.5?n:fraction>0.5?n+1:n%2?n+1:n;
    if(n<2 || n>100000) throw Error('Draws '+draws+': rounded count must be 2 to 100,000.');
    return {count:Math.min(n,Math.pow(2,k)-1),exact:n>=Math.pow(2,k)-1};
  }
  function run(rows,model,draws,pool,seed) {
    var rawSeed=seed===undefined?42:seed;
    seed=Number(rawSeed);
    if(String(rawSeed).trim()==='' || !Number.isFinite(seed) || Math.trunc(seed)<-2147483647 || Math.trunc(seed)>2147483647) throw Error('Seed '+rawSeed+': enter a finite signed R integer.');
    seed=Math.trunc(seed);
    var opt=options(rows.length,draws), next=random(seed), results=[];
    for(var j=0;j<opt.count;j++) {
      var m=opt.exact?Array.from({length:rows.length},function(_,i){return i;}).filter(function(i){return (j+1)&Math.pow(2,i);}):members(rows.length,next);
      results.push(Object.assign({members:m.map(function(i){return i+1;})},fit(m.map(function(i){return rows[i];}),model,pool)));
    }
    return {mode:opt.exact?'exact':'sampled',rng:'mulberry32',seed:seed,results:results};
  }
  var api={probabilities:probabilities,random:random,members:members,fit:fit,options:options,run:run};
  if(typeof module!=='undefined') module.exports=api;
  if(typeof document==='undefined') return;
  window.AlmGoshP30=api;
  var mount=document.getElementById('alm-parity-p30');
  mount.className='panel';
  mount.innerHTML='<details><summary>Optional metafor-distribution sampling</summary><p>Uses current effect/SE inputs and model. For 2 to 100 studies; requests at or above all possible subsets enumerate exactly. Uniform nonempty subsets, including single studies; duplicates are possible. Separate from the original preview. User-set Mulberry32 seed; R uses a different random stream. Fractional seeds are truncated as in R.</p><label>Requested fits <input id="p30-draws" type="number" value="5000" min="2" max="100000"></label> <label>Seed <input id="p30-seed" type="number" value="42" step="1"></label> <button type="button" id="p30-run">Run optional analysis</button><pre id="p30-status" role="status" aria-live="polite">Not run.</pre></details>';
  // Bounded display: 6 significant digits (the full-precision means are not shown).
  function sig6(x){return Number.isFinite(x)?String(Number(x.toPrecision(6))):'NA';}
  var status=document.getElementById('p30-status');
  document.getElementById('p30-run').addEventListener('click',function(){
    status.textContent='';
    try {
      var rows=window.__almGoshParse(document.getElementById('src').value);
      var out=run(rows,document.getElementById('model').value,Number(document.getElementById('p30-draws').value),window.__almGoshParityFit,document.getElementById('p30-seed').value);
      var means=out.results.reduce(function(a,p){a[0]+=p.mu;a[1]+=p.I2;return a;},[0,0]);
      status.textContent=out.mode+'; '+out.results.length+' fits; seed '+out.seed+' ('+out.rng+').\nMean estimate: '+sig6(means[0]/out.results.length)+'\nMean I2: '+sig6(means[1]/out.results.length)+'%';
    } catch(e) { status.textContent=e.message; }
  });
  // Clear optional results when their source changes, without running analysis.
  ['src','model','p30-draws','p30-seed'].forEach(function(id){document.getElementById(id).addEventListener('input',function(){status.textContent='Inputs changed. Run optional analysis again.';});});
})();
