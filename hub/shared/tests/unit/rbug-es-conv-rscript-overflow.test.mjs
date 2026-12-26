// effect-size-converter "Check these numbers in R": when a converted value overflows (SMD 1,000,000 -> OR =
// exp(1.8e6) = Inf) the page shows a dash, says the value is outside floating-point range and records NA in the
// script, but R computed Inf and the script ended "MISMATCH (11 of 14 quantities agree)" although nothing disagreed.
// The comparison helper now reads a non-finite R value as NA, so both sides say "no value". A finite page value
// against a non-finite R value still DIFFERS. (Found while checking the page at extreme inputs against a register
// of faults reported in the R package effectsize, row C058. Run in webR, R 4.5.1: MATCH 14/14 after the change.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { page } from './_rbug-es-conv-page.mjs';

function scriptFor(values, derive) {
  const p = page();
  const win = p.window;
  if (derive) p.derive(values); else p.convert(values);
  const ctx = vm.createContext({ window: win, console, setTimeout,
    document: { getElementById: p.el, addEventListener() {}, readyState: 'loading', body: {} } });
  vm.runInContext(readFileSync(new URL('../../../../effect-size-converter/r-check.js', import.meta.url), 'utf8'), ctx);
  return { script: win.__escRScript(), rows: win.__almResultRows, warn: p.warn() };
}

test('an overflowing conversion is recorded as NA on the page side and the page says it is out of range', () => {
  const { script, rows, warn } = scriptFor({ 'in-type': 'SMD', 'in-smd-kind': 'd', 'in-est': 1e6, 'in-se': 0.2 });
  const or = rows.find(r => r.scale === 'OR (logit approximation)');
  assert.equal(or.point, Infinity);
  assert.match(warn, /outside floating-point range/);
  assert.match(script, /point = c\(1000000, NA\)/);
});

test('the R comparison reads a non-finite R value as NA, so page NA against R Inf is agreement', () => {
  const { script } = scriptFor({ 'in-type': 'SMD', 'in-smd-kind': 'd', 'in-est': 1e6, 'in-se': 0.2 });
  assert.match(script, /if \(length\(r\) != 1 \|\| !is\.finite\(r\)\) r <- NA_real_/);
  // the rest of the helper is unchanged: both NA is ok, one NA is not
  assert.match(script, /both_na <- is\.na\(r\) && is\.na\(page\)/);
  assert.match(script, /ok <- both_na \|\| \(!is\.na\(d\) &&/);
});

test('same for a t-statistic of 1,000,000 derived on the page', () => {
  const { script, rows } = scriptFor({ 'in-type': 'SMD', 'der-t': 1e6, 'der-n1': 2, 'der-n2': 2 }, true);
  assert.equal(rows.find(r => r.scale === 'OR (logit approximation)').point, Infinity);
  assert.match(script, /!is\.finite\(r\)/);
});
