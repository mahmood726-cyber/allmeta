// crossed-ma: a negative or zero standard error must be refused, in the main form and in the
// structures panel (metaSEM 2.0 register class M4: invalid sampling variances accepted).
//
// Both inputs squared the "sei" column and only then tested "variance > 0", so a standard
// error of -0.2 was analysed as a variance of 0.04 with no message. A negative variance in a
// "vi" column was already refused; a negative SE is the same kind of typing error (a sign
// slip, or a column of differences pasted in the wrong place).
import { test, expect } from '@playwright/test';

const D = [['A', 0.31, 0.14], ['A', 0.52, 0.17], ['A', 0.12, 0.21], ['B', -0.08, 0.11], ['B', 0.15, 0.19], ['C', 0.74, 0.25], ['C', 0.41, 0.13], ['C', 0.66, 0.16], ['C', 0.93, 0.3], ['D', 0.05, 0.09], ['E', 0.37, 0.22], ['E', -0.21, 0.18], ['F', 0.58, 0.12], ['F', 0.29, 0.15], ['G', 0.02, 0.2], ['G', 0.44, 0.24]];
const csv = (extra) => 'study,esid,yi,sei\n' + D.map((r, i) => [r[0], i + 1, r[1], r[2]].join(',')).concat(extra || []).join('\n');
const set = `(id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); }`;

test('crossed-ma main form refuses a negative or zero standard error', async ({ page }) => {
  await page.goto('/crossed-ma/index.html');
  await page.waitForFunction(() => window.AlmCrossedMa && document.getElementById('btn-run'));
  const run = (data) => page.evaluate(async ([data, setSrc]) => {
    const set = eval(setSrc); window.__almCrossedMa = null;
    set('f-data', data); set('f-terms', 'study/esid'); set('f-mods', ''); set('f-method', 'REML'); set('f-profile', 'no');
    document.getElementById('btn-run').click();
    for (let i = 0; i < 100; i++) { await new Promise((r) => setTimeout(r, 100)); if (window.__almCrossedMa || document.getElementById('input-issues').innerText.trim()) break; }
    return { fitted: !!(window.__almCrossedMa && window.__almCrossedMa.fit), k: window.__almCrossedMa && window.__almCrossedMa.fit && window.__almCrossedMa.fit.k, issues: document.getElementById('input-issues').innerText };
  }, [data, set]);
  expect((await run(csv())).k).toBe(16);
  for (const bad of ['-0.2', '0', '-1e-3']) {
    const o = await run(csv(['C,17,0.3,' + bad]));
    expect(o.fitted, `sei ${bad} must not be analysed (k = ${o.k})`).toBe(false);
    expect(o.issues).toContain('line 18: the standard error must be greater than 0');
  }
});

test('crossed-ma structures panel refuses a negative standard error', async ({ page }) => {
  await page.goto('/crossed-ma/index.html');
  await page.waitForFunction(() => document.getElementById('almst-run'));
  const long = (se1) => 'study,outcome,yi,sei\n' + D.slice(0, 14).map((r, i) => ['s' + Math.floor(i / 2), i % 2 ? 'B' : 'A', r[1], i === 0 ? se1 : r[2]].join(',')).join('\n');
  const run = (data) => page.evaluate(async ([data, setSrc]) => {
    const set = eval(setSrc); window.__almStruct = null;
    set('almst-data', data); set('almst-outer', 'study'); set('almst-inner', 'outcome'); set('almst-struct', 'UN'); set('almst-rhow', '0'); set('almst-method', 'REML');
    document.getElementById('almst-run').click();
    for (let i = 0; i < 100; i++) { await new Promise((r) => setTimeout(r, 100)); if (window.__almStruct || document.getElementById('almst-issues').innerText.trim()) break; }
    return { fitted: !!(window.__almStruct && window.__almStruct.fit), issues: document.getElementById('almst-issues').innerText };
  }, [data, set]);
  expect((await run(long(0.14))).fitted).toBe(true);
  const o = await run(long(-0.14));
  expect(o.fitted, 'sei -0.14 must not be analysed').toBe(false);
  expect(o.issues).toContain('line 2: the standard error must be greater than 0');
});
