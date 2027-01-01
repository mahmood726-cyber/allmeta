import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const c=JSON.parse(readFileSync(new URL('./unit/h003-nma-dl-reference.json',import.meta.url),'utf8')).cases[0];
const scalar=x=>Array.isArray(x)?x[0]:x;
const near=(a,b)=>expect(Math.abs(a-b)).toBeLessThanOrEqual(1e-6);
const check=r=>{
  expect(r.ok).toBe(true);near(r.tau2,c.expected.tau2);
  near(r.d[0],scalar(c.expected.d));near(Math.sqrt(r.cov[0][0]),scalar(c.expected.se));
};
for(const name of ['nma','cinema','nmi','nma-survival-nph','analyse-my-data','paper']) {
  test(`H003: ${name} loads the corrected shared DL engine`,async({page})=>{
    await page.goto(`/${name}/`);
    check(await page.evaluate(rows=>AlmNmaMultiarm.fit(rows,{ref:'A',model:'re',method:'DL'}),c.rows));
  });
}
test('H003: NMA renders the R-backed estimate and heterogeneity',async({page})=>{
  await page.goto('/nma/');
  await page.selectOption('#f-model','re');await page.selectOption('#f-tau','DL');await page.selectOption('#f-scale','log');
  await page.fill('#f-data',c.rows.map(r=>[r.study,r.t1,r.t2,r.est,r.se].join(',')).join('\n'));
  await page.click('#btn-run');
  await expect(page.locator('#ref-host')).toContainText('4.950000000000');
  await expect(page.locator('#het-host')).toContainText('49.5');
});
test('H003: NMI interpolation and CINeMA assessment inherit the correction',async({page})=>{
  await page.goto('/nmi/');
  check(await page.evaluate(rows=>AlmNMI.fit(rows.map(r=>({...r,X:[[0],[1]],TE:[r.est,r.est],
    se:[Math.SQRT2*r.se,Math.SQRT2*r.se]})),[.5],{ref:'A',model:'re',cov:'independent',points:'subgroups'}),c.rows));
  await page.goto('/cinema/');
  const r=await page.evaluate(rows=>AlmCinemaData.assess(rows,{model:'random',delta:.5}),c.rows);
  expect(r.ok).toBe(true);near(r.tau2,c.expected.tau2);
  near(r.comparisons[0].est,-scalar(c.expected.d));near(r.comparisons[0].se,scalar(c.expected.se));
});
test('H003: survival NMA fits and renders equivalent arm-level data',async({page})=>{
  // Numerical stress fixture: events/person-time gives y=[0,10], v=[1e-20,1].
  const rows=c.rows.flatMap((r,i)=>['A','B'].map(treatment=>({study:r.study,treatment,interval:'1',
    events:i?2:2e20,ptime:(i?2:2e20)/(treatment==='B'?Math.exp(r.est):1)})));
  await page.goto('/nma-survival-nph/');
  await page.fill('#data',rows.map(r=>[r.study,r.treatment,r.interval,r.events,r.ptime].join(',')).join('\n'));
  await page.selectOption('#model','re');await page.selectOption('#tau-method','DL');await page.fill('#cc','0');
  await page.click('#run');
  const r=await page.evaluate(()=>window.__almNphLast.res.intervals['1']);
  near(r.tau2,c.expected.tau2);near(r.effects.B.logHR,scalar(c.expected.d));near(r.effects.B.se,scalar(c.expected.se));
  await expect(page.locator('#out')).toContainText('49.5000');
  await expect(page.locator('#out')).toContainText('4.950');
});
test('H003: network plan and Paper Studio use the corrected three-treatment fit',async({page})=>{
  const net=JSON.parse(readFileSync(new URL('./unit/h003-nma-dl-reference.json',import.meta.url),'utf8'))
    .cases.find(x=>x.id==='three-treatment-dominant');
  const studies=net.rows.map(r=>({id:r.study,arms:[
    {treatment:r.t1,mean:0,sd:r.se,n:2},{treatment:r.t2,mean:r.est,sd:r.se,n:2}]}));
  await page.goto('/analyse-my-data/');
  const nums=await page.evaluate(studies=>{
    const csv='study,treatment,mean,sd,n\n'+studies.flatMap(s=>s.arms.map(a=>[s.id,a.treatment,a.mean,a.sd,a.n].join(','))).join('\n');
    const t=AlmAnalyse.parseTable(csv),d=AlmAnalyse.detect(t),p=AlmPlan.propose(AlmPlan.design(t,d));
    for(const [k,v] of Object.entries({measure:'MD',estimator:'DL',model:'random',reference:'A'}))AlmPlan.setOption(p,'main',k,v);
    return AlmPlan.run(p,t,d).results.find(r=>r.id==='main').nums;
  },studies);
  near(nums.tau2,net.expected.tau2);near(nums['B vs A estimate'],net.expected.d[0]);near(nums['C vs A estimate'],net.expected.d[1]);
  await page.goto('/paper/');
  expect(await page.evaluate(studies=>MaComparisons.write(studies,'MD'),studies)).toBe(true);
  await page.reload();
  await expect(page.locator('body')).toContainText('RE τ²=49.5000');
  await expect(page.locator('body')).toContainText('estimated effect versus A of 4.95');
});
