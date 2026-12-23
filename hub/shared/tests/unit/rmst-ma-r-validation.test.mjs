// rmst-ma: the page's pooled result against metafor (rmst-ma-r-validation.R -> .json), through the page itself
// (its own parser, model select and run()). node --test hub/shared/tests/unit/rmst-ma-r-validation.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.ALM_ROOT || path.resolve(here, '../../../..');
const PAGE = path.join(ROOT, 'rmst-ma', 'index.html');
const FIX = JSON.parse(readFileSync(process.env.FIX || path.join(here, 'rmst-ma-r-validation.json'), 'utf8'));

function loadPage() {
  const html = readFileSync(PAGE, 'utf8');
  const els = new Map();
  const el = (id) => ({ id, value: '', innerHTML: '', textContent: '', hidden: false, style: {}, dataset: {},
    classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {}, setAttribute() {}, removeAttribute() {}, getAttribute() { return null; },
    appendChild() {}, querySelector() { return null; }, querySelectorAll() { return []; } });
  const document = { readyState: 'loading', body: el('body'), addEventListener() {}, createElement: el,
    querySelector() { return null; }, querySelectorAll() { return []; },
    getElementById(id) { if (!els.has(id)) els.set(id, el(id)); return els.get(id); } };
  const sb = { document, console, setTimeout() { return 0; }, matchMedia() { return { matches: false }; }, navigator: {}, location: { search: '', hash: '' },
    localStorage: { getItem() { return null; }, setItem() {} } };
  sb.window = sb; sb.globalThis = sb;
  const ctx = vm.createContext(sb);
  const re = /<script([^>]*)>([\s\S]*?)<\/script>/gi; let m;
  while ((m = re.exec(html))) {
    const src = (m[1].match(/\bsrc\s*=\s*"([^"]+)"/i) || [])[1];
    if (src && (src.startsWith('../hub/') || /webr-runner|r-check|build-info/.test(src))) continue;   // UI-only helpers
    let code = src ? readFileSync(path.resolve(path.dirname(PAGE), src), 'utf8') : m[2];
    if (!src) code = code.replace(/\}\)\(\);\s*$/, 'window.__run = run; })();');   // expose the page's run()
    vm.runInContext(code, ctx);
  }
  assert.equal(typeof sb.__run, 'function', 'could not reach the page run()');
  return { sb, document };
}

const { sb, document } = loadPage();
const worst = {}; let nCompared = 0;
function close(got, want, what, tol) {
  assert.ok(Number.isFinite(got), `${what}: page gave ${got}, R ${want}`);
  const d = Math.abs(got - want) / Math.max(1e-300, Math.abs(want) > 0 ? Math.abs(want) : 1);
  return d;
}
const remlScore = (t2, y, v) => { const w = v.map(x => 1 / (x + t2)); const sw = w.reduce((a, b) => a + b, 0); const mu = w.reduce((a, x, i) => a + x * y[i], 0) / sw;
  const a = w.reduce((s, x, i) => s + x * x * (y[i] - mu) ** 2, 0), b = w.reduce((s, x) => s + x * x, 0);
  return (-0.5 * sw + 0.5 * b / sw + 0.5 * a) / (0.5 * a + 0.5 * sw); };
const genQ = (t2, y, v) => { const w = v.map(x => 1 / (x + t2)); const sw = w.reduce((a, b) => a + b, 0); const mu = w.reduce((a, x, i) => a + x * y[i], 0) / sw;
  return w.reduce((s, x, i) => s + x * (y[i] - mu) ** 2, 0); };
const rel = (a, b, scale) => Math.abs(a - b) / Math.max(Math.abs(b), scale);

for (const c of FIX.cases) {
  test(`rmst-ma page vs metafor: ${c.id}`, () => {
    const v = c.se.map(s => s * s), unit = Math.max(...c.se);
    for (const method of ['REML', 'PM', 'DL', 'FE']) {
      const R = c.fits[method];
      document.getElementById('f-data').value = c.y.map((y, i) => `Trial ${i + 1}, ${y}, ${c.se[i]}`).join('\n');
      document.getElementById('f-method').value = method;
      sb.__run();
      const p = sb._almLastRMST();
      assert.ok(p, `${method}: the page produced no result (${document.getElementById('headline').textContent})`);
      assert.equal(p.k, c.y.length); assert.equal(p.method, method);
      if (!R) continue;   // metafor did not converge: nothing to compare
      // tau2 first. Closed-form estimators must agree outright; for the iterative ones the estimating equation decides.
      const dT = Math.abs(p.tau2 - R.tau2) / Math.max(R.tau2, unit * unit * 1e-6);
      let tol = 1e-9;
      if ((method === 'REML' || method === 'PM') && dT > 1e-9) {
        const pageRes = method === 'REML' ? Math.abs(remlScore(p.tau2, c.y, v)) : Math.abs(genQ(p.tau2, c.y, v) - (c.y.length - 1)) / (c.y.length - 1);
        const rRes = method === 'REML' ? Math.abs(remlScore(R.tau2, c.y, v)) : Math.abs(genQ(R.tau2, c.y, v) - (c.y.length - 1)) / (c.y.length - 1);
        const bothZero = p.tau2 < unit * unit * 1e-6 && R.tau2 < unit * unit * 1e-6;
        assert.ok(bothZero || pageRes <= Math.max(rRes, 1e-10), `${method} tau2: page ${p.tau2} vs metafor ${R.tau2}; page is further from the root of the estimating equation (${pageRes} vs ${rRes})`);
        worst[method + '.tau2_page_closer'] = (worst[method + '.tau2_page_closer'] || 0) + 1;
        tol = Math.max(1e-9, 50 * dT);     // downstream quantities inherit metafor's stopping error
        assert.ok(dT < 1e-3, `${method} tau2: page ${p.tau2} vs metafor ${R.tau2}`);
      } else assert.ok(dT <= 1e-9, `${method} tau2: page ${p.tau2} vs metafor ${R.tau2}`);
      const st = sb.__almRmstRState();
      const pairs = [['mu', p.mu, R.mu], ['se', p.se, R.se], ['ciLo', p.ciLo, R.ciLo], ['ciHi', p.ciHi, R.ciHi], ['I2', p.I2, R.I2]];
      if (method !== 'FE') pairs.push(['piLo', p.piLo, R.piLo], ['piHi', p.piHi, R.piHi]);
      else assert.ok(p.piLo == null, 'no prediction interval for the fixed-effect model');
      st.page.weights.forEach((w, i) => pairs.push([`weight`, w, R.weights[i]]));
      for (const [nm, got, want] of pairs) {
        assert.ok(Number.isFinite(got), `${method} ${nm}: page gave ${got}`);
        const d = rel(got, want, nm === 'I2' || nm === 'weight' ? 1 : unit);
        const key = method + '.' + nm; if (tol === 1e-9) worst[key] = Math.max(worst[key] || 0, d);
        nCompared++;
        assert.ok(d <= tol, `${method} ${nm}: page ${got} vs metafor ${want} (rel ${d.toExponential(2)}, tol ${tol.toExponential(1)})`);
      }
      worst[method + '.tau2'] = Math.max(worst[method + '.tau2'] || 0, dT);
    }
  });
}
test('small units: the page agrees with metafor once metafor is given limits relative to the data, and the page R check asks for them', () => {
  const s = FIX.small_units;
  // metafor's default control depends on the unit of the data; the scaled control does not
  assert.ok(Math.abs(s.pm_tau2_default_control - s.pm_tau2_data_x1000_rescaled) / s.pm_tau2_data_x1000_rescaled > 0.5, 'fixture no longer shows the unit dependence');
  assert.ok(Math.abs(s.pm_tau2_scaled_control - s.pm_tau2_data_x1000_rescaled) / s.pm_tau2_data_x1000_rescaled < 1e-8);
  document.getElementById('f-data').value = s.y.map((y, i) => `T${i + 1}, ${y}, ${s.se[i]}`).join('\n');
  document.getElementById('f-method').value = 'PM';
  sb.__run();
  const p = sb._almLastRMST();
  assert.ok(Math.abs(p.tau2 - s.pm_tau2_scaled_control) / s.pm_tau2_scaled_control < 1e-8, `page tau2 ${p.tau2} vs R ${s.pm_tau2_scaled_control}`);
  assert.ok(Math.abs(p.mu - s.mu_scaled_control) / Math.abs(s.mu_scaled_control) < 1e-8);
  // the script behind "Download R script" / "Verify in R" must not use metafor's absolute default limits,
  // or it reports MISMATCH on this data set although the page is right
  const require = createRequire(import.meta.url);
  const script = require(path.join(ROOT, 'rmst-ma', 'r-check.js')).buildScript(sb.__almRmstRState());
  const fitLine = script.split('\n').find(l => /^fit <- rma\(/.test(l));
  assert.match(fitLine, /control\s*=/, 'the R check fits with metafor default control: ' + fitLine);
  assert.match(script, /threshold = 1e-10 \* min\(sei\)\^2/);
  assert.match(script, /tol = 1e-10 \* min\(sei\)\^2/);
});
test('summary', () => { console.log(`${nCompared} numbers compared with metafor; largest relative differences:`, JSON.stringify(worst)); });
