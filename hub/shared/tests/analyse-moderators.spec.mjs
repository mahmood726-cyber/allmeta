import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
const ref=JSON.parse(readFileSync(new URL('./unit/analyse-moderators-r-validation.json',import.meta.url)));

test('partly numeric moderator excludes named rows, keeps the fit, and explains insufficient rows',async({page})=>{
  const c=JSON.parse(readFileSync(new URL('./unit/analyse-moderators-invalid-r.json',import.meta.url)));
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  const csv=x=>'study,yi,sei,moderator,category\n'+c.yi.map((y,i)=>`S${i},${y},${Math.sqrt(c.vi[i])},${x[i]},${c.category[i]}`).join('\n');
  await page.goto('/analyse-my-data/');
  await page.locator('#data').fill(csv(c.moderator)); await page.locator('#go').click();
  await expect(page.locator('#mod-col option')).toHaveText(['No column chosen: nothing is compared','moderator (number: regression)','category (groups: subgroup analysis)']);
  await page.locator('#mod-col').selectOption({label:'moderator (number: regression)'});
  const out=page.locator('#mod-out');
  await expect(out).toContainText('Slope per unit of moderator: 0.132');
  await expect(out).toContainText('5 studies');
  await expect(out).toContainText('R-squared 95.2%');
  await expect(out).toContainText('QM (F, 1 and 3 df) = 14.2');
  await expect(out).toContainText('Excluded 1');
  await expect(out).toContainText('Data row 4 (S3): non-numeric moderator value');
  // Exactly three usable values still fit; missing and malformed cells differ.
  await page.locator('#data').fill(csv(['1','','3','oops','5','NA'])); await page.locator('#go').click(); await page.locator('#mod-col').selectOption({label:'moderator (number: regression)'});
  await expect(out).toContainText('Slope per unit'); await expect(out).toContainText('3 studies');
  await expect(out).toContainText('Excluded 3');
  await expect(out).toContainText('Data row 2 (S1): missing moderator value');
  await expect(out).toContainText('Data row 4 (S3): non-numeric moderator value');
  await expect(out).toContainText('Data row 6 (S5): missing moderator value');
  // The same column stays selectable when too few valid rows remain.
  await page.locator('#data').fill(csv(['1','','3','oops','NA','-'])); await page.locator('#go').click(); await page.locator('#mod-col').selectOption({label:'moderator (number: regression)'});
  await expect(out).toContainText('at least 3'); await expect(out).toContainText('2 remain');
  await expect(out).toContainText('Excluded 4'); await expect(out).not.toContainText('Slope per unit');
  for(const [row,label,reason] of [[2,'S1','missing'],[4,'S3','non-numeric'],[5,'S4','missing'],[6,'S5','missing']])
    await expect(out).toContainText(`Data row ${row} (${label}): ${reason} moderator value`);
  expect(errors).toEqual([]);
});

test('a phase column holding 2 and 2/3 can be read as groups or as a number',async({page})=>{
  await page.goto('/analyse-my-data/');
  const ph=['2','2/3','2/3','2','2/3','2/3'];
  await page.locator('#data').fill('study,yi,sei,phase\n'+ph.map((x,i)=>`S${i},${[.1,.3,.2,.8,.5,.9][i]},.2,${x}`).join('\n')); await page.locator('#go').click();
  await expect(page.locator('#mod-col option')).toHaveText(['No column chosen: nothing is compared','phase (groups: subgroup analysis)','phase (number: regression)']);
  await expect(page.locator('#mod-out')).toContainText('Nothing is chosen for you');
  await page.locator('#mod-col').selectOption({label:'phase (groups: subgroup analysis)'});
  await expect(page.locator('#mod-out')).toContainText('Test for difference between groups');
  await page.locator('#mod-col').selectOption({label:'phase (number: regression)'});
  await expect(page.locator('#mod-out')).toContainText('at least 3');
});

test('effect/SE confidence limits are not offered as exploratory moderators',async({page})=>{
  await page.goto('/analyse-my-data/');
  const text='study,yi,sei,lower,upper\nA,.1,.1,-.096,.296\nB,.3,.2,-.092,.692\nC,.2,.1,.004,.396\nD,.4,.3,-.188,.988';
  await page.locator('#data').fill(text); await page.locator('#go').click();
  await expect(page.locator('#mod-col')).toHaveCount(0);
  await page.locator('#data').fill(text.split('\n').map((l,i)=>l+(i?`,${2000+i}`:',year')).join('\n'));
  await page.locator('#go').click();
  await expect(page.locator('#mod-col option')).toHaveText(['No column chosen: nothing is compared','year (number: regression)']);
});
test('moderators: BCG regression, subgroups, missing values, refusals and unchanged main result',async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  await page.goto('/analyse-my-data/');
  await page.locator('#example').selectOption('binary-bcg');
  await expect(page.locator('#mod-col')).toHaveCount(0);
  await page.locator('#example').selectOption('binary-bcg-latitude');
  await page.locator('#mbin').selectOption('RR');
  expect(errors).toEqual([]);
  await page.locator('#mod-col').selectOption({label:'latitude (number: regression)'});
  await expect(page.locator('#mod-out')).toContainText('Slope per unit of latitude: -0.029');
  await expect(page.locator('#mod-out')).toContainText('R-squared 75.6%');
  await expect(page.locator('#mod-out')).toContainText('p = 0.005');
  await expect(page.locator('#mod-out')).toContainText('observational');
  const text=await page.locator('#data').inputValue();
  const grouped=text.trim().split('\n').map((l,i)=>l+(i?', '+(ref.cases[0].x[i-1]<30?'low':'high'):',zone')).join('\n');
  await page.locator('#data').fill(grouped);await page.locator('#go').click();
  await page.locator('#mod-col').selectOption({label:'zone (groups: subgroup analysis)'});
  await expect(page.locator('#mod-out')).toContainText('Q = 3.52 on 1 df, p = 0.060');
  await expect(page.locator('#mod-out')).toContainText('normal-theory');
  await page.locator('#data').fill('study,yi,sei,latitude\nA,.1,.1,1\nB,.3,.2,2\nC,.2,.1,3\nD,.4,.3,NA');
  await page.locator('#go').click(); await page.locator('#mod-col').selectOption({label:'latitude (number: regression)'});
  await expect(page.locator('#mod-out')).toContainText('low power');
  await expect(page.locator('#mod-out')).toContainText('Excluded 1');
  await page.locator('#data').fill('study,yi,sei,latitude\nA,.1,.1,1\nB,.3,.2,1\nC,.2,.1,1');
  await page.locator('#go').click(); await page.locator('#mod-col').selectOption({label:'latitude (number: regression)'});
  await expect(page.locator('#mod-out')).toContainText('constant');
  await page.locator('#data').fill('study,yi,sei,latitude\nA,.1,.1,1\nB,.3,.2,2');
  await page.locator('#go').click(); await page.locator('#mod-col').selectOption({label:'latitude (number: regression)'});
  await expect(page.locator('#mod-out')).toContainText('at least 3');
  expect(errors).toEqual([]);
});
test('planned mode reveals exploratory moderators only after running the plan',async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  await page.goto('/analyse-my-data/');
  const c=ref.cases[0];
  await page.locator('#data').fill('study,yi,sei,latitude\n'+c.yi.map((y,i)=>`S${i},${y},${Math.sqrt(c.vi[i])},${c.x[i]}`).join('\n'));
  await page.locator('#go-plan').click();expect(errors).toEqual([]);await expect(page.locator('#mod-col')).toHaveCount(0);
  await page.locator('#plan-run').click();await page.locator('#mod-col').selectOption({label:'latitude (number: regression)'});await expect(page.locator('#mod-out')).toContainText('Slope per unit');
  await expect(page.locator('#moderators')).toContainText('exploratory');
});
