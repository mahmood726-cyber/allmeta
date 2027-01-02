// Input sweep r9: cumulative-subgroup read a table whose heading was not the exact SE heading (swapped, variance, limits) by position.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
const require = createRequire(import.meta.url), ROOT = resolve(fileURLToPath(new URL('../../../../', import.meta.url)));
const h = readFileSync(resolve(ROOT, 'cumulative-subgroup/index.html'), 'utf8');
const i = h.indexOf('function parseStudies('); let d = 0, j = h.indexOf('{', i), end; for (let k = j; k < h.length; k++) { if (h[k] === '{') d++; else if (h[k] === '}' && --d === 0) { end = k + 1; break; } }
const ctx = vm.createContext({ window: { AlmInputGuard: require(resolve(ROOT, 'shared/input-guard.js')) } });
vm.runInContext(h.slice(i, end) + ';this.parse=parseStudies;', ctx);
const body = '\nA,0.50,0.10\nB,0.30,0.20\nC,0.40,0.15\nD,0.20,0.12';
test('swapped SE/effect, variance and confidence-limit headings are refused, naming the heading', () => {
  for (const [head, re] of [['study,se,effect', /named as a spread/], ['study,effect,variance', /variance/], ['study,effect,lower,upper', /confidence limits/], ['study,HR,se', /ratio on its natural scale/]]) {
    const r = ctx.parse(head + body); assert.equal(r.studies.length, 0, head); assert.match(r.warnings.join(' '), re, head);
  }
});
test('the ordinary headings and a headerless table still read', () => {
  assert.equal(ctx.parse('study,effect,se' + body).studies.length, 4);
  assert.equal(ctx.parse('study,estimate,standard error,year' + body.replace(/\n/g, ',2020\n').replace(/^,2020\n/, '\n')).studies.length, 4);
  assert.equal(ctx.parse(body.trim()).studies.length, 4);
});
