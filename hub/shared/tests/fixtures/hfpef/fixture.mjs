import { readFileSync } from 'node:fs';

function readTsv(file) {
  const [header, ...lines] = readFileSync(new URL(file, import.meta.url), 'utf8').trimEnd().split(/\r?\n/);
  const columns = header.split('\t');
  return lines.map(line => {
    const fields = line.split('\t');
    return Object.fromEntries(columns.map((column, i) => [column, fields[i]]));
  });
}

const studies = readTsv('studies.tsv');
const expected = readTsv('expected.tsv');

export const models = readTsv('models.tsv').map(model => ({
  ...model,
  studies: studies.filter(row => row.case === model.case).map(row => {
    const transform = row.scale === 'HR' ? Math.log : Number;
    return {
      name: row.study,
      scale: row.scale,
      effect: transform(row.effect),
      se: (transform(row.upper) - transform(row.lower)) / 3.92,
    };
  }),
  references: expected.filter(row => row.id === model.id),
}));

// Use relative tolerance for the tails so zero cannot pass for an expected tiny p-value.
export function rTolerance(metric, value) {
  if (metric === 'p' || metric === 'p_Q') return Math.abs(value) * 1e-8 + 1e-15;
  return 1e-7;
}
