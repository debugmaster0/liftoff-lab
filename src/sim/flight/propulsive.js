import { R_E, RAD } from '../constants.js';
import { air } from '../atmosphere.js';
import { FlightCore } from './core.js';

// Ignition, staging, and burns in space, along with everything that can go wrong with them.
export class Propulsive extends FlightCore {
  // Returns true if lit. Otherwise records the cause.
  ignite() {
    const { v, st } = this;
    const i = st.active;
    const s = v.stages[i];
    if (!s) return true;
    if (this.lit.has(i)) return true;
    const n = i + 1;
    if (!s.prop.works) return this.noStart(n, s.prop.code, { reason: s.prop.reason, mix: s.prop.label });
    if (!s.fits) return this.noStart(n, 'engines-fit', {}, true);
    if (s.needsIgniter) {
      if (this.igniters[i] <= 0) return this.noStart(n, 'igniters', { stage: n });
      this.igniters[i]--;
    }
    const pa = air(this.alt()).p;
    if (s.eng.pe < 0.3 * pa) return this.noStart(n, 'nozzle', { pe: s.eng.pe, pa }, true);
    this.lit.add(i);
    if (this.s.t > 0.5) this.event('ignite', `Stage ${n} ignition confirmed.`, 'ok', 'BOOSTER');
    return true;
  }

  noStart(stage, code, detail = {}, boom = false) {
    this.ignitionError = { code, detail: { ...detail, stage }, boom };
    this.event('no-start', `Negative ignition on stage ${stage}.`, 'bad', 'BOOSTER');
    return false;
  }

  cutoff() {
    this.lit.delete(this.st.active);
    this.live.th = 0;
    this.live.thrust = 0;
    this.record(true);
  }

  dropBoosters() {
    const b = this.v.boosters;
    this.record(true);
    if (!b.cfg.sep) {
      this.event('hang', 'The boosters are empty and have nothing to release them.', 'bad', 'BOOSTER');
      this.st.boost = -1e-9; // still attached as dead weight
      this.hung = true;
      return;
    }
    this.st.boostersOn = false;
    this.st.boost = 0;
    this.event('booster-sep', 'Booster separation.', 'ok', 'BOOSTER');
    this.record(true);
  }

  dropStage() {
    const { st, v } = this;
    const s = v.stages[st.active];
    if (!s) return;
    this.cutoff();
    const last = st.active === v.stages.length - 1;
    if (!s.cfg.sep) {
      this.event('hang', `Stage ${st.active + 1} has no separation system.`, 'bad', 'BOOSTER');
      this.setCause('separation', { stage: st.active + 1 });
      if (last) return this.stuck();
      return this.breakup('separation', { stage: st.active + 1 });
    }
    if (st.boostersOn) { st.boostersOn = false; st.boost = 0; }
    this.event('stage-sep', last ? 'Spacecraft separation. You are flying free.' : `Stage ${st.active + 1} separation. Good clean sep.`, 'ok', 'BOOSTER');
    st.prop[st.active] = 0;
    st.active++;
    if (last) { st.fairingOn = false; }
    this.record(true);
  }

  stuck() {
    this.end({ where: 'Bolted to a dead rocket stage', lost: true });
  }

  // Coasting between separation and the next ignition.
  settle(seconds) {
    for (let t = 0; t < seconds; t += 0.5) {
      this.step(0.5);
      this.record();
    }
  }

  engineHealth() {
    const { st, v } = this;
    const s = v.stages[st.active];
    if (s && this.lit.has(st.active)) {
      const burned = this.burnedFor[st.active];
      if (s.hot && burned > 6) this.breakup('melt', { stage: st.active + 1, T: s.prop.T, cool: s.cfg.cool });
      if (!s.solid && s.cfg.cool === 'ablat' && burned > 220) this.breakup('liner', { stage: st.active + 1 });
    }
    const b = v.boosters;
    if (b && st.boostersOn && st.boost > 0) {
      const burned = (b.propMass - st.boost) / b.mdot;
      if (b.hot && burned > 6) this.breakup('melt', { stage: 'booster', T: b.prop.T, cool: b.cfg.cool });
      if (!b.solid && b.cfg.cool === 'ablat' && burned > 220) this.breakup('liner', { stage: 'booster' });
    }
  }

  jettisonNose(h) {
    const { st, v } = this;
    if (h > 110000 && st.fairingOn) {
      st.fairingOn = false;
      this.event('fairing', v.payload.hasFairing ? 'Fairing jettison. Payload is seeing space.' : v.payload.capsule ? 'Boost cover jettison.' : 'Clear of the atmosphere.', 'ok', 'GNC');
    }
    if (h > 90000 && st.towerOn) {
      st.towerOn = false;
      if (v.payload.tower) this.event('tower', 'Launch escape tower jettison.', 'ok', 'CAPCOM');
    }
  }

  // Burn until `guide()` says there is nothing left to do. guide() returns { dir, rem } with rem in m/s.
  burn(name, guide, { limit = 4000 } = {}) {
    const { s, st, v } = this;
    const first = guide();
    if (first.rem <= 0.5) return true;
    if (!this.canSteer() || !v.payload.cfg.rcs) {
      this.setCause('no-control');
      this.event('drift', 'We cannot point the spacecraft. It is drifting.', 'bad', 'GNC');
      return false;
    }
    this.event('burn', `${name} burn.`, 'info', 'FIDO');
    this.phaseName = name.toUpperCase();
    this.lit.delete(st.active);
    const began = s.t;
    let prev = Infinity;
    let dir = first.dir;
    let done = false;
    for (;;) {
      if (s.t - began > limit) { this.setCause('weak'); break; }
      const g = guide();
      if (g.rem <= 0.05) { done = true; break; }
      const stage = v.stages[st.active];
      if (stage) {
        if (st.prop[st.active] <= 0.5) {
          this.dropStage();
          this.settle(2);
          continue;
        }
        if (!this.lit.has(st.active) && !this.ignite()) {
          const e = this.ignitionError;
          if (e.boom) this.breakup(e.code, e.detail);
          if (!st.smOn && st.active === v.stages.length - 1 && this.rcsDv < g.rem) {
            this.setCause(e.code, e.detail);
            break;
          }
          this.softCause = e;
          this.dropStage();
          this.settle(2);
          continue;
        }
      }
      const p = this.propulsion(1);
      if (!p.thrust) {
        if (this.softCause) this.setCause(this.softCause.code, this.softCause.detail);
        else this.setCause('dv', { during: name, short: g.rem });
        this.event('dry', 'Propellant depletion. We are out of fuel.', 'bad', 'BOOSTER');
        break;
      }
      const acc = p.thrust / this.mass();
      // A steering target that stops shrinking has been reached as closely as physics allows.
      if (g.rem < acc * 2 && g.rem > prev) { done = true; break; }
      prev = g.rem;
      dir = g.dir;
      this.att = Math.atan2(dir[1], dir[0]);
      let dt = Math.min(s.t - began > 240 ? 1.5 : 0.5, Math.max(0.01, g.rem / acc));
      if (p.core) dt = Math.min(dt, Math.max(0.01, st.prop[st.active] / p.core));
      if (p.sm) dt = Math.min(dt, Math.max(0.01, st.sm / p.sm));
      this.live.th = 1;
      this.step(dt, { thrust: p.thrust, vac: p.vac, mdot: p.mdot, dir });
      this.consume(p, dt);
      if (stage) this.engineHealth();
      this.record();
      if (this.alt() < 80000) break;
    }
    this.record(true);
    const stage = v.stages[st.active];
    if (done && stage?.solid && this.lit.has(st.active) && st.prop[st.active] > 0.5) {
      this.event('solid', 'Target reached, but a solid motor cannot shut down!', 'warn', 'BOOSTER');
      this.solidOvershoot = true;
      while (st.prop[st.active] > 0.5) {
        const p = this.propulsion(1);
        const dt = Math.min(0.5, Math.max(0.01, st.prop[st.active] / p.core));
        this.step(dt, { thrust: p.thrust, vac: p.vac, mdot: p.mdot, dir });
        this.consume(p, dt);
        this.record();
      }
    }
    this.cutoff();
    this.event('cutoff', done ? `${name} complete. Cutoff on time.` : `${name} ended early.`, done ? 'ok' : 'bad', 'FIDO');
    this.phaseName = 'COAST';
    return done;
  }

  // A short nudge of a fixed size and direction.
  nudge(name, dvx, dvy) {
    const mag = Math.hypot(dvx, dvy);
    if (mag < 0.5) return true;
    const start = this.used;
    return this.burn(name, () => ({ dir: [dvx / mag, dvy / mag], rem: mag - (this.used - start) }));
  }

  // A unit vector at `pitch` degrees above the local eastward horizon.
  heading(pitch) {
    const r = Math.hypot(this.s.x, this.s.y) || R_E;
    const ux = this.s.x / r;
    const uy = this.s.y / r;
    const c = Math.cos(pitch * RAD);
    const n = Math.sin(pitch * RAD);
    return [ux * n - uy * c, uy * n + ux * c];
  }
}
