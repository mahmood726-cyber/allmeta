// node --test bayesian-mcmc/tests/labels.test.cjs
// [B6] Requirement (WCAG 2.5.3 "Label in Name", and KNOWN_BUGS_FOR_ALLMETA_LANE D9): each settings input of the
// bayesian-mcmc page has an accessible name equal to the visible label beside it, so a screen reader announces the
// field the user sees. Defect on main: Iterations was announced as "Burn-in", Burn-in as "Burn" and the tau prior
// scale as "Chains" (two fields announced as "Chains").
const { test } = require('node:test'), a = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const WANT = { iter: 'Iterations', burn: 'Burn-in', 'tau-prior': 'τ prior scale', chains: 'Chains' };
for (const [id, visible] of Object.entries(WANT)) {
  test(`#${id}: accessible name equals the visible label "${visible}"`, () => {
    const m = new RegExp('<label><span>([^<]*)</span><input id="' + id + '"([^>]*)>').exec(html);
    a.ok(m, `#${id} not found inside its <label>`);
    a.equal(m[1], visible, `visible label of #${id}`);
    const al = /aria-label="([^"]*)"/.exec(m[2]);
    // Either no aria-label (the wrapping <label> names the input) or one equal to the visible text.
    a.ok(!al || al[1] === visible, `#${id} is announced as "${al && al[1]}" but shows "${visible}"`);
  });
}
test('no two settings inputs share an accessible name', () => {
  const names = Object.keys(WANT).map(id => {
    const m = new RegExp('<input id="' + id + '"([^>]*)>').exec(html); const al = /aria-label="([^"]*)"/.exec(m[1]);
    return al ? al[1] : WANT[id];
  });
  a.equal(new Set(names).size, names.length, 'duplicate accessible names: ' + names.join(', '));
});
