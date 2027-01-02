/** Finder: never recommends a retired page, and every recommended page exists. */
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

test('decision tree recommends no retired page and every link resolves', async ({ request }) => {
  const tree = await (await request.get(BASE + '/finder/decision-tree.json')).json();
  const groups = await (await request.get(BASE + '/hub/groups.js')).text();
  const retired = JSON.parse(groups.match(/HUB_RETIRED\s*=\s*(\[[^\]]*\])/)[1]);
  const apps = new Set();
  (function walk(o) { if (Array.isArray(o)) o.forEach(walk); else if (o && typeof o === 'object') { if (o.app) apps.add(o.app); Object.values(o).forEach(walk); } })(tree.nodes);
  expect([...apps].filter(a => retired.includes(a))).toEqual([]);
  for (const a of apps) expect((await request.get(BASE + '/' + a + '/index.html')).status(), a).toBe(200);
});
