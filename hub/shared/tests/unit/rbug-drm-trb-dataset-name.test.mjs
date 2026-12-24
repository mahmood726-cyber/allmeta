// dosresmeta fault register, lane l4 (documentation rows; same class as I280, a named data set that does not exist).
// truth-recovery-bench/dose_response named "dosresmeta::coffee_cohort" and "the Bonjour cohort coffee-CHD data
// shipped with dosresmeta" as the data set for a future R cross-check. dosresmeta 2.2.0 ships 21 data sets and
// neither name is among them (data(package = "dosresmeta"), R 4.5.1 in webR, 24 Dec 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../../../../truth-recovery-bench/dose_response/', import.meta.url);
const SHIPPED = ['alcohol_crc', 'alcohol_cvd', 'alcohol_esoph', 'alcohol_lc', 'ari', 'bmi_rc', 'cc_ex', 'ci_ex', 'coffee_cancer', 'coffee_cvd',
  'coffee_mort', 'coffee_mort_add', 'coffee_stroke', 'fish_ra', 'ir_ex', 'milk_mort', 'milk_ov', 'oc_breast', 'process_bc', 'red_bc', 'sim_os'];
const files = ['DATA_MANIFEST.md', 'READINESS.md', 'paper/manuscript.md'];

test('the dose-response bench names no dosresmeta data set that the package does not ship', () => {
  assert.equal(SHIPPED.length, 21);
  for (const f of files) {
    const text = readFileSync(new URL(f, root), 'utf8');
    assert.ok(!/coffee_cohort/i.test(text), f + ': names dosresmeta::coffee_cohort');
    assert.ok(!/Bonjour/i.test(text), f + ': names a Bonjour data set');
    for (const m of text.matchAll(/dosresmeta::([A-Za-z_][A-Za-z0-9_.]*)/g)) {
      if (m[1] === 'dosresmeta') continue; // the fitting function
      assert.ok(SHIPPED.includes(m[1]), `${f}: dosresmeta::${m[1]} is not shipped with dosresmeta 2.2.0`);
    }
  }
});

test('the cross-check is still described as not yet run', () => {
  assert.match(readFileSync(new URL('DATA_MANIFEST.md', root), 'utf8'), /not yet run here/);
  assert.match(readFileSync(new URL('READINESS.md', root), 'utf8'), /- \[ \] \*\*Live R cross-check against `dosresmeta`\.\*\*/);
});
