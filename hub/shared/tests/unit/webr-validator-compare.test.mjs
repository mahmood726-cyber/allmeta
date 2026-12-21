// Codex second opinion on #852 @c241c54c: the validator's comparison skipped R values that were missing and treated a
// page value of null (a PI the page does not compute, e.g. FE) as 0, because isFinite(null) is true and null - x is -x.
// So R output with pi.lb = NA certified a "Match" next to a finite page PI, and an FE page with no PI "matched" an R
// PI of 0. Requirement: a quantity the page computes but R does not report is a missing comparison (no overall
// match); a quantity the page does not compute is "not compared", never a tick.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// A CRLF checkout (Windows) has no '\n    }\n': normalise before extracting (round 2).
const html = readFileSync(new URL('../../../../webr-validator/index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const pick = name => { const i = html.indexOf('function ' + name + '('); const j = html.indexOf('\n    }\n', i); assert.ok(i > 0 && j > i, name); return html.slice(i, j + 6); };
const ctx = vm.createContext({});
vm.runInContext(pick('parseROutput') + '\n' + pick('compare') + '\nthis.parseROutput = parseROutput; this.compare = compare;', ctx);
const R = text => ctx.parseROutput(text);
const base = { estimate: 0, se: 0.7071067811865476, ci_lb: -1.385903, ci_ub: 1.385903, tau2: 0, I2: 0, QE: 0 };
const rText = 'estimate = 0\nse = 0.7071067811865476\nci.lb = -1.385903\nci.ub = 1.385903\ntau2 = 0\nI2 = 0\nQE = 0\n';

test('Codex #852: R pi.lb/pi.ub = NA next to a finite page PI is not a match', () => {
  const browser = { ...base, pi_lb: -8.984643532094, pi_ub: 8.984643532094 };
  const c = ctx.compare(browser, R(rText + 'pi.lb = NA\npi.ub = NA\n'));
  assert.equal(c.allMatch, false);
  for (const k of ['pi_lb', 'pi_ub']) {
    const row = c.rows.find(r => r.k === k);
    assert.ok(['missing in R output', 'n/a'].includes(row.status)); assert.notEqual(row.cls, 'match');
  }
  // control: matching PIs give a match
  const ok = ctx.compare(browser, R(rText + 'pi.lb = -8.984643532094\npi.ub = 8.984643532094\n'));
  assert.equal(ok.allMatch, true);
});
test('Codex #852: a PI the page does not compute (null) is "not compared", never a tick, whatever R reports', () => {
  const browser = { ...base, pi_lb: null, pi_ub: null };
  for (const tail of ['pi.lb = 0\npi.ub = 0\n', 'pi.lb = -1.385903\npi.ub = 1.385903\n']) {
    const c = ctx.compare(browser, R(rText + tail));
    for (const k of ['pi_lb', 'pi_ub']) {
      const row = c.rows.find(r => r.k === k);
      assert.match(row.status, /^not compared/); assert.notEqual(row.cls, 'match');
    }
  }
  // both absent: nothing to compare, the other quantities decide
  assert.equal(ctx.compare(browser, R(rText)).allMatch, true);
});
