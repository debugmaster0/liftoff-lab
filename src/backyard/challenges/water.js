import { PA, PSI, bottleMotor } from '../physics.js';
import { slider, select, problem, starsFor } from '../fields.js';
import { BOTTLES, bottleBody, bottleAirframe, flyBottle } from '../bottle.js';

const LIQUIDS = {
  water: { name: 'Tap water', rho: 1000, color: '#4fa6e8' },
  salt:  { name: 'Very salty water', rho: 1180, color: '#8fc2dc' },
  oil:   { name: 'Vegetable oil (messy)', rho: 915, color: '#d9c65c' },
};

export default {
  id: 'water',
  name: 'Water rocket',
  tagline: 'Tap water and a bike pump. How far past the trees?',
  teaches: 'Newton’s third law',
  real: true,
  safety: 'You can build this with an adult. Wear safety glasses, stay under about 70 psi for real, and launch from a distance with a string.',
  unit: 'm',
  metric: 'Peak height',
  goal: 'As high as possible',
  marks: [15, 35, 55],
  place: 'yard',
  defaults: { bottle: 'b2', liquid: 'water', fill: 50, psi: 50, opening: 22, nose: 'party', ballast: 40, fins: 3, finSize: 0.7, chute: false, angle: 0 },
  groups: [
    { title: 'The engine', fields: [
      select('bottle', 'Bottle', BOTTLES, 'Bigger holds more energy. Thin big bottles burst sooner.'),
      select('liquid', 'Liquid', LIQUIDS, 'Heavier liquid pushes harder and is heavier to lift.'),
      slider('fill', 'How full', 0, 90, 5, '%', 'Water is the mass you throw. Air is the spring that throws it.'),
      slider('psi', 'Pump pressure', 10, 170, 5, 'psi', 'More squeeze stores more energy, until the bottle bursts.'),
      slider('opening', 'Nozzle', 5, 22, 1, 'mm', 'Narrow nozzles push gently for longer.'),
    ] },
    { title: 'The rocket', fields: bottleBody() },
  ],
  run(d) {
    const frame = bottleAirframe(d);
    const liquid = (frame.volume * d.fill) / 100;
    const p = PA + d.psi * PSI;
    const stats = [['Stored energy', `${(p * (frame.volume - liquid) * Math.log(p / PA)).toFixed(0)} J`], ['Bottle bursts at', `${frame.burst} psi`]];
    if (d.psi >= frame.burst) {
      return {
        value: 0, stars: 0, stats, frame,
        samples: [{ t: 0, x: 0, y: 0, vx: 0, vy: 0, F: 0, left: 1, att: 0 }, { t: 3, x: 0, y: 0, vx: 0, vy: 0, F: 0, left: 1, att: 0, broken: true }],
        events: [{ t: 0.8, id: 'shred', text: 'BANG. The bottle burst.', kind: 'bad' }],
        fail: problem('burst', 'The bottle burst', `Soda bottles this size give out near ${frame.burst} psi. This is why real builders stay at about 70 or below and stand back.`, 'Pump less, or use a smaller bottle, which is stronger.', 'psi'),
      };
    }
    const rho = LIQUIDS[d.liquid].rho;
    const motor = bottleMotor({ volume: frame.volume, liquid, rho, gamma: 1.3, opening: d.opening / 1000, gas: (p * (frame.volume - liquid)) / (8.314 * 293) });
    const { f, fail, note } = flyBottle(d, frame, motor, liquid * rho);
    stats.push(['Top speed', `${f.max.v.toFixed(1)} m/s`], ['Launch kick', `${f.max.a.toFixed(0)} g`], ['Stability', `${frame.margin.toFixed(1)} widths`]);
    return { ...f, frame, stats, fail, note, value: f.max.h, stars: fail ? 0 : starsFor(f.max.h, this.marks) };
  },
  law: {
    middle: 'The air shoves the water down, and the water shoves the bottle up. About a third full is a good place to start.',
    high: 'vₑ = √(2ΔP/ρ), F = ṁ·vₑ = 2·A·ΔP. The pressure falls as the air expands: P·V^γ stays constant.',
  },
};
