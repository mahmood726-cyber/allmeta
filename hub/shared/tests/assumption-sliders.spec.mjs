import {test,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
test.beforeEach(async({page})=>{
 await page.route('**/*',route=>{const u=new URL(route.request().url());return ['127.0.0.1','localhost'].includes(u.hostname)?route.continue():route.abort();});
 await page.goto('/assumption-sliders/');
});
test('offline input, live slider, method panel and responsive layout',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.getByRole('button',{name:'Artificial effects example',exact:true}).click();
 await expect(page.locator('#slider-prior')).toBeEnabled();
 const before=await page.locator('#result-prior').textContent();
 await page.locator('#slider-prior').fill('0.05');
 await expect(page.locator('#result-prior')).not.toHaveText(before);
 await expect(page.locator('#active-result')).toContainText('CrI');
 await expect(page.locator('#alm-mp-methods')).toContainText('Half-normal');
 await expect(page.locator('#alm-mp-results')).toContainText('CrI');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(errors).toEqual([]);
 await page.screenshot({path:fileURLToPath(new URL(`../../../.codex-scratch/fxX/${test.info().project.name}.png`,import.meta.url)),fullPage:true});
});
test('finder gives readouts, threshold changes invalidate old results, stop works',async({page})=>{
 await page.locator('#example').click();await page.locator('#find').click();
 await expect(page.locator('#search-status')).toContainText('Search complete',{timeout:120000});
 await expect(page.locator('#tips-prior')).toContainText(/null|No tipping/);
 await expect(page.locator('#tips-selection')).toContainText(/when|No tipping/);
 await page.locator('#threshold').fill('0.217');
 await expect(page.locator('#tips-prior')).toContainText('Find tipping points');
 await page.locator('#find').click();await page.locator('#stop').click();
 await expect(page.locator('#search-status')).toContainText('Search stopped');
});
test('refuses one row and nonpositive SE; stale methods cleared on edit',async({page})=>{
 await page.locator('#example').click();await expect(page.locator('#alm-mp-results')).toBeVisible();
 await page.locator('#data').fill('study,yi,sei\nA,.1,0\nB,.2,.1');
 await expect(page.locator('#alm-mp-results')).toHaveCount(0);await page.locator('#load').click();
 await expect(page.locator('#error')).not.toBeEmpty();await expect(page.locator('#find')).toBeDisabled();
 await page.locator('#data').fill('study,yi,sei\nA,.1,.2');await page.locator('#load').click();
 await expect(page.locator('#error')).toContainText(/2 studies|k < 2/);
});
test('binary correction, IMOR and greedy events are live',async({page})=>{
 await page.locator('#binary-example').click();await expect(page.locator('#slider-correction')).toBeEnabled();
 await page.locator('#slider-correction').fill('0.25');await expect(page.locator('#active-result')).toContainText('continuity');
 await page.locator('#slider-imorE').fill('4');await expect(page.locator('#active-result')).toContainText('Missing-outcome');
 await page.locator('#fragility').click();await expect(page.locator('#slider-events')).toBeEnabled();
 await page.locator('#slider-events').fill('1');await expect(page.locator('#active-result')).toContainText('Event-status');
});
test('clustered data use RVE and disable independence assumptions',async({page})=>{
 await page.locator('#cluster-example').click();await expect(page.locator('#slider-rho')).toBeEnabled();
 await expect(page.locator('#slider-method')).toBeDisabled();
 await page.locator('#slider-rho').fill('0.5');await expect(page.locator('#result-rho')).toContainText('Pooled estimate');
 await expect(page.locator('#alm-mp-methods')).toContainText('CR2');
});
test('CSV upload and k=2 leave-out refusal',async({page})=>{
 await page.locator('#file').setInputFiles({name:'input.csv',mimeType:'text/csv',buffer:Buffer.from('study,yi,sei\nA,.1,.2\nB,.2,.3')});
 await expect(page.locator('#slider-leave')).toBeDisabled();await expect(page.locator('#result-leave')).toContainText('k = 2');
});
test('methods panel reports the chosen method and HK interval',async({page})=>{
 await page.locator('#example').click();await page.locator('#slider-method').fill('1');
 await expect(page.locator('#alm-mp-methods')).toContainText('This result uses DL and Wald');
 await page.locator('#slider-hk').fill('2');
 await expect(page.locator('#alm-mp-methods')).toContainText('This result uses REML and Knapp–Hartung with variance floor');
 await page.locator('#slider-prior').fill('0.2');
 await expect(page.locator('#alm-mp-methods')).not.toContainText('This result uses REML');
});
test('local file URL runs without a server or external requests',async({page})=>{
 await page.unroute('**/*');
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(new URL('../../../assumption-sliders/index.html',import.meta.url).href);
 await page.locator('#example').click();await expect(page.locator('#slider-prior')).toBeEnabled();
 await page.locator('#slider-prior').fill('0.2');await expect(page.locator('#active-result')).toContainText('Pooled estimate');expect(errors).toEqual([]);
});
test('hub registers the new page with recent pages',async({page})=>{
 // the tool groups start closed, so find the card as a visitor would: by search
 await page.goto('/');await page.fill('#search-input','assumption sliders');await expect(page.getByRole('link',{name:'Open App: Assumption sliders',exact:true}).first()).toBeVisible();
});
test('k=50 fit and DOM slider updates remain under 100 ms',async({page})=>{
 const text='study,yi,sei,rob\n'+Array.from({length:50},(_,i)=>`Artificial ${i},${i%3===0?.5:i%3===1?-.1:.2},${.1+(i%5)*.03},low`).join('\n');
 await page.locator('#data').fill(text);await page.locator('#load').click();await expect(page.locator('#slider-prior')).toBeEnabled();
 const samples=await page.evaluate(()=>{
  const out=[];
  for(const id of ['method','hk','prior','selection','rob','leave','influence']){
   const slider=document.getElementById('slider-'+id),m=window.__assumptions.getModel(),d=m.controls.find(d=>d.id===id),times=[];
   for(let i=0;i<15;i++){slider.value=d.values?i%d.values.length:d.min+(d.max-d.min)*(i%10)/9;slider.dispatchEvent(new Event('input'));if(i>=5)times.push(window.__assumptionLastUpdateMs);}
   out.push({id,k:50,maxMs:Math.max(...times),samples:times});
  }return out;
 });
 await test.info().attach('slider-latency',{body:JSON.stringify(samples,null,2),contentType:'application/json'});
 for(const s of samples)expect(s.maxMs,s.id).toBeLessThan(100);
});
test('a tipping point below the starting value is read moving down from it',async({page})=>{
 // Significant at the starting odds ratio of 1; the interval reaches the null when the treatment ratio rises, and the
 // sentences below 1 must describe the change met on the way down.
 await page.locator('#data').fill('study,events1,n1,events0,n0,me,mc\nA,30,100,18,100,40,5\nB,33,110,20,110,40,5\nC,28,95,17,95,35,5');
 await page.locator('#load').click();await expect(page.locator('#result-imorE')).toContainText('excludes');
 await page.locator('#find').click();await expect(page.locator('#search-status')).toContainText('Search complete',{timeout:120000});
 await expect(page.locator('#tips-imorE')).toContainText('stops being statistically significant when Missing-outcome odds ratio: treatment falls to');
});
