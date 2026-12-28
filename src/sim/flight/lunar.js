import { MU_E, MU_M, R_E, R_M, W_M, ENTRY_ALT, RAD, clamp } from '../constants.js';
import { elements, moonAt, relMoon, coastStep, coastDt, period, timeToApsis, predictPerilune, predictPerigee, timeOfPerilune } from '../orbits.js';
import { Orbital, entryAngle } from './orbital.js';

const TLI_APOGEE = 430000e3;

export class Lunar extends Orbital {
  rel() { return relMoon(this.s, this.phase); }
  elM() { const m = this.rel(); return elements(m.x, m.y, m.vx, m.vy, MU_M); }

  translunar() {
    const { s } = this;
    this.coast(s.t + 1500);
    if (!this.raiseApogee('Translunar injection', TLI_APOGEE)) return false;
    if (this.el().e >= 1) {
      this.setCause(this.solidOvershoot ? 'solid' : 'escape');
      return false;
    }
    const flyby = this.mission.target === 'flyby';
    if (!this.aimAtMoon(R_M + (flyby ? 250000 : 110000))) {
      this.setCause('missed-moon');
      return false;
    }
    this.gravityPhase = this.phase;
    this.event('tli', 'Go for the Moon. We are on a translunar path.', 'ok', 'FIDO');
    this.phaseName = 'TRANSLUNAR';
    return true;
  }

  // The launch window: choose where the Moon must be so that we meet it.
  aimAtMoon(perilune) {
    const { s } = this;
    const el = this.el();
    const k = el.v * el.v - MU_E / el.r;
    const rv = s.x * s.vx + s.y * s.vy;
    const apo = Math.atan2(-(k * s.y - rv * s.vy), -(k * s.x - rv * s.vx));
    const at = (deg) => {
      const phase = apo + deg * RAD - W_M * s.t;
      return { phase, deg, ...predictPerilune(s, phase) };
    };
    const miss = (p) => p.signed + perilune;
    const found = [];
    let prev = at(-115);
    for (let deg = -113; deg <= 10; deg += 2) {
      const cur = at(deg);
      if (miss(prev) * miss(cur) < 0 && Math.abs(prev.signed) + Math.abs(cur.signed) < 9e7) {
        let a = prev;
        let b = cur;
        for (let i = 0; i < 26; i++) {
          if (Math.min(Math.abs(miss(a)), Math.abs(miss(b))) < 4000) break;
          const mid = at((a.deg + b.deg) / 2);
          if (miss(a) * miss(mid) <= 0) b = mid; else a = mid;
        }
        const best = Math.abs(miss(a)) < Math.abs(miss(b)) ? a : b;
        if (Math.abs(miss(best)) < 200000) found.push(best);
      }
      prev = cur;
    }
    if (!found.length) return false;
    found.sort((a, b) => a.t - b.t);
    this.phase = found[0].phase;
    return true;
  }

  driftInDeepSpace() {
    const result = this.coast(this.s.t + 8 * 86400);
    if (result === 'atmosphere') return this.descend();
    const el = this.elM();
    if (el.energy < 0 && el.r < 66e6) this.end({ where: 'Stuck in orbit around the Moon', stranded: true });
    this.end({ where: 'Drifting between Earth and the Moon', lost: true });
  }

  flyby() {
    const { s } = this;
    const t = timeOfPerilune(s, this.phase);
    if (t === null) { this.setCause('missed-moon'); return false; }
    this.coast(t);
    const el = this.elM();
    this.event('perilune', `Behind the Moon, ${Math.round((el.r - R_M) / 1000)} kilometers above the far side.`, 'ok', 'CAPCOM');
    this.phaseName = 'FAR SIDE';
    this.coast(s.t + 3 * 3600);
    return true;
  }

  lunarOrbit() {
    const { s } = this;
    const t = timeOfPerilune(s, this.phase);
    if (t === null) { this.setCause('missed-moon'); return false; }
    const probe = { ...s };
    while (probe.t < t) coastStep(probe, Math.min(coastDt(probe, this.phase), t - probe.t + 0.01), this.phase);
    const m = relMoon(probe, this.phase);
    const r = Math.hypot(m.x, m.y);
    const need = Math.hypot(m.vx, m.vy) - Math.sqrt(MU_M / r);
    this.coast(Math.max(s.t + 1, t - this.timeFor(need) / 2));
    this.event('loi', 'Approaching the Moon. Go for orbit insertion.', 'info', 'RETRO');
    const ok = this.burn('Lunar orbit insertion', () => {
      const q = this.rel();
      const d = Math.hypot(q.x, q.y);
      const vc = Math.sqrt(MU_M / d);
      const gx = (q.y / d) * vc - q.vx;
      const gy = (-q.x / d) * vc - q.vy;
      const rem = Math.hypot(gx, gy);
      return { dir: [gx / rem, gy / rem], rem: rem < 0.7 ? 0 : rem };
    });
    const el = this.elM();
    if (el.e < 1 && el.rp > R_M + 8000 && el.ra < 25e6) {
      this.event('lunar-orbit', 'The Moon has us. Lunar orbit confirmed.', 'ok', 'FIDO');
      this.phaseName = 'LUNAR ORBIT';
      this.coast(s.t + (ok ? 0.6 : 0.4) * period(el.a, MU_M));
      return true;
    }
    this.setCause('no-capture');
    return false;
  }

  land() {
    const { s, v, st, live } = this;
    const low = R_M + 16000;
    const lowered = this.burn('Descent orbit', () => {
      const q = this.rel();
      const e = elements(q.x, q.y, q.vx, q.vy, MU_M);
      const want = Math.sqrt(((2 * MU_M) / e.r) * (low / (e.r + low)));
      return { dir: [-q.vx / e.v, -q.vy / e.v], rem: e.rp <= low ? 0 : Math.max(0, e.v - want) };
    });
    if (!lowered && this.elM().rp > low + 20000) return false;
    const orbit = this.elM();
    this.coast(s.t + Math.max(1, timeToApsis(orbit, false, MU_M) - 20));
    this.event('pdi', 'Go for powered descent.', 'info', 'GNC');
    this.phaseName = 'POWERED DESCENT';
    this.lit.delete(st.active);

    let announced = false;
    let dry = false;
    const start = s.t;
    for (;;) {
      const q = this.rel();
      const r = Math.hypot(q.x, q.y);
      const h = r - R_M;
      const ux = q.x / r;
      const uy = q.y / r;
      const vr = q.vx * ux + q.vy * uy;
      const vt = q.vy * ux - q.vx * uy;
      const speed = Math.hypot(vr, vt);
      if (h <= 0.5 && vr <= 0) return this.lunarTouchdown(speed, ux, uy);
      if (s.t - start > 3000) { this.setCause('weak'); return false; }

      let stage = v.stages[st.active];
      if (stage && st.prop[st.active] <= 0.5) {
        this.dropStage();
        this.settle(1);
        continue;
      }
      if (stage && !dry && !this.lit.has(st.active) && !this.ignite()) {
        const e = this.ignitionError;
        if (e.boom) this.breakup(e.code, e.detail);
        this.setCause(e.code, e.detail);
        dry = true;
      }
      let full = this.propulsion(1);
      if (full.rcs && this.assist) {
        this.rcsDv = 0;
        full = this.propulsion(1);
      }
      if (full.rcs || !full.thrust) {
        // Attitude thrusters are far too weak to land on.
        if (!dry) {
          this.setCause('dv', { during: 'the landing' });
          this.event('dry', 'Descent engine is out of fuel!', 'bad', 'BOOSTER');
        }
        dry = true;
        full = { thrust: 0, mdot: 0 };
      }
      const max = dry ? 0 : full.thrust / this.mass();
      const weight = MU_M / (r * r) - (vt * vt) / r;
      let upward;
      let side;
      if (Math.abs(vt) > 25) {
        const T = Math.max(3, this.timeFor(Math.abs(vt)) * 1.06);
        upward = T > 15 ? (6 * (1800 - h)) / (T * T) - (4 * vr) / T + weight : weight + (-25 - vr) * 0.2;
        upward = clamp(upward, -0.25 * max, 0.92 * max);
        side = -Math.sign(vt) * Math.sqrt(Math.max(0, max * max - upward * upward));
      } else {
        const want = -clamp(0.075 * h, 1.6, Math.max(2, Math.sqrt(Math.max(0, (max - 1.62) * h))));
        upward = clamp(weight + (Math.max(want, -70) - vr) * 0.7, 0, max);
        const room = Math.sqrt(Math.max(0, max * max - upward * upward));
        side = clamp(-vt * 0.5, -room, room);
        if (!announced && h < 2500) {
          announced = true;
          this.event('final', 'Final descent. Picking up some dust.', 'ok', 'CAPCOM');
        }
      }
      const mag = Math.hypot(upward, side);
      const dir = mag > 1e-3 ? [(ux * upward - uy * side) / mag, (uy * upward + ux * side) / mag] : [ux, uy];
      if (mag > 1e-3) this.att = Math.atan2(dir[1], dir[0]);
      const th = max ? (stage?.solid ? 1 : clamp(mag / max, 0, 1)) : 0;
      const p = dry ? { thrust: 0, mdot: 0 } : this.propulsion(th);
      let dt = h < 300 ? 0.1 : 0.25;
      if (p.core) dt = Math.min(dt, Math.max(0.01, st.prop[st.active] / p.core));
      live.th = th;
      this.step(dt, { thrust: p.thrust, mdot: p.mdot, dir });
      this.consume(p, dt);
      if (stage) this.engineHealth();
      this.record();
    }
  }

  lunarTouchdown(speed, ux, uy) {
    const { s } = this;
    this.cutoff();
    if (speed > 7) {
      this.setCause('moon-crash', { speed });
      this.event('boom', `Impact at ${Math.round(speed)} m/s.`, 'bad', 'FIDO');
      this.end({ where: 'A new crater on the Moon', lost: true, boom: true, speed });
    }
    if (!this.v.payload.cfg.legs) {
      this.setCause('no-legs');
      this.event('boom', 'Soft touchdown, but with no legs it is tipping over!', 'bad', 'GNC');
      this.end({ where: 'Lying on its side on the Moon', lost: true });
    }
    this.event('landed', 'Contact light. We have landed on the Moon!', 'ok', 'CAPCOM');
    this.phaseName = 'ON THE MOON';
    this.att = Math.atan2(uy, ux);
    this.surface = [ux, uy];
    for (let i = 0; i < 12; i++) {
      s.t += 20;
      this.holdOnMoon();
      this.record(true);
    }
    return true;
  }

  holdOnMoon() {
    const m = moonAt(this.s.t, this.phase);
    const [ux, uy] = this.surface;
    Object.assign(this.s, { x: m.x + ux * (R_M + 1), y: m.y + uy * (R_M + 1), vx: m.vx, vy: m.vy });
    this.live.g = 0.17;
  }

  moonAscent() {
    const { s, v, st, live } = this;
    this.event('moon-liftoff', 'Engine arm, ascent. Leaving the Moon.', 'info', 'CAPCOM');
    this.phaseName = 'LUNAR ASCENT';
    const target = 45000;
    const start = s.t;
    for (;;) {
      const q = this.rel();
      const r = Math.hypot(q.x, q.y);
      const h = r - R_M;
      const ux = q.x / r;
      const uy = q.y / r;
      const vr = q.vx * ux + q.vy * uy;
      const back = q.vx * uy - q.vy * ux; // speed in the clockwise direction
      if (back >= Math.sqrt(MU_M / r) && h > 9000) {
        this.cutoff();
        this.event('moon-orbit', 'Back in lunar orbit. Computing the burn for home.', 'ok', 'FIDO');
        this.phaseName = 'LUNAR ORBIT';
        this.record(true);
        return true;
      }
      if ((h < -3 && vr < 0) || s.t - start > 2500) {
        if (h < 0) this.moonImpact();
        this.setCause('weak');
        return false;
      }
      const stage = v.stages[st.active];
      if (stage && st.prop[st.active] <= 0.5) {
        this.dropStage();
        this.settle(1);
        continue;
      }
      if (stage && !this.lit.has(st.active) && !this.ignite()) {
        const e = this.ignitionError;
        if (e.boom) this.breakup(e.code, e.detail);
        this.setCause(e.code, e.detail);
        this.end({ where: 'Stranded on the Moon', stranded: true });
      }
      let p = this.propulsion(1);
      if (p.rcs && this.assist) {
        this.rcsDv = 0;
        p = this.propulsion(1);
      }
      if (p.rcs || !p.thrust) {
        this.setCause('dv', { during: 'leaving the Moon' });
        if (h < 100) this.end({ where: 'Stranded on the Moon', stranded: true });
        return false;
      }
      const acc = p.thrust / this.mass();
      if (acc < 1.62 && h < 5) {
        this.setCause('weak');
        this.end({ where: 'Stranded on the Moon', stranded: true });
      }
      let sp = 1;
      if (h > 400) {
        const T = Math.max(3, this.timeFor(Math.max(5, Math.sqrt(MU_M / r) - back)) * 1.05);
        const weight = MU_M / (r * r) - (back * back) / r;
        const up = T > 14 ? (6 * (target - h)) / (T * T) - (4 * vr) / T + weight : -vr / Math.max(2, T) + weight;
        sp = clamp(up / acc, -0.4, 0.95);
      }
      const cp = Math.sqrt(Math.max(0, 1 - sp * sp));
      const dir = [ux * sp + uy * cp, uy * sp - ux * cp];
      this.att = Math.atan2(dir[1], dir[0]);
      live.th = 1;
      this.step(0.25, { thrust: p.thrust, mdot: p.mdot, dir });
      this.consume(p, 0.25);
      this.record();
    }
  }

  entryRadius() {
    return (R_E + ENTRY_ALT) * Math.cos(clamp(entryAngle(11000) + this.mission.entry, 0.6, 20) * RAD);
  }

  transearth() {
    const { s } = this;
    const el = this.elM();
    const P = period(el.a, MU_M);
    const vinf = 900;
    const rEntry = R_E + ENTRY_ALT;
    const k = this.entryRadius();
    // Perigee that gives the wanted angle at 122 km on a Moon-return orbit.
    const ve2 = 2 * MU_E * (1 / rEntry - 1 / 3.9e8);
    const h2 = k * k * ve2;
    const target = h2 / MU_E / (1 + Math.sqrt(Math.max(0, 1 + (2 * (ve2 / 2 - MU_E / rEntry) * h2) / (MU_E * MU_E))));
    const track = [];
    const probe = { ...s };
    while (probe.t < s.t + P + 900) {
      track.push({ ...probe });
      coastStep(probe, P / 120, this.phase);
    }
    const test = (state) => {
      const m = relMoon(state, this.phase);
      const speed = Math.hypot(m.vx, m.vy);
      const add = Math.sqrt(vinf * vinf + (2 * MU_M) / Math.hypot(m.x, m.y)) - speed;
      const after = { ...state, vx: state.vx + (m.vx / speed) * add, vy: state.vy + (m.vy / speed) * add };
      const result = predictPerigee(after, this.phase);
      return result && { state, add, ...result };
    };
    const lead = this.timeFor(1000) / 2 + 30;
    const options = [];
    let prev = null;
    for (const state of track) {
      if (state.t < s.t + lead) continue;
      const cur = test(state);
      if (cur && prev && (prev.signed - target) * (cur.signed - target) < 0) {
        let a = prev;
        let b = cur;
        for (let i = 0; i < 14; i++) {
          const midState = { ...a.state };
          coastStep(midState, (b.state.t - a.state.t) / 2, this.phase);
          const mid = test(midState);
          if (!mid) break;
          if ((a.signed - target) * (mid.signed - target) <= 0) b = mid; else a = mid;
        }
        options.push(Math.abs(a.signed - target) < Math.abs(b.signed - target) ? a : b);
      }
      prev = cur;
    }
    options.sort((a, b) => a.t - b.t);
    const plan = options.find((o) => Math.abs(o.signed - target) < 5e6);
    if (!plan) { this.setCause('missed-earth'); return false; }
    this.coast(Math.max(s.t + 1, plan.state.t - this.timeFor(plan.add) / 2));
    const left = this.burn('Trans-Earth injection', () => {
      const q = this.rel();
      const speed = Math.hypot(q.vx, q.vy);
      const want = Math.sqrt(vinf * vinf + (2 * MU_M) / Math.hypot(q.x, q.y));
      return { dir: [q.vx / speed, q.vy / speed], rem: want - speed };
    });
    if (!left) return false;
    this.event('tei', 'We are on our way home.', 'ok', 'CAPCOM');
    this.phaseName = 'COMING HOME';
    return true;
  }

  // Two small course corrections, then entry.
  homeFromMoon() {
    const { s } = this;
    this.phaseName = 'COMING HOME';
    const first = this.coast(s.t + 4 * 86400, () => this.elM().r > 7e7);
    if (first === 'atmosphere') return this.descend();
    this.correctCourse();
    const second = this.coast(s.t + 7 * 86400, () => {
      const el = this.el();
      return el.vr < 0 && el.r < 1.4e8;
    });
    if (second === 'atmosphere') return this.descend();
    this.correctCourse();
    this.phaseName = 'COMING HOME';
    this.descend();
  }

  correctCourse() {
    const { s } = this;
    const el = this.el();
    const k = this.entryRadius();
    const rEntry = R_E + ENTRY_ALT;
    const inside = el.vr * el.vr + 2 * MU_E * (1 / rEntry - 1 / el.r);
    if (inside <= 0 || el.r <= k) return;
    const want = Math.sqrt((k * k * inside) / (el.r * el.r - k * k));
    const add = want - el.h / el.r;
    this.nudge('Course correction', (-s.y / el.r) * add, (s.x / el.r) * add);
  }
}
