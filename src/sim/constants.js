// SI units everywhere: metres, seconds, kilograms, newtons, kelvin.
export const G0 = 9.80665;
export const MU_E = 3.986004418e14;
export const R_E = 6371000;
export const W_E = 7.2921159e-5;
export const MU_M = 4.9048695e12;
export const R_M = 1737400;
export const D_M = 384400000;
export const W_M = Math.sqrt((MU_E + MU_M) / D_M ** 3);
export const LAUNCH = { lat: 28.5, lon: -80.6 };
// Eastward speed handed to every rocket that launches from 28.5 degrees north.
export const W_EFF = W_E * Math.cos((LAUNCH.lat * Math.PI) / 180);
export const ENTRY_ALT = 122000;
export const STATION_ALT = 420000;
export const HIGH_ALT = 35786000;

export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const RAD = Math.PI / 180;
