// IPD-Meta-Pro, "Beyond R" buttons 31, 37 and 38. They reported fragility indices (numbers of changed patient events,
// citing Atal 2019, Xing 2020 and Khan 2020) but no event is changed in the code: 37 and 38 shift study estimates by 0.1,
// 31 shifted the network estimate by 0.02 or printed ceil(10 * (1.96 - |z|) * SE). R: fragility::frag.ma / frag.nma.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const html = readFileSync(new URL('../../../../IPD-Meta-Pro/ipd-meta-pro.html', import.meta.url), 'utf8');
const Core = require('../../../../shared/ma-core.js');

function cut(from, to) {
  const i = html.indexOf(from); assert.ok(i > 0, from);
  const j = html.indexOf(to, i); assert.ok(j > i, to);
  return html.slice(i, j);
}
const src = '({\n' + cut('    nmaFragilityIndex: function', '    // Feature 32:') + cut('    fragilityIndex: function', '    // Feature 39:') + '\n})';
const upper = z => (() => { // upper normal tail by continued fraction / series, enough for p-value thresholds
  if (z < 3) { let t = z, s = z; for (let n = 1; n < 200; n++) { t *= -z * z / (2 * n); s += t / (2 * n + 1); } return 0.5 - s / Math.sqrt(2 * Math.PI); }
  let f = 0; for (let n = 60; n > 0; n--) f = n / (z + f);
  return Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI) / (z + f);
})();
const B = vm.runInNewContext(src, { AlmTail: { pnormUpper: upper }, getConfZ: () => 1.959963984540054, Math, JSON });
B._runRE = studies => {
  const r = Core.pool(studies.map(s => s.yi), studies.map(s => s.vi), { method: 'REML' });
  return { estimate: r.mu, se: r.se, tau2: r.tau2 };
};
const S = (...y) => y.map(([yi, vi]) => ({ yi, vi }));

test('button 31: no event count is invented from an estimate and its standard error', () => {
  const net = { effects: { A_vs_B: { estimate: 0.1, se: 0.2 }, A_vs_C: { estimate: 0.5, se: 0.1 } } };
  for (const c of ['A_vs_B', 'A_vs_C']) {
    const r = B.nmaFragilityIndex(net, c);
    assert.match(r.error ?? '', /event counts of every arm/);
    assert.ok(!('fragilityIndex' in r) && !('reverseFragilityIndex' in r));
  }
  assert.match(html, /method === 'nmaFragilityIndex'\) \{\s*set\(method, false,/);
});

test('buttons 37 and 38: the count is labelled as shifts of estimates, with the step, not as a fragility index', () => {
  const sig = B.fragilityIndex(S([-0.6, 0.04], [-0.5, 0.05], [-0.7, 0.06]));
  const non = B._reverseFragilityIndex(S([-0.1, 0.04], [-0.2, 0.05], [0.05, 0.06]));
  for (const r of [sig, non]) {
    assert.ok(!('fragilityIndex' in r) && !('reverseFragilityIndex' in r) && !('reference' in r));
    assert.ok(Number.isInteger(r.effectShiftsToChangeVerdict) && r.effectShiftsToChangeVerdict > 0);
    assert.equal(r.stepSize, 0.1); assert.equal(r.verdictChanged, true);
    assert.match(r.note, /not a fragility index/);
  }
  assert.ok(sig.finalPValue >= 0.05 && non.finalPValue < 0.05);
  assert.doesNotMatch(html, />37\. Fragility Index<|>38\. Reverse Fragility</);
});

test('button 37: a search that ends without a change of verdict has no count (it was reported as the index)', () => {
  // estimates in small units: 100 shifts of 0.1 cannot bring an effect of 500 (SE about 5) to zero
  const r = B.fragilityIndex(S([500, 80], [510, 90], [495, 70]));
  assert.equal(r.verdictChanged, false);
  assert.equal(r.effectShiftsToChangeVerdict, null);
  assert.match(r.interpretation, /without making the pooled result non-significant/);
});

test('the three buttons do not carry the "Journal-backed" badge', () => {
  const block = cut("if (method === 'fragilityIndex' ||", "tier: 'journal-backed'");
  for (const m of ['fragilityIndex', 'reverseFragilityIndex', 'nmaFragilityIndex']) assert.ok(block.includes(`method === '${m}'`), m);
  assert.match(block, /label: 'Own heuristic'/);
});

// The build source (IPD-Meta-Pro/dev/modules) must not bring the old counts back. It still writes the normal tail as
// 1 - jStat.normal.cdf(), as the rest of that module does; apart from that its functions are the page's.
test('the build modules carry the same three functions, button labels and badge as the page', () => {
  const read = name => readFileSync(new URL('../../../../IPD-Meta-Pro/dev/modules/' + name, import.meta.url), 'utf8');
  const module = read('02_22_beyond-r40.js'), badge = read('02_22a_method-confidence-ui.js');
  const part = (text, from, to) => { const i = text.indexOf(from); assert.ok(i > 0, from); return text.slice(i, text.indexOf(to, i)); };
  const plain = text => text.replace(/\(1 - jStat\.normal\.cdf\((.*), 0, 1\)\)/g, 'AlmTail.pnormUpper($1)').replace(/\s+/g, ' ');
  for (const [from, to] of [['    nmaFragilityIndex: function', '    // Feature 32:'], ['    fragilityIndex: function', '    // Feature 39:'],
    ["        if (method === 'nmaFragilityIndex') {", "            return;"]]) assert.equal(plain(part(module, from, to)), plain(part(html, from, to)));
  assert.doesNotMatch(module, />31\. NMA Fragility Index<|>37\. Fragility Index<|>38\. Reverse Fragility</);
  const block = "if (method === 'fragilityIndex' ||", end = "tier: 'journal-backed'";
  assert.equal(part(badge, block, end), part(html, block, end));
});
