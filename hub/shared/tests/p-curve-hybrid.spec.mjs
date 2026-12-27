import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
// The "Hybrid method" panel of the p-curve page (puniform::hybrid): what a user sees equals R solved exactly
// (p-curve/validate/hybrid-reference.json), results clear when an input changes, refusals are said in words,
// and the p-curve and p-uniform* panels above are untouched.
const ref = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'p-curve', 'validate', 'hybrid-reference.json'), 'utf8'));
const pick = (rows, set, side = 'right') => rows.find((x) => x.set === set && x.side === side);
// the left analysis of a set is its mirrored data
const data = (set, { se = false, side = 'right' } = {}) => { const s = ref.sets.find((q) => q.set === set), f = side === 'left' ? -1 : 1; return s.yi.map((y, i) => `Trial ${i + 1}, ${f * y}, ${se ? Math.sqrt(s.vi[i]) : s.vi[i]}, ${s.conv[i] ? 'c' : 'r'}`).join('\n'); };
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch (e) { /* ignore */ } });
  await page.goto('/p-curve/index.html');
  await expect(page.locator('#hyb-run')).toBeVisible();
});
const values = async (page, body, row, key) => (await page.locator(`#${body} tr[data-row="${row}"] td[data-key="${key}"]`).getAttribute('data-value')).split(' ').map(Number);
const close = (a, b, tol) => expect(Math.abs(a - b)).toBeLessThan(tol);

test('keyboard user runs the example: both analyses equal R; R code and CSV are offered; other panels untouched', async ({ page }) => {
  await expect(page.locator('#hyb-status')).toHaveText('Not calculated.');
  await expect(page.locator('#hyb-csv')).toBeDisabled();
  const pcurveBefore = await page.locator('#tests-body').innerHTML(), pstBefore = await page.locator('#pst-status').textContent();
  await page.locator('#hyb-run').focus(); await page.keyboard.press('Enter');
  const x = pick(ref.exact, 'three.four'), q = pick(ref.q, 'three.four'), two = pick(ref.two, 'three.four'), ml = pick(ref.ml, 'three.four');
  await expect(page.locator('#hyb-status')).toHaveText('Hybrid method fitted to 3 conventional studies and 4 replications.');
  close((await values(page, 'hyb-ml-body', 'effect', 'estimate'))[0], x.est, 1e-8);
  close((await values(page, 'hyb-ml-body', 'tau2', 'estimate'))[0], x.tau2, 1e-8);
  close((await values(page, 'hyb-ml-body', 'tau', 'estimate'))[0], Math.sqrt(x.tau2), 1e-8);
  const prof = await values(page, 'hyb-ml-body', 'effect', 'profile'), tprof = await values(page, 'hyb-ml-body', 'tau2', 'profile');
  close(prof[0], x.lb, 1e-9); close(prof[1], x.ub, 1e-9); close(tprof[0], x['tau2.lb'], 1e-9); close(tprof[1], x['tau2.ub'], 1e-9);
  const lr = await values(page, 'hyb-ml-body', 'effect', 'lr'), lrh = await values(page, 'hyb-ml-body', 'tau2', 'lr');
  close(lr[0], x['L.0'], 1e-9); close(lr[1], x['pval.0'], 1e-10); close(lrh[0], x['L.het'], 1e-9); close(lrh[1], x['pval.het'], 1e-10);
  const se = (await values(page, 'hyb-ml-body', 'effect', 'se'))[0], wald = await values(page, 'hyb-ml-body', 'effect', 'wald'), z = await values(page, 'hyb-ml-body', 'effect', 'z');
  close(se / x.se, 1, 2e-3); close(wald[1] - wald[0], 2 * 1.959963984540054 * se, 1e-10); close(z[0], (await values(page, 'hyb-ml-body', 'effect', 'estimate'))[0] / se, 1e-9); close(z[0], x.zWald, 2e-3);
  // hybrid() as shipped stops its searches early: agreement to its own tolerance
  close((await values(page, 'hyb-ml-body', 'effect', 'estimate'))[0], ml.est, 2e-3); close(se / ml.se, 1, 2e-2);
  // hybrid, hybrid^0, hybrid^R
  const h = await values(page, 'hyb-two-body', 'hybrid', 'estimate'), hi = await values(page, 'hyb-two-body', 'hybrid', 'interval');
  close(h[0], q.est, 1e-10); close(hi[0], q.lb, 1e-10); close(hi[1], q.ub, 1e-10);
  close(h[0], two.est, 1e-3); close(hi[0], two['ci.lb'], 1e-3); close(hi[1], two['ci.ub'], 1e-3);
  close((await values(page, 'hyb-two-body', 'hybrid', 'p'))[0], two['pval.0'], 1e-12);            // the p puniform prints (normal approximation)
  close((await values(page, 'hyb-two-body', 'hybrid', 'note'))[0], q['p.exact'], 1e-12);          // the exact one beside it
  await expect(page.locator('#hyb-two-body tr[data-row="hybrid"] td[data-key="note"]')).toContainText('Exact p (sum of 7 uniforms)');
  await expect(page.locator('#hyb-two-body tr[data-row="hybrid0"] td[data-key="note"]')).toContainText(q.ave > 0.5 ? 'Set to 0' : 'Same as hybrid');
  await expect(page.locator('#hyb-two-body tr[data-row="hybridR"] td[data-key="note"]')).toContainText(q['conv.p'] < 0.025 ? 'Same as hybrid' : 'Replications only');
  close((await values(page, 'hyb-two-body', 'fixed', 'estimate'))[0], q['fe.est'], 1e-12);
  close((await values(page, 'hyb-two-body', 'replications', 'estimate'))[0], q['repl.est'], 1e-12);
  close((await values(page, 'hyb-two-body', 'replications', 'p'))[0], q['repl.p'], 1e-12);
  await expect(page.locator('#hyb-studies tr')).toHaveCount(7);
  await expect(page.locator('#hyb-used')).toContainText('7 studies: 3 conventional');
  await expect(page.locator('#hyb-rcall')).toContainText('hybrid(yi = yi, vi = vi, conventional = conventional, side = "right", control = list(implementation = "two"))');
  expect(await page.locator('#tests-body').innerHTML()).toBe(pcurveBefore); expect(await page.locator('#pst-status').textContent()).toBe(pstBefore);
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#hyb-csv').click()]);
  expect(download.suggestedFilename()).toBe('hybrid-method.csv');
  const lines = (await (await download.createReadStream()).toArray().then((b) => Buffer.concat(b).toString('utf8'))).trim().split(/\r?\n/);
  expect(lines[0]).toBe('method,quantity,estimate,se,lower,upper,statistic,p,note');
  close(Number(lines[1].split(',')[2]), x.est, 1e-8);
  const hl = lines.find((l) => l.startsWith('hybrid,effect,')).split(','); close(Number(hl[2]), q.est, 1e-10); close(Number(hl[4]), q.lb, 1e-10);
  expect(lines.filter((l) => /,(conventional|replication),/.test(l))).toHaveLength(7);
  // every row of the first block has the nine fields of its header, also the method names that contain a comma
  const fields = (l) => { const out = []; let cur = '', inq = false; for (let i = 0; i < l.length; i++) { const c = l[i]; if (inq) { if (c === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') inq = false; else cur += c; } else if (c === '"') inq = true; else if (c === ',') { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out; };
  const fe = lines.find((l) => l.includes('fixed effect, all studies')), fr = lines.find((l) => l.includes('fixed effect, replications only'));
  expect(fields(fe)).toHaveLength(9); expect(fields(fe)[0]).toBe('fixed effect, all studies'); close(Number(fields(fe)[2]), q['fe.est'], 1e-12);
  expect(fields(fr)).toHaveLength(9); expect(fields(fr)[0]).toBe('fixed effect, replications only'); close(Number(fields(fr)[2]), q['repl.est'], 1e-12);
  expect(lines[lines.length - 1]).toContain('hybrid(yi = yi, vi = vi, conventional = conventional');
});

test('standard errors, the negative side and another level: equal R; R code works around the side = "left" error; results clear on change', async ({ page }) => {
  await page.fill('#hyb-data', data('sim3', { se: true, side: 'left' }));
  await page.selectOption('#hyb-scale', 'se'); await page.selectOption('#hyb-side', 'left'); await page.fill('#hyb-level', '0.9');
  await page.click('#hyb-run');
  const x = pick(ref.exact, 'sim3', 'left'), q = pick(ref.q, 'sim3', 'left');
  await expect(page.locator('#hyb-status')).toContainText('Hybrid method fitted to');
  close((await values(page, 'hyb-ml-body', 'effect', 'estimate'))[0], x.est, 1e-7);
  close((await values(page, 'hyb-ml-body', 'tau2', 'estimate'))[0], x.tau2, 1e-7);
  const lr = await values(page, 'hyb-ml-body', 'effect', 'lr'); close(lr[0], x['L.0'], 1e-8);
  const prof = await values(page, 'hyb-ml-body', 'effect', 'profile');
  expect(prof[0]).toBeGreaterThan(x.lb); expect(prof[1]).toBeLessThan(x.ub);                       // 90% inside the 95% limits of the reference
  await expect(page.locator('#hyb-prof-head')).toHaveText('90% interval (profile likelihood)');
  await expect(page.locator('#hyb-wald-head')).toHaveText('90% interval (Wald)');
  const h = await values(page, 'hyb-two-body', 'hybrid', 'estimate'), hi = await values(page, 'hyb-two-body', 'hybrid', 'interval');
  close(h[0], q.est, 1e-9); close(hi[0], q.lb, 1e-9); close(hi[1], q.ub, 1e-9);
  await expect(page.locator('#hyb-rcall')).toContainText('stops with an error for side = "left"');
  await expect(page.locator('#hyb-rcall')).toContainText('hybrid(yi = -yi, vi = vi, conventional = conventional, side = "right", control = list(implementation = "two"))');
  await page.fill('#hyb-level', '0.95');
  await expect(page.locator('#hyb-out')).toBeHidden(); await expect(page.locator('#hyb-status')).toHaveText('Inputs changed: press Run hybrid method.'); await expect(page.locator('#hyb-csv')).toBeDisabled();
  await page.click('#hyb-run');
  const p95 = await values(page, 'hyb-ml-body', 'effect', 'profile'); close(p95[0], x.lb, 1e-8); close(p95[1], x.ub, 1e-8);
});

test('a conventional study that is not significant: maximum likelihood is shown, the hybrid estimators are withheld with the reason; bad input is refused', async ({ page }) => {
  await page.fill('#hyb-data', data('nonsignificant.conventional'));
  await page.click('#hyb-run');
  const x = pick(ref.exact, 'nonsignificant.conventional');
  await expect(page.locator('#hyb-status')).toContainText('Hybrid method fitted to');
  close((await values(page, 'hyb-ml-body', 'effect', 'estimate'))[0], x.est, 1e-7);
  await expect(page.locator('#hyb-two-wrap')).toBeHidden();
  await expect(page.locator('#hyb-two-note')).toContainText('not shown');
  await expect(page.locator('#hyb-two-note')).toContainText('is marked conventional but is not statistically significant');
  const refused = async (text, re) => { await page.fill('#hyb-data', text); await page.click('#hyb-run'); await expect(page.locator('#hyb-status')).toHaveText(re); await expect(page.locator('#hyb-status')).toHaveClass(/hyb-refused/); await expect(page.locator('#hyb-out')).toBeHidden(); await expect(page.locator('#hyb-csv')).toBeDisabled(); };
  await refused('A, 0.5, 0.04, c\nB, 0.2, 0.03, x', /Refused: line 2: the last entry must be c \(conventional study\) or r \(replication\), not "x"/);
  await refused('A, 0.5, 0.04, c\nB, 0.2, 0.03, c', /Refused: mark at least one study as a replication/);
  await refused('A, 0.5, 0.04, r\nB, 0.2, 0.03, r', /Refused: mark at least one study as conventional/);
  await refused('A, 0.5, 0, c\nB, 0.2, 0.03, r', /Refused: line 1: the variance must be above 0/);
  // a one-word first line is not a heading (it would be dropped silently): it is read as a data row and refused
  await refused('Alpha\nA, 0.5, 0.04, c\nB, 0.2, 0.03, r', /Refused: line 1 \("Alpha"\) needs an effect/);
  // a real heading (several fields, no digit) is still skipped
  await page.fill('#hyb-data', 'study, effect, variance, type\nA, 0.5, 0.04, c\nB, 0.2, 0.03, r'); await page.click('#hyb-run'); await expect(page.locator('#hyb-status')).toContainText('Hybrid method fitted to 1 conventional');
  // decimal commas are never read as two numbers
  await refused('A; 0,5; 0,04; c\nB; 0,2; 0,03; r', /Refused: line 1 .*plain numbers with a decimal point/);
  await refused('A, 0,5, 0,04, c\nB, 0,2, 0,03, r', /Refused: line 1 looks like it uses decimal commas/);
  await refused('0,5 0,04 c\n0,2 0,03 r', /Refused: line 1 looks like it uses decimal commas/);
  await page.fill('#hyb-data', 'A, 0.5, 0.04, c\nB, 0.2, 0.03, r'); await page.fill('#hyb-alpha', '5');
  await page.click('#hyb-run'); await expect(page.locator('#hyb-status')).toHaveText(/Refused: The significance level must be a number between 0 and 1/);
});
