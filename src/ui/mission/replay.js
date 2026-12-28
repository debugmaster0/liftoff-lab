import { R_E, R_M, MU_E, MU_M, W_EFF, clamp, lerp } from '../../sim/constants.js';
import { moonAt, elements } from '../../sim/orbits.js';
import { groundPoint } from '../../sim/geo.js';

export const COUNTDOWN = 12;

// Turns the recorded mission into a continuous state for any instant.
export class Replay {
  constructor(result) {
    this.result = result;
    this.samples = result.samples;
    this.events = result.events;
    this.vehicle = result.vehicle;
    this.duration = result.duration;
    this.start = -COUNTDOWN;
    this.end = result.duration + (result.outcome.boom ? 7 : 5);

    this.detached = new Map();
    const n = this.vehicle.stages.length;
    const find = (id, gone) => {
      const s = this.samples.find(gone);
      if (s) this.detached.set(id, s.t);
    };
    for (let i = 0; i < n; i++) find(`stage:${i}`, (s) => s.stage > i);
    if (this.vehicle.boosters) find('booster', (s) => !s.boosters);
    find('fairing', (s) => !s.fairing);
    find('tower', (s) => !s.tower);
    if (this.vehicle.payload.smDry) find('sm', (s) => !s.sm);

    // An explosion either ends the flight, or is one the escape tower pulls the crew out of.
    const booms = this.events.filter((e) => e.id === 'boom');
    const abort = this.events.find((e) => e.id === 'abort' && e.text.includes('tower'));
    this.wreckAt = abort && booms.length && booms[0].t <= abort.t ? booms[0].t : Infinity;
    this.destroyedAt = result.outcome.boom && booms.length ? booms[booms.length - 1].t : Infinity;
    this.padIgnition = this.samples.some((s) => s.t < 2 && s.th > 0);
    this.ascentEnd = this.events.find((e) => ['seco', 'abort', 'boom', 'stuck', 'scrub', 'falling', 'apogee', 'low-perigee', 'orbit'].includes(e.id))?.t ?? this.duration;
  }

  index(t) {
    const a = this.samples;
    let lo = 0;
    let hi = a.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (a[mid].t <= t) lo = mid; else hi = mid - 1;
    }
    return lo;
  }

  at(time) {
    const t = clamp(time, 0, this.duration);
    const i = this.index(t);
    const a = this.samples[i];
    const b = this.samples[Math.min(i + 1, this.samples.length - 1)];
    const dt = b.t - a.t;
    const k = dt > 0 ? clamp((t - a.t) / dt, 0, 1) : 0;
    const s = { ...a, t, clock: time };
    if (dt > 0) {
      // Cubic Hermite: exact enough to follow curved orbits between samples.
      const h1 = k * k * (3 - 2 * k);
      const h2 = k * (1 - k) * (1 - k) * dt;
      const h3 = k * k * (k - 1) * dt;
      s.x = a.x + h1 * (b.x - a.x) + h2 * a.vx + h3 * b.vx;
      s.y = a.y + h1 * (b.y - a.y) + h2 * a.vy + h3 * b.vy;
      for (const key of ['vx', 'vy', 'q', 'g', 'hf', 'hl', 'm', 'fuel', 'bfuel']) s[key] = lerp(a[key], b[key], k);
      if (a.stage !== b.stage) { s.fuel = a.fuel; s.m = a.m; }
      const turn = Math.atan2(Math.sin(b.att - a.att), Math.cos(b.att - a.att));
      s.att = dt > 60 ? Math.atan2(s.vy, s.vx) : a.att + turn * k;
    }
    if (time < 0) {
      s.th = time > -2.5 && this.padIgnition ? 1 : 0;
      s.coreOn = s.th > 0;
      s.boosting = false;
    }

    s.r = Math.hypot(s.x, s.y);
    s.theta = Math.atan2(s.y, s.x);
    s.alt = Math.max(0, s.r - R_E);
    s.body = 'earth';
    const ground = Math.hypot(s.vx + W_EFF * s.y, s.vy - W_EFF * s.x);
    s.speed = s.alt < 140000 ? ground : Math.hypot(s.vx, s.vy);
    s.speedKind = s.alt < 140000 ? 'over the ground' : 'orbital';
    s.gamma = 0;
    let frame = { x: s.x, y: s.y, vx: s.vx, vy: s.vy };
    if (this.result.phase !== null) {
      const m = moonAt(t, this.result.phase);
      s.moon = m;
      const rel = { x: s.x - m.x, y: s.y - m.y, vx: s.vx - m.vx, vy: s.vy - m.vy };
      const d = Math.hypot(rel.x, rel.y);
      if (d < 40e6) {
        s.body = 'moon';
        s.alt = Math.max(0, d - R_M);
        s.speed = Math.hypot(rel.vx, rel.vy);
        s.speedKind = 'past the Moon';
        frame = rel;
      }
    }
    s.frame = frame;
    const r = Math.hypot(frame.x, frame.y);
    s.up = [frame.x / r, frame.y / r];
    s.el = elements(frame.x, frame.y, frame.vx, frame.vy, s.body === 'moon' ? MU_M : MU_E);
    const planar = s.theta - W_EFF * t;
    s.downrange = Math.atan2(Math.sin(planar), Math.cos(planar)) * R_E;
    s.geo = groundPoint(s.theta, t);
    s.index = i;
    return s;
  }

  lastEvent(t) {
    let found = null;
    for (const e of this.events) {
      if (e.t > t) break;
      found = e;
    }
    return found;
  }
  nextEvent(t) {
    return this.events.find((e) => e.t > t + 0.01) || null;
  }

  autoWarp(time, s) {
    if (time < 0) return 1;
    if (time >= this.duration) return 1;
    const slow = ['liftoff', 'stage-sep', 'booster-sep', 'fairing', 'boom', 'tumble', 'abort', 'landed', 'docked', 'splash', 'meco'];
    for (const e of this.events) {
      if (e.t > time + 2.5) break;
      if (e.t > time - 3.5 && slow.includes(e.id)) return 1.4;
    }
    switch (s.phase) {
      case 'IGNITION': case 'ABORT': return 1;
      case 'ASCENT': return time < 12 ? 1 : time < 24 ? 2.2 : time < 200 ? 6.5 : 22;
      case 'POWERED DESCENT': return s.alt < 60 ? 2 : s.alt < 500 ? 5 : s.alt < 2500 ? 12 : 36;
      case 'LUNAR ASCENT': return s.alt < 300 ? 2 : 36;
      case 'ON THE MOON': return 24;
      case 'ENTRY': case 'DESCENT': return s.alt < 60 ? 3 : s.alt < 250 ? 10 : s.chute === 2 ? 50 : s.chute ? 12 : s.hf > 40 ? 18 : 32;
      case 'APPROACH': return 260;
      default:
    }
    if (s.th > 0) return 18;
    const prev = this.lastEvent(time)?.t ?? 0;
    const next = this.nextEvent(time)?.t ?? this.duration;
    return clamp(Math.min((next - time) * 0.85 + 2, (time - prev + 4) * 1.3), 3, 150000);
  }
}
