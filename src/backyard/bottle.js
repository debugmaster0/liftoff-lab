import { NOSES, stability, flight } from './physics.js';
import { slider, select, toggle, problem } from './fields.js';

export const BOTTLES = {
  b05: { name: '500 mL', volume: 0.00052, mass: 0.022, d: 0.066, len: 0.21, burst: 175 },
  b1:  { name: '1 liter', volume: 0.00105, mass: 0.036, d: 0.085, len: 0.27, burst: 160 },
  b2:  { name: '2 liters', volume: 0.0021, mass: 0.05, d: 0.108, len: 0.31, burst: 150 },
  b3:  { name: '3 liters', volume: 0.0031, mass: 0.078, d: 0.125, len: 0.36, burst: 115 },
};

export const bottleBody = () => [
  select('nose', 'Nose cone', NOSES, 'A rounded or pointed front slips through the air.'),
  slider('ballast', 'Clay in the nose', 0, 150, 5, 'g', 'Moves the balance point forward so it flies straight. Too much is just dead weight.'),
  slider('fins', 'Cardboard fins', 0, 6, 1, '', 'Pull the center of pressure toward the tail.'),
  slider('finSize', 'Fin size', 0.3, 1.2, 0.05, '× Ø', 'Bigger fins steer better and drag more.', { when: (d) => d.fins > 0 }),
  toggle('chute', 'Trash-bag parachute', 'Saves the rocket for another flight.'),
  slider('angle', 'Launch angle', 0, 45, 1, '° tilt', 'Straight up gives the most height.'),
];

export function bottleAirframe(d) {
  const b = BOTTLES[d.bottle];
  const nose = NOSES[d.nose];
  const noseLen = b.d * nose.len;
  const length = noseLen + b.len;
  const finMass = d.fins * 0.011 * (d.finSize * b.d / 0.07) ** 2;
  const chute = d.chute ? 0.03 : 0;
  const ballast = d.ballast / 1000;
  const masses = [[b.mass, noseLen + b.len * 0.5], [nose.mass + chute, noseLen * 0.7], [ballast, noseLen * 0.3], [finMass, length - d.finSize * b.d * 0.4]];
  return {
    ...b, length, noseLen,
    dry: b.mass + nose.mass + chute + ballast + finMass,
    ...stability({ d: b.d, length, noseLen, nose: d.nose, fins: d.fins, finSize: d.finSize, masses }),
  };
}

export function flyBottle(d, frame, motor, load) {
  const area = (Math.PI * frame.d * frame.d) / 4;
  const cd = NOSES[d.nose].cd + 0.025 * d.fins * (d.finSize / 0.5) ** 2;
  const f = flight({
    dry: frame.dry, load, area, cd, motor, angle: d.angle, rail: 0.3,
    stable: frame.margin > 0,
    chute: d.chute ? { area: 0.45, delay: null, limit: 30 } : null,
  });
  let fail = null;
  let note = null;
  if (!f.off) fail = problem('stuck', 'It never left the ground', 'The push was weaker than the weight of the bottle and its liquid.', 'Use less liquid, more pressure or a wider opening.', 'fill');
  else if (frame.margin <= 0) fail = problem('flip', 'It tumbled', 'The balance point was behind the center of pressure, so the air spun it around.', 'Add fins, make them bigger, or put clay in the nose.', 'fins');
  else if (f.impact > 9) note = problem('hard', 'It came down hard', `It hit the ground at ${f.impact.toFixed(0)} m/s.`, 'A parachute lets you fly it again.', 'chute');
  return { f, fail, note };
}
