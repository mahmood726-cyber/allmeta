// With "S = U" the bias-set panel printed RRSUsA0 / RRSUsA1 with nothing else, while the selection panel on the same
// page, EValue's svalues.RR() message and Smith & VanderWeele (2019) all say the numbers are RR_UY|A=0 and RR_UY|A=1.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { describe: bias } = require('../../../../evalue/parity-b4.js');
const selection = require('../../../../evalue/parity-b2.js');

const CASES = [[['general', 'S = U'], {}], [['general', 'S = U', 'increased risk'], { risk_inc: true }], [['general', 'S = U', 'decreased risk'], { risk_dec: true }]];

test('S = U: the note names the same associations as the selection panel, and EValue argument names stay', () => {
  for (const [options, risk] of CASES) {
    const got = bias({ kind: 'selection', options });
    const panel = selection.bundle('RR', { est: 2, S_eq_U: true, ...risk }).parameters;
    for (const name of panel) assert.ok(got.note.includes(name), `${options}: "${got.note}" lacks ${name}`);
    for (const g of [0, 1]) assert.equal(got.note.includes(`RR_UY|A=${g}`), panel.includes(`RR_UY|A=${g}`));
    assert.ok(got.parameters.every((p) => /^RRSUsA[01]$/.test(p)));
  }
});

test('without S = U nothing is added', () => {
  assert.equal(bias({ kind: 'selection', options: ['general'] }).note, '');
  assert.equal(bias({ kind: 'selection', options: ['general', 'increased risk'] }).note, '');
});
