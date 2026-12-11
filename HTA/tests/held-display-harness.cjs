const fs = require('node:fs');
const path = require('node:path');
const {harness} = require('./lane-harness.cjs');

// Exercise the real presentation methods without starting a browser.
function displayHarness() {
  const nodes = {};
  const api = harness(file => {
    const source = fs.readFileSync(path.join(__dirname, '../src', file), 'utf8');
    return file === 'ui/app.js'
      ? source + '\nHTAApp.prototype.setTestDocument = function(doc) { document = doc; };'
      : source;
  });
  const app = Object.create(api.HTAApp.prototype);
  app.setTestDocument({getElementById(id) {
    return nodes[id] ||= {textContent: '', style: {}};
  }});
  return {...api, app, nodes};
}
module.exports = {displayHarness};
