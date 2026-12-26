const P = require('../../shared/poth.js');
const full = [0.8375827418402236, 0.7103282091703302, 0.4042018619401319, 0.047887187049314245];
const pct = [83.8, 71.0, 40.4, 4.8].map(x => x / 100);
console.log(JSON.stringify({ full: P.poth(full).poth, pct: P.poth(pct).poth }));
