import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const rows=JSON.parse(readFileSync(new URL('./fixtures/cluster-loo-input.json',import.meta.url))).rows;
const refs=JSON.parse(readFileSync(new URL('./fixtures/cluster-loo-reference.json',import.meta.url))).cases;
const base=(process.env.ALM_BASE_URL||'http://127.0.0.1:8000').replace(/\/+$/,'');
async function input(page,slug,model='CORR') {
  await page.goto(`${base}/${slug}/`);
  await page.locator('#src').fill(rows.map(r=>slug==='multilevel-ma'?[r.cluster,r.yi,Math.sqrt(r.vi)].join(','):[r.cluster,r.yi,r.vi,r.X[1]].join(',')).join('\n'));
  if(slug==='rve-meta') {await page.locator('#f-names').fill('dose'); await page.locator('#f-model').selectOption(model);}
  await page.locator('#btn-run').click();
  await expect(page.locator('#btn-loo')).toBeEnabled();
}
for(const width of [1280,390]) for(const slug of ['multilevel-ma','rve-meta']) test(`${slug}: cluster-out table, CSV and layout at ${width}px`,async({page},testInfo)=>{
  await page.setViewportSize({width,height:900}); await input(page,slug);
  const selector=slug==='multilevel-ma'?'#summary':'#coef-body', before=await page.locator(selector).textContent();
  await page.locator('#btn-loo').click();
  await expect(page.locator('#tbl-loo')).toBeVisible();
  const n=slug==='multilevel-ma'?1:2;
  await expect(page.locator('#tbl-loo tbody tr')).toHaveCount(9*n);
  expect(await page.locator(selector).textContent()).toBe(before);
  const event=page.waitForEvent('download'); await page.locator('#btn-loo-csv').click();
  const csv=readFileSync(await (await event).path(),'utf8');
  expect(csv).toContain('rows_removed'); expect(csv).toContain('tau2_between');
  const line=csv.trim().split(/\r?\n/)[1+n].split(',');
  const c=refs.find(c=>c.model===(slug==='multilevel-ma'?'REML':'CORR')&&c.moderator===(slug==='rve-meta')&&!c.centred&&c.rho===0.8);
  const expected=c.omissions[0].fit;
  expect(Math.abs(Number(line[4])-(Array.isArray(expected.estimate)?expected.estimate[0]:expected.estimate))).toBeLessThan(1e-4);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await page.screenshot({path:testInfo.outputPath(`${slug}-${width}.png`),fullPage:true});
  await page.locator('#cluster-loo').screenshot({path:testInfo.outputPath(`${slug}-${width}-detail.png`)});
  if(slug==='multilevel-ma') {
    await page.locator('#loo-plot-download').getByLabel('Format',{exact:true}).selectOption('svg');
    const ev=page.waitForEvent('download'); await page.locator('#loo-plot-download').getByRole('button',{name:'Download selected'}).click();
    expect((await ev).suggestedFilename()).toMatch(/\.svg$/);
  }
  await page.locator('#src').fill('A,0.1,0.04');
  await expect(page.locator('#btn-loo-csv')).toBeDisabled(); await expect(page.locator('#btn-loo')).toBeDisabled();
  await expect(page.locator('#tbl-loo')).toHaveCount(0);
});
test('RVE HIER keeps fixed centring and both variances',async({page})=>{
  await input(page,'rve-meta','HIER'); await page.locator('#f-centre').check(); await page.locator('#btn-run').click();
  await page.locator('#btn-loo').click(); await expect(page.locator('#tbl-loo')).toBeVisible();
  await expect(page.locator('#loo')).toContainText('Within-cluster');
  await expect(page.locator('#loo-method')).toContainText('HIER'); await expect(page.locator('#loo-method')).toContainText('centring');
  const ev=page.waitForEvent('download'); await page.locator('#btn-loo-csv').click();
  const csv=readFileSync(await (await ev).path(),'utf8'), lines=csv.trim().split(/\r?\n/);
  const expected=refs.find(c=>c.model==='HIER'&&c.moderator&&c.centred).omissions;
  for(let i=0;i<expected.length;i++) for(let j=0;j<2;j++) {
    const data=lines[3+2*i+j].split(','), f=expected[i].fit;
    for(const [col,value] of [[4,f.estimate[j]],[5,f.se[j]],[6,f.lower[j]],[7,f.upper[j]],[8,f.df[j]],[9,f.tau2],[10,f.omega2]]) expect(Math.abs(Number(data[col])-value)).toBeLessThan(1e-4);
  }
});
test('named refusals stay in table and CSV; editing cancels pending refits',async({page})=>{
  await input(page,'multilevel-ma');
  await page.locator('#src').fill('A,0.2,0.1\nA,0.4,0.1\nB,0.1,0.1');
  await page.locator('#btn-run').click(); await page.locator('#btn-loo').click();
  await expect(page.locator('#tbl-loo')).toContainText('A: model not estimable');
  await expect(page.locator('#tbl-loo')).toContainText('B: model not estimable');
  const ev=page.waitForEvent('download'); await page.locator('#btn-loo-csv').click();
  expect(readFileSync(await (await ev).path(),'utf8')).toContain('refused');
  await input(page,'multilevel-ma');
  await page.evaluate(()=>{document.querySelector('#btn-loo').click();document.querySelector('#src').dispatchEvent(new Event('input',{bubbles:true}));});
  await expect(page.locator('#btn-loo-csv')).toBeDisabled(); await expect(page.locator('#tbl-loo')).toHaveCount(0);
});
test('a failed deletion does not hide successful refits; study labels are escaped',async({page})=>{
  await input(page,'multilevel-ma');
  await page.locator('#src').fill('"<b>A</b>",0.2,0.1\n"<b>A</b>",0.4,0.1\nB,0.1,0.1\nC,0.7,0.2\nD,-0.1,0.2');
  await page.locator('#btn-run').click(); await page.locator('#btn-loo').click();
  await expect(page.locator('#tbl-loo tbody tr')).toHaveCount(5);
  await expect(page.locator('#loo-progress')).toContainText('1 refused');
  await expect(page.locator('#tbl-loo b')).toHaveCount(0);
  await expect(page.locator('#tbl-loo')).toContainText('<b>A</b>');
});
test('RVE names a deletion with insufficient clusters and clears it on option edits',async({page})=>{
  await input(page,'rve-meta');
  await page.locator('#src').fill(rows.filter(r=>['A','B','C'].includes(r.cluster)).map(r=>[r.cluster,r.yi,r.vi,r.X[1]].join(',')).join('\n'));
  await page.locator('#btn-run').click(); await page.locator('#btn-loo').click();
  await expect(page.locator('#tbl-loo')).toContainText('A: model not estimable');
  await expect(page.locator('#tbl-loo')).toContainText('insufficient clusters');
  await page.locator('#f-rho').fill('0.2');
  await expect(page.locator('#btn-loo-csv')).toBeDisabled(); await expect(page.locator('#tbl-loo')).toHaveCount(0);
});
