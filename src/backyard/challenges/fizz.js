import { PA, PSI, bottleMotor } from '../physics.js';
import { slider, select, problem, starsFor } from '../fields.js';
import { BOTTLES, bottleBody, bottleAirframe, flyBottle } from '../bottle.js';

// co2 = grams dissolved per liter. quick = how easily bubbles form.
const DRINKS = {
  diet:    { name: 'Diet cola', co2: 6.8, quick: 1, color: '#4a2415' },
  regular: { name: 'Regular cola', co2: 6.8, quick: 0.68, color: '#3b1c10' },
  lemon:   { name: 'Lemon-lime soda', co2: 6.4, quick: 0.6, color: '#cfe8b0' },
  seltzer: { name: 'Seltzer water', co2: 7.5, quick: 0.5, color: '#cfe6f2' },
  flat:    { name: 'Flat cola (opened yesterday)', co2: 1.2, quick: 0.7, color: '#4a2415' },
  juice:   { name: 'Apple juice', co2: 0, quick: 0, color: '#d9a441' },
};
const DROPS = {
  mint:   { name: 'Chewy mint candies', power: 1, mass: 2.7, note: 'Their rough coating is covered in pits where bubbles start.' },
  fruit:  { name: 'Fruit chew candies', power: 0.6, mass: 2.7 },
  salt:   { name: 'Spoons of table salt', power: 0.5, mass: 6 },
  marble: { name: 'Smooth glass marbles', power: 0.04, mass: 5, note: 'Too smooth to start many bubbles.' },
};
const STOPPERS = {
  loose: { name: 'Loose cork', release: 10 },
  snug:  { name: 'Snug cork', release: 16 },
  tight: { name: 'Very tight cork', release: 26 },
};

export default {
  id: 'fizz',
  name: 'Fizz rocket',
  tagline: 'How high can you get a 2-liter bottle with cola and mints?',
  teaches: 'Gas pressure and nucleation',
  real: true,
  safety: 'You can try this outdoors with an adult and safety glasses. Stand well back, never lean over the bottle, and never screw the cap on.',
  unit: 'm',
  metric: 'Peak height',
  goal: 'As high as possible',
  marks: [5, 10, 15],
  place: 'yard',
  defaults: { bottle: 'b2', drink: 'diet', fill: 70, temp: 20, drop: 'mint', count: 5, cork: 'snug', opening: 22, nose: 'party', ballast: 30, fins: 3, finSize: 0.7, chute: false, angle: 0 },
  groups: [
    { title: 'The fizz', fields: [
      select('bottle', 'Bottle', BOTTLES, 'Bigger bottles hold more gas and more weight.'),
      select('drink', 'Drink', DRINKS, 'The push comes from dissolved carbon dioxide.'),
      slider('fill', 'How full', 10, 90, 5, '%', 'Soda carries the gas, but empty space lets it push for longer.'),
      slider('temp', 'Drink temperature', 2, 40, 1, '°C', 'Warm soda lets go of its gas faster.'),
      select('drop', 'What you drop in', DROPS, 'Bubbles need rough spots to start.'),
      slider('count', 'How many', 0, 16, 1, '', 'More rough surface, up to a point.'),
    ] },
    { title: 'The launcher', fields: [
      select('cork', 'Cork', STOPPERS, 'Decides the pressure at the moment it pops free.'),
      slider('opening', 'Mouth opening', 5, 22, 1, 'mm', 'Wide dumps the push fast. Narrow stretches it out.'),
    ] },
    { title: 'The rocket', fields: bottleBody() },
  ],
  run(d) {
    const frame = bottleAirframe(d);
    const drink = DRINKS[d.drink];
    const drop = DROPS[d.drop];
    const T = 273 + d.temp;
    const liquid = (frame.volume * d.fill) / 100;
    const space = frame.volume - liquid;
    const surface = d.count * drop.power * drink.quick;
    const share = Math.min(0.56, (0.04 + 0.13 * surface ** 0.6) * (0.7 + d.temp / 60));
    const available = ((drink.co2 * liquid * 1000) / 44) * share; // moles that will come out
    const tau = 1.6 / (0.3 + surface ** 0.6) / Math.exp((d.temp - 20) / 30);
    const release = STOPPERS[d.cork].release * PSI;
    const needed = (release * space) / (8.314 * T);
    const peak = (available * 8.314 * T) / space / PSI;
    const stats = [['Pressure the fizz can build', `${peak.toFixed(0)} psi`], ['Cork pops at', `${STOPPERS[d.cork].release} psi`]];
    if (available <= needed) {
      const why = drink.co2 === 0 ? 'There is no dissolved gas in that drink, so nothing builds pressure.'
        : `The bubbles could build ${peak.toFixed(0)} psi and the cork needs ${STOPPERS[d.cork].release} psi to pop.`;
      return { value: 0, stars: 0, stats, frame, samples: [{ t: 0, x: 0, y: 0, vx: 0, vy: 0, F: 0, left: 1, att: 0 }, { t: 4, x: 0, y: 0, vx: 0, vy: 0, F: 0, left: 1, att: 0 }], events: [{ t: 0.5, id: 'fizzle', text: 'A sad little hiss.', kind: 'bad' }], fail: problem('fizzle', 'It just fizzled', why, 'Use diet cola, more mints, warmer soda, a fuller bottle or a looser cork.', drink.co2 < 2 ? 'drink' : 'cork') };
    }
    const wait = -tau * Math.log(1 - needed / available);
    const remaining = available - needed;
    const motor = bottleMotor({
      volume: frame.volume, liquid, rho: 960, temp: T, gamma: 1.12, opening: d.opening / 1000,
      gas: (PA * space) / (8.314 * T) + needed,
      fizz: (t) => (remaining / tau) * Math.exp(-t / tau),
    });
    const { f, fail, note } = flyBottle(d, frame, motor, liquid * 960 + (d.count * drop.mass) / 1000);
    stats.push(['Fizz time before the pop', `${wait.toFixed(1)} s`], ['Top speed', `${f.max.v.toFixed(1)} m/s`], ['Stability', `${frame.margin.toFixed(1)} widths`]);
    return { ...f, frame, stats, fail, note, value: f.max.h, stars: fail ? 0 : starsFor(f.max.h, this.marks) };
  },
  law: {
    middle: 'Mints give the gas a place to escape. The gas squeezes the soda out the bottom, and the soda pushes the bottle up.',
    high: 'Dissolved CO₂ leaves solution (Henry’s law) at nucleation sites, raising P = nRT/V. Then vₑ = √(2ΔP/ρ) and F = ṁ·vₑ.',
  },
};
