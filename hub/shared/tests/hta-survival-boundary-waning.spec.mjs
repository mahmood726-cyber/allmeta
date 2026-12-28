import { test, expect } from '@playwright/test';
import fs from 'node:fs';
const ref = JSON.parse(fs.readFileSync(new URL('./unit/hta-survival-boundary-waning-reference.json',import.meta.url),'utf8'));

test('Gompertz and waning survival use cumulative hazards in the loaded HTA engine', async ({page}) => {
  await page.goto('/HTA/');
  const got = await page.evaluate(ref => {
    const engine = new SurvivalAnalysisEngine();
    return {
      gompertz:ref.gompertz.map(r=>{
        const d = new SurvivalDistributions.Gompertz(r.a,r.b);
        return {H:d.cumHazard(r.t),s:d.survival(r.t),h:d.hazard(r.t),density:d.density(r.t)};
      }),
      waning:ref.waning.map(r=>{
        const base = r.shape === 1 ? new SurvivalDistributions.Exponential(1) : new SurvivalDistributions.Weibull(1,r.shape);
        const d = engine.applyHazardRatio(base,r.hr,{waning:{startTime:r.start,endTime:r.end,pattern:r.pattern}});
        return {H:d.cumHazard(r.t),s:d.survival(r.t),hazard:d.hazard(r.t)};
      })
    };
  },ref);
  for(const section of ['gompertz','waning']) ref[section].forEach((r,i)=>{
    for(const key of Object.keys(got[section][i])) {
      if(r[key]===null) continue;
      expect(Number.isFinite(got[section][i][key])).toBe(true);
      expect(Math.abs(got[section][i][key]-r[key])).toBeLessThanOrEqual(1e-6);
    }
  });
});
