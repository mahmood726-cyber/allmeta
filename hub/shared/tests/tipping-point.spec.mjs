import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
const ref=JSON.parse(readFileSync(new URL('./unit/tipping-point-r-validation.json',import.meta.url)));
const c=ref.cases[1];
const csv=(n=c.yi.length)=>'study,yi,sei\n'+Array.from({length:n},(_,i)=>`Row ${i+1},${c.yi[i%c.yi.length]},${Math.sqrt(c.vi[i%c.vi.length])}`).join('\n');
test('what-if controls, unchanged main fit, MCID, keyboard and narrow viewport',async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  await page.goto('/analyse-my-data/');
  await page.locator('#data').fill(csv());await page.locator('#go').click();
  const panel=page.locator('#what-if');await expect(panel).toBeVisible();
  // Compare the visible main result and methods text, which reflect the primary fit.
  const before=await page.locator('#methods').textContent();
  const pooled=await page.locator('tr.pooled').allTextContents();
  await expect(panel).toContainText('A tipping point is not a probability');
  await expect(panel).toContainText('Hartung-Knapp is NOT used');
  await expect(panel).toContainText('Not built: rho for dependent effects; baseline risk');
  const slider=page.getByLabel('Selection weight d (1 to 0.05)',{exact:true});
  await slider.focus();await slider.press('ArrowLeft');
  await expect(slider).toHaveValue('0.99');await expect(slider).toHaveAttribute('aria-valuetext',/0.990/);
  await expect(page.locator('#wi-result')).toContainText('0.990');
  await page.locator('#wi-mcid').fill('0.15');
  await expect(page.locator('#wi-forest [data-mcid]')).toHaveCount(1);
  await page.locator('#wi-target').selectOption('mcid');await page.locator('#wi-find').click();
  await expect(page.locator('#wi-tips')).toContainText('Selection weight d toward MCID');
  await expect(page.locator('#wi-tips')).toContainText('MCID threshold toward starting pooled CI');
  expect(await page.locator('#methods').textContent()).toBe(before);
  expect(await page.locator('tr.pooled').allTextContents()).toEqual(pooled);
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=390)).toBe(true);
  expect(errors).toEqual([]);
});
test('50-row slider fit + forest layout is under 100 ms',async({page})=>{
  await page.goto('/analyse-my-data/');await page.locator('#data').fill(csv(50));await page.locator('#go').click();
  await expect(page.locator('#wi-forest svg')).toBeVisible();
  const timings=await page.evaluate(async()=>{
    const slider=document.getElementById('wi-d'),times=[];
    for(const d of [.99,.8,.5,.2,.05,1]) {
      const start=performance.now();slider.value=d;slider.dispatchEvent(new Event('input',{bubbles:true}));
      document.getElementById('wi-forest').getBoundingClientRect(); // force style + layout
      const render=performance.now()-start;
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))); // allow a paint
      times.push({render,paint:performance.now()-start});
    }
    return times;
  });
  test.info().annotations.push({type:'timings-ms',description:JSON.stringify(timings)});
  console.log('50-row render/layout and paint-opportunity ms:',JSON.stringify(timings));
  expect(Math.max(...timings.map(t=>t.render))).toBeLessThan(100);
  await expect(page.locator('#wi-forest circle')).toHaveCount(51);
});
test('zero tau range, transformed MCID and invalid threshold',async({page})=>{
  await page.goto('/analyse-my-data/');await page.locator('#example').selectOption('binary-bcg');
  await page.locator('#mbin').selectOption('RR');
  await page.locator('#wi-scale').selectOption('shown');await page.locator('#wi-mcid').fill('0.8');
  const m=Number(await page.locator('#wi-forest [data-mcid]').getAttribute('data-mcid'));
  expect(Math.abs(m-Math.log(.8))).toBeLessThan(1e-8);
  await page.locator('#wi-mcid').fill('-1');await expect(page.locator('#wi-status')).toContainText('invalid');
  await expect(page.locator('#wi-forest [data-mcid]')).toHaveCount(0);
  await page.locator('#data').fill(csv(5));await page.locator('#go').click();
  await expect(page.locator('#wi-tau')).toBeDisabled();await expect(page.locator('#what-if')).toContainText('[0, 0]');
});
