// Execute the actual panel script with a minimal DOM when browser spawning is unavailable.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const reference = JSON.parse(read('../validate/glmm-plsbc-reference.json'));
function panel() {
  const element = () => ({children:[], dataset:{}, textContent:'', listeners:{},
    append(child) { this.children.push(child); },
    replaceChildren(...children) { this.children = children; },
    addEventListener(name, fn) { this.listeners[name] = fn; }
  });
  const elements = new Map();
  const get = id => { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); };
  const context = vm.createContext({document:{getElementById:get, createElement:element},
    MutationObserver:class { observe() {} }});
  vm.runInContext('window = globalThis', context);
  // Load the same scripts and globals as the browser, with no CommonJS fallback.
  for (const file of ['../../shared/upper-tail.js','../glmm-browser.js','../glmm-plsbc.js','../glmm-browser-ui.js']) {
    vm.runInContext(read(file), context);
  }
  return {get, context, run:() => get('gb-run').listeners.click()};
}
const interval = (r, fields) => `${r[fields[0]].toFixed(4)} [${r[fields[1]].toFixed(4)}; ${r[fields[2]].toFixed(4)}]`;

test('page loads the local PLSBC module between the GLMM engine and UI', () => {
  const html = read('../index.html');
  assert.match(html, /src="glmm-browser.js"><\/script>\s*<script src="glmm-plsbc.js"><\/script>\s*<script src="glmm-browser-ui.js"/);
});

test('panel adds one R-checked row on both scales and preserves the Wald row and export fit', () => {
  for (const ref of reference.cases) {
    const p = panel();
    p.get('src').value = ref.rows.map(r => `${r.x}, ${r.n}`).join('\n\n');
    p.get('gb-nagq').value = String(ref.nAGQ);
    const expected = p.context.AlmPropGlmmBrowser.fit(ref.rows, {nAGQ:ref.nAGQ});
    p.run();
    const rows = p.get('gb-body').children;
    assert.equal(rows.length, 12);
    assert.equal(rows[1].dataset.key, 'random');
    assert.equal(rows[2].dataset.key, 'plsbc');
    assert.equal(rows[1].children[1].textContent, interval(expected, ['mu','ciLo','ciHi']));
    assert.equal(rows[1].children[2].textContent, interval(expected, ['estimate','estimateLo','estimateHi']));
    assert.equal(rows[2].children[0].textContent, 'Few-study 95% CI: profile likelihood + simplified Bartlett correction');
    assert.equal(rows[2].children[1].textContent, interval(ref, ['mu','ciLo','ciHi']));
    assert.equal(rows[2].children[2].textContent, interval(ref, ['estimate','estimateLo','estimateHi']));
    assert.equal(JSON.stringify(p.context.AlmPropGlmmBrowserUI.last()), JSON.stringify(expected));
    p.get('gb-nagq').listeners.change();
    assert.equal(p.get('gb-body').children.length, 0);
    assert.equal(p.get('gb-csv').disabled, true);
  }
});

test('unavailable profiles retain Wald results; changing input and refused fits clear the row', () => {
  const p = panel();
  p.get('src').value = '0,20\n3,40\n10,50\n25,60';
  p.get('gb-nagq').value = '7';
  p.context.AlmGlmmPlsbc.plsbc = () => ({status:'refused', message:'Profile could not be bounded.'});
  p.run();
  assert.equal(p.get('gb-body').children.length, 12);
  assert.match(p.get('gb-body').children[2].children[1].textContent, /not available: Profile/);
  assert.equal(p.get('gb-body').children[1].children[2].textContent, '0.1286 [0.0348; 0.3765]');
  p.get('src').value = '0,20\n0,40';
  p.get('src').listeners.input();
  assert.equal(p.get('gb-body').children.length, 0);
  p.run();
  assert.equal(p.get('gb-body').children.length, 1);
  assert.match(p.get('gb-status').textContent, /Not fitted/);
});
