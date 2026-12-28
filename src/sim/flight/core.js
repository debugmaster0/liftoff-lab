import { G0, MU_E, R_E, R_M, W_EFF, RAD, STATION_ALT, clamp, lerp } from '../constants.js';
import { air } from '../atmosphere.js';
import { WINDS } from '../parts.js';
import { fullState, massOf, dragArea, steering, deltaV } from '../vehicle.js';
import { gravity, coastStep, coastDt, moonAt, elements } from '../orbits.js';
import { groundPoint } from '../geo.js';

// Thrown to end a flight, from however deep in the mission it happens.
export class FlightEnd extends Error {}

export class FlightCore {
  constructor(vehicle, { abortAt = Infinity, assist = false } = {}) {
    this.v = vehicle;
    this.mission = vehicle.design.mission;
    this.abortAt = abortAt;
    this.st = fullState(vehicle);
    this.s = { x: R_E, y: 0, vx: 0, vy: R_E * W_EFF, t: 0 };
    this.phase = null;
    this.gravityPhase = null;
    this.samples = [];
    this.events = [];
    this.lastRec = -Infinity;
    this.phaseName = 'PAD';
    this.att = 0; // direction the nose points, inertial radians
    this.lit = new Set();
    this.igniters = vehicle.stages.map((s) => s.cfg.ign);
    this.burnedFor = vehicle.stages.map(() => 0);
    this.rcsDv = vehicle.payload.cfg.rcs ? 150 : 0;
    this.canAbort = false;
    this.cause = null;
    this.achieved = false;
    this.chute = 0;
    this.live = { th: 0, q: 0, g: 1, hf: 0, thrust: 0 };
    this.heat = 0;
    this.max = { q: 0, g: 1, hf: 0, load: 0, alt: 0, v: 0 };
    this.used = 0; // delta-v delivered
    // Where the vacuum delta-v went. See coach/analyze.js.
    this.ledger = { ascent: { gravity: 0, drag: 0, steer: 0, pressure: 0, gained: 0 }, burns: {}, thrusters: 0, borrowed: 0, spare: null };
    // `assist` is for test flights: when every tank is dry, keep pushing and count what was borrowed.
    this.assist = assist;
    this.lastAcc = 8;
    const a = (this.mission.window ?? 20) * RAD;
    const rs = R_E + STATION_ALT;
    this.station = { a0: a, n: Math.sqrt(MU_E / rs ** 3), r: rs };
  }

  alt() { return Math.hypot(this.s.x, this.s.y) - R_E; }
  el() { return elements(this.s.x, this.s.y, this.s.vx, this.s.vy); }
  mass() { return massOf(this.v, this.st); }
  airVel() { return [this.s.vx + W_EFF * this.s.y, this.s.vy - W_EFF * this.s.x]; }
  stage() { return this.v.stages[this.st.active]; }

  event(id, text, kind = 'info', who = 'FLIGHT') {
    this.events.push({ t: this.s.t, id, text, kind, who });
  }

  record(force = false) {
    const { s, st, v, live } = this;
    const r = Math.hypot(s.x, s.y);
    const h = r - R_E;
    const gap = live.th > 0 ? (s.t < 700 ? 0.5 : 2) : h < 140000 ? 0.5 : Math.min(25, 0.025 * Math.sqrt(r ** 3 / MU_E));
    if (!force && s.t - this.lastRec < gap) return;
    this.lastRec = s.t;
    const stage = v.stages[st.active];
    this.samples.push({
      t: s.t, x: s.x, y: s.y, vx: s.vx, vy: s.vy, m: this.mass(), att: this.att,
      th: live.th, thrust: live.thrust, q: live.q, g: live.g, hf: live.hf, hl: this.heat,
      stage: st.active, boosters: st.boostersOn, boosting: st.boostersOn && st.boost > 0,
      coreOn: !!stage && this.lit.has(st.active) && st.prop[st.active] > 0,
      fairing: st.fairingOn, tower: st.towerOn, sm: st.smOn,
      fuel: stage ? st.prop[st.active] / Math.max(1, stage.propMass) : st.smOn ? st.sm / Math.max(1, v.payload.smProp) : 0,
      bfuel: st.boostersOn ? st.boost / Math.max(1, v.boosters.propMass) : 0,
      chute: this.chute, phase: this.phaseName,
    });
  }

  end(result) {
    this.live.th = 0;
    this.noteSpare();
    this.record(true);
    this.result = result;
    throw new FlightEnd();
  }

  setCause(code, detail = {}) {
    if (!this.cause) this.cause = { code, detail, t: this.s.t };
  }

  // One powered or aerodynamic step (midpoint method).
  step(dt, { thrust = 0, vac = thrust, mdot = 0, dir = [1, 0], cda = null, lift = 0 } = {}) {
    const { s } = this;
    const m0 = this.mass();
    const accel = (x, y, vx, vy, t, m) => {
      let [ax, ay] = gravity(x, y, t, this.gravityPhase);
      let q = 0;
      const gx = ax;
      const gy = ay;
      let nx = (thrust * dir[0]) / m;
      let ny = (thrust * dir[1]) / m;
      let dragX = 0;
      let dragY = 0;
      const r = Math.hypot(x, y);
      const h = r - R_E;
      let rho = 0;
      let va = 0;
      if (h < 180000) {
        const ux = vx + W_EFF * y;
        const uy = vy - W_EFF * x;
        va = Math.hypot(ux, uy);
        const atm = air(h);
        rho = atm.rho;
        q = 0.5 * rho * va * va;
        if (va > 0.1) {
          const area = cda ?? dragArea(this.v, this.st, va / atm.a);
          const drag = (q * area) / m;
          dragX = (-drag * ux) / va;
          dragY = (-drag * uy) / va;
          nx += dragX;
          ny += dragY;
          if (lift) {
            // Perpendicular to the airflow, on the side facing away from Earth.
            const side = -uy * x + ux * y >= 0 ? 1 : -1;
            nx += (drag * lift * side * -uy) / va;
            ny += (drag * lift * side * ux) / va;
          }
        }
      }
      ax += nx; ay += ny;
      return { ax, ay, gx, gy, dragX, dragY, q, rho, va, g: Math.hypot(nx, ny) / G0 };
    };
    const a = accel(s.x, s.y, s.vx, s.vy, s.t, m0);
    const h = dt / 2;
    const vx = s.vx + h * a.ax;
    const vy = s.vy + h * a.ay;
    const b = accel(s.x + h * s.vx, s.y + h * s.vy, vx, vy, s.t + h, Math.max(1, m0 - mdot * h));
    s.x += dt * vx; s.y += dt * vy;
    s.vx += dt * b.ax; s.vy += dt * b.ay;
    s.t += dt;
    const mid = Math.max(1, m0 - mdot * h);
    if (thrust) this.used += (thrust / mid) * dt;
    const { ledger } = this;
    if (this.phaseName === 'ASCENT') {
      // Measured over the ground, so Earth's spin counts as a head start, not a cost.
      let ux = vx + W_EFF * (s.y - h * vy);
      let uy = vy - W_EFF * (s.x - h * vx);
      let sp = Math.hypot(ux, uy);
      if (sp < 1) { [ux, uy] = [s.x, s.y]; sp = Math.hypot(ux, uy); }
      const along = (x, y) => ((x * ux + y * uy) / sp) * dt;
      const push = (thrust / mid) * dt;
      const a = ledger.ascent;
      const pushAlong = along((thrust * dir[0]) / mid, (thrust * dir[1]) / mid);
      a.gravity -= along(b.gx, b.gy);
      a.drag -= along(b.dragX, b.dragY);
      a.steer += push - pushAlong;
      a.pressure += ((vac - thrust) / mid) * dt;
      a.gained += along(b.ax + W_EFF * vy, b.ay - W_EFF * vx);
    } else if (vac) {
      ledger.burns[this.phaseName] = (ledger.burns[this.phaseName] || 0) + (vac / mid) * dt;
    }
    this.live.q = b.q; this.live.g = b.g; this.live.thrust = thrust;
    this.max.q = Math.max(this.max.q, b.q);
    this.max.g = Math.max(this.max.g, b.g);
    return b;
  }

  checkPower() {
    if (this.s.t <= this.v.payload.hours * 3600) return;
    this.event('power', 'We have lost all electrical power. No signal from the spacecraft.', 'bad', 'EECOM');
    this.setCause(this.skipped ? 'skip' : 'power');
    this.end({ where: 'A dead spacecraft, drifting silently', lost: true });
  }

  boil(dt) {
    for (let i = this.st.active; i < this.v.stages.length; i++) {
      const k = this.v.stages[i].boiloff;
      if (k) this.st.prop[i] *= Math.exp((-k * dt) / 3600);
    }
  }

  // Unpowered flight. Returns why it stopped.
  coast(until, stop = null) {
    const { s, live } = this;
    Object.assign(live, { th: 0, q: 0, g: 0, hf: 0, thrust: 0 });
    this.record(true);
    while (s.t < until - 1e-3) {
      let dt = Math.min(coastDt(s, this.gravityPhase), until - s.t);
      const r = Math.hypot(s.x, s.y);
      const vr = (s.x * s.vx + s.y * s.vy) / r;
      // Ease up to the entry interface instead of stepping deep inside it.
      if (vr < 0) dt = Math.min(dt, Math.max(0.5, (r - R_E - 118000) / -vr));
      coastStep(s, dt, this.gravityPhase);
      this.boil(dt);
      const r2 = Math.hypot(s.x, s.y);
      const up = [s.x / r2, s.y / r2];
      this.att = Math.atan2(s.vy, s.vx);
      this.max.alt = Math.max(this.max.alt, r2 - R_E);
      this.checkPower();
      if (r2 - R_E <= 122000 && s.vx * up[0] + s.vy * up[1] < 0) { this.record(true); return 'atmosphere'; }
      if (this.gravityPhase !== null) {
        const m = moonAt(s.t, this.gravityPhase);
        if (Math.hypot(s.x - m.x, s.y - m.y) <= R_M) this.moonImpact();
        if (r2 > 1.2e9) {
          this.setCause('escape');
          this.end({ where: 'Escaped into orbit around the Sun', lost: true });
        }
      }
      this.record();
      if (stop && stop()) { this.record(true); return 'stop'; }
    }
    this.record(true);
    return 'time';
  }

  moonImpact() {
    const m = moonAt(this.s.t, this.gravityPhase);
    const speed = Math.hypot(this.s.vx - m.vx, this.s.vy - m.vy);
    this.event('moon-impact', `Loss of signal. Lunar impact at ${Math.round(speed).toLocaleString()} m/s.`, 'bad', 'FIDO');
    this.setCause('moon-crash', { speed });
    this.end({ where: 'A new crater on the Moon', lost: true, boom: true });
  }

  // Thrust and fuel flow from whatever is lit right now.
  propulsion(throttle, pa = 0) {
    const { v, st } = this;
    const out = { thrust: 0, vac: 0, mdot: 0, core: 0, boost: 0, sm: 0, rcs: false, borrowed: false };
    const s = v.stages[st.active];
    if (s) {
      if (this.lit.has(st.active) && st.prop[st.active] > 0) {
        const th = s.solid ? 1 : throttle;
        out.thrust += s.cfg.n * Math.max(0, s.eng.vac * th - pa * s.eng.exit);
        out.vac += s.vac * th;
        out.core = s.mdot * th;
      }
      if (st.boostersOn && st.boost > 0) {
        const b = v.boosters;
        const th = b.solid ? 1 : throttle;
        out.thrust += b.count * b.cfg.n * Math.max(0, b.eng.vac * th - pa * b.eng.exit);
        out.vac += b.count * b.vac * th;
        out.boost = b.mdot * th;
      }
    } else if (st.smOn && st.sm > 0) {
      out.thrust = v.payload.smThrust * throttle;
      out.sm = out.thrust / (v.payload.smIsp * G0);
    } else if (this.rcsDv > 0) {
      out.thrust = this.mass() * 0.8 * throttle;
      out.rcs = true;
    }
    if (!out.thrust && this.assist && this.dry()) {
      out.thrust = this.mass() * this.lastAcc * throttle;
      out.borrowed = true;
      out.rcs = false;
    }
    if (!out.vac) out.vac = out.thrust;
    out.mdot = out.core + out.sm + (st.boostersOn ? out.boost * v.boosters.count : 0);
    return out;
  }

  consume(p, dt) {
    const { st } = this;
    if (p.core) {
      st.prop[st.active] = Math.max(0, st.prop[st.active] - p.core * dt);
      this.burnedFor[st.active] += dt;
    }
    if (p.boost) st.boost = Math.max(0, st.boost - p.boost * dt);
    if (p.sm) st.sm = Math.max(0, st.sm - p.sm * dt);
    const acc = p.thrust / this.mass();
    if (p.rcs) {
      this.rcsDv = Math.max(0, this.rcsDv - acc * dt);
      this.ledger.thrusters += acc * dt;
    } else if (p.borrowed) {
      this.ledger.borrowed += acc * dt;
      if (this.ledger.borrowed > 20000) {
        this.setCause('dv', { during: 'the mission' });
        this.end({ where: 'Far too little fuel', lost: true });
      }
    } else if (p.thrust) {
      this.lastAcc = clamp(acc, 3, 15);
    }
  }

  // True when no stage or service module has anything left to burn.
  dry() {
    const { v, st } = this;
    if (st.boostersOn && st.boost > 0.5) return false;
    for (let i = st.active; i < v.stages.length; i++) if (st.prop[i] > 0.5) return false;
    return !(st.smOn && st.sm > 0);
  }

  // Delta-v still aboard, noted before anything with fuel in it is thrown away.
  noteSpare() {
    this.ledger.spare ??= deltaV(this.v, this.st).reduce((sum, s) => sum + s.dv, 0);
  }

  // Seconds of thrust to gain `dv`, staging as needed.
  timeFor(dv) {
    const { v, st } = this;
    let m = this.mass();
    let left = dv;
    let time = 0;
    let rate = null;
    const burn = (thrust, mdot, fuel) => {
      if (thrust <= 0 || fuel <= 1 || mdot <= 0 || left <= 0) return;
      const ve = thrust / mdot;
      const possible = ve * Math.log(m / Math.max(1, m - fuel));
      rate = thrust / m;
      if (possible >= left) {
        time += (m * (1 - Math.exp(-left / ve))) / mdot;
        left = 0;
      } else {
        time += fuel / mdot + 3;
        left -= possible;
        m -= fuel;
      }
    };
    for (let i = st.active; i < v.stages.length; i++) {
      const s = v.stages[i];
      let prop = st.prop[i];
      if (i === st.active && st.boostersOn) {
        const b = v.boosters;
        if (st.boost > 0) {
          const t = Math.min(st.boost / b.mdot, prop > 0 ? prop / s.mdot : Infinity);
          const fuel = b.count * b.mdot * t + (prop > 0 ? s.mdot * t : 0);
          burn(b.count * b.vac + (prop > 0 ? s.vac : 0), b.count * b.mdot + (prop > 0 ? s.mdot : 0), fuel);
          prop = Math.max(0, prop - s.mdot * t);
        }
        if (left > 0) m -= b.count * b.dry;
      }
      burn(s.vac, s.mdot, prop);
      if (left > 0) m -= s.dry;
    }
    if (st.smOn && st.sm > 0) burn(v.payload.smThrust, v.payload.smThrust / (v.payload.smIsp * G0), st.sm);
    if (left > 0) time += left / (this.assist ? this.lastAcc : Math.max(rate || 3, 0.5));
    return time;
  }

  canSteer(h = 1e6) {
    const s = this.stage();
    if (this.assist && this.dry()) return true;
    if (!s) return (this.st.smOn && this.st.sm > 0) || this.v.payload.cfg.rcs;
    if (s.cfg.gimbal > 0) return true;
    if (this.st.boostersOn && this.st.boost > 0 && this.v.boosters.cfg.gimbal > 0) return true;
    return h > 35000 && this.v.payload.cfg.rcs;
  }

  wind(h) {
    const w = WINDS[this.mission.wind];
    return lerp(w.surface, w.jet, Math.exp(-(((h - 11000) / 6000) ** 2)));
  }

  stability(thrust, q) {
    const [ux, uy] = this.airVel();
    const angle = clamp(Math.atan2(0.6 * this.wind(this.alt()), Math.max(25, Math.hypot(ux, uy))), 0, 0.25) + 0.017;
    return steering(this.v, this.st, { q, thrust, windAngle: angle });
  }

  place() {
    const g = groundPoint(Math.atan2(this.s.y, this.s.x), this.s.t);
    let angle = Math.atan2(this.s.y, this.s.x) - W_EFF * this.s.t;
    angle = Math.atan2(Math.sin(angle), Math.cos(angle));
    return { ...g, downrange: Math.abs(angle) * R_E };
  }
}
