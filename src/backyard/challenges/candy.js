import { NOSES, stability, flight, steadyMotor, G } from '../physics.js';
import { slider, select, problem } from '../fields.js';
import { TUBES } from '../tube.js';

const motor = (letter, impulse, thrust, d) => ({
  name: `${letter} motor (${impulse} N·s)`, impulse, thrust, d,
  propellant: impulse / (125 * G), mass: (impulse / (125 * G)) * 0.8 + 0.01,
});
const MOTORS = {
  d: motor('D', 18, 15, 24), e: motor('E', 35, 22, 24), f: motor('F', 70, 40, 29),
  g: motor('G', 140, 65, 29), h: motor('H', 280, 130, 38), i: motor('I', 560, 220, 38),
};

export default {
  id: 'candy',
  name: 'Rocket candy',
  tagline: 'A sugar-motor model rocket. Land it safely from exactly 500 m.',
  teaches: 'Impulse and precision',
  real: false,
  safety: 'Simulation only. Sealed motors are the only kind here. Never make rocket propellant yourself. For the real thing, join a rocketry club with an adult and use certified factory motors.',
  unit: 'm',
  metric: 'Peak height',
  goal: 'Exactly 500 m, landing safely',
  target: 500,
  marks: [100, 40, 10],
  place: 'field',
  defaults: { motor: 'e', tube: 'phen', d: 54, len: 70, nose: 'party', fins: 3, finSize: 0.9, payload: 60, delay: 4.5, chute: 60 },
  groups: [
    { title: 'Motor', fields: [
      select('motor', 'Sugar motor', MOTORS, 'Each letter up has twice the total push.'),
      slider('delay', 'Parachute delay', 0, 15, 0.5, 's', 'Seconds after burnout. Aim for the top of the climb, when it is slowest.'),
    ] },
    { title: 'Airframe', fields: [
      select('tube', 'Body tube', TUBES, 'Stronger tubes weigh more.'),
      slider('d', 'Diameter', 24, 102, 2, 'mm', 'Wider has far more drag.'),
      slider('len', 'Length', 25, 180, 5, 'cm', 'Longer is more stable and heavier.'),
      select('nose', 'Nose cone', NOSES, 'Shape sets much of the drag.'),
      slider('fins', 'Fins', 0, 6, 1, '', 'Keep the nose first.'),
      slider('finSize', 'Fin size', 0.4, 1.6, 0.05, '× Ø', 'Bigger is steadier and draggier.', { when: (d) => d.fins > 0 }),
    ] },
    { title: 'Payload and recovery', fields: [
      slider('payload', 'Payload in the nose', 0, 800, 10, 'g', 'Fine-tunes height and helps stability.'),
      slider('chute', 'Parachute width', 0, 150, 5, 'cm', 'Big lands softly. Zero means no parachute.'),
    ] },
  ],
  run(d) {
    const m = MOTORS[d.motor];
    const tube = TUBES[d.tube];
    const nose = NOSES[d.nose];
    const D = d.d / 1000;
    const noseLen = D * nose.len;
    const length = noseLen + d.len / 100;
    const shell = Math.PI * D * (d.len / 100) * tube.kgm2;
    const span = d.finSize * D;
    const finMass = d.fins * 0.75 * span * span * Math.max(1.2, tube.kgm2 * 1.5);
    const noseMass = 0.008 + nose.mass * (D / 0.07) ** 2;
    const chuteMass = d.chute ? 0.01 + (d.chute / 100) ** 2 * 0.06 : 0;
    const motorLen = Math.min(d.len / 100, 0.07 + m.impulse / 2500);
    const masses = [[shell, noseLen + d.len / 200], [finMass, length - span * 0.4], [noseMass + d.payload / 1000, noseLen * 0.6], [chuteMass, noseLen + 0.04], [m.mass + m.propellant, length - motorLen / 2]];
    const frame = { d: D, length, noseLen, motorLen, ...stability({ d: D, length, noseLen, nose: d.nose, fins: d.fins, finSize: d.finSize, masses }) };
    const stats = [['Total push', `${m.impulse} N·s`], ['Liftoff mass', `${(1000 * masses.reduce((a, [w]) => a + w, 0)).toFixed(0)} g`], ['Stability', `${frame.margin.toFixed(1)} widths`]];
    if (m.d > d.d) {
      return { value: 0, stars: 0, stats, frame, samples: [{ t: 0, x: 0, y: 0, vx: 0, vy: 0, F: 0, left: 1, att: 0 }, { t: 2, x: 0, y: 0, vx: 0, vy: 0, F: 0, left: 1, att: 0 }], events: [{ t: 0.5, id: 'fizzle', text: 'The motor does not fit in the tube.', kind: 'bad' }], fail: problem('fit', 'The motor does not fit', `That motor is ${m.d} mm across and the tube is ${d.d} mm.`, 'Widen the tube or pick a smaller motor.', 'd') };
    }
    const f = flight({
      dry: masses.reduce((a, [w]) => a + w, 0) - m.propellant, load: m.propellant,
      area: (Math.PI * D * D) / 4, cd: nose.cd + 0.12 + 0.02 * d.fins * d.finSize,
      motor: steadyMotor({ thrust: m.thrust, burn: m.impulse / m.thrust, propellant: m.propellant }),
      rail: 1.2, stable: frame.margin > 0, maxQ: tube.q,
      chute: d.chute ? { area: (Math.PI * (d.chute / 100) ** 2) / 4, delay: d.delay, limit: 28 } : null,
    });
    const best = f.max.apogee === null ? null : Math.max(0, f.max.apogee - m.impulse / m.thrust);
    stats.push(['Top speed', `${f.max.v.toFixed(0)} m/s`]);
    if (best !== null) stats.push(['Top of climb after burnout', `${best.toFixed(1)} s`]);
    let fail = null;
    if (!f.off) fail = problem('stuck', 'It sat on the rail', 'The motor pushed less than the rocket weighs.', 'Use a bigger motor or a lighter rocket.', 'motor');
    else if (f.broken) fail = problem('shred', 'It shredded', `At ${f.broken.v.toFixed(0)} m/s the air pressure beat the tube.`, 'Use a stronger tube or a smaller motor.', 'tube');
    else if (frame.margin <= 0) fail = problem('flip', 'It looped out of control', 'The center of pressure was ahead of the balance point.', 'Use bigger fins, a longer body or payload in the nose.', 'finSize');
    else if (f.torn) fail = problem('zipper', 'The parachute ripped off', `It opened at ${f.max.openSpeed.toFixed(0)} m/s. It can take 28.`, `Set the delay near ${best.toFixed(1)} seconds, the top of the climb.`, 'delay');
    else if (f.impact > 8) fail = problem('hard', 'It landed too hard', `It hit at ${f.impact.toFixed(1)} m/s. The safe limit is 8.`, 'Use a bigger parachute, or a shorter delay so it opens before the ground.', 'chute');
    const miss = Math.abs(f.max.h - this.target);
    return { ...f, frame, stats, fail, value: f.max.h, stars: fail ? 0 : this.marks.filter((x) => miss <= x).length };
  },
  law: {
    middle: 'A motor’s total push is fixed. Weight and drag decide how much height that push buys.',
    high: 'Impulse J = F·t = Δ(mv). Drag = ½ρv²C_dA. It grows with the square of speed, so twice the impulse is less than twice the height.',
  },
};
