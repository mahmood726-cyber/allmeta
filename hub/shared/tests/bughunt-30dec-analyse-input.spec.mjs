/** Bug hunt 30 Dec: awkward but ordinary pasted data on "Analyse my data". */
import { test, expect } from '@playwright/test';

async function analyse(page, text) {
  await page.goto('/analyse-my-data/index.html');
  await page.locator('#data').fill(text);
  await page.locator('#go').click();
  await page.waitForTimeout(900);
  return page.locator('#out').innerText();
}

test('a typographic minus (U+2212, copied from a PDF) is read as a minus sign', async ({ page }) => {
  const out = await analyse(page, 'study,yi,sei\nA,\u22120.42,0.20\nB,\u22120.18,0.15\nC,\u22120.65,0.31\n');
  expect(out).toContain('Pooled effect: -0.329');
  expect(out).not.toContain('non-numeric');
});

test('identical effects show tidy numbers, not 15 digits', async ({ page }) => {
  const out = await analyse(page, 'study,yi,sei\nA,-0.4,0.20\nB,-0.4,0.15\nC,-0.4,0.3\n');
  expect(out).toContain('Pooled effect: -0.400');
  for (const id of ['#methods', '#out .big']) {
    const t = await page.locator(id).first().innerText();
    expect(t, id).not.toMatch(/\d\.\d{6,}/);
  }
});

test('forest plot: a typographic minus in the pasted studies is read as a minus sign', async ({ page }) => {
  await page.goto('/forest-plot/index.html');
  await page.locator('#f-data').fill('A,\u22120.42,0.2\nB,\u22120.18,0.15\nC,\u22120.65,0.31');
  await page.locator('#f-data').dispatchEvent('input');
  await page.waitForTimeout(900);
  await expect(page.locator('#warn-banner')).not.toContainText('Analysis blocked');
  await expect(page.locator('#stats-wrap')).toContainText('-0.3');
});

test('publication-bias tests: a typographic minus in the pasted studies is read as a minus sign', async ({ page }) => {
  await page.goto('/pubbias-tests/index.html');
  await page.locator('#src').fill('\u22120.25, 0.08\n\u22120.40, 0.12\n\u22120.1, 0.05\n\u22120.3, 0.1\n\u22120.2, 0.09');
  await page.locator('#btn-run').click();
  await page.waitForTimeout(900);
  const body = await page.locator('#body').innerText();
  expect(body).toContain('Egger');
  expect(body).not.toContain('is not a number');
});

test('network meta-analysis: pasting estimates with a typographic minus gives a result', async ({ page }) => {
  await page.goto('/nma/index.html');
  const text = 's1,A,B,\u22120.2,0.1\ns2,A,C,\u22120.5,0.12\ns3,B,C,\u22120.28,0.1\ns4,A,C,\u22120.3,0.2';
  // a real paste event, as from the clipboard
  await page.locator('#f-data').fill('');
  await page.locator('#f-data').focus();
  await page.evaluate((t) => {
    const dt = new DataTransfer(); dt.setData('text/plain', t);
    { const ev = new Event('paste', { bubbles: true, cancelable: true }); Object.defineProperty(ev, 'clipboardData', { value: dt }); document.getElementById('f-data').dispatchEvent(ev); } // Firefox ignores clipboardData in the ClipboardEvent constructor
  }, text);
  await expect(page.locator('#f-data')).toHaveValue(/^s1,A,B,-0\.2,0\.1/);
  await page.locator('#btn-run').click();
  await page.waitForTimeout(1000);
  await expect(page.locator('body')).not.toContainText('must be a finite number');
  await expect(page.locator('body')).toContainText('vs A (95% CI)');
});

test('meta-regression: the new-study sentence does not claim to be wider than the card when it is narrower', async ({ page }) => {
  await page.goto('/meta-regression/index.html');
  await page.locator('#f-data').fill('A,-0.5,0.2,10\nB,-0.4,0.15,20\nC,-0.3,0.25,30\nD,-0.1,0.2,40\nE,0.0,0.3,50\nF,0.2,0.2,60');
  await page.locator('#btn-run').click();
  await page.waitForTimeout(1200);
  const text = await page.locator('#new-study').innerText();
  const m = text.match(/range (-?[\d.]+) to (-?[\d.]+)/);
  expect(m, text).toBeTruthy();
  const own = Number(m[2]) - Number(m[1]);
  const card = await page.locator('body').innerText();
  const c = card.match(/95% PI AT X̄=[\d.]+\s*\n?\s*\[(-?[\d.]+), (-?[\d.]+)\]/i);
  expect(c, 'card PI').toBeTruthy();
  const cardWidth = Number(c[2]) - Number(c[1]);
  if (own < cardWidth) expect(text).not.toContain('usually wider');
});

const DTA6 = 'S1,45,8,5,92\nS2,38,12,9,101\nS3,60,15,7,118\nS4,29,5,6,60\nS5,51,20,4,125\nS6,33,9,8,70';
test('HSROC: a correlation stuck at 1.000 is not called a threshold effect', async ({ page }) => {
  await page.goto('/hsroc/index.html'); await page.waitForTimeout(700);
  await page.locator('#f-data').fill(DTA6); await page.locator('#f-data').dispatchEvent('input');
  await page.locator('#btn-run').click();
  await page.waitForTimeout(1500);
  const t = await page.locator('body').innerText();
  expect(t).toContain('does not establish a threshold effect');
  expect(t).not.toContain('threshold effect likely');
});
test('HSROC: identical studies show 0.000, not -0.000', async ({ page }) => {
  await page.goto('/hsroc/index.html'); await page.waitForTimeout(700);
  await page.locator('#f-data').fill('S1,45,8,5,92\nS2,45,8,5,92\nS3,45,8,5,92\nS4,45,8,5,92\nS5,45,8,5,92');
  await page.locator('#f-data').dispatchEvent('input');
  await page.locator('#btn-run').click();
  await page.waitForTimeout(1500);
  expect(await page.locator('body').innerText()).not.toMatch(/-0\.000/);
});

const paste = (page, id, t) => page.evaluate(([id, t]) => {
  const dt = new DataTransfer(); dt.setData('text/plain', t);
  { const ev = new Event('paste', { bubbles: true, cancelable: true }); Object.defineProperty(ev, 'clipboardData', { value: dt }); document.getElementById(id).dispatchEvent(ev); } // Firefox ignores clipboardData in the ClipboardEvent constructor
}, [id, t]);

test('pasting: an en dash after a space is a range and stays, U+2212 after a space is a minus', async ({ page }) => {
  await page.goto('/pubbias-tests/index.html');
  await page.locator('#src').fill('');
  await page.locator('#src').focus();
  await paste(page, 'src', 'A, 0.70, 0.50 \u20130.90\n\u22120.25 0.08\n\u20130.3, \u2212.4');
  await expect(page.locator('#src')).toHaveValue('A, 0.70, 0.50 \u20130.90\n-0.25 0.08\n-0.3, -.4');
});

test('narrow intervals of very small effects keep their digits; a width of rounding size does not add any', async ({ page }) => {
  await page.goto('/analyse-my-data/index.html');
  const out = await page.evaluate(() => {
    const r = (e, w) => window.AlmMethodsText.write({ k: 3, measure: 'MD', model: 'random', result: { estimate: e, lo: e - w, hi: e + w } });
    return [r(2e-10, 1e-10), r(-0.4, 1e-16), r(0, 1e-17)].map((x) => JSON.stringify(x));
  });
  expect(out[0]).toContain('0.00000000020');
  expect(out[1]).toContain('-0.40 (95% CI');
  expect(out[2]).not.toMatch(/0\.0{6}/);
});

test('publication-bias tests: "Restore draft" brings back the rows you typed, not the example rows', async ({ page }) => {
  const rows = '0.25, 0.08\n0.40, 0.12\n0.1, 0.05\n0.3, 0.1\n0.2, 0.09';
  await page.goto('/pubbias-tests/index.html');
  await page.waitForTimeout(600);
  await page.locator('#src').fill(rows);
  await page.locator('#src').dispatchEvent('input');
  await page.waitForTimeout(1500);
  await page.reload();
  await page.waitForTimeout(1000);
  await page.getByRole('button', { name: 'Restore', exact: true }).click();
  await page.waitForTimeout(800);
  await expect(page.locator('#src')).toHaveValue(rows);
});
