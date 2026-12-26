// prisma-screen and screen: Cohen's kappa against irr::kappa2 (archived reference:
// screening-kappa-r-validation.R -> .json; irr 0.85 run from its CRAN source, R 4.5.1).
// 60 rating sets (2-4 categories, n 2-400). Each page's own cohensKappa is taken from its index.html.
// Result: both pages agree with irr to 1e-12 on all 54 sets where kappa is defined.
// Where both reviewers used one category kappa is 0/0 (irr: NaN): screen reports "degenerate" with no
// number; prisma-screen on main returns 0, which open PR #931 changes. That case is not asserted for
// prisma-screen here, so this file passes with or without #931.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const REF = JSON.parse(readFileSync(new URL('./screening-kappa-r-validation.json', import.meta.url), 'utf8'));
const page = app => readFileSync(new URL(`../../../../${app}/index.html`, import.meta.url), 'utf8');
function fnSource(src, name) {
  const i = src.indexOf(`function ${name}(`);
  assert.ok(i >= 0, `${name} not found`);
  let d = 0, j = src.indexOf('{', i);
  for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && --d === 0) break; }
  return src.slice(i, j + 1);
}
const TOL = 1e-12;

test('reference has 60 cases, 54 with a defined kappa', () => {
  assert.equal(REF.cases.length, 60);
  assert.equal(REF.cases.filter(c => c.kappa !== null).length, 54);
});

test('prisma-screen: kappa, n and agreements match irr::kappa2', () => {
  const ctx = vm.createContext({});
  vm.runInContext(fnSource(page('prisma-screen'), 'cohensKappa'), ctx);
  let max = 0;
  for (const c of REF.cases) {
    if (c.kappa === null) continue;
    const r = ctx.cohensKappa(c.r1.map((t, i) => ({ tag1: t, tag2: c.r2[i] })));
    assert.equal(r.n, c.n, c.name); assert.equal(r.agree, c.agree, c.name);
    max = Math.max(max, Math.abs(r.kappa - c.kappa));
    assert.ok(Math.abs(r.kappa - c.kappa) <= TOL, `${c.name}: ${r.kappa} vs irr ${c.kappa}`);
  }
  assert.ok(max <= TOL);
});

test('prisma-screen: records one reviewer left untagged are not counted', () => {
  const ctx = vm.createContext({});
  vm.runInContext(fnSource(page('prisma-screen'), 'cohensKappa'), ctx);
  const c = REF.cases.find(x => x.name === 'category-used-by-one-reviewer');
  const recs = c.r1.map((t, i) => ({ tag1: t, tag2: c.r2[i] })).concat([{ tag1: 'include', tag2: '' }, { tag1: '', tag2: 'exclude' }]);
  const r = ctx.cohensKappa(recs);
  assert.equal(r.n, c.n);
  assert.ok(Math.abs(r.kappa - c.kappa) <= TOL);
});

test('screen: kappa, n and agreements match irr::kappa2; one-category sets give no number', () => {
  const ctx = vm.createContext({ W: { stageData: r => r }, S: { stage: 'ta' } });
  vm.runInContext(fnSource(page('screen'), 'cohensKappa'), ctx);
  for (const c of REF.cases) {
    const r = ctx.cohensKappa(c.r1.map((t, i) => ({ r1: { d: t }, r2: { d: c.r2[i] } })));
    assert.equal(r.n, c.n, c.name); assert.equal(r.agree, c.agree, c.name);
    if (c.kappa === null) { assert.equal(r.kappa, null, c.name); assert.equal(r.degenerate, true, c.name); continue; }
    assert.ok(Math.abs(r.kappa - c.kappa) <= TOL, `${c.name}: ${r.kappa} vs irr ${c.kappa}`);
  }
});

test('screen: duplicates and records with one decision are left out', () => {
  const ctx = vm.createContext({ W: { stageData: r => r }, S: { stage: 'ta' } });
  vm.runInContext(fnSource(page('screen'), 'cohensKappa'), ctx);
  const c = REF.cases.find(x => x.name === 'rare-include');
  const recs = c.r1.map((t, i) => ({ r1: { d: t }, r2: { d: c.r2[i] } }))
    .concat([{ dup: true, r1: { d: 'include' }, r2: { d: 'exclude' } }, { r1: { d: 'include' }, r2: { d: '' } }]);
  const r = ctx.cohensKappa(recs);
  assert.equal(r.n, c.n);
  assert.ok(Math.abs(r.kappa - c.kappa) <= TOL);
});
