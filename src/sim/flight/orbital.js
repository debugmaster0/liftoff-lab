import { MU_E, R_E, ENTRY_ALT, HIGH_ALT, RAD, clamp } from '../constants.js';
import { elements, period, timeToApsis } from '../orbits.js';
import { Ascent } from './ascent.js';

const TAU = 2 * Math.PI;

export class Orbital extends Ascent {
  // Prograde burn until the far side of the orbit reaches radius `ra`.
  raiseApogee(name, ra) {
    return this.burn(name, () => {
      const { x, y, vx, vy } = this.s;
      const el = elements(x, y, vx, vy);
      const dir = [vx / el.v, vy / el.v];
      if (el.e >= 1 || el.ra >= ra) return { dir, rem: 0 };
      // What perigee speed would the wanted ellipse need? Good enough to size each step.
      const rp = Math.min(el.r, ra);
      const want = Math.sqrt(2 * MU_E * (1 / el.r - 1 / (rp + ra)));
      return { dir, rem: Math.max(0.1, want - el.v) };
    });
  }

  circularize(name) {
    return this.burn(name, () => {
      const { x, y, vx, vy } = this.s;
      const r = Math.hypot(x, y);
      const vc = Math.sqrt(MU_E / r);
      const gx = (-y / r) * vc - vx;
      const gy = (x / r) * vc - vy;
      const rem = Math.hypot(gx, gy);
      return { dir: [gx / rem, gy / rem], rem: rem < 0.7 ? 0 : rem };
    });
  }

  // Coast so the burn is centred on the high point.
  coastToPerigee() {
    const el = this.el();
    const need = Math.abs(el.h / el.rp - Math.sqrt(MU_E / el.rp));
    return this.coast(this.s.t + Math.max(1, timeToApsis(el, false) - this.timeFor(need) / 2));
  }

  // Retrograde burn until the far side drops to radius `rp`.
  lowerPerigee(name, rp) {
    return this.burn(name, () => {
      const { x, y, vx, vy } = this.s;
      const el = elements(x, y, vx, vy);
      const want = Math.sqrt(2 * MU_E * (1 / el.r - 1 / (el.r + rp)));
      return { dir: [-vx / el.v, -vy / el.v], rem: el.rp <= rp ? 0 : Math.max(0.1, el.v - want) };
    });
  }

  coastToApogee() {
    const el = this.el();
    const need = Math.abs(Math.sqrt(MU_E / el.ra) - el.h / el.ra);
    const lead = this.timeFor(need) / 2;
    const wait = timeToApsis(el, true);
    return this.coast(this.s.t + Math.max(1, wait - lead));
  }

  parkingOrbit() {
    let el = this.el();
    if (el.rp - R_E < 140000 && el.ra - R_E > 140000) {
      this.event('low-perigee', 'Perigee is low. Planning a burn at apogee.', 'warn', 'FIDO');
      if (this.coastToApogee() === 'atmosphere') return false;
      if (!this.circularize('Circularization')) return this.el().rp - R_E >= 120000;
      el = this.el();
    }
    if (el.rp - R_E < 110000) {
      this.setCause('low-orbit');
      return false;
    }
    this.event('orbit', `Orbit confirmed: ${fmtKm(el.rp)} by ${fmtKm(el.ra)} kilometers.`, 'ok', 'FIDO');
    this.phaseName = 'ORBIT';
    return true;
  }

  // Nothing more can be done. Follow the trajectory to wherever it leads.
  driftToEnd() {
    const el = this.el();
    if (this.gravityPhase === null && el.rp - R_E >= 110000) {
      if (el.e < 1) {
        this.coast(this.s.t + Math.min(period(el.a) * 0.8, 8 * 3600));
        this.end({ where: `Stuck in orbit, ${fmtKm(el.rp)} × ${fmtKm(el.ra)} km`, stranded: true });
      }
      this.end({ where: 'On an escape path away from Earth', lost: true });
    }
    if (this.gravityPhase !== null) return this.driftInDeepSpace();
    this.event('falling', 'Not enough speed to stay up. It is coming back down.', 'warn', 'RETRO');
    this.descend();
  }

  goHome() {
    const el = this.el();
    if (el.e > 0.015) {
      if (this.coastToApogee() === 'atmosphere') return this.descend();
    } else {
      this.coast(this.s.t + 900);
    }
    this.phaseName = 'RETURN';
    const rEntry = R_E + ENTRY_ALT;
    const ra = this.el().ra;
    // Faster returns need steeper angles, or the capsule skips back out.
    const speed = Math.sqrt(2 * MU_E * (1 / rEntry - 1 / (ra + rEntry)));
    const k = Math.cos(clamp(entryAngle(speed) + this.mission.entry, 0.6, 20) * RAD) * rEntry;
    const ok = this.burn('Deorbit', () => {
      const { x, y, vx, vy } = this.s;
      const e = elements(x, y, vx, vy);
      const want = Math.sqrt(Math.max(0, (k * k * (e.vr * e.vr + 2 * MU_E * (1 / rEntry - 1 / e.r))) / (e.r * e.r - k * k)));
      const vt = e.h / e.r;
      return { dir: [y / e.r, -x / e.r], rem: Math.max(0, vt - want) };
    });
    if (!ok && this.el().rp - R_E > 95000) {
      this.setCause('dv', { during: 'the trip home' });
      this.driftToEnd();
    }
    this.descend();
  }

  highOrbit() {
    this.coast(this.s.t + 1300);
    if (!this.raiseApogee('Transfer', R_E + HIGH_ALT)) return false;
    this.event('transfer', 'On the transfer ellipse. Long climb to high orbit.', 'ok', 'FIDO');
    if (this.el().e >= 1) { this.setCause('escape'); return false; }
    if (this.coastToApogee() === 'atmosphere') return false;
    if (!this.circularize('Circularization')) return false;
    const el = this.el();
    if (Math.abs(el.a - R_E - HIGH_ALT) > 3.5e6 || el.e > 0.12) {
      this.setCause(this.solidOvershoot ? 'solid' : 'weak');
      return false;
    }
    return true;
  }

  stationAt(t) {
    const { a0, n, r } = this.station;
    const a = a0 + n * t;
    const c = Math.cos(a);
    const s = Math.sin(a);
    return { x: r * c, y: r * s, vx: -r * n * s, vy: r * n * c };
  }

  rendezvous() {
    const { s, v, station } = this;
    const p = v.payload.cfg;
    let el = this.el();
    // A round orbit works from below or above. A lopsided one reaching past the station does not.
    const above = el.a > station.r;
    if (el.ra > station.r + 40000 && (el.e > 0.01 || el.ra > station.r + 2e6)) {
      this.setCause(this.solidOvershoot ? 'solid' : 'missed-station');
      return false;
    }
    const at = (el.a + station.r) / 2;
    const tTransfer = Math.PI * Math.sqrt(at ** 3 / MU_E);
    const lead = Math.PI - station.n * tTransfer;
    const rel = Math.sqrt(MU_E / el.a ** 3) - station.n;
    const theta = Math.atan2(s.y, s.x);
    const now = station.a0 + station.n * s.t - theta;
    const behind = (((now - lead) % TAU) + TAU) % TAU;
    let wait = rel > 0 ? behind / rel : (TAU - behind) / -rel;
    const half = this.timeFor(Math.abs(Math.sqrt(MU_E / el.a) * (Math.sqrt((2 * station.r) / (el.a + station.r)) - 1))) / 2;
    if (wait < half + 10) wait += TAU / Math.abs(rel);
    this.event('phasing', `Phasing. ${(wait / 3600).toFixed(1)} hours until we can catch the station.`, 'info', 'FIDO');
    this.phaseName = 'PHASING';
    if (this.coast(s.t + wait - half) === 'atmosphere') return false;
    if (above) {
      if (!this.lowerPerigee('Rendezvous', station.r)) return false;
      if (this.coastToPerigee() === 'atmosphere') return false;
    } else {
      if (!this.raiseApogee('Rendezvous', station.r)) return false;
      if (this.coastToApogee() === 'atmosphere') return false;
    }
    if (!this.circularize('Velocity match')) return false;

    const target = this.stationAt(s.t);
    const gap = Math.hypot(s.x - target.x, s.y - target.y);
    if (gap > 600000) { this.setCause('missed-station', { gap }); return false; }
    if (!p.dock) {
      this.setCause('no-dock');
      this.event('no-dock', 'Station in sight, and we have nothing to dock with.', 'bad', 'CAPCOM');
      return false;
    }
    if (!p.rcs || this.rcsDv < 4) { this.setCause('no-rcs'); return false; }

    // Proximity operations: small thruster nudges close the gap along a smooth path.
    this.phaseName = 'APPROACH';
    this.event('prox', `Station in sight at ${Math.max(1, Math.round(gap / 1000))} km. Beginning approach.`, 'ok', 'CAPCOM');
    const from = { ...s };
    const duration = clamp(gap / 25, 900, 7200);
    this.rcsDv = Math.max(1, this.rcsDv - Math.min(40, (2 * gap) / duration));
    const a0 = station.a0 + station.n * from.t;
    const c0 = Math.cos(a0);
    const s0 = Math.sin(a0);
    const out = (from.x - target.x) * c0 + (from.y - target.y) * s0;
    const along = -(from.x - target.x) * s0 + (from.y - target.y) * c0;
    for (let i = 1; i <= 120; i++) {
      const k = i / 120;
      const left = 1 - k * k * (3 - 2 * k);
      s.t = from.t + k * duration;
      const st = this.stationAt(s.t);
      const a = station.a0 + station.n * s.t;
      s.x = st.x + left * (out * Math.cos(a) - along * Math.sin(a));
      s.y = st.y + left * (out * Math.sin(a) + along * Math.cos(a));
      s.vx = st.vx; s.vy = st.vy;
      this.att = a + Math.PI / 2;
      this.record(true);
    }
    this.event('docked', 'Contact and capture. Docking confirmed.', 'ok', 'CAPCOM');
    this.phaseName = 'DOCKED';
    this.coast(s.t + 420);
    if (p.cargo < 1000) {
      this.setCause('cargo', { cargo: p.cargo });
      return false;
    }
    this.event('delivered', `${p.cargo.toLocaleString()} kilograms delivered to the station.`, 'ok', 'CAPCOM');
    return true;
  }
}

// Degrees below the horizon at the entry interface.
export function entryAngle(speed) {
  return clamp(1.8 + ((speed - 8000) / 3000) * 4.5, 1.8, 6.4);
}

function fmtKm(r) {
  return Math.round((r - R_E) / 1000).toLocaleString();
}
