'use strict';
// node --test km-reconstructor/tests/b5_colon_fuzz.test.cjs
// B5 / KNOWN_BUGS A3, independent Codex review (round 2) of allmeta#762.
// IPDfromKM's getIPD places censorings at 1:ncen. R's colon operator takes its length as
// floor(|to - from| + 1 + FLT_EPSILON), so 1:5.999999999999999 has 6 elements (and 1:1e-9 is c(1, 0)); the port
// used Math.floor(ncen), giving 5, and the 6th subject moved from 0.275 to the end of follow-up (0.3).
// R reference (R 4.6.0, IPDfromKM 0.1.10, attached): preprocess(data.frame(t=c(0,.025,.05,.075,.1,.15,.2,.25,.3),
// s=rep(1,9)), trisk=c(0,.1), nrisk=c(100,97), maxy=1); getIPD(prep, armID=1): 100 subjects, 0 events, sorted times
// 0.0125 0.0375 0.0625 0.125 0.175 0.175 0.225 0.225 0.275 and 91 x 0.3. Also: length(1:5.9999999) = 6,
// length(1:5.9999998) = 5, length(1:0.5) = 1.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ctx = vm.createContext({ Math, Number, Array, Object, Map, Set, JSON, Error, isFinite });
ctx.globalThis = ctx;
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'shared', 'km-guyot-v1.js'), 'utf8'), ctx);

test('censoring count follows R 1:ncen (FLT_EPSILON fuzz): 0.275 kept, as IPDfromKM', () => {
  ctx.__pts = [0, 0.025, 0.05, 0.075, 0.1, 0.15, 0.2, 0.25, 0.3].map(t => ({ t, s: 1 }));
  const r = vm.runInContext('AlmKmGuyot.reconstruct(__pts, [{ t: 0, n: 100 }, { t: 0.1, n: 97 }], NaN, 1)', ctx);
  const times = r.ipd.map(x => x.time).sort((a, b) => a - b);
  const want = [0.0125, 0.0375, 0.0625, 0.125, 0.175, 0.175, 0.225, 0.225, 0.275, ...Array(91).fill(0.3)];
  assert.strictEqual(times.length, 100);
  assert.strictEqual(r.ipd.filter(x => x.event === 1).length, 0);
  times.forEach((t, i) => assert.ok(Math.abs(t - want[i]) <= 1e-12, `time ${i}: ${t} vs R ${want[i]}`));
});

// Codex review round 3: when 0 < ncen < 1, R's 1:ncen is c(1, 0) and IPDfromKM assigns cen.t[0], which in R does
// nothing; the port must not add a censoring for j = 0. R 4.6.0 / IPDfromKM 0.1.10: times 0, .2, .4, .6, .8, 1,
// 1.00000001, survival 1, risk 100 at 0 and 99 at 1 -> 100 subjects, 0 events, 1 at 0.5 and 99 at 1.00000001.
test('censoring count for 0 < ncen < 1 follows R: index 0 assigns nothing (as IPDfromKM)', () => {
  ctx.__pts = [0, 0.2, 0.4, 0.6, 0.8, 1, 1.00000001].map(t => ({ t, s: 1 }));
  const r = vm.runInContext('AlmKmGuyot.reconstruct(__pts, [{ t: 0, n: 100 }, { t: 1, n: 99 }], NaN, 1)', ctx);
  const times = r.ipd.map(x => x.time).sort((a, b) => a - b);
  assert.strictEqual(times.length, 100);
  assert.strictEqual(r.ipd.filter(x => x.event === 1).length, 0);
  const want = [0.5, ...Array(99).fill(1.00000001)];
  times.forEach((t, i) => assert.ok(Math.abs(t - want[i]) <= 1e-12, `time ${i}: ${t} vs R ${want[i]}`));
});
