import { test, expect } from '@playwright/test';
import fs from 'node:fs';
const ref=JSON.parse(fs.readFileSync(new URL('./unit/fxc-ipd-reference.json',import.meta.url)));
for (const width of [1280,390]) test(`IPD five numerical regressions and displayed refusals at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:900});
  await page.goto('/IPD-Meta-Pro/ipd-meta-pro.html');
  const got=await page.evaluate(r=>{
    const c=r.survival[0];
    const data=c.time.map((time,i)=>({time,event:c.event[i],treatment:c.x[i]}));
    const cox=Statistics.coxRegression(data,'time','event','treatment');
    const ml=MetaAnalysis.randomEffectsML([1e10,2e10,-3e10],[1e19,4e19,9e19]);
    const h2=MetaAnalysis.randomEffectsDL(r.h2.y,r.h2.v);
    const b=PublicationBias.beggTest(r.begg[0].y,r.begg[0].v);
    const e=PublicationBias.eggerTest(r.egger[0].y,r.egger[0].se);
    const show=(y,v)=>{
      Object.assign(APP.config,{outcomeType:'continuous',effectMeasure:'MD',reMethod:'DL',useHKSJ:false,confLevel:.95});
      APP.analysisSettings={...APP.config}; APP.data=[];
      const pooled=MetaAnalysis.randomEffectsDL(y,v), total=pooled.weights.reduce((a,b)=>a+b,0);
      const studies=y.map((effect,i)=>({study:'Diagnostic '+i,effect,variance:v[i],se:Math.sqrt(v[i]),
        ...MetaAnalysis.confidenceInterval(effect,Math.sqrt(v[i]),.95),n:100,events:0,p:.5,weight:pooled.weights[i]/total}));
      APP.results=normalizeResultsSchema({studies,pooled,pi:MetaAnalysis.predictionInterval(pooled,.95)});
      updateResults();
      return Object.fromEntries(['hetH2','beggZ','beggP','eggerZ','eggerP'].map(id=>[id,document.getElementById(id).textContent]));
    };
    const shownH2=show(r.h2.y,r.h2.v), shownBegg=show(r.begg[0].y,r.begg[0].v);
    const shownEgger=show(r.egger[0].y,r.egger[0].se.map(s=>s*s));
    const undefinedBias=show([1,2,3],[1,1,1]);
    APP.data=data.map(d=>({...d,event:0})); APP.config.outcomeType='survival';
    Object.assign(APP.config,{timeVar:'time',eventVar:'event',treatmentVar:'treatment'});
    const notes=[], original=showNotification;
    showNotification=(message,...args)=>{notes.push(message);original(message,...args);};
    try { fitFlexibleParametricModel(); } finally {showNotification=original;}
    return {cox,ml,h2,b,e,shownH2,shownBegg,shownEgger,undefinedBias,notes};
  },ref);
  expect(Math.abs(got.cox.hr-ref.survival[0].hr)).toBeLessThan(1e-4);
  expect(Math.abs(got.ml.tau2/1e20-ref.pool[0].tau2)).toBeLessThan(1e-4);
  expect(Math.abs(got.h2.H2/ref.h2.H2-1)).toBeLessThan(1e-6);
  expect(got.b.tau).toBe(ref.begg[0].tau);
  expect(Math.abs(got.e.p-ref.egger[0].p)).toBeLessThan(1e-6);
  expect(got.shownH2.hetH2).toBe('500000000000.00');
  expect(got.shownBegg.beggZ).toBe('0.00');
  expect(got.shownBegg.beggP).toBe('1.000');
  expect(got.shownEgger.eggerP).toBe('0.179');
  expect(got.undefinedBias.beggP).toMatch(/Not estimable/i);
  expect(got.undefinedBias.eggerP).toMatch(/Not estimable/i);
  expect(got.notes.join(' ')).toMatch(/Not computed: Cox regression/);
});
