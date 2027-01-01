import {test,expect} from '@playwright/test';
import fs from 'node:fs';
const R=JSON.parse(fs.readFileSync(new URL('./unit/pairwise-h005-h007-reference.json',import.meta.url),'utf8'));
const cases={
  EB:{dataType:'generic',effectMeasure:'MD',tau2Method:'EB',rows:[-100,0,100].map((yi,i)=>({name:'s'+i,yi,vi:1}))},
  DL:{dataType:'generic',effectMeasure:'MD',tau2Method:'DL',rows:[{name:'precise',yi:0,vi:1e-20},{name:'other',yi:10,vi:1}]},
  missing:{dataType:'binary',effectMeasure:'OR',tau2Method:'DL',rows:[{name:'missing',events_t:'',n_t:100,events_c:10,n_c:100},{name:'second',events_t:20,n_t:100,events_c:10,n_c:100},{name:'third',events_t:30,n_t:100,events_c:10,n_c:100}]},
};
for(const file of ['TruthCert-PairwisePro-v1.0-bundle.html','TruthCert-PairwisePro-v1.0-fast.html']) for(const width of [1280,390]) {
  test(`${file}, ${width}px: H005-H007 exact inputs and visible refusal`,async({page})=>{
    await page.setViewportSize({width,height:900});
    await page.addInitScript(()=>localStorage.setItem('truthcert_visited','true'));
    const dialogs=[];page.on('dialog',async d=>{dialogs.push(d.message());await d.dismiss()});
    await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(test.info().project.use.baseURL).origin?r.continue():r.abort());
    await page.goto('/Pairwiseai/'+file);
    for(const name of ['EB','DL','missing']) {
      await page.locator('[data-tab="data"]').click();
      await page.evaluate(c=>{
        Object.assign(AppState.settings,{dataType:c.dataType,effectMeasure:c.effectMeasure,tau2Method:c.tau2Method,hksj:false,bayesian:false});
        document.getElementById('studyTableBody').innerHTML='';c.rows.forEach(r=>addStudyRow(r,false));
        _updateDataSummary();runAnalysis();
      },cases[name]);
      await page.waitForFunction(()=>!document.getElementById('runAnalysisBtn').classList.contains('btn--loading'));
      const out=await page.evaluate(()=>({result:AppState.results,status:document.getElementById('dataStatusAlert').innerText}));
      await test.info().attach(name,{body:JSON.stringify(out,null,2),contentType:'application/json'});
      if(name==='missing') {
        expect(out.result).toBeNull();expect(out.status).toMatch(/incomplete|invalid/i);
        expect(dialogs.at(-1)).toMatch(/incomplete|invalid/i);
        await expect(page.locator('#dataStatusAlert')).toBeVisible();
        await expect(page.locator('#panel-analysis')).toContainText(/No results?:/);
      } else {
        expect(out.result.tau2Result.converged).toBe(true);
        const tol=name==='EB'?1e-4:1e-6;
        expect(Math.abs(out.result.tau2-R[name].tau2)).toBeLessThanOrEqual(tol);
        for(const k of ['theta','se','ci_lower','ci_upper']) expect(Math.abs(out.result.pooled[k]-R[name][k]),k).toBeLessThanOrEqual(tol);
        if(name==='DL') expect(Math.abs(out.result.het.I2-R.DL.I2)).toBeLessThanOrEqual(1e-6);
        expect(out.status).not.toContain('Fell back');
      }
    }
    await page.locator('#dataStatusAlert').scrollIntoViewIfNeeded();
    await page.screenshot({path:test.info().outputPath('incomplete-input.png')});
  });
}

for(const file of ['TruthCert-PairwisePro-v1.0-bundle.html','TruthCert-PairwisePro-v1.0-fast.html']) {
  test(`${file}: untouched starter rows do not block a run and are not studies`,async({page})=>{
    await page.addInitScript(()=>localStorage.setItem('truthcert_visited','true'));
    const dialogs=[];page.on('dialog',async d=>{dialogs.push(d.message());await d.dismiss()});
    await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(test.info().project.use.baseURL).origin?r.continue():r.abort());
    await page.goto('/Pairwiseai/'+file);
    await page.locator('[data-tab="data"]').click();
    const out=await page.evaluate(()=>{
      Object.assign(AppState.settings,{dataType:'generic',effectMeasure:'MD',tau2Method:'DL',hksj:false,bayesian:false});
      document.getElementById('studyTableBody').innerHTML='';
      [-1,0,1].forEach((yi,i)=>addStudyRow({name:'s'+i,yi,vi:1},false));
      addStudyRow({},false);addStudyRow({},false); // two untouched rows, as the page's starter table has
      const rows=getStudyData();
      _updateDataSummary();runAnalysis();
      return {empty:rows.filter(r=>r.empty).length,valid:rows.filter(r=>r.valid).length,status:document.getElementById('dataStatusAlert').innerText};
    });
    await page.waitForFunction(()=>!document.getElementById('runAnalysisBtn').classList.contains('btn--loading'));
    const res=await page.evaluate(()=>!!AppState.results);
    expect(out.empty).toBe(2);expect(out.valid).toBe(3);
    expect(out.status).not.toMatch(/blocked/i);
    expect(res).toBe(true);expect(dialogs).toEqual([]);
  });
}
