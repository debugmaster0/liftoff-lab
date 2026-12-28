import { G0, R_E, W_EFF, clamp } from '../constants.js';
import { air } from '../atmosphere.js';
import { placeName } from '../geo.js';
import { FlightEnd } from './core.js';
import { Propulsive } from './propulsive.js';

// Falling home: failures, heating, parachutes, landing.
export class Entry extends Propulsive {
  breakup(code, detail = {}) {
    this.setCause(code, detail);
    this.record(true);
    this.event('boom', 'We have had a major malfunction. Rapid unscheduled disassembly.', 'bad', 'FLIGHT');
    if (this.canAbort && this.v.payload.capsule && this.v.payload.tower && this.st.towerOn) this.escape();
    const where = this.alt() < 300 ? 'A fireball on the launch pad' : `Debris falling ${this.placeText()}`;
    this.end({ where, lost: true, boom: true });
  }

  placeText() {
    const p = this.place();
    return placeName(p.lat, p.lon, p.downrange);
  }

  escape() {
    const { st, v } = this;
    this.canAbort = false;
    this.event('abort', 'ABORT, ABORT, ABORT. Escape tower firing!', 'warn', 'CAPCOM');
    this.phaseName = 'ABORT';
    st.active = v.stages.length;
    st.boostersOn = false;
    st.smOn = false;
    st.fairingOn = false;
    this.lit.clear();
    // About three seconds at 6 g, up and away from the pad.
    const dir = this.alt() < 1000 ? this.heading(70) : [Math.cos(this.att), Math.sin(this.att)];
    const thrust = this.mass() * 6 * G0;
    for (let i = 0; i < 30; i++) {
      this.live.th = 1;
      this.step(0.1, { thrust, dir, cda: 6 });
      this.record();
    }
    this.live.th = 0;
    st.towerOn = false;
    this.descend();
  }

  separatePayload() {
    this.noteSpare();
    const { st, v } = this;
    this.lit.clear();
    if (st.active < v.stages.length) {
      const bad = v.stages.slice(st.active).findIndex((x) => !x.cfg.sep);
      if (bad >= 0) {
        this.setCause('separation', { stage: st.active + bad + 1 });
        this.event('hang', 'The spacecraft cannot separate from its rocket.', 'bad', 'BOOSTER');
        this.end({ where: 'Bolted to a rocket stage, all the way down', lost: true, boom: true });
      }
      this.event('stage-sep', 'Spacecraft separation.', 'ok', 'BOOSTER');
    }
    st.active = v.stages.length;
    st.boostersOn = false;
    st.fairingOn = false;
    st.towerOn = false;
    if (st.smOn) {
      st.smOn = false;
      this.event('sm-sep', 'Service module jettison.', 'ok', 'GNC');
    }
    this.record(true);
  }

  // From wherever we are, down to the ground.
  descend() {
    const { s } = this;
    this.canAbort = false;
    this.separatePayload();
    let passes = 0;
    for (;;) {
      if (this.alt() > 123000) {
        if (this.el().rp - R_E > 100000) this.skipped = true;
        if (this.coast(s.t + 10 * 86400) !== 'atmosphere') {
          this.setCause('missed-earth');
          this.end({ where: 'Still in space, missed Earth', lost: true });
        }
      }
      if (this.atmosphericFlight() === 'ground') return;
      passes++;
      this.skipped = true;
      const el = this.el();
      if (el.e >= 1 || el.ra > 5e8 || passes > 4) {
        this.setCause('skip');
        this.event('skip', 'It skipped off the atmosphere, back out to space.', 'bad', 'RETRO');
        this.end({ where: el.ra > 5e7 ? 'Bounced off the atmosphere into deep space' : 'Skipping along the top of the atmosphere', lost: true });
      }
      this.event('skip', 'Skip-out. The capsule bounced back to space and will come around again.', 'warn', 'RETRO');
      this.phaseName = 'SKIP';
    }
  }

  atmosphericFlight() {
    const { s, v, live } = this;
    const p = v.payload;
    const d = p.type.d;
    const area = (Math.PI * d * d) / 4;
    const shape = p.capsule ? p.shape : { rn: 0.3, cd: 1.1, ld: 0 };
    const rn = Math.max(0.05, shape.rn * d);
    const m = this.mass();
    const canopy = p.cfg.chute ? (2 * m * G0) / (1.225 * 7 * 7) : 0;
    const fast = this.el().v > 2500;
    let hot = 0;
    let blackout = false;
    this.phaseName = fast ? 'ENTRY' : 'DESCENT';
    if (fast) this.event('entry', 'Entry interface. Here comes the heat.', 'info', 'RETRO');
    for (;;) {
      const r = Math.hypot(s.x, s.y);
      const h = r - R_E;
      const vr = (s.x * s.vx + s.y * s.vy) / r;
      const [ux, uy] = this.airVel();
      const va = Math.hypot(ux, uy);

      if (h <= 0) return this.touchdown(va);
      if (h > 126000 && vr > 0 && va > 3000) return 'skip';

      if (p.cfg.chute) {
        if (this.chute === 0 && h < 9000 && vr < 0 && va < 480) {
          this.chute = 1;
          this.event('drogue', 'Drogue chutes out.', 'ok', 'CAPCOM');
        } else if (this.chute === 1 && h < 3500 && va < 180) {
          this.chute = 2;
          this.event('mains', 'Main parachutes. Three good canopies.', 'ok', 'CAPCOM');
        }
      }

      let lift = 0;
      if (shape.ld && p.cfg.rcs && fast && this.chute === 0) {
        // Roll the capsule to aim its small lift up (softer) or down (stay in the air).
        let u = 1;
        if (Math.hypot(s.vx, s.vy) > 7750 && live.g < 5.5) {
          const gamma = vr / va;
          if (gamma > -0.006) u = -1;
          else if (gamma > -0.025) u = clamp((-gamma - 0.0155) / 0.0095, -1, 1);
        }
        lift = shape.ld * u;
      }
      let cda = shape.cd * area;
      if (this.chute) {
        // Reefing lines open each canopy gradually, holding the jolt to about 3 g.
        const open = canopy * (this.chute === 1 ? 1 / 18 : 1);
        const q = Math.max(1, 0.5 * air(h).rho * va * va);
        cda += Math.min(open, Math.max(canopy / 150, (3 * m * G0) / q));
      }

      const dt = h > 30000 ? 0.25 : this.chute === 2 ? (va < 15 ? 0.5 : 0.03) : 0.1;
      const b = this.step(dt, { cda, lift });
      this.att = Math.atan2(-uy, -ux) + Math.PI;

      // Sutton-Graves stagnation heating, W/cm².
      const flux = (1.7415e-4 * Math.sqrt(b.rho / rn) * b.va ** 3) / 1e4;
      live.hf = flux;
      this.heat += (flux * dt) / 1000;
      this.max.hf = Math.max(this.max.hf, flux);
      this.max.load = this.heat;
      if (!blackout && flux > 30) {
        blackout = true;
        this.event('blackout', 'Plasma blackout. We will lose radio for a few minutes.', 'warn', 'INCO');
      } else if (blackout && flux < 15) {
        blackout = false;
        this.event('reacquire', 'Signal reacquired. Great to hear you again.', 'ok', 'CAPCOM');
      }
      hot = flux > p.shieldFlux ? hot + dt : 0;
      if (hot > 3) this.entryLoss('shield-flux', { flux, limit: p.shieldFlux });
      if (this.heat > p.shieldLoad) this.entryLoss('shield-load', { load: this.heat, limit: p.shieldLoad });
      if (p.crew && b.g > 14) this.entryLoss('entry-g', { g: b.g }, false);
      else if (b.g > 60) this.entryLoss('entry-g', { g: b.g });
      this.record();
    }
  }

  entryLoss(code, detail, boom = true) {
    if (this.cause) this.secondary = { code, detail };
    this.setCause(code, detail);
    const burned = code.startsWith('shield');
    this.event('boom', burned ? 'Heat shield failure. Tracking shows the vehicle breaking up.' : 'Deceleration is past survivable limits.', 'bad', 'RETRO');
    this.end({ where: `${burned ? 'Burned up' : 'Lost during entry'}, ${this.placeText()}`, lost: true, boom });
  }

  touchdown(speed) {
    const r = Math.hypot(this.s.x, this.s.y);
    this.s.x *= R_E / r; this.s.y *= R_E / r;
    this.s.vx = -W_EFF * this.s.y; this.s.vy = W_EFF * this.s.x;
    this.live.hf = 0; this.live.g = 1; this.live.q = 0;
    const where = this.placeText();
    if (speed <= 13) {
      this.event('splash', 'Touchdown! Welcome home.', 'ok', 'CAPCOM');
      this.end({ where: `Landed safely ${where}`, safe: true, speed });
    }
    this.setCause(this.v.payload.cfg.chute ? 'chute-fast' : 'no-chute', { speed });
    this.event('boom', `Impact at ${Math.round(speed)} m/s.`, 'bad', 'RETRO');
    this.end({ where: `Crashed ${where}`, lost: true, boom: true, speed });
  }
}
export { FlightEnd };
