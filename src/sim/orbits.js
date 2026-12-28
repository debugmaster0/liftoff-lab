import { MU_E, MU_M, R_M, D_M, W_M, clamp } from './constants.js';

export function elements(x, y, vx, vy, mu = MU_E) {
  const r = Math.hypot(x, y);
  const v2 = vx * vx + vy * vy;
  const energy = v2 / 2 - mu / r;
  const h = x * vy - y * vx;
  const e = Math.sqrt(Math.max(0, 1 + (2 * energy * h * h) / (mu * mu)));
  const a = -mu / (2 * energy);
  return { r, v: Math.sqrt(v2), vr: (x * vx + y * vy) / r, energy, h, e, a, rp: (h * h) / mu / (1 + e), ra: e < 1 ? a * (1 + e) : Infinity };
}

const SHOOT = 2; // aiming can take longer steps than flying

export const period = (a, mu = MU_E) => 2 * Math.PI * Math.sqrt((a * a * a) / mu);

// Seconds until the next high point (apo = true) or low point.
export function timeToApsis(el, apo, mu = MU_E) {
  if (el.e < 0.0003 || el.e >= 1) return 0;
  let E = Math.acos(clamp((1 - el.r / el.a) / el.e, -1, 1));
  if (el.vr < 0) E = 2 * Math.PI - E;
  const M = E - el.e * Math.sin(E);
  let d = (apo ? Math.PI : 2 * Math.PI) - M;
  if (d < 0) d += 2 * Math.PI;
  return d / Math.sqrt(mu / el.a ** 3);
}

export function moonAt(t, phase) {
  const a = phase + W_M * t;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: D_M * c, y: D_M * s, vx: -D_M * W_M * s, vy: D_M * W_M * c };
}

const INDIRECT = MU_M / D_M ** 3; // the Moon also pulls on Earth, our origin
let gx = 0;
let gy = 0;

// Hot path: writes gx, gy instead of returning an array.
function pull(x, y, t, phase) {
  const r2 = x * x + y * y;
  const k = -MU_E / (r2 * Math.sqrt(r2));
  gx = k * x;
  gy = k * y;
  if (phase === null) return;
  const a = phase + W_M * t;
  const mx = D_M * Math.cos(a);
  const my = D_M * Math.sin(a);
  const dx = x - mx;
  const dy = y - my;
  const d = Math.max(R_M * 0.5, Math.sqrt(dx * dx + dy * dy));
  const km = MU_M / (d * d * d);
  gx -= km * dx + INDIRECT * mx;
  gy -= km * dy + INDIRECT * my;
}

// Earth-centred gravity. With a Moon phase this is a restricted three-body problem.
export function gravity(x, y, t, phase) {
  pull(x, y, t, phase);
  return [gx, gy];
}

export function coastStep(s, dt, phase) {
  const { x, y, vx, vy, t } = s;
  const h = dt / 2;
  pull(x, y, t, phase);
  const a1 = gx;
  const b1 = gy;
  const vx2 = vx + h * a1;
  const vy2 = vy + h * b1;
  pull(x + h * vx, y + h * vy, t + h, phase);
  const a2 = gx;
  const b2 = gy;
  const vx3 = vx + h * a2;
  const vy3 = vy + h * b2;
  pull(x + h * vx2, y + h * vy2, t + h, phase);
  const a3 = gx;
  const b3 = gy;
  const vx4 = vx + dt * a3;
  const vy4 = vy + dt * b3;
  pull(x + dt * vx3, y + dt * vy3, t + dt, phase);
  s.x += (dt / 6) * (vx + 2 * vx2 + 2 * vx3 + vx4);
  s.y += (dt / 6) * (vy + 2 * vy2 + 2 * vy3 + vy4);
  s.vx += (dt / 6) * (a1 + 2 * a2 + 2 * a3 + gx);
  s.vy += (dt / 6) * (b1 + 2 * b2 + 2 * b3 + gy);
  s.t += dt;
}

// Step size: a small fraction of the local orbital timescale.
export function coastDt(s, phase) {
  const r = Math.sqrt(s.x * s.x + s.y * s.y);
  let dt = 0.014 * Math.sqrt((r * r * r) / MU_E);
  if (phase !== null) {
    const a = phase + W_M * s.t;
    const dx = s.x - D_M * Math.cos(a);
    const dy = s.y - D_M * Math.sin(a);
    const d = Math.max(R_M, Math.sqrt(dx * dx + dy * dy));
    dt = Math.min(dt, 0.014 * Math.sqrt((d * d * d) / MU_M));
  }
  return clamp(dt, 1, 1500);
}

export function relMoon(s, phase) {
  const m = moonAt(s.t, phase);
  return { x: s.x - m.x, y: s.y - m.y, vx: s.vx - m.vx, vy: s.vy - m.vy };
}

// Perilune as seen from inside the Moon's neighbourhood. Negative = passing clockwise (the far-side route).
export function predictPerilune(state, phase, maxTime = 6 * 86400) {
  const s = { x: state.x, y: state.y, vx: state.vx, vy: state.vy, t: state.t };
  const end = s.t + maxTime;
  let best = null;
  let last = Infinity;
  while (s.t < end) {
    coastStep(s, SHOOT * coastDt(s, phase), phase);
    const m = relMoon(s, phase);
    const d = Math.hypot(m.x, m.y);
    if (d < 12e6) {
      const el = elements(m.x, m.y, m.vx, m.vy, MU_M);
      return { signed: el.rp * Math.sign(el.h), t: s.t };
    }
    if (!best || d < best.d) best = { d, t: s.t, h: m.x * m.vy - m.y * m.vx };
    if (d > last && last < 120e6 && d > best.d * 1.2) break;
    last = d;
  }
  return { signed: best.d * Math.sign(best.h), t: best.t };
}

export function timeOfPerilune(state, phase) {
  const s = { x: state.x, y: state.y, vx: state.vx, vy: state.vy, t: state.t };
  const end = s.t + 6 * 86400;
  let closing = false;
  while (s.t < end) {
    const m = relMoon(s, phase);
    const el = elements(m.x, m.y, m.vx, m.vy, MU_M);
    if (el.vr < 0) closing = true;
    else if (closing && el.r < 100e6) return s.t;
    coastStep(s, el.r < 8e6 ? 5 : coastDt(s, phase), phase);
  }
  return null;
}

// Signed closest approach to Earth on the way home (positive = with Earth's spin).
export function predictPerigee(state, phase) {
  const s = { x: state.x, y: state.y, vx: state.vx, vy: state.vy, t: state.t };
  const end = s.t + 8 * 86400;
  while (s.t < end) {
    coastStep(s, SHOOT * coastDt(s, phase), phase);
    const el = elements(s.x, s.y, s.vx, s.vy);
    if (el.r < 90e6 && el.vr < 0) return { signed: el.rp * Math.sign(el.h), t: s.t };
  }
  return null;
}
