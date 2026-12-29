/* Reporting only: completed page state and captured display metadata. */
(function(global) {
  'use strict';
  // These adapters describe their scoped analysis explicitly; generic pooling advice is inapplicable.
  var covered=['number of studies','effect measure','model (','how heterogeneity','sensitivity analyses','how reporting bias'];
  function build(r,m) {
    m=m||{};

    if(!r || ![r.fisher_chisq,r.fisher_p].every(Number.isFinite)) return {blocked:'No completed p-curve result is available.'};
    var p=function(x){return x<0.001?'p < 0.001':'p = '+x.toFixed(3);};
    var tokens=function(n,kind){return n+' '+kind+(n===1?' token':' tokens');}, was=function(n){return n===1?' was':' were';};
    var methods=['Significant p-values (0 < p < 0.05) were assessed for full-curve right skew using Fisher combination.'];
    var result='Across '+r.k+' significant p-values, Fisher chi-squared was '+r.fisher_chisq.toFixed(2)+', '+p(r.fisher_p)+'.';
    [['skew_full','Full-curve Stouffer right skew'],['skew_half','Half-curve Stouffer right skew'],['flat_full','Full-curve flatness'],['flat_half','Half-curve flatness']].forEach(function(pair){
      var z=r[pair[0]+'_z'], pv=r[pair[0]+'_p'];
      if(![z,pv].every(Number.isFinite)) return;
      methods.push(pair[1]+(pair[0].indexOf('flat')===0?' was tested against 33% power using '+r.flat_family+'.':' was tested using Stouffer combination.'));
      result+=' '+pair[1]+': Z = '+z.toFixed(2)+', '+p(pv)+'.';
    });
    if([r.pu_est,r.pu_ci_lb,r.pu_ci_ub].every(Number.isFinite)) {methods.push('The p-uniform estimate and interval used the z family.');result+=' The p-uniform estimate was '+r.pu_est.toFixed(3)+' (95% CI '+r.pu_ci_lb.toFixed(3)+' to '+r.pu_ci_ub.toFixed(3)+') in z-units.';}
    if(r.n_numeric_excluded) methods.push(tokens(r.n_numeric_excluded,'numeric')+' outside the significant range'+was(r.n_numeric_excluded)+' excluded.');
    if(r.n_invalid) methods.push(tokens(r.n_invalid,'nonnumeric')+was(r.n_invalid)+' excluded.');
    if(r.p_bounds && r.p_bounds.length) methods.push(r.p_bounds.length+(r.p_bounds.length===1?' p-value given as a bound was':' p-values given as bounds were')+' treated as exact.');
    return {extraMethods:methods,resultsText:result,coveredByExtra:covered};
  }
  if(typeof module!=='undefined' && module.exports) module.exports=build;
  if(global.document && global.AlmMethodsPanelState) global.AlmPageMethods=global.AlmMethodsPanelState.create({
    page:"p-curve",slug:"p-curve",inputs:"#src, #test, #df",read:function(){return global._almLastPcurve && global._almLastPcurve();},build:build
  });
})(typeof window!=='undefined'?window:globalThis);
