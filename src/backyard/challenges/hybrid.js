import { NOSES, stability, flight, steadyMotor, G } from '../physics.js';
import { slider, select, problem, starsFor } from '../fields.js';
import { TUBES } from '../tube.js';

const FUELS = {
  wax:    { name: 'Paraffin (candle wax)', isp: 225, push: 1, color: '#eadfbf', note: 'Melts into droplets that burn fast, so it pushes hard.' },
  rubber: { name: 'Synthetic rubber', isp: 228, push: 0.6, color: '#3a3a3a', note: 'Efficient, but it burns slowly, so it pushes less.' },
  oil:    { name: 'Gelled vegetable oil', isp: 200, push: 0.8, color: '#d9c65c', note: 'It really burns. It also leaves gunk, so efficiency suffers.' },
  print:  { name: '3D-printed plastic', isp: 208, push: 0.65, color: '#e06a4a' },
  salami: { name: 'Salami', isp: 175, push: 0.5, color: '#a8433c', note: 'A TV show really flew a salami-fueled hybrid. It worked, sort of.' },
  wood:   { name: 'Pine dowel', isp: 160, push: 0.4, color: '#d8b27a' },
};
// kg = kilograms per liter of tank.
const OXIDIZERS = {
  n2o:  { name: 'Nitrous oxide', factor: 1, kg: 0.75, ratio: 7, color: '#7ac7b0', note: 'Laughing gas. It pressurizes itself, so student teams love it.' },
  htp:  { name: 'Hydrogen peroxide', factor: 1.02, kg: 1.35, ratio: 7.5, color: '#bcd9ea', note: 'Dense, but hard to handle.' },
  gox:  { name: 'Oxygen gas', factor: 1.12, kg: 0.2, ratio: 2.6, color: '#4f9dff', note: 'Efficient, but a gas takes a lot of tank.' },
  air:  { name: 'Compressed air', factor: 0.5, kg: 0.18, ratio: 11, color: '#cfe3ee', note: 'Only 21% of air is oxygen. The rest is dead weight.' },
  ln2:  { name: 'Liquid nitrogen', factor: 0, kg: 0.8, ratio: 7, color: '#8fb8d8', note: 'Cold and dramatic, with no oxygen to share.' },
};

export default {
  id: 'hybrid',
  name: 'Student hybrid',
  tagline: 'Candle wax and laughing gas. Can a school team reach 10 km?',
  teaches: 'The rocket equation with drag',
  real: false,
  safety: 'Simulation only. University teams fly rockets like this under expert supervision, with range approval.',
  unit: 'm',
  metric: 'Peak height',
  goal: '10,000 m',
  marks: [3000, 6000, 10000],
  place: 'desert',
  defaults: { fuel: 'wax', ox: 'n2o', tank: 8, thrust: 1500, tube: 'glass', d: 16, nose: 'ogive', fins: 4, finSize: 1, payload: 4, chute: 220 },
  groups: [
    { title: 'Hybrid motor', fields: [
      select('fuel', 'Solid fuel', FUELS, 'The part that just sits there until oxidizer blows over it.'),
      select('ox', 'Oxidizer', OXIDIZERS, 'The valve on this is the throttle and the off switch.'),
      slider('tank', 'Oxidizer tank', 1, 30, 1, 'L', 'More burn time, more mass, longer rocket.'),
      slider('thrust', 'Injector size', 300, 8000, 100, 'N', 'Opens up the flow. Too much shreds, too little wobbles off the rail.'),
    ] },
    { title: 'Airframe', fields: [
      select('tube', 'Body', TUBES, 'It has to survive going supersonic.'),
      slider('d', 'Diameter', 10, 30, 1, 'cm', 'Narrow cuts drag and makes the rocket long.'),
      select('nose', 'Nose cone', NOSES, 'Worth kilometers at this speed.'),
      slider('fins', 'Fins', 0, 6, 1, '', 'Keep the nose first.'),
      slider('finSize', 'Fin size', 0.4, 1.6, 0.05, '× Ø', 'Only as big as stability needs.', { when: (d) => d.fins > 0 }),
    ] },
    { title: 'Payload and recovery', fields: [
      slider('payload', 'Science payload', 2, 20, 0.5, 'kg', 'It sits in the nose, which also helps stability.'),
      slider('chute', 'Parachute width', 0, 400, 10, 'cm', 'Opens at the top.'),
    ] },
  ],
  run(d) {
    const fuel = FUELS[d.fuel];
    const ox = OXIDIZERS[d.ox];
    const tube = TUBES[d.tube];
    const D = d.d / 100;
    const area = (Math.PI * D * D) / 4;
    const oxMass = d.tank * ox.kg;
    const fuelMass = oxMass / ox.ratio;
    const propellant = oxMass + fuelMass;
    const tankLen = d.tank / 1000 / (area * 0.85);
    const grainLen = Math.max(0.2, fuelMass / 900 / (area * 0.5));
    const bodyLen = tankLen + grainLen + 0.8;
    const noseLen = D * NOSES[d.nose].len * 1.5;
    const length = bodyLen + noseLen;
    const span = d.finSize * D;
    const thrust = d.thrust * fuel.push;
    const shell = Math.PI * D * bodyLen * tube.kgm2 * 1.4;
    const finMass = d.fins * 0.75 * span * span * 4;
    const engine = 1.5 + thrust / 1500;
    const head = 1.5 + (d.chute / 100) ** 2 * 0.15;
    const tankMass = 0.4 * d.tank ** 0.85;
    const tankMid = noseLen + 0.6 + tankLen / 2;
    const masses = [[shell, noseLen + bodyLen / 2], [finMass, length - span * 0.4], [engine, length - grainLen / 2], [head + d.payload, noseLen * 0.8], [tankMass, tankMid], [oxMass, tankMid], [fuelMass, length - grainLen / 2]];
    const total = masses.reduce((a, [m]) => a + m, 0);
    const frame = { d: D, length, noseLen, tankLen, grainLen, ...stability({ d: D, length, noseLen, nose: d.nose, fins: d.fins, finSize: d.finSize, masses }) };
    const ve = fuel.isp * ox.factor * G;
    const burn = ve ? (propellant * ve) / thrust : 0;
    const dv = ve * Math.log(total / (total - propellant));
    const stats = [['Liftoff mass', `${total.toFixed(1)} kg`], ['Delta-v', `${dv.toFixed(0)} m/s`], ['Burn time', ve ? `${burn.toFixed(1)} s` : 'none'], ['Stability', `${frame.margin.toFixed(1)} widths`]];
    if (!ve) {
      return { value: 0, stars: 0, stats, frame, samples: [{ t: 0, x: 0, y: 0, vx: 0, vy: 0, F: 0, left: 1, att: 0 }, { t: 3, x: 0, y: 0, vx: 0, vy: 0, F: 0, left: 1, att: 0 }], events: [{ t: 0.5, id: 'fizzle', text: 'A cold white cloud. No fire.', kind: 'bad' }], fail: problem('inert', 'It would not burn', 'Nitrogen has no oxygen to give, so the fuel just got cold.', 'Pick a real oxidizer, such as nitrous oxide.', 'ox') };
    }
    const f = flight({
      dry: total - propellant, load: propellant, area, cd: NOSES[d.nose].cd + 0.08 + 0.015 * d.fins * d.finSize,
      motor: steadyMotor({ thrust, burn, propellant }), rail: 6, angle: 2,
      stable: frame.margin > 0, maxQ: tube.q,
      chute: d.chute ? { area: (Math.PI * (d.chute / 100) ** 2) / 4, delay: null, limit: 90 } : null,
    });
    stats.push(['Top speed', `${f.max.v.toFixed(0)} m/s`]);
    let fail = null;
    if (!f.off) fail = problem('stuck', 'It never left the rail', 'Thrust was less than weight.', 'Open up the injector or shrink the tank.', 'thrust');
    else if (f.broken) fail = problem('shred', 'It shredded', `Air pressure at ${f.broken.v.toFixed(0)} m/s beat the airframe.`, 'Use a stronger body or a smaller injector.', 'tube');
    else if (frame.margin <= 0) fail = problem('flip', 'It flipped', 'The center of pressure was ahead of the balance point.', 'Use bigger fins or more weight in the nose.', 'finSize');
    else if (f.railSpeed !== null && f.railSpeed < 14) fail = problem('rail', 'Too slow off the rail', `It left the rail at ${f.railSpeed.toFixed(0)} m/s. Fins need about 14 to steer, so the range officer would call it unsafe.`, 'Open up the injector or lighten the rocket.', 'thrust');
    else if (f.torn) fail = problem('zipper', 'The parachute ripped off', 'It was still moving too fast at the top.', 'Fly straighter or slower.', 'chute');
    else if (f.impact > 11) fail = problem('hard', 'It landed too hard', `It hit at ${f.impact.toFixed(0)} m/s. The limit is 11.`, 'Use a bigger parachute.', 'chute');
    return { ...f, frame, stats, fail, value: f.max.h, stars: fail ? 0 : starsFor(f.max.h, this.marks) };
  },
  law: {
    middle: 'More fuel helps until its tank and the air cancel it out. Slim and light wins.',
    high: 'Δv = vₑ·ln(m₀/m₁), but above Mach 1 drag takes a large bite of it. Ballistic coefficient m/(C_dA) matters as much as Δv.',
  },
};
