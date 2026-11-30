// Run ONLY before implementation. This fixture is a regression baseline, not an R oracle.
const fs = require('node:fs');
const path = require('node:path');
const { open, snapshot } = require('./page-harness.cjs');
(async () => {
  const destination = path.join(__dirname, 'default-before.json');
  if (fs.existsSync(destination)) throw new Error('Refusing to replace the pre-change baseline');
  const p = open(); await p.els.simrun.click();
  fs.writeFileSync(destination, JSON.stringify(snapshot(p), null, 2) + '\n');
  console.log('Captured unchanged page default design and default seeded simulation.');
})();
