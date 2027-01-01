// Input sweep r11: a time unit named differently in two headings is refused (rmst-ma, km-reconstructor).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
const ROOT = resolve(fileURLToPath(new URL('../../../../', import.meta.url)));
const page = (d) => readFileSync(resolve(ROOT, d, 'index.html'), 'utf8');
function cut(html, name) { const i = html.indexOf('function ' + name + '('); assert.ok(i >= 0, name); let d = 0, j = html.indexOf('{', i); for (let k = j; k < html.length; k++) { if (html[k] === '{') d++; else if (html[k] === '}' && --d === 0) return html.slice(i, k + 1); } }
test('km-reconstructor: curve in months with at-risk in years is refused; matching or unnamed units read', () => {
  const h = page('km-reconstructor'), ctx = vm.createContext({});
  vm.runInContext([cut(h, 'headingUnit'), cut(h, 'checkUnits'), 'this.c=checkUnits;'].join('\n'), ctx);
  assert.throws(() => ctx.c('time_months,survival\n0,1\n6,0.5', 'time_years,n\n0,100\n1,50'), /same time unit/);
  assert.doesNotThrow(() => ctx.c('time_months,survival\n0,1\n6,0.5', 'months,n\n0,100\n6,50'));
  assert.doesNotThrow(() => ctx.c('0,1\n6,0.5', 'time_years,n\n0,100'));
  assert.doesNotThrow(() => ctx.c('time,survival\n0,1', 'time,n\n0,100'));
});
test('rmst-ma: a difference in months with an SE in years is refused; matching units read', () => {
  const h = page('rmst-ma'), ctx = vm.createContext({});
  vm.runInContext(cut(h, 'parse') + ';this.p=parse;', ctx);
  const body = '\nA,12,0.1\nB,24,0.2';
  const rej = [], rows = ctx.p('study,rmst_months,se_years' + body, rej);
  assert.equal(rows.length, 0); assert.match(rej.map((r) => r.reason).join(' '), /same time unit/);
  const rej2 = [];
  assert.equal(ctx.p('study,rmst_months,se_months' + body, rej2).length, 2); assert.equal(rej2.length, 0);
  assert.equal(ctx.p('study,rmst_difference,se' + body, []).length, 2);
});
