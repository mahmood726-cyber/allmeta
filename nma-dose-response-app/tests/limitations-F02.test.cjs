const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./limitations-helper.cjs');
test('F02: identity ambiguity is refused before any study grouping', async () => {
  const {ctx} = await load(); const api = ctx.__p61;
  for (const csv of [
    'treatment,dose,effect,se\nA,1,.2,.1',
    'study,treatment,dose,effect,se\n,A,1,.2,.1',
    'study,treatment,dose,effect,se\nS,<A>,1,.2,.1',
    'study,trial,treatment,dose,effect,se\nS,T,A,1,.2,.1',
    'study,treatment,dose,effect,se\nS,A,1,.2,.1\nS,A,1,.3,.1'
  ]) {
    assert.equal(api.parseCSV(csv).length, 0, csv);
    assert.match(api.state.validation.warnings.join(' '), /study|identif|column|duplicate/i);
  }
  const data=api.parseCSV('study,treatment,dose,effect,se\n"S,1","A""quoted",1,.2,.1');
  assert.equal(data[0].study, 'S,1'); assert.equal(data[0].treatment, 'A"quoted');
});
