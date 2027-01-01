// Input sweep r10: count headings (a,b,c,d / control-first), negative KM times. Each reproduced by executing page code.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
const require = createRequire(import.meta.url), ROOT = resolve(fileURLToPath(new URL('../../../../', import.meta.url)));
const page = (d) => readFileSync(resolve(ROOT, d, 'index.html'), 'utf8');
function cut(html, name) { const i = html.indexOf('function ' + name + '('); assert.ok(i >= 0, name); let d = 0, j = html.indexOf('{', i); for (let k = j; k < html.length; k++) { if (html[k] === '{') d++; else if (html[k] === '}' && --d === 0) return html.slice(i, k + 1); } }
const BB = require(resolve(ROOT, 'shared/beta-binomial-ma.js'));
test('beta-binomial-ma: a,b,c,d headings are refused, not read as events and totals', () => {
  const r = BB.parseText('study,a,b,c,d\nA,2,98,10,90\nB,2,98,10,90');
  assert.ok(r.errors.length > 0 && /2x2/.test(r.errors[0]));
  assert.equal(BB.parseText('study,events_T,n_T,events_C,n_C\nA,2,100,10,100').errors.length, 0);
});
function reg() { const h = page('rare-events-glmm'), ctx = vm.createContext({}); vm.runInContext(cut(h, 'parse') + ';this.parse=parse;', ctx); return ctx.parse; }
test('rare-events-glmm: control-first and cell-letter headings are refused; the documented order reads', () => {
  const p = reg(), body = '\nA,2,100,10,100\nB,2,100,10,100';
  assert.ok(p('study,events_control,n_control,events_treatment,n_treatment' + body).errors.length > 0);
  assert.ok(p('study,a,b,c,d' + body).errors.some((e) => /2x2/.test(e)));
  assert.equal(p('study,events_T,n_T,events_C,n_C' + body).errors.length, 0);
  assert.equal(p('study,events_treatment,n_treatment,events_control,n_control' + body).errors.length, 0);
});
test('km-reconstructor: a negative curve time is refused', () => {
  const h = page('km-reconstructor'), ctx = vm.createContext({ document: { getElementById: () => null } });
  vm.runInContext([cut(h, 'parseNumLines'), cut(h, 'columnsSwapped'), cut(h, 'parsePairsRaw'), 'this.p=parsePairsRaw;'].join('\n'), ctx);
  assert.throws(() => ctx.p('-2,1\n-1,0.9\n0,0.8\n1,0.6\n2,0.4'), /negative time/);
  // a click just left of the axis is normal in a digitised curve: IPDfromKM's own radiation example starts at -0.512 of 60
  assert.doesNotThrow(() => ctx.p('-0.5,1\n0,0.99\n10,0.8\n30,0.6\n60,0.4'));
  assert.equal(ctx.p('0,1\n1,0.6\n2,0.4').length, 3);
});
