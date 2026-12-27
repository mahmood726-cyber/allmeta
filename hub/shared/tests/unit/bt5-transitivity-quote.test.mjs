// transitivity: a judgement reason or modifier name with a double quote closed the value="..." / aria-label="..."
// attribute when the table was drawn again: the rest of the reason vanished from the box (and was lost on the next
// keystroke), and text after the quote became attributes of the field.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage } from './helpers/page-vm.mjs';

const page = () => loadPage('transitivity/index.html', { shared: ['shared/transitivity-v1.js'], pick: s => /assessTransitivity/.test(s) });
const decode = s => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
// attributes of a tag as an HTML parser reads them
const attrs = tag => Object.fromEntries([...tag.matchAll(/([^\s"=<>]+)="([^"]*)"/g)].map(m => [m[1], decode(m[2])]));
const field = (p, i) => attrs(p.el('judge-out').innerHTML.match(new RegExp(`<input[^>]*data-r="${i}".*?style="width:100%">`))[0]);

test('a reason with quotes is shown whole after the table is drawn again', () => {
  const p = page(); p.fire('btn-example');
  const why = `Authors call it "mild" only; it's <5% & stable`;
  p.ctx.__almTransitivity.judge('transitivity', 'HbA1c (%)', 'concern', why);
  assert.equal(field(p, 1).value, why);
  assert.equal(p.ctx.__almTransitivity.judgements().modifiers[1].reason, why);
});

test('a modifier name cannot add attributes to the field', () => {
  const p = page();
  p.el('f-transit').value = 'trial, node, age" onfocus="alert(1)" x="\nA, P, 50\nB, Q, 51';
  p.fire('btn-run');
  const f = field(p, 0);
  assert.equal(f.onfocus, undefined);
  assert.equal(f['aria-label'], 'Reason for age" onfocus="alert(1)" x=" (transitivity)');
});
