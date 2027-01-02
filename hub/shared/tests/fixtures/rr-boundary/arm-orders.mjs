// Synthetic regression inputs, not clinical studies. S and its base are the
// owner's exact second-repair example; the other one-all-event cases vary counts.
import { base, badArms } from './second-check.mjs';
const arms = (study, counts) => counts.map(([events, n], i) => ({ study, treatment: ['A', 'C', 'D'][i], events, n }));
export const orderBase = [
  ...arms('b1', [[30, 40], [28, 41]]),
  { study: 'b2', treatment: 'A', events: 33, n: 50 },
  { study: 'b2', treatment: 'D', events: 35, n: 52 },
  { study: 'b3', treatment: 'C', events: 22, n: 40 },
  { study: 'b3', treatment: 'D', events: 30, n: 45 },
];
export const orderCases = [
  { name: 'S', arms: arms('S', [[35, 35], [37, 44], [81, 99]]), base: orderBase, reason: /exactly one all-event arm/ },
  { name: 'One-small', arms: arms('One-small', [[20, 20], [7, 25], [9, 31]]), base: orderBase, reason: /exactly one all-event arm/ },
  { name: 'One-large', arms: arms('One-large', [[64, 64], [11, 19], [27, 32]]), base: orderBase, reason: /exactly one all-event arm/ },
  { name: badArms[0].study, arms: badArms, base, reason: /negative.*variance|variance.*negative/ },
];
export const sixOrders = arms => [
  [0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0],
].map(order => order.map(i => arms[i]));
