// Input sweep r6, group 3: correlation-ma, gosh-metareg, living-rob-pool, copas (convert, upload). Every "fault" table returned numbers with no warning on main.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';
const ROOT = resolve(fileURLToPath(new URL('../../../../', import.meta.url)));
const read = (p) => readFileSync(resolve(ROOT, p), 'utf8');
function cut(html, name) {
  const m = new RegExp('function\\s+' + name + '\\s*\\(').exec(html); assert.ok(m, name);
  let i = html.indexOf('{', m.index), d = 0, j = i;
  for (; j < html.length; j++) { if (html[j] === '{') d++; else if (html[j] === '}') { d--; if (!d) break; } }
  return html.slice(m.index, j + 1);
}
const fn = (page, name) => { const ctx = vm.createContext({ console }); vm.runInContext(cut(read(page + '/index.html'), name) + '\nthis.__f=' + name + ';', ctx); return ctx.__f; };

test('correlation-ma: an extra numeric column before n, or n before r in the heading, names the row instead of reading r=0.1', () => {
  const parse = fn('correlation-ma', 'parse');
  const r = parse('A,0.25,0.1,100\nB,0.3,0.2,80\nC,0.4,0.3,60'); assert.equal(r.length, 0); assert.equal(r.bad.length, 3); assert.match(r.bad[0].reason, /extra number/);
  const h = parse('study,n,r\nA,100,0.25\nB,80,0.3'); assert.ok(h.bad.length >= 1); assert.match(h.bad[0].reason, /n before r/);
  const ok = parse('study,r,n\nA,0.25,100\nB,0.3,80\nSmith, 2010, 0.4, 60'); assert.equal(ok.length, 3); assert.equal(ok.bad.length, 0);
});
test('living-rob-pool: 0.2% and a range are not read by their numeric prefix', () => {
  const parse = fn('living-rob-pool', 'parse');
  for (const t of ['0.2%, 0.01, 2020-01-01, ', '0.2, 0.01-0.04, 2020-01-01, ']) assert.throws(() => parse('yi, vi, published_date, rob_history\n' + t), /finite numbers/, t);
  assert.equal(parse('yi, vi, published_date, rob_history\n0.2, 0.01, 2020-01-01, ').length, 1);
});
test('gosh-metareg: a percent, a CI string, an NA or a less-than row is named, not read by prefix or dropped', () => {
  const parse = fn('gosh-metareg', 'parse');
  for (const t of ['A,0.2 (0.1;0.3),0.1,1\nB,0.3,0.1,2\nC,0.4,0.2,3', '0.2,12%,1\n0.3,0.1,2\n0.4,0.2,3', 'NA,0.1,1\n0.3,0.1,2\n0.4,0.2,3', '0.2,<0.001,1\n0.3,0.1,2\n0.4,0.2,3']) {
    const r = parse(t); assert.ok(r.bad.length >= 1 || r.length < 3, t);
  }
  assert.ok(parse('0.2 (0.1;0.3),0.1,1\n0.3,0.1,2').bad.length === 1);
  assert.ok(parse('0.2,12%,1\n0.3,0.1,2').bad.length === 1);
  assert.ok(parse('NA,0.1,1\n0.3,0.1,2').bad.length === 1);
  const ok = parse('te,se,mod,label\n0.2,0.1,1,A\n0.3,0.1,2,B, with comma\n0.4,0.2,3'); assert.equal(ok.length, 3); assert.equal(ok.bad.length, 0);
});
test('copas convert: a decimal comma in a tab-separated row is refused, not read with shifted cells', () => {
  const ctx = vm.createContext({ console }); ctx.window = ctx;
  vm.runInContext(read('shared/copas-core.js'), ctx);   // AlmCopasCore (parseNumToken), which the converter uses
  vm.runInContext(read('shared/copas-input.js'), ctx);
  const C = ctx.AlmCopasInput;
  const r = C.convert('30\t1,5\t2\t30\t1,2\t2', { mode: 'continuous', sm: 'MD' });
  assert.equal(r.rows[0].state, 'refused'); assert.match(r.rows[0].reason, /decimal commas/);
  assert.equal(C.convert('30\t1.5\t2\t30\t1.2\t2', { mode: 'continuous', sm: 'MD' }).rows[0].state, 'ok');
});
test('copas upload: rows with no usable effect and SE are named; the previous input is left alone', async () => {
  const b = await chromium.launch();
  try {
    const page = await (await b.newContext()).newPage();
    await page.route('file:///**', (r) => r.fulfill({ path: fileURLToPath(r.request().url()) }).catch(() => r.abort()));
    await page.goto(pathToFileURL(resolve(ROOT, 'copas/index.html')).href); await page.waitForTimeout(400);
    const before = await page.inputValue('#src');
    await page.evaluate(() => window.__almCopasLoad([{ yi: 'x', sei: 'y' }, { yi: 'NA', sei: -1 }]));
    await page.waitForTimeout(300);
    assert.equal(await page.inputValue('#src'), before);
    assert.match(await page.evaluate(() => document.getElementById('k-warn').innerText), /was not loaded: none of its 2 row/);
  } finally { await b.close(); }
});
