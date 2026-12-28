import { G0, clamp } from './constants.js';

export const FEEDS = {
  pressure: { name: 'Pressure-fed', pc: 2e6, eff: 0.955, tw: 70, cost: 0.5, note: 'No pumps. Simple, but tanks must be thick and heavy.' },
  pump:     { name: 'Pump (gas generator)', pc: 9.7e6, eff: 0.95, tw: 135, cost: 1, note: 'A small side-burner spins the pumps.' },
  staged:   { name: 'Staged combustion', pc: 20e6, eff: 0.975, tw: 125, cost: 1.8, note: 'Very high pressure and efficiency, very costly.' },
};
export const COOLING = {
  none:  { name: 'Uncooled steel', limit: 1800, mass: 0.95 },
  ablat: { name: 'Ablative liner', limit: 3400, life: 220, mass: 1.08 },
  regen: { name: 'Regenerative', limit: 4250, mass: 1 },
};

function exitPressureRatio(gamma, eps) {
  const k = (gamma + 1) / (2 * (gamma - 1));
  let lo = 1;
  let hi = 30;
  for (let i = 0; i < 50; i++) {
    const M = (lo + hi) / 2;
    const area = (1 / M) * ((2 / (gamma + 1)) * (1 + ((gamma - 1) / 2) * M * M)) ** k;
    if (area < eps) lo = M; else hi = M;
  }
  return (1 + ((gamma - 1) / 2) * lo * lo) ** (-gamma / (gamma - 1));
}

// Ideal-nozzle theory: c* from chemistry, thrust coefficient from the expansion ratio.
export function engine(prop, { size, eps, feed, cool }) {
  const solid = prop.type === 'solid';
  const f = FEEDS[feed];
  const pc = solid ? 6.3e6 : f.pc;
  const g = prop.gamma;
  const bigGamma = Math.sqrt(g) * (2 / (g + 1)) ** ((g + 1) / (2 * (g - 1)));
  const cstar = Math.sqrt((8314.46 * prop.T) / prop.M) / bigGamma;
  const throat = (size * 1000) / (pc * 1.6);
  const exit = throat * eps;
  const pr = exitPressureRatio(g, eps);
  const eta = (solid ? 0.955 : f.eff) * (prop.type === 'hybrid' ? 0.95 : 1);
  const cf = bigGamma * Math.sqrt(((2 * g) / (g - 1)) * (1 - pr ** ((g - 1) / g))) * eta + eps * pr;
  const vac = prop.works ? cf * pc * throat : 0;
  const mdot = (pc * throat) / cstar;
  const dExit = Math.sqrt((4 * exit) / Math.PI);
  const dThroat = Math.sqrt((4 * throat) / Math.PI);
  const coolMass = solid ? 1 : COOLING[cool].mass;
  return {
    solid, pc, cstar, throat, exit, pe: pr * pc, vac, mdot, dExit, dThroat,
    length: clamp((0.8 * (dExit - dThroat)) / 2 / Math.tan(Math.PI / 12), 0.2, 6) + Math.min(1.2, dThroat * 2.2),
    mass: ((size * 1000) / (G0 * (solid ? 400 : f.tw))) * coolMass + 18 * exit + 15,
    isp: vac / (mdot * G0),
    ispSL: Math.max(0, vac - 101325 * exit) / (mdot * G0),
    thrust: (pa) => Math.max(0, vac - pa * exit),
  };
}
