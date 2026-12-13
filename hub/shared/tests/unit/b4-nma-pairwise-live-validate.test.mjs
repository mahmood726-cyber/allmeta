// [B4] nma, Codex/agy review of #758: live R validation (nma/validate/adapter.js) must analyse in R the same contrasts
// the page analysed. The adapter re-parsed the pasted text on its own, so for netmeta pairwise() input (whose TE the
// page reverses) it sent every estimate with the wrong sign and reported false discrepancies.
// Runs the page's parser and engine, the real adapter's currentState() and buildScript(), and (when Rscript with
// netmeta is available) the generated script, comparing every quantity with the page's value.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createContext, runInContext } from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const html = read('nma/index.html');
function lift(name) {
  const start = html.indexOf('function ' + name + '(');
  assert.ok(start >= 0, 'page defines ' + name);
  let depth = 0, i = html.indexOf('{', start);
  for (; i < html.length; i++) { if (html[i] === '{') depth++; else if (html[i] === '}' && --depth === 0) break; }
  return html.slice(start, i + 1);
}
function hook() {
  const s = html.indexOf('window.__almNmaCompute = function');
  const e = html.indexOf('\n    };', s);
  return html.slice(s, e + 7);
}
function load(text) {
  const fields = { 'f-data': text, 'f-ref': 'A', 'f-model': 're', 'f-ci': 'classic', 'f-dir': 'desirable', 'f-scale': 'identity' };
  const doc = { getElementById: (id) => (id in fields ? { value: fields[id] } : { textContent: '', append() {} }), createElement: () => ({}) };
  const ctx = createContext({ document: doc, console });
  ctx.window = ctx;
  runInContext(read('shared/nma-multiarm-v1.js'), ctx);
  runInContext(lift('contrastCells') + '\n' + lift('parseContrasts') + '\n' + lift('tauOptions') + '\n' + hook(), ctx);
  runInContext(read('nma/validate/adapter.js'), ctx);
  return ctx;
}
const CASES = {
  netmeta: 'studlab,treat1,treat2,TE,seTE\ns1,A,B,0.5,0.1\ns2,A,B,0.5,0.1\ns3,A,C,0.2,0.2\ns4,B,C,-0.1,0.15',
  page: 'study,treatment1,treatment2,estimate,SE\ns1,A,B,-0.5,0.1\ns2,A,B,-0.5,0.1\ns3,A,C,-0.2,0.2\ns4,B,C,0.1,0.15',
  quoted: 'study,treatment1,treatment2,estimate,SE\n"Smith, 2001",A,B,-0.5,0.1\ns2,A,B,-0.4,0.1\ns3,A,C,-0.2,0.2\ns4,B,C,0.1,0.15',
};

test('the adapter sends R the contrasts the page analysed (netmeta pairwise() input included)', () => {
  for (const [name, text] of Object.entries(CASES)) {
    const ctx = load(text);
    const st = ctx.AlmNmaValidateAdapter.live.currentState();
    const page = ctx.__almNmaCompute(text, 'A', { randomCi: 'classic' });
    assert.equal(st.rows.length, page.rows.length, name);
    st.rows.forEach((r, i) => assert.deepEqual([r.study, r.t1, r.t2, r.est, r.se],
      [page.rows[i].study, page.rows[i].t1, page.rows[i].t2, page.rows[i].est, page.rows[i].se], name + ' row ' + i));
  }
  // Codex's case: B versus A is -0.5 on the page for netmeta input with TE = treat1 - treat2 = A - B = 0.5.
  const ctx = load('studlab,treat1,treat2,TE,seTE\ns1,A,B,0.5,0.1\ns2,A,B,0.5,0.1'), st = ctx.AlmNmaValidateAdapter.live.currentState();
  assert.ok(Math.abs(st.result.fe.est.B.d - (-0.5)) < 1e-12, 'page B vs A ' + st.result.fe.est.B.d);
  assert.match(ctx.AlmNmaValidateAdapter.live.buildScript(st), /TE=c\(-0\.5/);
});

const RSCRIPT = process.env.RSCRIPT || 'Rscript';
const probe = spawnSync(RSCRIPT, ['-e', 'cat(requireNamespace("netmeta", quietly=TRUE))'], { encoding: 'utf8' });
test('R netmeta on the generated script reproduces every page quantity (netmeta pairwise() input)',
  { skip: !(probe.status === 0 && /TRUE/.test(probe.stdout)) && 'Rscript with netmeta not available' }, () => {
  for (const name of ['netmeta', 'quoted']) {
    const ctx = load(CASES[name]);
    const live = ctx.AlmNmaValidateAdapter.live, st = live.currentState();
    const f = join(tmpdir(), `b4-nma-live-${process.pid}-${name}.R`);
    writeFileSync(f, live.buildScript(st));
    const r = spawnSync(RSCRIPT, ['--vanilla', f], { encoding: 'utf8', timeout: 600000 }); unlinkSync(f);
    const m = /ALMJSON:(\{.*\})/.exec(r.stdout);
    assert.ok(m, name + ': ' + r.stdout + r.stderr);
    const R = JSON.parse(m[1]);
    for (const q of live.appValues(st)) {
      const rv = Number(R[q.key]);
      assert.ok(Math.abs(rv - q.value) <= 1e-6 * Math.max(1, Math.abs(rv)), `${name} ${q.label}: page ${q.value}, R ${rv}`);
    }
  }
});
