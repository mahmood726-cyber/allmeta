import { test, expect } from '@playwright/test';
// Spline moderators and collinearity in the meta-regression moderator panel. The module is checked against R
// (Hmisc rcspline.eval, metafor rma / anova / vif) in unit/metareg-splines-r.test.mjs; here: what a user sees equals
// the module, the page's own results do not change, and bad spline requests are refused with the reason.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch (e) { /* ignore */ } });
  await page.goto('/meta-regression/index.html');
});
// the page's own numeric moderator as a column named dose, plus a category cycling a, b
const cols = (page, head) => page.evaluate((h) => h + '\n' + window._almLastStudies().map((s, i) => s.x + ',' + 'ab'[i % 2]).join('\n'), head);

test('spline of a moderator: tests, curve table and plot equal the module; collinearity table; R script; main results untouched', async ({ page }) => {
  const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  const mainBefore = await page.locator('#stats-wrap').innerHTML();
  await page.fill('#mrfac-cols', await cols(page, 'rcs(dose, 3), group'));
  await page.locator('#mrfac-usex').uncheck();
  await page.locator('#mrfac-run').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#mrfac-status')).toContainText('Fitted: k = ');
  await expect(page.locator('#mrfac-coef tbody th')).toHaveText(['intrcpt', 'dose', "dose'", 'groupb']);
  const exp = await page.evaluate(() => {
    const s = window._almLastStudies(), F = window.AlmMetaRegFactors;
    const c = F.parseColumns(document.getElementById('mrfac-cols').value, s.length);
    const r = F.analyse({ yi: s.map((x) => x.est), vi: s.map((x) => x.v), x: null, columns: c, method: 'REML', test: 'z', hypText: '', perm: null });
    const sp = r.splines[0], fx = (v) => String(Number(Number(v).toPrecision(6)));
    return { est: r.fit.coef.map((q) => q.estimate.toFixed(4)), knots: sp.knots.map(fx).join(', '), ref: fx(sp.reference), pts: sp.points.map((q) => [fx(q.x), q.estimate.toFixed(4)]),
      qm: sp.QM.toFixed(4), nl: sp.nonlinear.QM.toFixed(4), vif: r.vif.byTerm.map((t) => [t.name, String(t.m), t.vif.toFixed(3) + (t.m > 1 ? ' (generalised)' : ''), t.sif.toFixed(3)]), k: s.length };
  });
  expect(await page.locator('#mrfac-coef tbody td:nth-child(2)').allTextContents()).toEqual(exp.est);
  const cap = page.locator('table.mrfac-spline caption');
  await expect(cap).toContainText('dose: restricted cubic spline, knots at ' + exp.knots + '.');
  await expect(cap).toContainText('Any association (coefficients 2:3): QM(df = 2) = ' + exp.qm);
  await expect(cap).toContainText('Departure from a straight line (3): QM(df = 1) = ' + exp.nl);
  await expect(cap).toContainText('Fitted difference from dose = ' + exp.ref + ' (the median)');
  const rows = await page.locator('table.mrfac-spline tbody tr').evaluateAll((trs) => trs.map((tr) => [tr.cells[0].textContent, tr.cells[1].textContent]));
  expect(rows).toEqual(exp.pts);
  const svg = page.locator('svg.mrfac-curve');
  await expect(svg).toHaveAttribute('role', 'img');
  await expect(svg).toHaveAttribute('aria-label', /Fitted curve for dose: difference from the median with 95% confidence band/);
  expect(await svg.locator('path').count()).toBe(2);
  const vif = await page.locator('#mrfac-vif tbody tr').evaluateAll((trs) => trs.map((tr) => Array.from(tr.cells).map((c) => c.textContent)));
  expect(vif).toEqual(exp.vif);
  await expect(page.locator('#mrfac-vif-note')).toContainText('1 means the moderator is unrelated to the others.');
  await expect(page.locator('#mrfac-r')).toContainText('library(rms)');
  await expect(page.locator('#mrfac-r')).toContainText('mods = ~ rcs(dose, c(' + exp.knots + ')) + group');
  await expect(page.locator('#mrfac-r')).toContainText('anova(res, btt = 3)   # non-linear part of dose');
  await expect(page.locator('#mrfac-r')).toContainText('vif(res, btt = 2:3)   # generalised factor for dose');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#mrfac-csv')]);
  const csv = (await (await import('node:fs')).promises.readFile(await dl.path(), 'utf-8')).split('\n');
  expect(csv.filter((l) => l.startsWith('spline_curve,')).length).toBe(41);
  expect(csv.some((l) => l.startsWith('gvif,dose,'))).toBe(true);
  expect(await page.locator('#stats-wrap').innerHTML()).toBe(mainBefore);
  // editing the columns clears the result
  await page.fill('#mrfac-cols', await cols(page, 'rcs(dose, 4), group'));
  await expect(page.locator('#mrfac-out')).toBeEmpty();
  expect(errors).toEqual([]);
});

test('knots given by the user; a copy of x is refused and a near-copy is flagged as collinear; bad requests are refused with the reason', async ({ page }) => {
  const k = await page.evaluate(() => window._almLastStudies().length);
  const xs = await page.evaluate(() => window._almLastStudies().map((s) => s.x).sort((a, b) => a - b));
  const kn = [xs[1], xs[Math.floor(k / 2)], xs[k - 2]];
  await page.fill('#mrfac-cols', await cols(page, 'rcs(dose, c(' + kn.join(', ') + ')), group'));
  await page.click('#mrfac-run');
  // x is kept (ticked by default) and dose is a copy of x: the model cannot separate them, as in R
  await expect(page.locator('#mrfac-status')).toHaveText('Not fitted: Model matrix not of full rank: a moderator is a linear combination of the others.');
  // a moderator that is almost x: fitted, and the collinearity table says so
  await page.fill('#mrfac-cols', await page.evaluate(() => 'near\n' + window._almLastStudies().map((s, i) => s.x + 0.4 * (i % 2)).join('\n')));
  await page.click('#mrfac-run');
  await expect(page.locator('#mrfac-status')).toContainText('Fitted: k = ');
  await expect(page.locator('#mrfac-vif tbody th')).toHaveText(['x', 'near']);
  const big = await page.evaluate(() => window.AlmMetaRegFactors.last().vif.coef.map((c) => c.vif));
  expect(big[0]).toBeGreaterThan(10); expect(Math.abs(big[0] - big[1])).toBeLessThan(1e-6 * big[0]);
  await expect(page.locator('#mrfac-vif-note')).toContainText('overlaps strongly with the others');
  await page.fill('#mrfac-cols', await cols(page, 'rcs(dose, c(' + kn.join(', ') + ')), group'));
  await page.locator('#mrfac-usex').uncheck();
  await page.click('#mrfac-run');
  await expect(page.locator('table.mrfac-spline caption')).toContainText('knots at ' + Array.from(new Set(kn)).map((v) => String(Number(v.toPrecision(6)))).join(', '));
  for (const [head, msg] of [['rcs(dose), group', 'say how many knots the spline of dose should have'], ['rcs(dose, 2), group', 'must be a whole number from 3 to 10'], ['rcs(dose, c(1, 2)), group', 'at least 3 different knots'], ['rcs(group, 3), dose', 'a spline needs a numeric moderator']]) {
    const text = head.startsWith('rcs(group') ? await page.evaluate((h) => h + '\n' + window._almLastStudies().map((s, i) => 'ab'[i % 2] + ',' + s.x).join('\n'), head) : await cols(page, head);
    await page.fill('#mrfac-cols', text);
    await page.click('#mrfac-run');
    await expect(page.locator('#mrfac-status')).toContainText('Not fitted: ');
    await expect(page.locator('#mrfac-status')).toContainText(msg);
    await expect(page.locator('#mrfac-out')).toBeEmpty();
    await expect(page.locator('#mrfac-csv')).toBeDisabled();
  }
});
