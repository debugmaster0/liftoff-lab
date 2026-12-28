import { G0, lerp } from './constants.js';

// US Standard Atmosphere 1976 up to 86 km, tabulated exponential fit above that.
const LAYERS = [[0, 288.15, -0.0065], [11000, 216.65, 0], [20000, 216.65, 0.001], [32000, 228.65, 0.0028],
  [47000, 270.65, 0], [51000, 270.65, -0.0028], [71000, 214.65, -0.002], [84852, 186.95, 0]];
const R = 287.053;
const BASE = [101325];
function pressure(p, T, L, dh) {
  return L ? p * (T / (T + L * dh)) ** (G0 / (R * L)) : p * Math.exp((-G0 * dh) / (R * T));
}
for (let i = 1; i < LAYERS.length; i++) {
  const [h, T, L] = LAYERS[i - 1];
  BASE.push(pressure(BASE[i - 1], T, L, LAYERS[i][0] - h));
}
const HIGH = [[86, 6.958e-6], [90, 3.416e-6], [100, 5.604e-7], [110, 9.708e-8], [120, 2.222e-8], [130, 8.152e-9],
  [150, 2.076e-9], [200, 2.541e-10], [300, 1.916e-11], [500, 5.215e-13], [1000, 3.561e-15]];

export function air(h) {
  if (h < 0) h = 0;
  if (h >= 86000) {
    const km = h / 1000;
    if (km >= 1000) return { rho: 0, p: 0, a: 275 };
    let i = 0;
    while (HIGH[i + 1][0] < km) i++;
    const [a, ra] = HIGH[i];
    const [b, rb] = HIGH[i + 1];
    const rho = Math.exp(lerp(Math.log(ra), Math.log(rb), (km - a) / (b - a)));
    return { rho, p: rho * R * 187, a: 275 };
  }
  const z = (6356766 * h) / (6356766 + h);
  let i = LAYERS.length - 1;
  while (z < LAYERS[i][0]) i--;
  const [base, T0, L] = LAYERS[i];
  const T = T0 + L * (z - base);
  const p = pressure(BASE[i], T0, L, z - base);
  return { rho: p / (R * T), p, a: Math.sqrt(1.4 * R * T) };
}
