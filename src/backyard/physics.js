import { air } from '../sim/atmosphere.js';

export const G = 9.80665;
export const PA = 101325;
export const PSI = 6894.76;

export const NOSES = {
  none:  { name: 'None (bare end)', cd: 0.85, cp: 0.3, mass: 0, len: 0.4 },
  party: { name: 'Paper cone', cd: 0.48, cp: 0.66, mass: 0.012, len: 1.3 },
  ball:  { name: 'Half a tennis ball', cd: 0.4, cp: 0.42, mass: 0.028, len: 0.5 },
  ogive: { name: 'Smooth molded cone', cd: 0.34, cp: 0.47, mass: 0.03, len: 2.2 },
};

// Simplified Barrowman stability for a nose, a tube and fins at the tail. x runs from the tip.
export function stability({ d, length, noseLen, nose, fins, finSize, masses }) {
  let m = 0;
  let mx = 0;
  for (const [mass, x] of masses) { m += mass; mx += mass * x; }
  const cg = mx / m;
  let cn = 2;
  let cnx = 2 * noseLen * NOSES[nose].cp;
  // A short fat tube makes some lift near its middle when tilted.
  const body = (0.25 * length) / d / 4;
  cn += body;
  cnx += body * length * 0.5;
  if (fins >= 2) {
    const span = finSize * d;
    const r = d / 2;
    const c = ((1 + r / (span + r)) * 4 * fins * (span / d) ** 2) / (1 + Math.sqrt(1 + 2));
    cn += c;
    cnx += c * (length - span * 0.45);
  }
  const cp = cnx / cn;
  return { cg, cp, margin: (cp - cg) / d };
}

/*
 * A small point-mass rocket in a vertical plane.
 *   motor(dt, height) returns { F, mdot, fuel } and keeps its own state. F = 0 with done = true means burned out.
 *   chute: { area, delay, at } deploys `delay` seconds after burnout, or at apogee when delay is null.
 */
export function flight({ dry, load = 0, area, cd, motor, angle = 0, rail = 0.5, chute = null, stable = true, maxQ = Infinity }) {
  const tilt = (angle * Math.PI) / 180;
  let t = 0;
  let x = 0;
  let y = 0;
  let vx = 0;
  let vy = 0;
  let fuel = load;
  let burnout = null;
  let open = null;
  let torn = false;
  let broken = null;
  let spin = 0;
  let dir = [Math.sin(tilt), Math.cos(tilt)];
  let next = 0;
  let off = false;
  let railSpeed = null;
  const samples = [];
  const events = [];
  const max = { h: 0, v: 0, a: 0, q: 0, openSpeed: 0, apogee: null };
  const event = (id, text, kind = 'ok') => events.push({ t, id, text, kind });
  let out = { F: 0, mdot: 0, left: 1 };

  while (t < 900) {
    const powered = burnout === null;
    const dt = powered ? 0.002 : open !== null && t - open > 1 ? 0.02 : 0.006;
    const atm = air(y);
    if (powered) {
      out = motor(dt, y);
      fuel = Math.max(0, fuel - out.mdot * dt);
      if (out.done) {
        burnout = t;
        out = { F: 0, mdot: 0, left: 0, done: true };
        if (off) event('burnout', 'Out of push. Coasting on momentum.');
      }
    }
    const m = dry + fuel;
    const v = Math.hypot(vx, vy);
    const q = 0.5 * atm.rho * v * v;
    max.q = Math.max(max.q, q);

    if (off && !stable && y > 0.3) {
      spin += dt * (2.5 + v * 0.25);
      dir = [Math.sin(tilt + spin), Math.cos(tilt + spin)];
    } else if (off && Math.hypot(x, y) > rail && v > 1 && open === null) {
      dir = [vx / v, vy / v];
    }
    if (!broken && q > maxQ) {
      broken = { q, v };
      stable = false;
      event('shred', 'The airframe shredded.', 'bad');
    }

    let cda = cd * area * (!stable && off ? 3.5 : 1);
    const mach = v / atm.a;
    if (mach > 0.8) cda *= mach < 1.1 ? 1 + (mach - 0.8) * 3 : Math.max(1.2, 1.9 - (mach - 1.1) * 0.3);
    if (open !== null && !torn) cda += chute.area * Math.min(1, (t - open) / 0.4) * 1.3;
    const drag = 0.5 * atm.rho * v * cda;
    const F = powered ? out.F : 0;
    let ax = (F * dir[0]) / m - (drag * vx) / m;
    let ay = (F * dir[1]) / m - G - (drag * vy) / m;

    if (!off) {
      if (ax * dir[0] + ay * dir[1] > 0 && F > 0) {
        off = true;
        event('liftoff', 'Liftoff!');
      } else {
        ax = 0;
        ay = 0;
        if (!powered || t > 12) break;
      }
    }
    // The launch rail cancels sideways motion until the rocket leaves it.
    if (off && Math.hypot(x, y) < rail) {
      const along = ax * dir[0] + ay * dir[1];
      ax = along * dir[0];
      ay = along * dir[1];
    } else if (off && railSpeed === null) {
      railSpeed = v;
    }
    max.a = Math.max(max.a, Math.abs(F - drag * v) / m / G);

    if (t >= next) {
      samples.push({ t, x, y, vx, vy, F, left: out.left ?? 0, p: out.p, chute: open !== null && !torn, att: Math.atan2(dir[0], dir[1]), broken: !!broken });
      next = t + (powered ? 0.01 : t < 8 ? 0.03 : 0.2);
    }
    const rising = vy > 0;
    vx += ax * dt;
    vy += ay * dt;
    x += vx * dt;
    y += vy * dt;
    t += dt;
    max.h = Math.max(max.h, y);
    max.v = Math.max(max.v, Math.hypot(vx, vy));
    if (off && rising && vy <= 0 && max.apogee === null) {
      max.apogee = t;
      event('apogee', `Top of the climb: ${Math.round(y * 10) / 10} m.`);
    }
    if (chute && open === null && burnout !== null && off && !broken) {
      const now = chute.delay === null || chute.delay === undefined ? max.apogee !== null : t >= burnout + chute.delay;
      if (now) {
        open = t;
        max.openSpeed = Math.hypot(vx, vy);
        if (max.openSpeed > chute.limit) {
          torn = true;
          event('torn', `Parachute tore off at ${Math.round(max.openSpeed)} m/s.`, 'bad');
        } else {
          event('chute', 'Parachute out.');
        }
      }
    }
    if (off && y <= 0 && (vy < 0 || !powered)) {
      y = 0;
      break;
    }
  }

  const impact = Math.hypot(vx, vy);
  samples.push({ t, x, y: Math.max(0, y), vx: 0, vy: 0, F: 0, left: out.left ?? 0, chute: open !== null && !torn, att: Math.atan2(dir[0], dir[1]), broken: !!broken, landed: true });
  if (off) event('landed', `Down at ${impact.toFixed(1)} m/s, ${Math.round(Math.abs(x))} m away.`, impact > 9 ? 'warn' : 'ok');
  return { samples, events, max, impact, off, broken, torn, railSpeed, range: Math.abs(x), duration: t };
}

/*
 * A bottle pushing liquid out with gas pressure. `gas` is the moles of gas in the headspace.
 * `fizz(t)` optionally returns moles per second still coming out of solution.
 */
export function bottleMotor({ volume, liquid, rho, gas, temp = 293, gamma, opening, fizz = null }) {
  const A = (Math.PI * opening * opening) / 4;
  const R = 8.314;
  let n = gas;
  let water = liquid;
  let T = temp;
  let t = 0;
  return (dt) => {
    t += dt;
    const space = volume - water;
    if (fizz) n += fizz(t) * dt;
    const p = (n * R * T) / space;
    const over = p - PA;
    const left = water / Math.max(1e-9, liquid);
    if (over < 1500) return { F: 0, mdot: 0, done: true, left, p };
    if (water > 1e-6) {
      const ve = Math.sqrt((2 * over) / rho) * 0.95;
      const mdot = rho * A * ve * 0.95;
      const dV = Math.min(water, (mdot / rho) * dt);
      water -= dV;
      T *= (space / (space + dV)) ** (gamma - 1); // the gas cools as it expands
      return { F: mdot * ve, mdot, left: water / liquid, p };
    }
    // Only gas left: one last puff.
    const choked = Math.min(1, over / PA);
    const mdot = (0.68 * p * A * Math.sqrt(choked)) / Math.sqrt((R * T) / 0.029);
    n = Math.max(0, n - (mdot * dt) / 0.029);
    return { F: over * A * 1.1, mdot: 0, left: 0, p };
  };
}

// Constant thrust with a short tail-off, as on a hobby motor.
export function steadyMotor({ thrust, burn, propellant }) {
  let t = 0;
  return (dt) => {
    t += dt;
    if (t >= burn) return { F: 0, mdot: 0, done: true, left: 0 };
    const shape = t < burn * 0.12 ? 1.5 : t > burn * 0.9 ? 0.55 : 0.985;
    return { F: thrust * shape, mdot: (propellant / burn) * shape, left: 1 - t / burn };
  };
}
