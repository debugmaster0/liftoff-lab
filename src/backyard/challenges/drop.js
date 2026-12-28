import { air } from '../../sim/atmosphere.js';
import { R_E, MU_E } from '../../sim/constants.js';
import { G } from '../physics.js';
import { slider, select, problem, starsFor } from '../fields.js';

// rho in kg/m³. absorb = J/cm² soaked up by each cm of thickness before it is gone.
const SHIELDS = {
  none:    { name: 'Bare egg carton', rho: 0, absorb: 8, color: '#c9b79c', fixed: true },
  choc:    { name: 'Chocolate', rho: 1300, absorb: 85, color: '#5b3522', note: 'Melts at body temperature. Melting soaks up heat and drips away, a bit like a real ablator.' },
  mallow:  { name: 'Marshmallow', rho: 300, absorb: 32, color: '#f3e9ea', note: 'Puffs into a crust of sugar foam.' },
  card:    { name: 'Cardboard', rho: 250, absorb: 20, color: '#b58a58' },
  foil:    { name: 'Foil-covered foam', rho: 60, absorb: 14, color: '#c8d0d6', note: 'Foil reflects radiant heat. Hot air touching it does not care.' },
  plywood: { name: 'Plywood', rho: 600, absorb: 120, color: '#c89b62' },
  cork:    { name: 'Cork', rho: 240, absorb: 130, color: '#a57c4f', note: 'Chars slowly. Real rockets use cork for exactly this.' },
};
const SHAPES = {
  blunt: { name: 'Blunt saucer', cd: 1.35, rn: 0.4 },
  ball:  { name: 'Ball', cd: 0.5, rn: 0.17 },
  dart:  { name: 'Pointy dart', cd: 0.15, rn: 0.012 },
};
// stop = crumple distance in meters.
const PADDING = {
  none:   { name: 'Nothing', stop: 0.004, mass: 0 },
  towel:  { name: 'Paper towels', stop: 0.012, mass: 0.03 },
  cereal: { name: 'Puffed cereal', stop: 0.022, mass: 0.09 },
  bubble: { name: 'Bubble wrap', stop: 0.035, mass: 0.05 },
  foam:   { name: 'Thick foam', stop: 0.06, mass: 0.11 },
};
const EGG_G = 120;
const D = 0.25;

export default {
  id: 'drop',
  name: 'Space egg drop',
  tagline: 'How high can you drop an egg without cooking or cracking it?',
  teaches: 'Heat, drag and impact',
  real: false,
  safety: 'Simulation only at this height. The padding and parachute part makes a great real egg drop from a safe height.',
  unit: 'km',
  metric: 'Survived a drop from',
  goal: 'The highest drop the egg survives',
  marks: [20, 100, 200],
  place: 'drop',
  defaults: { height: 40, shape: 'blunt', shield: 'card', thick: 0.6, chute: 120, open: 2, padding: 'bubble' },
  groups: [
    { title: 'The drop', fields: [
      slider('height', 'Drop from', 1, 400, 1, 'km', 'A balloon can manage 40 km. Higher needs a sounding rocket.'),
      select('shape', 'Capsule shape', SHAPES, 'Blunt keeps the hottest air away and slows down early.'),
    ] },
    { title: 'Kitchen heat shield', fields: [
      select('shield', 'Material', SHIELDS, 'It only has to last longer than the heat does.'),
      slider('thick', 'Thickness', 0.2, 6, 0.2, 'cm', 'Soaks up more heat and weighs more.', { when: (d) => !SHIELDS[d.shield].fixed }),
    ] },
    { title: 'Landing', fields: [
      slider('chute', 'Parachute width', 0, 250, 5, 'cm', 'Bigger lands softer.'),
      slider('open', 'Open parachute at', 0.1, 40, 0.1, 'km', 'Too high or too fast tears it.'),
      select('padding', 'Padding', PADDING, 'A longer stop means less force.'),
    ] },
  ],
  run(d) {
    const shield = SHIELDS[d.shield];
    const shape = SHAPES[d.shape];
    const pad = PADDING[d.padding];
    const area = (Math.PI * D * D) / 4;
    const thick = shield.fixed ? 1 : d.thick;
    const holds = shield.absorb * thick;
    const mass = 4 + pad.mass + (area * 1.2 * thick * shield.rho) / 100 + (d.chute / 100) ** 2 * 0.06;
    const chuteArea = (Math.PI * (d.chute / 100) ** 2) / 4;
    let y = d.height * 1000;
    let v = 0; // downward
    let t = 0;
    let heat = 0;
    let hottest = 0;
    let fastest = 0;
    let open = null;
    let torn = false;
    let cooked = null;
    let next = 0;
    const samples = [];
    const events = [{ t: 0, id: 'liftoff', text: `Released at ${d.height} km.`, kind: 'ok' }];
    while (y > 0 && t < 6000) {
      const atm = air(y);
      const slow = open !== null && t - open > 2;
      const dt = slow ? 0.1 : y > 60000 ? 0.25 : 0.05;
      let cda = shape.cd * area;
      if (open === null && d.chute && y <= d.open * 1000 && !cooked) {
        open = t;
        // What tears a canopy is air pressure, so thin air allows more speed.
        if (0.5 * atm.rho * v * v > 2500) {
          torn = true;
          events.push({ t, id: 'torn', text: `Parachute shredded at ${v.toFixed(0)} m/s.`, kind: 'bad' });
        } else events.push({ t, id: 'chute', text: 'Parachute open.', kind: 'ok' });
      }
      if (open !== null && !torn) cda += 1.3 * chuteArea * Math.min(1, (t - open) / 1.5);
      // Implicit drag, so a big chute on a light capsule cannot overshoot.
      const k = (0.5 * atm.rho * cda) / mass;
      const g = MU_E / (R_E + y) ** 2;
      v = (v + g * dt) / (1 + k * Math.abs(v) * dt);
      y -= v * dt;
      const flux = (1.7415e-4 * Math.sqrt(atm.rho / shape.rn) * v * v * v) / 1e4;
      // Below about Mach 1 the air is no hotter than the egg.
      if (v > atm.a) {
        heat += flux * dt;
        hottest = Math.max(hottest, flux);
      }
      fastest = Math.max(fastest, v);
      if (!cooked && heat > holds) {
        cooked = { y };
        events.push({ t, id: 'shred', text: 'The shield is gone. Egg: cooked.', kind: 'bad' });
      }
      if (t >= next) {
        samples.push({ t, x: 0, y: Math.max(0, y), vx: 0, vy: -v, F: 0, heat: flux, used: Math.min(1, heat / holds), chute: open !== null && !torn, att: 0, broken: !!cooked });
        next = t + (y < 200 ? 0.1 : 0.5);
      }
      t += dt;
    }
    const hit = (v * v) / (2 * pad.stop) / G;
    samples.push({ t, x: 0, y: 0, vx: 0, vy: 0, F: 0, heat: 0, used: Math.min(1, heat / holds), chute: open !== null && !torn, att: 0, broken: !!cooked || hit > EGG_G, landed: true });
    events.push({ t, id: 'landed', text: `Landed at ${v.toFixed(1)} m/s, ${hit.toFixed(0)} g on the egg.`, kind: hit > EGG_G ? 'bad' : 'ok' });
    let fail = null;
    if (cooked) fail = problem('cooked', 'Egg, cooked', `The shield soaks up ${holds.toFixed(0)} J/cm², and the air delivered more. Falling from higher means more speed before the air gets thick.`, 'Use cork, a thicker shield or a blunter shape.', 'shield');
    else if (torn) fail = problem('zipper', 'The parachute shredded', 'It opened where the air pushed too hard for the cloth.', 'Open it lower, where you have slowed down, or use a blunter shape.', 'open');
    else if (hit > EGG_G) fail = problem('crack', 'Egg, cracked', `The landing gave it ${hit.toFixed(0)} g. An egg takes about ${EGG_G}.`, 'Use a bigger parachute or better padding.', 'padding');
    const stats = [['Top speed', `${fastest.toFixed(0)} m/s`], ['Peak heating', `${hottest.toFixed(2)} W/cm²`], ['Heat soaked and limit', `${heat.toFixed(0)} / ${holds.toFixed(0)} J/cm²`], ['Landing', `${hit.toFixed(0)} g of ${EGG_G}`], ['Mass', `${mass.toFixed(2)} kg`]];
    const aux = { label: 'safety margin', unit: '%', value: 100 * Math.min(1 - heat / holds, 1 - hit / EGG_G) };
    return { samples, events, stats, fail, aux, duration: t, frame: { d: D, length: D }, value: fail ? 0 : d.height, stars: fail ? 0 : starsFor(d.height, this.marks) };
  },
  law: {
    middle: 'Height turns into speed, and air turns speed into heat. At the ground, padding stretches out the stop.',
    high: 'E = mgh becomes heat through q̇ = k·√(ρ/rₙ)·v³. On impact a = v²/2d, so twice the crumple distance is half the g.',
  },
};
