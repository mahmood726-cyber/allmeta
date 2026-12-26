// Location-scale meta-regression (shared/location-scale.js) against metafor on cases where a single-start fit
// stopped below another maximum, and cases where metafor's default fit stops below the page's maximum.
// Reference: location-scale-multistart-reference.{R,json} (metafor 4.8.0 default control; independent R likelihood).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const read = p => readFileSync(new URL(p, root), 'utf8');
const ctx = vm.createContext({}); ctx.window = ctx;
vm.runInContext(read('shared/location-scale.js'), ctx, { filename: 'shared/location-scale.js' });
const L = ctx.AlmLocationScale || ctx.module?.exports;
const ref = JSON.parse(read('hub/shared/tests/unit/location-scale-multistart-reference.json'));
const fit = c => { const X = c.x.map(v => [1, v]); return { X, f: L.fit(c.yi, c.vi, X, X) }; };

for (const c of ref.cases) {
  test(`${c.id} (${c.kind}): page log-likelihood is not below metafor's, and is the independent R likelihood at its own alpha`, () => {
    const { X, f } = fit(c);
    assert.ok(f.logLik >= c.metaforLL - 1e-6, `page ${f.logLik} below metafor ${c.metaforLL}`);
    // the page's reported log-likelihood is the likelihood of the alpha it reports (R evaluated independently)
    const own = L.logLikAt(c.yi, c.vi, X, X, f.alpha);
    assert.ok(Math.abs(own - f.logLik) < 1e-8 * Math.max(1, Math.abs(f.logLik)));
    if (c.kind === 'metafor-lower') assert.ok(f.logLik - c.metaforLL > 0.05, 'metafor expected to stop short here');
    // the stored page alpha has R's independent likelihood equal to the page's
    assert.ok(Math.abs(L.logLikAt(c.yi, c.vi, X, X, c.pageAlpha) - c.rLLatPageAlpha) < 1e-6);
  });
}
