import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// Requirement: the pages do what they say.
//  - MAPriors shows CERTIFIED only when every check listed under it ran and passed, the R comparison included. It used
//    to show CERTIFIED whenever there was a result, before anything had been checked.
//  - The PRISMA checklist and the reporting-bias page keep the entries over a reload (they were lost), and say so if
//    the browser refuses to store them.
//  - The app manifest does not call the suite offline-capable: only the R runtime files are cached.
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// R 4.5, metafor 4.8-0, on the Crohn's example (8 studies, logit scale): REML mu, tau2, se, I2; DL the same; 95% prediction interval
const R_CROHNS = '-1.53536419623051|0|0.0845635769836219|0|-1.53536419623051|0|0.0845635769836219|0|-1.70110576152229|-1.36962263093873';
const fakeWebR = out => `export class WebR { async init() {} async installPackages() {} Shelter = class {
  async captureR(code) { return { output: code.includes('library(metafor)') ? [{ type: 'stdout', data: ${JSON.stringify(out)} }] : [] }; }
  async purge() {} }; }`;

async function quickMap(page, rOutput) {
  await page.route('https://webr.r-wasm.org/**', r => r.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: fakeWebR(rOutput) }));
  await page.goto('/mapriors/');
  await page.waitForFunction(() => typeof runMAP === 'function' && studies.length > 1);
  await page.evaluate(() => { loadExample('crohns'); document.getElementById('engineMode').value = 'quick'; runMAP(); });
  await expect(page.locator('#truthcertCard')).toBeVisible();
  await expect(page.locator('#truthcertBadge')).not.toBeEmpty();
}
const badge = page => page.locator('#truthcertBadge');
const checks = page => page.evaluate(() => Object.fromEntries((window._mpBundle.audit.checks || []).map(c => [c.name, c.status])));

test('MAPriors: a result alone is not CERTIFIED; it is after the R comparison matches', async ({ page }) => {
  await quickMap(page, R_CROHNS);
  await expect(badge(page)).toHaveText('UNCERTIFIED');
  expect(await checks(page)).toEqual({ Inputs: 'pass', 'Results are finite': 'pass', 'REML converged': 'pass', 'Agreement with R (metafor)': 'not run' });
  await expect(page.locator('#truthcertContent')).toContainText('Not run: Agreement with R (metafor)');
  await page.evaluate(() => runWebRValidation());
  await expect(badge(page)).toHaveText('CERTIFIED');
  // other settings: the comparison made before no longer counts
  await page.evaluate(() => { document.getElementById('confLevel').value = '0.90'; runMAP(); });
  await expect(badge(page)).toHaveText('UNCERTIFIED');
});

test('MAPriors: a disagreement with R is UNCERTIFIED and named', async ({ page }) => {
  await quickMap(page, R_CROHNS.replace('-1.53536419623051', '-1.43536419623051'));
  await page.evaluate(() => runWebRValidation());
  await expect(page.locator('#truthcertContent')).toContainText('FAILED: Agreement with R (metafor)');
  await expect(badge(page)).toHaveText('UNCERTIFIED');
});

test('MAPriors: heterogeneous data converge, a wrong tau2 fails, and the certificate is not left over a different model', async ({ page }) => {
  await quickMap(page, R_CROHNS);
  const got = await page.evaluate(async () => {
    document.getElementById('endpointType').value = 'continuous';
    studies = [1, 3, 0, 4, 2].map((mean, i) => ({ trial: 'S' + i, mean, sd: 2, n: 50 }));
    runMAP(); await renderTruthCert();
    const status = () => window._mpBundle.audit.checks.find(c => c.name === 'REML converged').status;
    const out = [mapResult.tau2 > 0, status()];
    mapResult = { ...mapResult, tau2: mapResult.tau2 * 1.01 };
    await renderTruthCert(); out.push(status());
    return out;
  });
  expect(got).toEqual([true, 'pass', 'fail']);
  await page.evaluate(() => { document.getElementById('engineMode').value = 'model'; runMAP(); });
  await expect(page.locator('#truthcertCard')).toBeHidden({ timeout: 30000 });
});

test('PRISMA checklist: entries survive a reload, Clear all removes them', async ({ page }) => {
  await page.goto('/prisma-checklist/');
  await page.selectOption('#status-10a', 'yes');
  await page.fill('#loc-10a', 'p. 4 </textarea><b id="x">&amp;');
  await page.reload();
  await expect(page.locator('#status-10a')).toHaveValue('yes');
  await expect(page.locator('#loc-10a')).toHaveValue('p. 4 </textarea><b id="x">&amp;');
  await expect(page.locator('#c-done')).toHaveText('1');
  await page.click('#btn-clear');
  await page.reload();
  await expect(page.locator('#status-10a')).toHaveValue('');
});

test('PRISMA checklist: a file of another tool is refused and does not blank the saved entries', async ({ page }) => {
  await page.goto('/prisma-checklist/');
  await page.selectOption('#status-1', 'yes');
  const load = o => page.setInputFiles('#file', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(o)) });
  await load({ title: 'A summary of findings table', outcomes: [] });
  await expect(page.locator('.toast, [class*=toast]').filter({ hasText: 'no PRISMA checklist item' }).first()).toBeVisible();
  await expect(page.locator('#status-1')).toHaveValue('yes');
  await page.reload();
  await expect(page.locator('#status-1')).toHaveValue('yes');
  await load({ 2: { status: 'no', location: 'p. 2' } });   // a real checklist still replaces everything
  await expect(page.locator('#status-2')).toHaveValue('no');
  await expect(page.locator('#status-1')).toHaveValue('');
});

test('PRISMA checklist: Undo after Clear all, or after loading a file, is saved too', async ({ page }) => {
  await page.goto('/prisma-checklist/');
  await page.selectOption('#status-1', 'yes');
  const acts = [() => page.click('#btn-clear'),
    () => page.setInputFiles('#file', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"2":{"status":"no"}}') })];
  for (const act of acts) {
    await act();
    await expect(page.locator('#status-1')).toHaveValue('');
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(page.locator('#status-1')).toHaveValue('yes');
    await page.reload();   // without a save in Undo, this brings back the cleared or replaced checklist
    await expect(page.locator('#status-1')).toHaveValue('yes');
    await expect(page.locator('#status-2')).toHaveValue('');
  }
});

test('Reporting bias: entries and answers survive a reload, and the example can be brought back', async ({ page }) => {
  await page.goto('/reporting-bias/');
  await page.fill('#n-ident', '40');
  await page.fill('#eff', '0.1, 0.2');
  await page.locator('label:has(input[name="w4"][value="yes"])').click();
  await page.selectOption('#overall', 'some');
  await page.reload();
  await expect(page.locator('#n-ident')).toHaveValue('40');
  await expect(page.locator('#eff')).toHaveValue('0.1, 0.2');
  await expect(page.locator('input[name="w4"][value="yes"]')).toBeChecked();
  await expect(page.locator('#overall')).toHaveValue('some');
  await expect(page.locator('#overall-sug')).toHaveText('suggested: High risk of bias');
  await page.click('#btn-example');
  await expect(page.locator('#n-ident')).toHaveValue('22');
  await page.reload();
  await expect(page.locator('#n-ident')).toHaveValue('22');
  await expect(page.locator('input[name="w4"][value="yes"]')).not.toBeChecked();
});

for (const [name, url, act] of [['PRISMA checklist', '/prisma-checklist/', p => p.selectOption('#status-1', 'yes')], ['Reporting bias', '/reporting-bias/', p => p.fill('#n-ident', '30')]]) {
  test(`${name}: a refused save is reported on the page`, async ({ page }) => {
    await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new Error('full'); }; });
    await page.goto(url);
    await act(page);
    await expect(page.locator('#save-status')).toContainText('Not saved');
  });
}

test('the app manifest does not promise offline use', () => {
  expect(JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8')).description).not.toMatch(/offline/i);
});
