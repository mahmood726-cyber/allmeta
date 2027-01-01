// Deterministic synthetic studies only; Box-Muller normals with a seeded LCG.
export function simulatedCases(count = 120) {
  let state = 2167;
  const uniform = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) + 0.5) / 4294967296;
  const normal = () => Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform());
  return Array.from({ length: count }, (_, j) => {
    const k = [8, 12, 20, 40][j % 4];
    const x = Array.from({ length: k }, normal);
    const v = x.map(() => 0.02 + 0.15 * uniform());
    const y = x.map((z, i) => 0.2 + 0.3 * z + normal() * Math.sqrt(v[i] + Math.exp(-4 + (j % 7 - 3) * z)));
    return { id: `synthetic ${j + 1}`, y, v, x };
  });
}
