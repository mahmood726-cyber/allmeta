import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from './helpers/page-vm.mjs';

const shared = ['shared/ma-core.js', 'shared/quantile-ma-v1.js'];
const data = 'B,10,1,2,1\nC,10,1,2,1';

for (const prefix of ['', '# QTE input\n\n']) {
  test(`quantile-ma: unreadable first study is refused after ${JSON.stringify(prefix)}`, () => {
    const p = loadPage('quantile-ma/index.html', { shared });
    p.fire('btn-example');
    assert.ok(p.ctx.__lastQMA);
    assert.match(p.el('plot').innerHTML, /<svg/);
    p.el('f-quantiles').value = '0.25,0.75';
    p.el('f-data').value = prefix + 'Trial A,unavailable,unavailable,unavailable,unavailable\n' + data;
    p.fire('btn-run');
    assert.equal(p.ctx.__lastQMA, null, 'unreadable data must prevent pooling');
    const out = text(p.el('result').innerHTML);
    assert.ok(out.includes(`Line ${prefix ? 3 : 1} ("Trial A"), quantile 1`), out);
    assert.match(out, /"unavailable" is not a finite estimate/);
    assert.doesNotMatch(out, /column header|Pooled QTE/);
    assert.equal(p.el('plot').innerHTML, '');
  });
}

for (const header of ['label, est, SE, est, SE', 'study, QTE_25, SE_25, QTE_75, SE_75']) {
  test(`quantile-ma: recognized header still pools all studies: ${header}`, () => {
    const p = loadPage('quantile-ma/index.html', { shared });
    p.el('f-quantiles').value = '0.25,0.75';
    p.el('f-data').value = '# QTE input\n\n' + header + '\n' + data;
    p.fire('btn-run');
    const r = p.ctx.__lastQMA;
    assert.ok(r);
    assert.equal(r.profile[0].est, 10);
    assert.equal(r.profile[1].est, 2);
    assert.ok(r.profile.every(q => q.k === 2));
    assert.match(p.el('plot').innerHTML, /<svg/);
  });
}
