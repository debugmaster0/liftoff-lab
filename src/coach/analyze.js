import { MISSIONS, requiredDv } from '../sim/missions.js';
import { simulate } from '../sim/flight/index.js';
import { lesson } from '../sim/lessons.js';

// Failures that can come from running out of delta-v, so a borrowed-fuel flight can measure the shortfall.
const FUEL_RELATED = new Set(['dv', 'moon-crash', 'no-capture', 'weak', 'missed-earth', 'low-orbit', 'shield-flux', 'no-rcs', 'missed-station', 'skip', 'fell', 'unstable']);
// Failures that happen after the last engine burn, so the cost of the mission is already known.
const AFTER_LAST_BURN = new Set(['shield-flux', 'shield-load', 'entry-g', 'no-chute', 'chute-fast', 'no-legs', 'cargo', 'skip']);

const BURN_NAMES = {
  CIRCULARIZATION: 'Rounding out the orbit', TRANSFER: 'Climbing to high orbit', RENDEZVOUS: 'Catching the station',
  'VELOCITY MATCH': 'Matching the station', 'TRANSLUNAR INJECTION': 'Leaving for the Moon',
  'LUNAR ORBIT INSERTION': 'Braking into Moon orbit', 'DESCENT ORBIT': 'Dropping toward the Moon',
  'POWERED DESCENT': 'Landing on the Moon', 'LUNAR ASCENT': 'Lifting off the Moon',
  'TRANS-EARTH INJECTION': 'Leaving for Earth', 'COURSE CORRECTION': 'Course corrections', DEORBIT: 'Coming out of orbit',
};
const BURN_WHY = {
  'POWERED DESCENT': 'There is no air, so the engine cancels all of the orbital speed. A stronger engine does it with less hovering.',
  'LUNAR ASCENT': 'About 1,700 m/s of sideways speed, plus a little for gravity.',
  'TRANSLUNAR INJECTION': 'A fixed price set by Earth’s gravity and the Moon’s distance.',
  'LUNAR ORBIT INSERTION': 'Too fast and the Moon cannot hold you, so you must brake.',
};

// Flies the design and reports what happened to every bit of delta-v.
export function analyze(design) {
  const real = simulate(design);
  const v = real.vehicle;
  const { outcome } = real;
  const cause = outcome.success ? null : outcome.cause;

  let flight = real;
  if (cause && FUEL_RELATED.has(cause.code)) {
    const assisted = simulate(design, { assist: true });
    if (assisted.ledger.borrowed > 0) flight = assisted;
  }
  const { ledger } = flight;
  const reached = flight.outcome;
  const short = ledger.borrowed;
  const measured = reached.success || (reached.achieved && AFTER_LAST_BURN.has(reached.cause?.code));
  const spare = ledger.spare ?? 0;
  const need = measured ? v.dv - spare + short : requiredDv(design.mission);

  let status = 'ok';
  if (!outcome.success) status = short > 0 ? 'short' : 'blocked';
  return {
    status,
    measured,
    have: v.dv,
    need,
    margin: v.dv - need,
    short,
    spends: measured ? itemize(ledger, v.dv, spare, short, design.mission.target) : [],
    cause: cause && { code: cause.code, detail: cause.detail || {}, t: cause.t },
    // With enough fuel, is there another problem waiting?
    next: short > 0 && !reached.success && reached.cause?.code !== cause?.code ? lesson(reached.cause) : null,
    lesson: lesson(cause),
    achieved: outcome.achieved,
    stars: outcome.stars,
    where: outcome.where,
    progress: real.events.reduce((set, e) => (e.kind === 'ok' ? set.add(e.id) : set), new Set()).size,
    twr: v.twr,
    cost: v.cost,
    budget: MISSIONS[design.mission.target].budget * (design.mission.goHome ? 1.5 : 1),
  };
}

function itemize(ledger, have, spare, short, target) {
  const a = ledger.ascent;
  const rows = [];
  const add = (id, label, dv, tip, loss = false) => {
    if (Math.abs(dv) >= 1) rows.push({ id, label, dv, tip, loss });
  };
  add('gained', target === 'hop' ? 'Speed gained' : 'Speed to reach orbit', a.gained,
    target === 'hop' ? 'The upward speed that carries you to space.' : 'Earth’s spin gives you the first 408 m/s for free. The rest has to come from fuel.');
  add('gravity', 'Lost to gravity', a.gravity, 'Every second spent climbing, gravity takes back up to 9.8 m/s. More thrust gets it over with sooner.', true);
  add('drag', 'Lost to air drag', a.drag, 'Narrower bodies, smoother noses and fewer fins drag less. So does going slower low down.', true);
  add('pressure', 'Lost to air pressure on nozzles', a.pressure, 'Air pushes back on the nozzle exit. Smaller first-stage bells lose less.', true);
  add('steer', 'Lost to steering', a.steer, 'Thrust that points away from the direction of travel. Strong upper stages need less tilting.', true);
  let listed = a.gained + a.gravity + a.drag + a.pressure + a.steer;
  for (const [phase, dv] of Object.entries(ledger.burns)) {
    if (!BURN_NAMES[phase]) continue;
    add(phase, BURN_NAMES[phase], dv, BURN_WHY[phase] || 'Set by orbital mechanics. It hardly depends on the rocket.');
    listed += dv;
  }
  add('thrusters', 'Paid for by RCS thrusters', -ledger.thrusters, 'Small maneuvers that did not come out of the main tanks.');
  listed -= ledger.thrusters;
  // The rows always add up to exactly what is shown as "needed".
  add('other', 'Boil-off, startup and leftovers', have - spare + short - listed,
    'Fuel burned on the pad, boiled away or dropped in a stage that could not restart, plus carrying the fairing. Insulation and igniters help.', true);
  return rows;
}
