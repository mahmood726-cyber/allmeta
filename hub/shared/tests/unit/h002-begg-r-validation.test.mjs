import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const root = new URL('../../../../', import.meta.url);
const html = fs.readFileSync(new URL('pubbias-tests/index.html', root), 'utf8');
const engine = vm.createContext({});
vm.runInContext(html.slice(html.indexOf('    function pnorm('), html.indexOf('    // REML slope sign')), engine);
const reference = JSON.parse(fs.readFileSync(new URL('h002-begg-r-validation.json', import.meta.url), 'utf8'));
assert.equal(reference.provenance.R, '4.6.0');
for (const [id, d] of Object.entries(reference.cases)) {
  test(`H002 Begg: ${id} agrees with independent R (original/reversed order and rescaled units)`, () => {
    for (const scale of [1, 1e-4, 1e4]) {
      const rows = d.yi.map((te, i) => ({te:te*scale, se:d.se[i]*scale}));
      for (const ordered of [rows, rows.slice().reverse()]) {
        const r = engine.beggMazumdar(ordered);
        for (const field of ['tau','p']) {
          if (d[field] === null) assert.ok(Number.isNaN(r[field]), `${id} ${field} must be undefined`);
          else assert.ok(Math.abs(r[field]-d[field]) <= 1e-6, `${id} ${field}: ${r[field]} vs R ${d[field]} (scale ${scale})`);
        }
      }
    }
  });
}
