'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const modulePath = path.join(__dirname, '../parity-b2.js');
const api = () => require(modulePath);

test('default advanced settings leave existing engine arguments unchanged', () => {
  assert.deepEqual(api().parseSettings({}), {});
});
test('row 28: nlevels is a positive integer, not a truncated token', () => {
  assert.deepEqual(api().parseSettings({nlevels: '5'}), {nlevels: 5});
  for (const v of ['0', '-1', '2.5', '5oops', 'Infinity'])
    assert.throws(() => api().parseSettings({nlevels: v}), /nlevels/);
});
test('row 29: explicit finite contour levels take precedence; no empty tokens', () => {
  assert.deepEqual(api().parseSettings({levels: '-0.2, 0, 0.3', nlevels:'5'}),
    {nlevels:5, levels:[-0.2,0,0.3]});
  for (const v of ['0.1,,0.2', '0.1,', 'NaN', '0.1 garbage'])
    assert.throws(() => api().parseSettings({levels:v}), /levels/);
});
test('row 30: slope accepts a finite signed value without rounding', () => {
  assert.equal(api().parseSettings({slope:'-2.125'}).slope, -2.125);
  assert.throws(() => api().parseSettings({slope:'-2x'}), /slope/);
});
test('row 31: automatic, left and right are distinct (false is preserved)', () => {
  assert.deepEqual(api().parseSettings({left:'auto'}), {});
  assert.equal(api().parseSettings({left:'true'}).left, true);
  assert.equal(api().parseSettings({left:'false'}).left, false);
  assert.throws(() => api().parseSettings({left:'anything'}), /left/);
});
test('row 32: correlation bound excludes singular and impossible correlations', () => {
  assert.equal(api().parseSettings({rho_bound:'0.95'}).rho_bound, 0.95);
  for (const v of ['0','1','-1','1.1','Infinity','0.99junk'])
    assert.throws(() => api().parseSettings({rho_bound:v}), /rho.bound/);
});
test('advantage: work estimate and explicit-level precedence are explained before fitting', () => {
  const note = api().describe({nlevels:5, levels:[0,0.1]}, 20);
  assert.match(note, /400/);
  assert.match(note, /levels.*nlevels/i);
});
test('reproducible R export includes all five arguments and escapes user labels', () => {
  const script = api().rScript({TE:[0.2,0.3,0.4],seTE:[0.1,0.2,0.3],ngrid:20,
    level_ma:0.95,sign_rsb:0.1,nlevels:5,levels:[0,0.1],slope:-2,left:false,rho_bound:0.95},
    {method_tau:'DL',labels:['a"; stop("bad") #','b','c']});
  for (const term of ['nlevels = 5','levels = c(0, 0.1)','slope = -2','left = FALSE',
    'rho.bound = 0.95','method.tau = "DL"','1.5-3','summary(fit)']) assert.ok(script.includes(term), term);
  assert.ok(script.includes('a\\"; stop(\\"bad\\") #'));
});
test('page mounts module before its initial fit without changing the shared engine', () => {
  const html = fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
  assert.match(html, /id="copas-b2"/);
  assert.ok(html.indexOf('src="parity-b2.js"') < html.indexOf('function fitCopas'));
});
test('TODO_R: custom nlevels/levels/slope/left/rho.bound fitted estimates', {todo:'Reviewer: generate metasens 1.5-3 outputs; no invented expected estimates'}, () => {});
