const test = require('node:test');
const assert = require('node:assert/strict');
require('../csv-record.js');
const csvRecord = globalThis.nmaCsvRecord;
const {load} = require('./limitations-helper.cjs');
test('F07: bus identifiers round-trip commas, quotes, CRLF and empty SE', async () => {
 const {ctx} = await load();
 const row = ['Trial, one', 'A"quoted"\r\narm', 12, .4, null];
 assert.deepEqual(Array.from(ctx.__p61.parseRows(csvRecord(row), ',')[0]), ['Trial, one', 'A"quoted"\r\narm', '12', '0.4', '']);
});
