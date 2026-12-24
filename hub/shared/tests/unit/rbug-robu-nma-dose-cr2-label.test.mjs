// robumeta/clubSandwich register, label class: the dose-response NMA diagnostics row "Robust SE" printed
// "CR2 <number>", but the number is the SE of the study-mean residuals times sqrt(n/(n-1)).
// That is not the CR2 (bias-reduced linearization) estimator of clubSandwich or robumeta, which needs
// per-cluster adjustment matrices; the page must not use the name.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
for (const f of ['app.js', 'app.min.js', 'nma-studio-standalone.html']) {
  test(`nma-dose-response-app/${f}: the robust SE diagnostic is not labelled CR2`, () => {
    const src = readFileSync(path.join(root, 'nma-dose-response-app', f), 'utf8');
    assert.ok(!/`CR2 \$\{/.test(src), 'the diagnostic still prints "CR2 <number>"');
    assert.ok(/study means, scaled; not CR2/.test(src), 'the diagnostic says what the number is');
  });
}
