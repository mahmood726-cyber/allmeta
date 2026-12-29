// R-package bug bench, input-variant round: pairwise pages.
// Bug class (metafor and netmeta registers): a result that depends on row order, or a cell the user
// did not type as a plain number being analysed without a message. Each page's own example is
// rewritten and pasted into the page's own box; the outcome seen on 2026-12-24 is pinned:
//   same = identical numbers, bag = identical numbers in another order, msg = a visible line naming the problem.
// forest-plot and funnel-plot decimal-comma cells are left out here: PRs #1425, #1426, #1588 and #1589 cover them.
import { test, expect } from '@playwright/test';
import { CFG, VARIANTS, SPECIAL_NAMES, renameTreatments, snap, classify } from './rbug-w2-inputs-lib.mjs';

const EXPECTED = {
  'heterogeneity': {"reverse": "bag", "uminus": "msg", "deccomma": "msg", "nacell": "msg", "pct": "msg"},
  'forest-plot': {"reverse": "bag", "uminus": "msg", "nacell": "msg", "pct": "msg"},
  'meta-regression': {"reverse": "same", "uminus": "msg", "deccomma": "msg", "nacell": "msg", "pct": "msg"},
  'pubbias-tests': {"reverse": "same", "deccomma": "msg", "nacell": "msg", "pct": "msg"},
  'funnel-plot': {"reverse": "same", "uminus": "msg"},
  'pet-peese': {"reverse": "same", "deccomma": "same", "nacell": "msg", "pct": "msg"},
  'limit-ma': {"reverse": "same", "deccomma": "msg", "nacell": "msg", "pct": "msg"},
  'influence': {"reverse": "bag", "deccomma": "msg", "nacell": "msg", "pct": "msg"},
  'cumulative-subgroup': {"reverse": "same", "uminus": "msg", "deccomma": "msg", "nacell": "msg", "pct": "msg"},
  'gosh': {"reverse": "same", "deccomma": "msg", "nacell": "msg", "pct": "msg"},
  'correlation-ma': {"reverse": "bag", "deccomma": "msg", "nacell": "msg", "pct": "msg"},
  'prediction-interval-ma': {"reverse": "bag", "deccomma": "msg", "nacell": "msg", "pct": "msg"},
  'multilevel-ma': {"reverse": "bag", "deccomma": "same", "nacell": "msg", "pct": "msg"},
};

for (const [name, expected] of Object.entries(EXPECTED)) {
  test(`${name}: reordered or oddly written input never changes numbers without a message`, async ({ page }) => {
    test.setTimeout(60_000);
    page.on('dialog', (d) => d.dismiss().catch(() => {}));
    const base = await snap(page, name, null);
    for (const [variant, want] of Object.entries(expected)) {
      const transform = variant === 'names' ? (t) => renameTreatments(t, CFG[name].trt, SPECIAL_NAMES) : VARIANTS[variant];
      const got = classify(base, await snap(page, name, transform));
      expect(got.kind, `${name} / ${variant}: ${JSON.stringify(got)}`).toBe(want);
    }
  });
}
