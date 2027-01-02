import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
export function methodsContract(o) {
  for (const width of [1280,390]) test(o.slug+' methods and results at '+width+'px',async({page,context})=>{
    await page.setViewportSize({width,height:900});
    if (context.browser()?.browserType().name()==='chromium') await context.grantPermissions(['clipboard-read','clipboard-write']);
    await context.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'||new URL(route.request().url()).hostname==='localhost'?route.continue():route.abort());
    await page.addInitScript(()=>{Date.now=()=>1730000000000;});
    // WebKit in automation refuses navigator.clipboard.readText() (NotAllowedError) and has no permission to grant for it.
    // There the text handed to the page's own writeText is recorded on its way through; elsewhere the clipboard itself is read.
    const readable=context.browser()?.browserType().name()!=='webkit';
    if(!readable) await page.addInitScript(()=>{
      if(!window.Clipboard) return;
      const write=Clipboard.prototype.writeText;
      Clipboard.prototype.writeText=function(t){window.__copiedText=String(t);return write.call(this,t);};
    });
    const errors=[]; page.on('pageerror',e=>errors.push(e.message));
    await page.goto('/'+o.slug+'/');
    if(o.empty) await o.empty(page);
    if(o.slug==='bayesian-mcmc') await expect(page.locator('#btn-run')).toBeEnabled();
    await page.locator(o.data).fill('');
    if(o.run) await page.locator(o.run).click();
    await expect(page.locator('#alm-mp-blocked')).toBeVisible();
    await expect(page.locator('#alm-mp-copy')).toHaveCount(0);
    await o.load(page);
    await expect(page.locator('#alm-mp-results')).toBeVisible();
    await expect(page.locator('#alm-mp-methods')).toContainText(o.method);
    if(o.verify) await o.verify(page);
    for(const change of o.changes||[]) {
      await change.run(page);
      await expect(page.locator('#alm-mp-methods')).toContainText(change.method);
      if(o.verify) await o.verify(page);
      if(change.absent) await expect(page.locator('#alm-mp-methods')).not.toContainText(change.absent);
    }
    const value=(await page.locator(o.value).first().textContent()).trim();
    const numeric=o.extract?o.extract(value):value;
    expect(numeric).toMatch(/-?\d/);
    await expect(page.locator('#alm-mp-results')).toContainText(numeric);
    const text=await page.evaluate(()=>window.__almMethodsPanel.current().text);
    if(o.staleInputs) {
      await page.evaluate(selector=>{
        const e=document.querySelector(selector);window.__mpSavedInput=e.value;e.value+=' ';
        window.__almMethodsPanel.refresh();
      },o.data);
      await expect(page.locator('#alm-mp-blocked')).toBeVisible();
      await expect(page.locator('#alm-mp-copy')).toHaveCount(0);
      await page.evaluate(selector=>{document.querySelector(selector).value=window.__mpSavedInput;window.__almMethodsPanel.refresh();},o.data);
      await expect.poll(()=>page.evaluate(()=>window.__almMethodsPanel.current()?.text)).toBe(text);
    }
    if (o.slug==='correlation-ma' || o.slug==='cumulative-subgroup') {
      await page.evaluate(slug=>{
        const corr=slug==='correlation-ma';
        const saved=corr?window.__almCorrValidationBegin():window.__almCumSubValidationSnapshot();
        document.getElementById('f-data').value='';
        if(corr) window.__almCorrValidationRun(); else window.__almCumSubValidationRun();
        if(corr) window.__almCorrValidationRestore(saved); else window.__almCumSubValidationRestore(saved);
      },o.slug);
      await expect.poll(()=>page.evaluate(()=>window.__almMethodsPanel.current()?.text)).toBe(text);
    }
    await page.locator('#alm-mp-copy').click();
    await expect(page.locator('#alm-mp-copy')).toHaveText('Copied');
    await expect.poll(async()=>(await page.evaluate(r=>r?navigator.clipboard.readText():window.__copiedText,readable)).replace(/\r\n/g,'\n')).toBe(text);
    for(const ext of ['txt','md']) {
      const [d]=await Promise.all([page.waitForEvent('download'),page.locator('#alm-mp-'+ext).click()]);
      expect(d.suggestedFilename()).toBe(o.slug+'-methods-and-results.'+ext);
      const body=await readFile(await d.path(),'utf8');
      expect(body).toBe(await page.evaluate(ext=>{const c=window.__almMethodsPanel.current();return ext==='txt'?c.text:c.markdown;},ext));
      expect(body).toContain(numeric);
    }
    await page.locator('#methods-panel').evaluate(e=>e.scrollIntoView({block:'nearest',inline:'center'}));
    const box=await page.locator('#methods-panel').boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x+box.width).toBeLessThanOrEqual(width+1);
    await page.locator(o.data).fill(o.invalidInput ?? 'invalid input');
    if(o.run) await page.locator(o.run).click();
    await expect(page.locator('#alm-mp-blocked')).toBeVisible();
    await expect(page.locator('#alm-mp-copy')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}
