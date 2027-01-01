import vm from 'node:vm';
import { read, moduleAt, context, functions, extract, core, y, v, floorUpper, piUpper } from './stat-rule-harness.mjs';
export const legacyCases = [];
const cache=new Map();
function pairwise(file) {
  if(cache.has(file))return cache.get(file);
  const src=read(file), c=context({sum:a=>a.reduce((s,x)=>s+x,0),CONFIG:{},AppState:{settings:{}}});
  vm.runInContext(read('shared/stats-qt.js'),c);
  for(const n of ['lgamma','betainc','regularizedBeta','erf','dnorm','qnorm','dt','pt','qt','interpretPredictionInterval'])
    if(new RegExp('function\\s+'+n+'\\(').test(src)) c[n]=vm.runInContext(extract(file,n).expression,c);
  cache.set(file,c);return c;
}
for(const r of moduleAt('hub/shared/tests/unit/helpers/stat-rule-legacy.json')) {
  const calibrated=r.name==='calibratedPredictionInterval', standard=r.name==='predictionInterval_Standard';
  legacyCases.push({...r,id:r.file+':'+r.name,rule:'b',
    documented:calibrated?'Named calibrated method; normal critical value not explained in page text found'
      :standard?'Returned df_note states k-2; legacy default alternative documented in returned result':'No page statement of k-2 found',
    input:standard?'mu=.2,se=.3,tau2=.1,k=3,95%':'y=[.1,.2,.3],v=[1,1,1],tau2=0,95%',
    note:'Original function executed with its own probability helpers; '+(calibrated?'retain calibration scale, compare critical value only.':'legacy copies are separate from current hub entrypoints.'),
    evaluate(){const c=pairwise(r.file), fn=vm.runInContext(extract(r.file,r.name).expression,c);
      const f=standard?fn(.2,.3,.1,3):fn(y,v,0);
      const now=calibrated?f.predictionInterval.upper:f.upper;
      const expected=standard?piUpper(.2,.3,.1,3):calibrated?.2+core._qt(.975,2)*(.15/Math.sqrt(1.5)):floorUpper;
      return {now,expected};
    }});
}
// Four entered studies, each with three points to make the study-specific quadratic GLS nonsingular.
const points=Array.from({length:4},(_,i)=>[0,1,2].map(dose=>({id:'synthetic-'+i,dose,logRR:.1*dose,se:.2}))).flat();
for(const r of moduleAt('hub/shared/tests/unit/helpers/stat-rule-dose-copies.json')) {
  legacyCases.push({...r,id:r.file+':forest-pi',rule:'b',documented:'No: forest row labels Prediction Interval without df; engine comments elsewhere say k-1',
    input:'4 study groups x doses [0,1,2],logRR=.1*dose,se=.2; supplied fit beta=[0,.2,0],seHK[1]=.3,tau2=.1',
    note:'Execute real forest renderer with a synthetic fitted-result object; compare displayed RR upper limit rounded to 2 decimals.',
    evaluate(){const el={innerHTML:''};const c=functions(r.file,['normCDF','normCDFinv','tCDFinv','tCDF','gammaln','betainc','betacf','checkMatrixSingularity','isPositiveSemiDefinite','buildGLSCovariance','invertMatrix','solve3x3','invert3x3','updateForestPlot'],
      {document:{getElementById:()=>el}});
      for(const name of ['NUMERICAL_TOLERANCE','DETERMINANT_THRESHOLD','RIDGE_PENALTY']) {
        const declaration=read(r.file).match(new RegExp('const '+name+'\\s*=\\s*[^;]+;'));
        if(!declaration)throw Error('Missing source constant '+name);
        vm.runInContext(declaration[0],c);
      }
      c.updateForestPlot(structuredClone(points),{beta:[0,.2,0],se:[.2,.3,.1],seHKSJ:[.2,.3,.1],dfHKSJ:3,tau2:.1});
      const m=el.innerHTML.match(/Prediction Interval[\s\S]*?\[([^,]+),\s*([^\]]+)\]/);
      if(!m)throw Error('Forest PI row not found');
      return {now:Number(m[2]),expected:Number(Math.exp(piUpper(.2,.3,.1,4)).toFixed(2))};
    }});
}
