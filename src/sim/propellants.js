import { clamp } from './constants.js';

// Only propellants real launch vehicles and spacecraft use. Kitchen and hobby propellants live in src/backyard/.
// `lox` = [chamber temperature, exhaust molar mass, best mixture ratio, stoichiometric ratio] when burned with oxygen.
export const FUELS = {
  rp1:  { name: 'Kerosene (RP-1)', f: 'RP-1', state: 'liquid', rho: 813, lox: [3650, 22.5, 2.56, 3.4], flame: '#ffb347', color: '#f2b56b', note: 'Dense and powerful. The usual pick for first stages.' },
  lh2:  { name: 'Liquid hydrogen', f: 'LH₂', state: 'liquid', rho: 70.8, cryo: 1.2, lox: [3480, 12.8, 5.5, 8], flame: '#b9d7ff', color: '#7fd4ff', note: 'Very light exhaust means superb efficiency, but it needs huge, insulated tanks. Best for upper stages.' },
  ch4:  { name: 'Liquid methane', f: 'CH₄', state: 'liquid', rho: 423, cryo: 0.3, lox: [3550, 20.5, 3.4, 4], flame: '#9aa8ff', color: '#a99cff', note: 'Clean-burning. A middle ground between kerosene and hydrogen, used by the newest big rockets.' },
  eth:  { name: 'Ethanol', f: 'C₂H₅OH', state: 'liquid', rho: 789, lox: [3300, 22.2, 1.6, 2.09], flame: '#ffd08a', color: '#e6d38a', note: 'Powered the first large liquid rockets in the 1940s and 50s. Since beaten by kerosene.' },
  nh3:  { name: 'Ammonia', f: 'NH₃', state: 'liquid', rho: 682, cryo: 0.1, lox: [3080, 19.8, 1.4, 1.41], flame: '#ffdf70', color: '#9be3c3', note: 'Flew on the X-15 rocket plane. Middling energy.' },
  udmh: { name: 'Hydrazine', f: 'N₂H₄', state: 'liquid', rho: 900, lox: [3400, 19.5, 1.2, 1.5], mono: [1200, 13.2, 1.3], flame: '#ff9966', color: '#e58f7b', toxic: true, note: 'Toxic but storable. Lights on contact with N₂O₄, and works alone on a catalyst in small thrusters.' },
  al:   { name: 'Aluminum + rubber binder', f: 'Al/HTPB', state: 'solid', rho: 1750, lox: [3500, 25.5, 2.3, 2.8], flame: '#fff0c2', color: '#aeb4b8', note: 'The solid fuel in big boosters. Cannot be shut off once lit.' },
};

// `mul` scales the oxygen values: [temperature, molar mass, mixture ratio].
export const OXIDIZERS = {
  lox:  { name: 'Liquid oxygen', f: 'LOX', state: 'liquid', rho: 1141, cryo: 0.3, mul: [1, 1, 1], color: '#4f9dff', note: 'The gold standard. Very cold, so it slowly boils away.' },
  n2o4: { name: 'Nitrogen tetroxide', f: 'N₂O₄', state: 'liquid', rho: 1443, mul: [0.95, 1.1, 1.4], color: '#c4552e', toxic: true, note: 'Storable for years, and hypergolic with hydrazine.' },
  h2o2: { name: 'Hydrogen peroxide', f: 'H₂O₂', state: 'liquid', rho: 1390, mul: [0.85, 1.01, 2.8], color: '#bcd9ea', note: 'Flew with kerosene on Britain’s Black Arrow. Dense, with moderate performance.' },
  ap:   { name: 'Ammonium perchlorate', f: 'AP', state: 'solid', rho: 1950, mul: [0.95, 1.08, 1.45], color: '#d5d0c4', note: 'The solid oxidizer inside big boosters.' },
  none: { name: 'None', f: 'none', state: 'none', rho: 1, color: '#56697a', note: 'Only works for a propellant that releases energy by itself, like hydrazine on a catalyst.' },
};

// Combinations that have powered real vehicles. The rest are experiments that may or may not work.
export const PROVEN = {
  rp1: ['lox', 'h2o2'], lh2: ['lox'], ch4: ['lox'], eth: ['lox'], nh3: ['lox'], udmh: ['n2o4', 'none'], al: ['ap'],
};

// Famous pairs with published values that the general rule would get slightly wrong.
const KNOWN = {
  'udmh/n2o4': { T: 3350, M: 22.3, best: 1.9, stoich: 2.4 },
  'al/ap': { T: 3350, M: 27.3, best: 2.2, stoich: 2.8 },
};

const dud = (base, code, reason) => ({ ...base, works: false, code, reason, T: 300, M: 28, gamma: 1.3, best: 1, stoich: 1, lo: 0.2, hi: 5, eff: 0, hyper: false });

export function propellant(fuelId, oxId, ratio) {
  const fuel = FUELS[fuelId];
  const ox = OXIDIZERS[oxId];
  const mono = oxId === 'none';
  const bulk = mono ? fuel.rho : (1 + ratio) / (ratio / ox.rho + 1 / fuel.rho);
  const type = mono ? (fuel.state === 'solid' ? 'solid' : 'mono')
    : fuel.state === 'solid' ? (ox.state === 'solid' ? 'solid' : 'hybrid') : 'bi';
  const label = mono ? fuel.f : `${fuel.f} / ${ox.f}`;
  const base = { fuel, ox, mono, bulk, type, label, flame: fuel.flame, cryo: Math.max(fuel.cryo || 0, ox.cryo || 0), toxic: !!(fuel.toxic || ox.toxic) };

  if (mono) {
    if (!fuel.mono) return dud(base, 'no-oxidizer', `${fuel.name} cannot burn alone. Fire needs an oxidizer, and space has no air to borrow.`);
    const [T, M, gamma] = fuel.mono;
    return { ...base, works: true, T, M, gamma, best: 0, stoich: 0, lo: 0, hi: 0, eff: 1, hyper: true };
  }
  if (ox.state === 'solid' && fuel.state !== 'solid') return dud(base, 'phase', 'A liquid fuel and a powdered oxidizer cannot be pumped or cast. Pair solids with solids.');

  const k = KNOWN[`${fuelId}/${oxId}`] || {
    T: fuel.lox[0] * ox.mul[0], M: fuel.lox[1] * ox.mul[1], best: fuel.lox[2] * ox.mul[2], stoich: fuel.lox[3] * ox.mul[2],
  };
  const lo = k.best * 0.32;
  const hi = k.best * 2.9;
  if (ratio < lo || ratio > hi) {
    const reason = ratio < lo ? 'Way too much fuel. There is not enough oxidizer to keep a flame lit.' : 'Way too much oxidizer. The flame is starved of fuel and blows out.';
    return { ...dud(base, 'mixture', reason), best: k.best, stoich: k.stoich, lo, hi };
  }
  // Exhaust velocity peaks a little fuel-rich. Temperature peaks at the stoichiometric ratio.
  const x = Math.log(ratio / k.best);
  const eff = clamp(1 - 0.3 * x * x, 0.3, 1);
  const heat = (r) => Math.exp(-0.35 * Math.log(r / k.stoich) ** 2);
  const T = (k.T * heat(ratio)) / heat(k.best);
  const M = (k.M * T) / k.T / (eff * eff);
  const hyper = fuelId === 'udmh' && oxId === 'n2o4';
  return { ...base, works: true, T, M, gamma: 1.19, best: k.best, stoich: k.stoich, lo, hi, eff, hyper };
}

export const bestRatio = (fuel, ox) => +(propellant(fuel, ox, 1).best || 1).toFixed(2);
