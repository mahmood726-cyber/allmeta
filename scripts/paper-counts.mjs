#!/usr/bin/env node
/* Derive every number the flagship paper (F) quotes about the repository, from repo files only.
 * Usage: node scripts/paper-counts.mjs [--json]      Definitions: docs/PAPER_COUNTS.md
 * Exported computeCounts(root) is used by hub/shared/tests/unit/paper-counts.test.mjs. */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO = path.resolve(HERE, '..');

function loadWindow(root, files) {
  const sandbox = { window: {} };
  sandbox.window.window = sandbox.window;
  vm.createContext(sandbox);
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), sandbox, { filename: f });
  return sandbox.window;
}
const strip = (folder) => folder.replace(/^allmeta\//, '');
const hasIndex = (root, rel) => fs.existsSync(path.join(root, rel, 'index.html'));
const read = (root, rel) => fs.readFileSync(path.join(root, rel, 'index.html'), 'utf8');

export function computeCounts(root = REPO) {
  const W = loadWindow(root, ['hub/projects.js', 'hub/groups.js', 'parity/parity-ledger.js']);
  const P = W.HTML_APPS_PROJECTS, L = W.ALM_PARITY_LEDGER;
  const folders = P.map((p) => strip(p.folder));
  const inCat = new Set(folders);
  const retired = W.HUB_RETIRED || [], unlisted = W.HUB_UNLISTED || [];
  const groupOf = W.HUB_GROUP_OF, groups = W.HUB_GROUPS;
  const members = Object.fromEntries(groups.map((g) => [g.id, Object.keys(groupOf).filter((k) => groupOf[k] === g.id)]));
  const byMode = (m) => P.filter((p) => p.mode === m);

  // folders with an index.html at the repository root but no catalogue entry
  const rootPages = fs.readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('.') && d.name !== 'node_modules' && hasIndex(root, d.name))
    .map((d) => d.name);
  const noEntry = rootPages.filter((d) => !inCat.has(d) && d !== 'hub').sort();

  // pages carrying a "Verify in R" control (id btn-verify-in-r in the page's index.html)
  // (a) strict: the standard injected button (id btn-verify-in-r); (b) any <button> whose label starts "Verify in R"
  const verifyInRStd = folders.filter((f) => hasIndex(root, f) && read(root, f).includes('btn-verify-in-r')).sort();
  const labelRe = /<button[^>]*>(?:\s*<[^>]+>)*\s*Verify in R/;
  const verifyInR = folders.filter((f) => hasIndex(root, f) && (read(root, f).includes('btn-verify-in-r') || labelRe.test(read(root, f)))).sort();

  // R layer: catalogue category "R / WASM" + webr-validator + parity ledger + the uncatalogued webr-pilot
  const rWasm = P.filter((p) => p.category === 'R / WASM').map((p) => strip(p.folder));
  const rLayer = [...new Set([...rWasm, 'webr-validator', 'parity', 'webr-pilot'])].sort();
  const rLayerStrict = ['webr-pilot', 'webr-studio', 'webr-validator', 'parity', ...folders.filter((f) => f.startsWith('r-shiny/'))].sort();

  // start-to-finish review candidates
  const g12 = [...members.plan, ...members.appraise];
  const wfDir = path.join(root, 'workflow');
  const pathPages = {};
  for (const d of fs.readdirSync(wfDir, { withFileTypes: true }).filter((d) => d.isDirectory())) {
    const t = fs.readFileSync(path.join(wfDir, d.name, 'index.html'), 'utf8');
    pathPages[d.name] = [...new Set([...t.matchAll(/href="\.\.\/\.\.\/([^/"]+)\//g)].map((m) => m[1]))]
      .filter((x) => x !== 'shared' && x !== 'courses').sort();
  }
  const workflowUnion = [...new Set(Object.values(pathPages).flat())].sort();

  return {
    generatedFrom: { catalogue: 'hub/projects.js', groups: 'hub/groups.js', ledger: 'parity/parity-ledger.js' },
    catalogueEntries: P.length,
    hosted: byMode('file').length,
    external: byMode('url').length,
    externalNames: byMode('url').map((p) => p.name),
    listedInHub: P.length - retired.length - unlisted.length,
    unlistedShiny: unlisted.length, unlistedShinyList: unlisted,
    retired: retired.length, retiredList: retired,
    foldersWithoutEntry: noEntry.length, foldersWithoutEntryList: noEntry,
    hubGroups: groups.length,
    groupSizes: Object.fromEntries(Object.entries(members).map(([k, v]) => [k, v.length])),
    groupMembers: members,
    testFiles: L.parityTestCount, browserSpecs: L.specCount, directPy: L.pyCount,
    ledgerGenerated: L.generated, ledgerRows: Array.isArray(L.rows) ? L.rows.length : null,
    oracles: L.oracleCount, assertions: L.assertionCount, pyAssertions: L.pyAssertionCount,
    noPackagedRReference: L.uncovered.length, noPackagedRReferenceList: L.uncovered.map((u) => u.app),
    verifyInRStandardButton: verifyInRStd.length, verifyInR: verifyInR.length, verifyInRList: verifyInR,
    rLayer: rLayer.length, rLayerList: rLayer, rLayerStrict: rLayerStrict.length, rLayerStrictList: rLayerStrict,
    reviewCandidates: {
      groups1and2: { n: g12.length, members: g12 },
      workflowPaths: Object.fromEntries(Object.entries(pathPages).map(([k, v]) => [k, v.length])),
      workflowUnion: { n: workflowUnion.length, members: workflowUnion },
      groups1and2AlsoInAWorkflowPath: { n: g12.filter((x) => workflowUnion.includes(x)).length, members: g12.filter((x) => workflowUnion.includes(x)) },
    },
  };
}

const DEFS = [
  ['catalogueEntries', 'Catalogue entries', 'entries in HTML_APPS_PROJECTS (hub/projects.js)'],
  ['hosted', '  hosted in repository', 'entries with mode "file"'],
  ['external', '  hosted elsewhere', 'entries with mode "url"'],
  ['listedInHub', 'Listed in the hub', 'entries minus HUB_RETIRED minus HUB_UNLISTED'],
  ['unlistedShiny', 'Catalogued, unlisted (R Shiny)', 'HUB_UNLISTED (hub/groups.js)'],
  ['retired', 'Catalogued, retired', 'HUB_RETIRED (hub/groups.js)'],
  ['foldersWithoutEntry', 'Folders with index.html, no catalogue entry', 'root folders with index.html whose name is not a catalogue folder (hub/ excluded)'],
  ['hubGroups', 'Hub groups', 'HUB_GROUPS'],
  ['testFiles', 'Parity test files', 'ledger parityTestCount = specCount + pyCount'],
  ['browserSpecs', '  run the page in a browser', 'ledger specCount (Playwright .spec)'],
  ['directPy', '  run the engine directly', 'ledger pyCount (pytest)'],
  ['oracles', 'R/Stata oracles named in ledger', 'ledger oracleCount'],
  ['noPackagedRReference', 'Pages with no packaged R reference', 'ledger uncovered[]'],
  ['verifyInR', 'Pages with a "Verify in R" control', 'catalogued pages whose index.html has a <button> labelled "Verify in R..." or id btn-verify-in-r'],
  ['verifyInRStandardButton', '  of which the standard injected button', 'index.html contains id btn-verify-in-r (scripts/add_verify_in_r.py)'],
  ['rLayer', 'R-layer pages ("nine")', 'catalogue category "R / WASM" + webr-validator + parity + webr-pilot'],
  ['rLayerStrict', '  strict R-runtime reading', 'webr-pilot, webr-studio, webr-validator, parity, r-shiny/*'],
];

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const c = computeCounts();
  if (process.argv.includes('--json')) { console.log(JSON.stringify(c, null, 2)); process.exit(0); }
  console.log('Paper counts derived from ' + Object.values(c.generatedFrom).join(', ') + ' (ledger generated ' + c.ledgerGenerated + ')\n');
  const w = Math.max(...DEFS.map((d) => d[1].length));
  for (const [k, label, def] of DEFS) console.log(label.padEnd(w) + '  ' + String(c[k]).padStart(4) + '  ' + def);
  const list = (t, a) => console.log('\n' + t + ' (' + a.length + '): ' + a.join(', '));
  list('External entries', c.externalNames); list('Unlisted (Shiny)', c.unlistedShinyList); list('Retired', c.retiredList);
  list('Folders without entry', c.foldersWithoutEntryList); list('No packaged R reference', c.noPackagedRReferenceList);
  list('R layer', c.rLayerList); list('Verify in R', c.verifyInRList);
  console.log('\nGroup sizes: ' + Object.entries(c.groupSizes).map(([k, v]) => k + '=' + v).join(' '));
  const r = c.reviewCandidates;
  list('Review candidates: groups 1+2 (plan + screen/extract/appraise)', r.groups1and2.members);
  console.log('\nWorkflow paths, pages linked: ' + Object.entries(r.workflowPaths).map(([k, v]) => k + '=' + v).join(' '));
  list('Pages linked from any workflow path', r.workflowUnion.members);
  list('Groups 1+2 pages also in a workflow path', r.groups1and2AlsoInAWorkflowPath.members);
}
