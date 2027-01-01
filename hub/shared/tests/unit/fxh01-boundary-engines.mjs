import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {loadPage} from './helpers/page-vm.mjs';
export const require = createRequire(import.meta.url);
export const read = path => readFileSync(new URL('../../../../' + path, import.meta.url), 'utf8');
export function loaded(page, path) {
  assert.ok(read(page + '/index.html').includes('src="' + path + '"'), `${page} loads ${path}`);
}
export function functions(page, start, end, names, modules = []) {
  const html = read(page + '/index.html');
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  const script = scripts.find(s => s.includes(start));
  assert.ok(script && script.indexOf(end, script.indexOf(start)) > script.indexOf(start), page + ' engine boundaries');
  const c = vm.createContext({document: {getElementById: () => ({})}}); c.window = c;
  if (page === 'forest-plot') vm.runInContext(html.match(/var Z975 = [^;]+;/)[0], c);
  for (const module of modules) {
    loaded(page, '../' + module);
    vm.runInContext(read(module), c, {filename: module});
  }
  vm.runInContext(script.slice(script.indexOf(start), script.indexOf(end, script.indexOf(start))) +
    '\nObject.assign(window, {' + names.join(',') + '});', c, {filename: page + '/index.html'});
  return c;
}
export const grade = () => functions('grade-sof', 'function normaliseRiskCommas(', '// GRADE 5-domain compute.',
  ['parseAssumedRisk', 'correspondingRiskDetail', 'absoluteEffect']);
export const forest = () => functions('forest-plot', 'function parseStudies(', 'function escapeXml(',
  ['parseStudies', 'poolFE', 'poolRE_PM'], ['shared/ma-core.js', 'shared/heterogeneity-ci.js']);
export const metareg = () => functions('meta-regression', 'function parseStudies(', '// --- chi-square CDF',
  ['parseStudies', 'fitPM', 'hksj']);
export const pubbias = () => functions('pubbias-tests', 'function pnorm(', '// ---- axis state ----',
  ['parseTESE', 'parseBinary', 'analysisSet', 'eggerGeneric', 'beggMazumdar', 'trimFill', 'petersTest', 'harbordTest', 'thompsonSharp'], ['shared/ma-core.js']);
export const median = () => loadPage('median-to-mean/index.html', {
  shared: ['median-to-mean/workflow.js'], pick: s => s.includes('function runCalcCore(')
});
