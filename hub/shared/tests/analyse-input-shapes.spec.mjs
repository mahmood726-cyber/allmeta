import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
const F = JSON.parse(readFileSync(new URL('./fixtures/analyse-input-shapes.json', import.meta.url)));
test.beforeEach(async ({page}) => { await page.route('**/*', r => new URL(r.request().url()).hostname === '127.0.0.1' || new URL(r.request().url()).hostname === 'localhost' ? r.continue() : r.abort()); await page.goto('/analyse-my-data/'); });
async function input(page, text) { await page.locator('#data').fill(text); await page.locator('#go-plan').click(); const box=page.locator('#columns'); if (!await box.evaluate(e=>e.open)) await box.locator('summary').click(); }
async function choose(page,kind,columns) { await page.locator('#col-kind').selectOption(kind); for (const [key,value] of Object.entries(columns)) await page.locator('#col-'+key).selectOption(String(value)); }
async function layout(page,info,name,width) {
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await page.screenshot({path:info.outputPath(`${name}-${width}.png`),fullPage:true,animations:'disabled'});
}
for (const width of [1280,390]) {
  test(`preparation, correlation recalculation, download and layout at ${width}`,async ({page},info)=>{
    await page.setViewportSize({width,height:900});await input(page,F.smcr);
    await choose(page,'smcr',{label:0,effectid:1,post:3,pre:4,sd:5,n:6});
    await page.locator('#col-rho').fill('0.5');await page.locator('#col-rho').press('Tab');
    await expect(page.locator('#prepared-effects')).toBeVisible();await expect(page.locator('#out .big')).toHaveText('Prepared effects');await expect(page.locator('#plan-run')).toHaveCount(0);
    const before=await page.locator('#prepared-effects').inputValue();
    await page.locator('#col-rho').fill('0.3');await page.locator('#col-rho').press('Tab');
    await expect(page.locator('#prepared-effects')).not.toHaveValue(before);
    const after=await page.locator('#prepared-effects').inputValue();expect(after.split('\n')[1].split(',')[2]).toBe(before.split('\n')[1].split(',')[2]);
    const download=page.waitForEvent('download');await page.locator('#prepared-download').click();const file=await download;expect(readFileSync(await file.path(),'utf8')).toBe(after);
    await layout(page,info,'smcr',width);
    // Preparation has no saved analysis: its reading travels with the source text.
    const source=await page.locator('#data').inputValue();
    await page.reload();await input(page,source);await expect(page.locator('#prepared-effects')).toHaveValue(after);
    await input(page,F.rawarms);await choose(page,'prepare-continuous',{label:0,effectid:1,m1:2,sd1:3,n1:4,m0:5,sd0:6,n0:7});
    await page.locator('#col-measure').selectOption('ROM');await page.locator('#col-apply').click();
    await expect(page.locator('#out')).toContainText('uncorrected log ratio of means');await expect(page.locator('#prepared-effects')).toBeVisible();
    await expect(page.getByRole('link',{name:'Multilevel analysis',exact:true})).toHaveAttribute('href','../multilevel-ma/');
    await layout(page,info,'rawarms',width);
  });
  test(`events and non-events, packed cells refusal and layout at ${width}`,async({page},info)=>{
    await page.setViewportSize({width,height:900});await input(page,F.cells);
    await choose(page,'binary-cells',{label:0,ev1:1,none1:2,ev0:3,none0:4});await page.locator('#row-col-0').selectOption('5');await page.locator('#row-val-0').selectOption('combined');
    await page.locator('#col-apply').click();await expect(page.locator('#out')).toContainText('Each total is their sum');await page.locator('#plan-run').click();await expect(page.locator('#plan-results')).toContainText('3 studies');
    await layout(page,info,'four-cells',width);
    for(const packed of ['E: 14 ± 8.2/C: 22 ± 4.1','E1: 7/39 E2: 6/36 C: 13/37']) {await input(page,'study,result\nA,'+packed+'\nB,'+packed);await expect(page.locator('#out')).toContainText('Ambiguous packed arm cells in result');await expect(page.locator('#plan-run')).toHaveCount(0);}
    await layout(page,info,'refusal',width);
  });
  test(`network-arm percentage choice and layout at ${width}`,async ({page},info) => {
    await page.setViewportSize({width,height:900}); await input(page,F.percent);
    await choose(page,'network-arms',{label:0,treat:1,events:2,total:3});
    await expect(page.locator('#col-counts')).toBeVisible(); await page.locator('#col-counts').selectOption('percent');
    await page.locator('#col-apply').click(); await expect(page.locator('#out')).toContainText('rounded to whole people');
    await page.locator('#plan-run').click(); await expect(page.locator('#plan-results')).toContainText('Alpha');
    await layout(page,info,'percent-network',width);
  });
  test(`SMD, paired MD, wide arms, selection and restore at ${width}`,async ({page},info) => {
    await page.setViewportSize({width,height:900}); await input(page,F.smd);
    await expect(page.locator('#out')).toContainText("Cohen"); await expect(page.locator('#plan-run')).toHaveCount(0);
    await choose(page,'smd-groups',{label:0,est:1,n1:2,n0:3}); await page.locator('#col-definition').selectOption('g');
    await page.locator('#col-apply').click(); await page.locator('#plan-run').click(); await expect(page.locator('#plan-results')).toContainText('Hedges');
    await layout(page,info,'smd',width);
    await input(page,F.paired); await choose(page,'paired-md',{label:0,est:1,sd:2,n:3}); await page.locator('#col-apply').click();
    await page.locator('#plan-run').click(); await expect(page.locator('#plan-results')).toContainText(/MD|mean difference/i);
    await layout(page,info,'paired-md',width);
    await input(page,F.wide); await choose(page,'network-wide',{label:0,treat:1,events:5,total:4});
    await page.locator('#col-apply').click(); await expect(page.locator('#out')).toContainText('9 arm rows'); await page.locator('#plan-run').click();
    await expect(page.locator('#plan-results')).toContainText('Gamma');
    await layout(page,info,'wide-network',width);
    await input(page,F.filter); await page.locator('#row-col-0').selectOption('3'); await page.locator('#row-val-0').selectOption('pain');
    await page.locator('#row-col-1').selectOption('0'); await page.locator('#row-op-1').selectOption('!='); await page.locator('#row-val-1').selectOption('B');
    await page.locator('#col-apply').click(); await page.locator('#plan-run').click(); await expect(page.locator('#plan-results')).toContainText('3 studies');
    const text=await page.locator('#data').inputValue(),name=await page.locator('#outcome-name').inputValue();
    await page.reload(); await page.getByRole('button',{name:'Open '+name,exact:true}).click(); await expect(page.locator('#data')).toHaveValue(text);
    await layout(page,info,'row-selection',width);
  });
  test(`shared n, Trt1/Trt2 and RevMan-shaped analysis selection at ${width}`,async({page},info)=>{
    await page.setViewportSize({width,height:900});await input(page,F.widecontinuous);
    await choose(page,'prepare-continuous',{label:0,m1:1,m0:2,sd1:4,sd0:5,n1:7,n0:7});
    await page.locator('#col-measure').selectOption('SMD');await page.locator('#col-apply').click();
    await expect(page.locator('#out')).toContainText('confirm the size of EACH group');await expect(page.locator('#plan-run')).toHaveCount(0);
    await page.locator('#col-people').selectOption('each');await page.locator('#col-apply').click();
    await expect(page.locator('#prepared-effects')).toBeVisible();await layout(page,info,'shared-n',width);
    await input(page,'study,Trt1,Trt2,OutcomeA,OutcomeB\nA,Alpha,Beta,1,2\nB,Beta,Gamma,3,4');
    await expect(page.locator('#out')).toContainText('Ambiguous wide table: Trt1 and Trt2');await expect(page.locator('#plan-run')).toHaveCount(0);
    await layout(page,info,'ambiguous-wide',width);
    await input(page,F.revman);await expect(page.locator('#out')).toContainText('contains several analyses');await expect(page.locator('#plan-run')).toHaveCount(0);
    await page.locator('#row-col-0').selectOption('0');await page.locator('#row-val-0').selectOption('1.1');await page.locator('#col-apply').click();
    await page.locator('#plan-run').click();await expect(page.locator('#plan-results')).toContainText('3 studies');await layout(page,info,'revman-shaped',width);
  });
}
