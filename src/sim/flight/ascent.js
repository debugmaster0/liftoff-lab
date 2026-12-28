import { G0, MU_E, R_E, W_EFF, RAD, clamp, lerp } from '../constants.js';
import { air } from '../atmosphere.js';
import { massOf } from '../vehicle.js';
import { Entry } from './entry.js';

export class Ascent extends Entry {
  padCheck() {
    const { v } = this;
    const b = v.boosters;
    this.record(true);
    this.canAbort = true;
    if (!this.ignite()) this.padFailure();
    if (b) {
      const fail = (code, detail, boom = false) => {
        this.ignitionError = { code, detail: { ...detail, stage: 'booster' }, boom };
        this.padFailure();
      };
      if (!b.prop.works) fail(b.prop.code, { reason: b.prop.reason, mix: b.prop.label });
      if (!b.fits) fail('engines-fit', {}, true);
      if (b.needsIgniter && b.cfg.ign < 1) fail('igniters', {});
      if (b.eng.pe < 0.3 * 101325) fail('nozzle', { pe: b.eng.pe, pa: 101325 }, true);
    }
  }

  padFailure() {
    const e = this.ignitionError;
    if (e.boom) {
      this.live.th = 1;
      for (let i = 0; i < 3; i++) { this.s.t += 1; this.record(true); }
      this.breakup(e.code, e.detail);
    }
    this.setCause(e.code, e.detail);
    this.event('scrub', 'No ignition. We are safing the vehicle on the pad.', 'bad', 'FLIGHT');
    for (let i = 0; i < 6; i++) { this.s.t += 1; this.record(true); }
    this.end({ where: 'Still on the launch pad', safe: true, pad: true });
  }

  liftoff() {
    const { s, st, v } = this;
    this.phaseName = 'IGNITION';
    this.att = 0;
    for (;;) {
      const p = this.propulsion(1, 101325);
      const twr = p.thrust / (this.mass() * G0);
      if (twr > 1.02) break;
      if (s.t > 12) {
        this.setCause('no-liftoff', { twr, thrust: p.thrust, mass: this.mass() });
        this.event('scrub', 'All engines running, and we are not moving. Shutdown.', 'bad', 'BOOSTER');
        this.lit.clear();
        if (st.boostersOn && v.boosters.solid && st.boost > 0) this.breakup('no-liftoff', { twr });
        this.live.th = 0; this.live.thrust = 0;
        for (let i = 0; i < 4; i++) { s.t += 1; this.record(true); }
        this.end({ where: 'Still on the launch pad', safe: true, pad: true });
      }
      this.live.th = 1; this.live.thrust = p.thrust;
      this.consume(p, 0.5);
      s.t += 0.5;
      const a = W_EFF * 0.5;
      [s.x, s.y] = [s.x * Math.cos(a) - s.y * Math.sin(a), s.x * Math.sin(a) + s.y * Math.cos(a)];
      [s.vx, s.vy] = [s.vx * Math.cos(a) - s.vy * Math.sin(a), s.vx * Math.sin(a) + s.vy * Math.cos(a)];
      this.engineHealth();
      if (s.t >= this.abortAt) { this.setCause('abort'); this.bailOut(); }
      this.record();
    }
    this.event('liftoff', 'Liftoff! We have liftoff.', 'ok', 'LAUNCH');
  }

  // Upper stages with little thrust need a higher, lofted climb.
  turnHeight() {
    const { v, st } = this;
    let twr = 1;
    if (v.stages.length > 1) {
      const upper = { ...st, prop: [...st.prop], active: 1, boostersOn: false, fairingOn: true };
      twr = v.stages[1].vac / (massOf(v, upper) * G0);
    }
    return 70000 * (1 + clamp((0.95 - twr) / 0.95, 0, 0.8)) * this.mission.turn;
  }

  ascend(targetAlt, hop = false) {
    const { s, st, v, mission, live } = this;
    const p = v.payload;
    const turn = this.turnHeight();
    const said = {};
    const say = (id, test, text, who = 'FIDO', kind = 'info') => {
      if (!said[id] && test) { said[id] = true; this.event(id, text, kind, who); }
    };
    let closed = false;
    let tick = 0;
    let qPeak = 0;
    let solidDone = false;
    let lastDir = this.heading(90);
    this.phaseName = 'ASCENT';

    for (;;) {
      if (s.t >= this.abortAt) { this.setCause('abort'); this.bailOut(); }
      const r = Math.hypot(s.x, s.y);
      const h = r - R_E;
      const ux = s.x / r;
      const uy = s.y / r;
      const vr = s.vx * ux + s.vy * uy;
      const vt = s.vy * ux - s.vx * uy;
      const [ax, ay] = this.airVel();
      const va = Math.hypot(ax, ay);
      const atm = air(h);
      this.max.alt = Math.max(this.max.alt, h);
      this.max.v = Math.max(this.max.v, Math.hypot(s.vx, s.vy));

      if (h < -2) {
        this.setCause('fell', { speed: va });
        this.breakup('fell');
      }

      if (st.boostersOn && !this.hung && st.boost <= 0.5) {
        this.dropBoosters();
        if (this.hung) this.setCause('separation', { stage: 'booster' });
      }
      let stage = v.stages[st.active];
      if (stage && st.prop[st.active] <= 0.5 && !(st.boostersOn && st.boost > 0.5)) {
        const last = st.active === v.stages.length - 1;
        const empty = last && !(st.smOn && st.sm > 0 && !hop);
        if (empty && this.assist && !this.borrowing) {
          const el = this.el();
          this.borrowing = hop ? el.ra - R_E < 102000 : el.rp - R_E < 120000;
        }
        if (empty && this.borrowing) {
          this.lit.delete(st.active);
        } else if (empty) {
          this.event('meco', 'Engine cutoff. Propellant depleted.', solidDone ? 'ok' : 'warn', 'BOOSTER');
          this.cutoff();
          if (solidDone) return true;
          return this.outOfFuel(hop);
        }
        if (!empty) {
          this.event('meco', `Stage ${st.active + 1} engine cutoff.`, 'ok', 'BOOSTER');
          this.dropStage();
          this.settle(st.active < v.stages.length ? 2.5 : 1);
          if (!this.ignite()) {
            const e = this.ignitionError;
            if (e.boom) this.breakup(e.code, e.detail);
            this.setCause(e.code, e.detail);
            return false;
          }
          continue;
        }
      }
      stage = v.stages[st.active];

      // Throttle
      let th = 1;
      const full = this.propulsion(1, atm.p);
      if (full.thrust / (this.mass() * G0) > mission.gLimit) {
        th = clamp((mission.gLimit * this.mass() * G0) / full.thrust, 0.3, 1);
      }
      if (mission.bucket) {
        const qNow = 0.5 * atm.rho * va * va;
        if (qNow > 0.6 * v.qLimit) th = Math.min(th, lerp(1, 0.5, clamp((qNow / v.qLimit - 0.6) / 0.25, 0, 1)));
      }
      const prop = this.propulsion(th, atm.p);
      if (!prop.thrust) {
        if (!stage && st.smOn) return this.outOfFuel(hop);
        if (stage && !this.lit.has(st.active) && !this.borrowing) return false;
      }

      // Guidance
      let dir;
      const steerable = this.canSteer(h);
      if (!steerable) {
        dir = va > 25 && h < 70000 ? [ax / va, ay / va] : lastDir;
        if (h > 35000) say('no-steer', true, 'No steering authority. We cannot turn the vehicle.', 'GNC', 'warn');
      } else if (hop) {
        dir = this.heading(h < 300 ? 90 : clamp(87 - (mission.turn < 1 ? (1 - mission.turn) * 30 : 0), 60, 90));
      } else if (h < 250 || va < 45) {
        dir = this.heading(90);
      } else {
        if (!closed && ((h > 50000 && live.q < 1500) || h > 80000)) {
          closed = true;
          this.event('guidance', 'Guidance is closed-loop and converged.', 'ok', 'GNC');
        }
        if (closed) {
          const need = Math.max(5, Math.sqrt(MU_E / r) - vt);
          const acc = Math.max(0.1, prop.thrust / this.mass());
          let T = this.timeFor(need);
          T = this.timeFor(need / Math.max(0.6, Math.sqrt(Math.max(0, 1 - this.sinPitch(acc, r, vt, vr, h, targetAlt, T) ** 2))));
          const sp = this.sinPitch(acc, r, vt, vr, h, targetAlt, T);
          dir = this.heading(Math.asin(sp) / RAD);
        } else {
          let pitch = clamp(90 - 72 * (Math.max(0, h - 250) / turn) ** 0.55, 12, 90);
          const flight = Math.atan2(ax * ux + ay * uy, ay * ux - ax * uy) / RAD;
          const slack = live.q > 5000 ? 4 : live.q > 1000 ? 9 : 20;
          pitch = clamp(pitch, flight - slack, flight + slack);
          dir = this.heading(pitch);
        }
      }
      lastDir = dir;
      this.att = Math.atan2(dir[1], dir[0]);

      let dt = h < 70000 ? 0.1 : 0.25;
      if (prop.core) dt = Math.min(dt, Math.max(0.005, st.prop[st.active] / prop.core));
      if (prop.boost) dt = Math.min(dt, Math.max(0.005, st.boost / prop.boost));
      live.th = prop.thrust ? th : 0;
      this.step(dt, { thrust: prop.thrust, vac: prop.vac, mdot: prop.mdot, dir });
      this.consume(prop, dt);
      this.engineHealth();
      this.jettisonNose(h);

      // Things that break
      const q = live.q;
      if (q > qPeak) qPeak = q;
      else if (qPeak > 4000 && q < qPeak * 0.985) say('maxq', true, `Max-Q. Peak air pressure, ${(qPeak / 1000).toFixed(0)} kPa.`, 'GNC', 'ok');
      if (q > v.qLimit) this.breakup('max-q', { q, limit: v.qLimit });
      if (live.g > v.gLimit) this.breakup('g-load', { g: live.g, limit: v.gLimit });
      if (p.crew && live.g > 10) this.breakup('crew-g', { g: live.g });
      if (p.exposed && q > 12000) this.breakup('fairing', { q });
      if (tick++ % 5 === 0 && h < 70000 && st.active < v.stages.length) {
        if (st.boostersOn && st.boost > 0 && v.boosters.count === 1) {
          this.tumble('asymmetric');
        }
        if (va > 18 && q > 150) {
          const a = this.stability(prop.thrust, q);
          if (!a.ok) {
            // An upper stage that tips over while sinking was too weak. Stability is only the symptom.
            if (st.active > 0 && (vr < 0 || (prop.thrust / this.mass() < 0.75 * G0))) this.tumble('fell', { stage: st.active + 1 });
            this.tumble('unstable', { margin: a.margin, gimbal: a.gimbal, upset: a.upset, control: a.control });
          }
        }
      }

      say('tower-clear', h > 120, 'Tower clear. Houston has the flight.', 'LAUNCH', 'ok');
      say('roll', h > 900 && !hop && steerable, 'Pitch program. Starting the turn east.', 'GNC');
      say('mach1', va > atm.a && h < 30000, 'Vehicle is supersonic.', 'FIDO');
      say('nominal', s.t > 75, 'Trajectory is nominal.', 'FIDO', 'ok');
      say('karman', h > 100000, '100 kilometers. We are officially in space.', 'FLIGHT', 'ok');
      this.record();

      // Cutoff
      const el = this.el();
      const reached = hop
        ? el.ra - R_E >= (this.borrowing ? 102000 : 130000)
        : (el.v * el.v >= MU_E / el.r && vt > 0 && (el.rp - R_E > 120000 || el.v >= Math.sqrt(MU_E / el.r) + 15));
      if (reached && !solidDone) {
        const solidBurning = (stage?.solid && this.lit.has(st.active) && st.prop[st.active] > 0.5)
          || (st.boostersOn && v.boosters.solid && st.boost > 0.5);
        if (solidBurning) {
          solidDone = true;
          this.solidOvershoot = true;
          this.event('solid', 'Target reached, but a solid motor cannot shut down!', 'warn', 'BOOSTER');
        } else {
          this.cutoff();
          if (st.boostersOn) this.dropBoosters();
          this.event('seco', hop ? 'Engine cutoff. Coasting up to the edge of space.' : 'Cutoff, and we are in orbit!', 'ok', 'FIDO');
          return true;
        }
      }
    }
  }

  // Linear-tangent style guidance: the vertical thrust that arrives level at the target altitude.
  sinPitch(acc, r, vt, vr, h, target, T) {
    const weight = MU_E / (r * r) - (vt * vt) / r;
    const ar = T > 14
      ? (6 * (target - h)) / (T * T) - (4 * vr) / T + weight
      : -vr / Math.max(2, T) + weight;
    return clamp(ar / acc, -0.65, 0.86);
  }

  outOfFuel(hop) {
    if (hop) return true;
    const el = this.el();
    if (el.rp - R_E >= 120000) return true;
    this.setCause(this.solidOvershoot ? 'solid' : 'dv', { during: 'reaching orbit', v: el.v });
    return false;
  }

  tumble(code, detail = {}) {
    this.setCause(code, detail);
    this.event('tumble', 'We are losing attitude. The vehicle is going over.', 'bad', 'GNC');
    for (let i = 0; i < 26; i++) {
      this.att -= 0.012 + i * 0.006;
      const p = this.propulsion(1, air(this.alt()).p);
      this.step(0.15, { thrust: p.thrust, mdot: p.mdot, dir: [Math.cos(this.att), Math.sin(this.att)] });
      this.consume(p, 0.15);
      this.record(true);
    }
    this.breakup(code, detail);
  }

  bailOut() {
    const { v, st } = this;
    if (v.payload.capsule && v.payload.tower && st.towerOn) this.escape();
    this.canAbort = false;
    this.event('abort', 'ABORT. Engines off, separating the spacecraft.', 'warn', 'CAPCOM');
    this.lit.clear();
    this.descend();
  }
}
