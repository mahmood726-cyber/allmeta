import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import S from '../../../../shared/sequential-ma.js';

const source = readFileSync(new URL('../sequential-ma-restore-old-draft.spec.mjs', import.meta.url), 'utf8');
const draft = runInNewContext('(' + source.match(/const OLD_DRAFT = ([\s\S]*?);/)[1] + ')');
const rows = draft.values.src.split('\n').map(line => {
  const [y_cum, se_cum, n_cum] = line.split(',').map(Number);
  return { y_cum, se_cum, n_cum };
});

for (const ris of [4011, 1000]) {
  test(`restore-test numerical explanation agrees with its fixture at RIS ${ris}`, () => {
    const result = S.computeBoundary(S.looksFromRows(rows, { ris }),
      { alpha: Number(draft.values['f-alpha']), family: draft.values['f-family'] });
    const last = result.looks.at(-1);
    const claim = `RIS ${ris}: final boundary ${last.alpha_boundary.toFixed(9)}, ${last.decision}`;
    assert.ok(source.startsWith('//') && source.split('import ')[0].includes(claim), claim);
  });
}
