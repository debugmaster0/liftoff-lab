import { R_E, STATION_ALT } from '../constants.js';
import { isLunar, MISSIONS } from '../missions.js';
import { buildVehicle } from '../vehicle.js';
import { FlightEnd } from './core.js';
import { Lunar } from './lunar.js';

class Mission extends Lunar {
  fly() {
    this.padCheck();
    this.liftoff();
    const { target, goHome } = this.mission;

    if (target === 'hop') {
      const ok = this.ascend(130000, true);
      this.canAbort = false;
      if (!ok) this.descend();
      const el = this.el();
      this.phaseName = 'COAST';
      if (el.rp - R_E > 122000) {
        this.achieved = true;
        this.event('orbit', 'You meant to hop, and you made orbit!', 'warn', 'FIDO');
        this.coast(this.s.t + 2000);
        this.end({ where: 'Accidentally in orbit', stranded: true });
      }
      this.separatePayload();
      this.coast(this.s.t + 4000, () => this.el().vr <= 0);
      this.max.alt = Math.max(this.max.alt, this.alt());
      if (this.max.alt >= 100000) {
        this.achieved = true;
        this.event('apogee', `Apogee, ${Math.round(this.max.alt / 1000)} kilometers. That is space!`, 'ok', 'FIDO');
      } else {
        this.setCause('dv', { during: 'the climb to 100 km' });
      }
      this.descend();
    }

    const park = target === 'station' ? STATION_ALT - 170000 : 200000;
    const up = this.ascend(park);
    this.canAbort = false;
    this.jettisonNose(Math.max(this.alt(), 111000));
    if (!up || !this.parkingOrbit()) this.driftToEnd();

    if (target === 'leo') {
      if (this.el().ra - R_E > 1200000) {
        this.setCause(this.solidOvershoot ? 'solid' : 'low-orbit');
        this.driftToEnd();
      }
      this.achieved = true;
      this.coast(this.s.t + (goHome ? 2700 : 3600));
      if (!goHome) this.release('In low Earth orbit');
      this.goHome();
    }
    if (target === 'high') {
      if (!this.highOrbit()) this.driftToEnd();
      this.achieved = true;
      this.event('high', 'High orbit achieved. One lap per day.', 'ok', 'FIDO');
      this.coast(this.s.t + 5400);
      if (!goHome) this.release('In high orbit, 35,786 km up');
      this.goHome();
    }
    if (target === 'station') {
      if (!this.rendezvous()) this.driftToEnd();
      this.achieved = true;
      if (!goHome) this.end({ where: 'Docked at the space station', safe: true });
      this.event('undock', 'Undocked. Heading home.', 'info', 'CAPCOM');
      this.goHome();
    }
    if (isLunar(target)) this.flyToMoon(target, goHome);
  }

  flyToMoon(target, goHome) {
    if (!this.translunar()) this.driftToEnd();
    if (target === 'flyby') {
      if (!this.flyby()) this.driftToEnd();
      this.achieved = true;
      if (!goHome) {
        this.coast(this.s.t + 7200);
        this.end({ where: 'Past the Moon, mission complete', safe: true });
      }
      this.homeFromMoon();
    }
    if (!this.lunarOrbit()) this.driftToEnd();
    if (target === 'landing') {
      if (!this.land()) this.driftToEnd();
      this.achieved = true;
      if (!goHome) this.end({ where: 'Standing on the Moon', safe: true });
      if (!this.moonAscent()) this.driftToEnd();
    } else {
      this.achieved = true;
      if (!goHome) this.end({ where: 'In orbit around the Moon', safe: true });
    }
    if (!this.transearth()) this.driftToEnd();
    this.homeFromMoon();
  }

  release(where) {
    if (!this.v.payload.capsule && this.st.active < this.v.stages.length) this.separatePayload();
    this.coast(this.s.t + 1500);
    this.end({ where, safe: true });
  }
}

// Runs a whole mission up front. The mission screen plays the recording back.
export function simulate(design, options) {
  const vehicle = buildVehicle(design);
  const f = new Mission(vehicle, options);
  try {
    f.fly();
    f.end({ where: 'Mission over', safe: false });
  } catch (e) {
    if (!(e instanceof FlightEnd)) throw e;
  }
  const r = f.result;
  const needHome = design.mission.goHome || design.mission.target === 'hop' || vehicle.payload.crew;
  const hopProbe = design.mission.target === 'hop' && !design.mission.goHome && !vehicle.payload.crew;
  const home = !!r.safe && !r.pad;
  const success = f.achieved && (home || hopProbe);
  // Every failure gets a reason: a trajectory that quietly came back down still fell short of its orbit.
  if (!success && !f.cause) f.setCause(design.mission.target === 'hop' ? 'fell' : 'low-orbit');
  let stars = 0;
  if (f.achieved) stars = 1;
  if (success && (!needHome || home)) stars = 2;
  if (stars === 2 && vehicle.cost <= budgetFor(design.mission)) stars = 3;
  return {
    design, vehicle, samples: f.samples, events: f.events, duration: f.s.t, phase: f.phase, station: f.station,
    max: f.max, used: f.used, ledger: f.ledger,
    outcome: { ...r, success, achieved: f.achieved, cause: success ? null : f.cause, secondary: f.secondary, stars },
  };
}

function budgetFor(mission) {
  return MISSIONS[mission.target].budget * (mission.goHome ? 1.5 : 1);
}
