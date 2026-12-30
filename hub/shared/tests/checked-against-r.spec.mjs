import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';

const root=fileURLToPath(new URL('../../../',import.meta.url));
const summary=JSON.parse(readFileSync(join(root,'validation/r-coverage/summary.json'),'utf8'));
const html=readFileSync(join(root,'checked-against-r/index.html'),'utf8');
const data=JSON.parse(html.match(/<script id="coverage-data" type="application\/json">(.*?)<\/script>/s)[1]);
const listed=data.tools.filter(t=>t.published);
// The same default address as playwright.config.mjs, which starts the server.
const base=(process.env.ALM_BASE_URL||'http://localhost:8088').replace(/\/+$/,'');
const url=base+'/checked-against-r/';

for(const width of [390,1280]) test(`recorded coverage, filters, keyboard and layout at ${width}px`,async({page,context},testInfo)=> {
  const errors=[], external=[];
  page.on('pageerror',e=>errors.push(e.message));
  await context.route('**/*',route=> {
    if(new URL(route.request().url()).origin===new URL(base).origin) return route.continue();
    external.push(route.request().url()); return route.abort();
  });
  await page.setViewportSize({width,height:900});
  await page.goto(url);
  await expect(page.locator('details.tool')).toHaveCount(listed.length);
  for(const key of ['pages_mapped','all_generic_comparison_records','after_total','fresh_attempted_total','fresh_numeric_total','candidate_defects']) {
    await expect(page.locator(`[data-total="${key}"] strong`)).toHaveText(String(summary[key]));
  }
  await expect(page.locator('#regenerated')).toContainText(summary.last_regenerated);
  await expect(page.locator('#methods-text')).toContainText('1e-6 relative');
  const totals=await page.locator('#totals').innerText();
  await page.getByLabel('Agreement status').selectOption('differences');
  await expect(page.locator('details.tool')).toHaveCount(summary.candidate_defects);
  await page.getByLabel('Search tools, R references or inputs').fill('HTA');
  await expect(page.locator('details.tool')).toHaveCount(1);
  const hta=page.locator('details.tool[data-page="HTA"]');
  await hta.locator('summary').first().focus();
  await page.keyboard.press('Enter');
  await expect(hta).toHaveAttribute('open','');
  await expect(hta).toContainText('fixed in PR #2297');
  await expect(hta).toContainText('effect:0,se:1e-10');
  await expect(hta).toContainText('Raw R values not recorded');
  await page.keyboard.press('Space');
  await expect(hta).not.toHaveAttribute('open','');
  expect(await page.locator('#totals').innerText()).toBe(totals);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:testInfo.outputPath(`coverage-${width}.png`),fullPage:true});
  await page.getByLabel('Search tools, R references or inputs').fill('multi-outcome-ma');
  await page.locator('details.tool > summary').click();
  await expect(page.getByRole('table')).toBeVisible();
  await expect(page.getByRole('table')).toContainText('4.96145727844');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  const axe=await new AxeBuilder({page}).analyze(); expect(axe.violations).toEqual([]);
  await page.getByLabel('Agreement status').selectOption('all');
  await page.getByLabel('Search tools, R references or inputs').fill('no-such-tool-xyz');
  await expect(page.locator('#tools')).toHaveText('No tools match these filters.');
  await page.getByLabel('Search tools, R references or inputs').fill('');
  for(const [filter, expected] of [
    ['no-oracle',listed.filter(t=>t.status==='no R comparison found').length],
    ['not-covered',listed.filter(t=>t.status==='not run here; has R reference files').length],
    ['agreement',listed.filter(t=>t.agreements>0).length],
    ['unknown',listed.filter(t=>t.agreements===null).length],
    ['other',listed.filter(t=>Object.keys(t.decisions).some(k=>k!=='agreement')).length]
  ]) { await page.getByLabel('Agreement status').selectOption(filter); await expect(page.locator('details.tool')).toHaveCount(expected); }
  await page.getByLabel('Agreement status').selectOption('all');
  await page.getByRole('combobox',{name:'Sort',exact:true}).selectOption('configurations');
  const first=await page.locator('details.tool').first().getAttribute('data-page');
  expect(data.tools.find(t=>t.page===first).configurations).toBe(Math.max(...data.tools.map(t=>t.configurations)));
  await page.getByRole('combobox',{name:'Sort',exact:true}).selectOption('name-desc');
  const order=await page.locator('details.tool').evaluateAll(nodes=>nodes.map(n=>n.dataset.page));
  expect(order).toEqual(listed.map(t=>t.page).sort((a,b)=>b.localeCompare(a,'en')));
  expect(errors).toEqual([]); expect(external).toEqual([]);
});

test('a round-two candidate shows its outputs and input hash, and says that vectors are missing',async({page})=> {
  // The current records hold no such candidate, so one is put into the page that is served.
  const changed=structuredClone(data), tool=changed.tools.find(t=>t.page==='dose-response-ma');
  const record=readFileSync(join(root,'validation/r-coverage/round2-ledger.jsonl'),'utf8').trim().split(/\r?\n/).map(JSON.parse).find(r=>r.page==='dose-response-ma' && r.case==='tiny');
  tool.defects=[{id:'D06',status:'open',input:null,cases:[record]}];
  const island=JSON.stringify(changed).replaceAll('<','\\u003c');
  await page.route(url,route=>route.fulfill({contentType:'text/html; charset=utf-8',body:html.replace(/(<script id="coverage-data" type="application\/json">).*?(<\/script>)/s,(_,a,b)=>a+island+b)}));
  await page.goto(url);
  await page.getByLabel('Search tools, R references or inputs').fill('dose-response-ma');
  const dose=page.locator('details.tool[data-page="dose-response-ma"]'); await dose.locator('summary').first().click();
  await expect(dose).toContainText('Exact vectors are not included');
  await dose.getByText('tiny / REML',{exact:true}).click();
  await expect(dose).toContainText(String(record.page_values.se));
  await expect(dose).toContainText(String(record.R_values.se));
  await expect(dose).toContainText('34f32f707f8a4842d8153ccb66590295f231ee2d6d5ba6ea2d6f6022970ef69a');
});

test('file URL renders and filters with all network access disabled',async({page,context})=> {
  // WebKit cannot open a file address while it is set offline, so web requests are blocked instead.
  await context.route(/^https?:/,route=>route.abort());
  await page.goto(pathToFileURL(join(root,'checked-against-r/index.html')).href);
  await expect(page.locator('details.tool')).toHaveCount(listed.length);
  await page.getByLabel('Search tools, R references or inputs').fill('webr-validator');
  await page.locator('details.tool > summary').click();
  await expect(page.locator('details.tool')).toContainText('not run in these two rounds');
  await expect(page.locator('details.tool')).toContainText('R reference files in the repository; not rerun or counted here');
});

test('hub lists and links the page',async({page,context})=> {
  await context.route('**/*',route=>new URL(route.request().url()).origin===new URL(base).origin?route.continue():route.abort());
  await page.goto(base+'/');
  // A visitor can only click a link they can see: the recent-additions card sits in a closed drawer.
  const link=page.locator('a[href*="checked-against-r"]:visible').first();
  await expect(link).toBeVisible(); await link.click();
  await expect(page).toHaveURL(/checked-against-r/);
  await expect(page.getByRole('heading',{name:'Checked against R',exact:true})).toBeVisible();
});
