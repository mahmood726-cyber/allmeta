'use strict';
// Synthetic inputs only. The repeated 1000-study fixture is stored as a recipe.
const spec = require('../fixture-spec.json');
function inputs() {
  const result = JSON.parse(JSON.stringify(spec));
  result.cases.splice(7, 0, {
    id: 'large1000',
    y: Array.from({length: 1000}, (_, i) => ((i % 11) - 5) / 10),
    v: Array.from({length: 1000}, (_, i) => ((i % 7) + 4) / 100),
    classes: ['large_k', 'mixed_sign']
  });
  return result;
}
module.exports = {inputs};
if (require.main === module) process.stdout.write(JSON.stringify(inputs(), null, 2) + '\n');
