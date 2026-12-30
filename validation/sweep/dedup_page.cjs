'use strict';
// Runs the page's own dedup() on the records in argv[2]; writes clusters (record index lists) to argv[3].
const fs = require('fs'), vm = require('vm'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, '../../citation-dedup/index.html'), 'utf8');
const start = html.indexOf('    const STOPWORDS'), end = html.indexOf('    // --- render ---');
const ctx = vm.createContext({});
vm.runInContext(html.slice(start, end) + '\nthis.dedup = dedup;', ctx);
const recs = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const groups = ctx.dedup(recs, 0.85, 1, 'yes');
fs.writeFileSync(process.argv[3], JSON.stringify(groups.map(g => Array.from(g))));
