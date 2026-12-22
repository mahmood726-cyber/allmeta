// surrogate-validation, Daniels-Hughes panel: how the two prior fields are read.
// Found by driving the page in Chromium while checking PR #1065. The fields were <input type="number">:
//  * typing "0,5" (a decimal comma) left "05" in the field, because the browser drops the comma before the page
//    sees it: the prior SD became 5 instead of 0.5, and the limit of tau 5 instead of 0.5;
//  * text the browser cannot read as a number ("1e") reached the page as an empty value, which the page took as
//    "use the default" (31.62 or 2) while the field still showed what was typed.
// The fields are now plain text fields read by the page itself: a whole-field number or nothing. Anything else is
// refused in words, naming what was typed, and no result is left behind. An empty field still means the default,
// which the panel states.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const read = (f) => readFileSync(new URL('../../../../' + f, import.meta.url), 'utf8');

function page() {
  const ctx = {}; vm.createContext(ctx);
  for (const f of ['shared/surrogate-v1.js', 'shared/surrogate-bivariate.js', 'shared/surrogate-daniels-hughes.js', 'surrogate-validation/view.js']) vm.runInContext(read(f), ctx);
  const nodes = {};
  const node = (id) => (nodes[id] ||= { value: '', innerHTML: '', textContent: '', hidden: false, handlers: {}, addEventListener(e, fn) { this.handlers[e] = fn; } });
  const c = { document: { getElementById: node }, AlmSurrogate: ctx.AlmSurrogate, AlmSurrogateBivariate: ctx.AlmSurrogateBivariate, AlmSurrogateDH: ctx.AlmSurrogateDH, AlmSurrogateView: ctx.AlmSurrogateView };
  c.window = c; vm.createContext(c);
  for (const m of read('surrogate-validation/index.html').matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(m[1], c);
  return { c, node };
}

test('the prior fields are text fields the page reads itself (a number field drops a decimal comma before the page sees it)', () => {
  const h = read('surrogate-validation/index.html');
  for (const id of ['dh-prior-sd', 'dh-tau-max']) {
    const tag = h.match(new RegExp('<input id="' + id + '"[^>]*>'))[0];
    assert.match(tag, /type="text"/, id); assert.match(tag, /inputmode="decimal"/, id);
  }
});

test('a prior that is not a whole-field number is refused, naming what was typed; nothing stale is left', () => {
  for (const [id, label] of [['dh-prior-sd', /prior SD/], ['dh-tau-max', /upper limit/]]) {
    for (const bad of ['0,5', '1e', '2 units', '1.2.3', '0x10', 'Infinity']) {
      const p = page(); p.node('btn-example-biv').handlers.click();
      assert.ok(p.c.__lastSurrogateDH, 'fitted with the defaults first');
      p.node(id).value = bad; p.node(id).handlers.change();
      assert.equal(p.c.__lastSurrogateDH, null, `${id} = "${bad}"`);
      const out = p.node('dh-result').innerHTML;
      assert.match(out, /Not fitted/); assert.match(out, label); assert.ok(out.includes('“' + bad + '”'), out);
      assert.match(out, /decimal point/);
    }
  }
});

test('numbers are read as typed (0.5, .5, 5e-1, with spaces); an empty field means the default, which the panel states', () => {
  for (const ok of ['0.5', '.5', '5e-1', ' 0.5 ']) {
    const p = page(); p.node('btn-example-biv').handlers.click();
    p.node('dh-prior-sd').value = ok; p.node('dh-prior-sd').handlers.change();
    assert.equal(p.c.__lastSurrogateDH.priors.alphaSD, 0.5, ok); assert.equal(p.c.__lastSurrogateDH.priors.betaSD, 0.5, ok);
    p.node('dh-tau-max').value = ok; p.node('dh-tau-max').handlers.change();
    assert.equal(p.c.__lastSurrogateDH.priors.tau.max, 0.5, ok);
  }
  const p = page(); p.node('btn-example-biv').handlers.click();
  p.node('dh-prior-sd').value = ''; p.node('dh-tau-max').value = ''; p.node('dh-tau-max').handlers.change();
  assert.equal(p.c.__lastSurrogateDH.priors.alphaSD, 31.62); assert.equal(p.c.__lastSurrogateDH.priors.tau.max, 2);
  assert.match(p.node('dh-result').innerHTML, /Normal\(0, SD 31\.6\)/); assert.match(p.node('dh-result').innerHTML, /Uniform\(0, 2\)/);
});
