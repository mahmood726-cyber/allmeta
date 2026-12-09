import { test } from '@playwright/test';
const B='https://mahmood726-cyber.github.io/allmeta/';
test('diag screenshots', async ({ page }, info) => {
  const n=info.project.name;
  await page.goto(B+'cumulative-subgroup/'); await page.waitForSelector('#svg-host svg'); await page.locator('#svg-host').screenshot({path:`diag-cum-${n}.png`});
  console.log('BOXES', n, JSON.stringify(await page.evaluate(()=>[...document.querySelectorAll('#svg-host svg text')].filter(t=>t.textContent.startsWith('+ ')).slice(0,3).map(t=>{const r=t.getBoundingClientRect();return [t.textContent,getComputedStyle(t).fontFamily,getComputedStyle(t).fontSize,r.top,r.bottom,t.getAttribute('y')]}))));
  await page.goto(B+'gosh/'); await page.waitForTimeout(8000); await page.screenshot({path:`diag-gosh-${n}.png`,fullPage:true});
  console.log('GOSHAUDIT', n, await page.evaluate(()=>Object.keys(window).filter(k=>/gosh/i.test(k)).join()));
  await page.goto(B+'proportion-ma/'); await page.locator('#btn-run').scrollIntoViewIfNeeded();
  for(let i=0;i<25&&await page.evaluate(()=>document.activeElement.id!=='btn-run');i++) await page.keyboard.press('Tab');
  await page.waitForTimeout(500); await page.screenshot({path:`diag-focus-${n}.png`});
  console.log('FOCUS', n, await page.evaluate(()=>{const e=document.getElementById('btn-run'),s=getComputedStyle(e);return [document.activeElement.id,e.matches(':focus-visible'),s.outline,s.boxShadow].join('|')}));
});
