// Synthetic regression input from the owner's second check, not a clinical study.
// The remaining network is the existing synthetic base in the stored R fixture.
import { readFileSync } from 'node:fs';
const reference = JSON.parse(readFileSync(new URL('reference.json', import.meta.url), 'utf8'));
export const base = reference.multi[0].model.base;
export const badName = 'Boundary <trial> & "check"';
export const badArms = [
  { study: badName, treatment: 'A', events: 21, n: 21 },
  { study: badName, treatment: 'B', events: 29, n: 29 },
  { study: badName, treatment: 'C', events: 61, n: 64 },
];
export const armCsv = arms => 'study,treatment,events,n\n' + arms.map(a =>
  [a.study, a.treatment, a.events, a.n].map(v => '"' + String(v).replaceAll('"', '""') + '"').join(',')).join('\n');
export function pairRows(arms) {
  const groups = new Map();
  for (const a of arms) { if (!groups.has(a.study)) groups.set(a.study, []); groups.get(a.study).push(a); }
  return [...groups.values()].flatMap(g => g.flatMap((a, i) => g.slice(i + 1).map(b => ({
    name: a.study, treatment1: a.treatment, events1: a.events, n1: a.n,
    treatment2: b.treatment, events2: b.events, n2: b.n, yi: '', se: '', vi: '',
  }))));
}
export const wideCsv = arms => {
  const keys = ['name', 'treatment1', 'events1', 'n1', 'treatment2', 'events2', 'n2'];
  return keys.join(',') + '\n' + pairRows(arms).map(r => keys.map(k =>
    '"' + String(r[k]).replaceAll('"', '""') + '"').join(',')).join('\n');
};
