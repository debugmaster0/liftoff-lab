import { G } from '../physics.js';
import { slider, select, problem } from '../fields.js';

// rho = kg stored per liter.
const PROPELLANTS = {
  n2:    { name: 'Compressed nitrogen', isp: 68, rho: 0.28, color: '#b8c6d0', note: 'The classic cold-gas thruster. Nothing burns.' },
  air:   { name: 'Compressed air', isp: 66, rho: 0.3, color: '#cfe3ee', note: 'Nearly the same as nitrogen, because air mostly is nitrogen.' },
  but:   { name: 'Butane (lighter gas)', isp: 65, rho: 0.57, color: '#e0d49a', note: 'Stores as a liquid, so more fits in the tank. Nothing burns here either.' },
  steam: { name: 'Water, heated to steam', isp: 120, rho: 1, color: '#5da9e9', note: 'A real satellite propellant. Solar power boils it.' },
  htp:   { name: 'Hydrogen peroxide', isp: 150, rho: 1.39, color: '#d6e6f2', note: 'A catalyst turns it into hot steam and oxygen.' },
  hydr:  { name: 'Hydrazine', isp: 220, rho: 1, color: '#e58f7b', note: 'The standard for big satellites. Too toxic for most student projects.' },
  cola:  { name: 'Shaken cola', isp: 4, rho: 1.01, color: '#6b3a22', note: 'It does push. Barely.' },
};
const STOPPED = 0.02; // m/s

export default {
  id: 'nudge',
  name: 'Satellite nudge',
  tagline: 'Gas thrusters in orbit. Move exactly 100 m and stop.',
  teaches: 'Delta-v with nothing in the way',
  real: false,
  safety: 'Simulation only. Distances are measured relative to where the satellite started.',
  unit: 'm',
  metric: 'Distance moved',
  goal: 'Exactly 100 m, then stop',
  target: 100,
  marks: [20, 5, 1],
  place: 'space',
  defaults: { size: 3, prop: 'n2', tank: 200, thrust: 100, push: 20, coast: 100, brake: 20 },
  groups: [
    { title: 'Satellite', fields: [
      slider('size', 'CubeSat size', 1, 12, 1, 'units', 'Each 10 cm unit is about 1.3 kg.'),
      select('prop', 'Thruster propellant', PROPELLANTS, 'Speed of the gas decides how far a gram goes.'),
      slider('tank', 'Tank', 5, 600, 5, 'mL', 'More propellant, more mass.'),
      slider('thrust', 'Thruster', 10, 500, 5, 'mN', 'A hundred millinewtons is the weight of a grape.'),
    ] },
    { title: 'Flight program', fields: [
      slider('push', 'Push forward for', 0, 120, 0.5, 's', 'Sets your speed.'),
      slider('coast', 'Coast for', 0, 600, 1, 's', 'Speed × time = distance. This part is free.'),
      slider('brake', 'Push backward for', 0, 120, 0.25, 's', 'Nothing slows you down in space except you.'),
    ] },
  ],
  run(d) {
    const p = PROPELLANTS[d.prop];
    const ve = p.isp * G;
    const load = (d.tank / 1000) * p.rho;
    const dry = d.size * 1.33 + (d.tank / 1000) * 0.35;
    const F = d.thrust / 1000;
    const rate = F / ve;
    const dv = ve * Math.log((dry + load) / dry);
    let fuel = load;
    let x = 0;
    let v = 0;
    let t = 0;
    let spent = 0;
    let empty = null;
    let next = 0;
    const samples = [];
    const events = [];
    const step = (F0, dt) => {
      let push = 0;
      if (F0 && fuel > 0) {
        push = F0;
        fuel -= rate * dt;
        if (fuel <= 0) {
          empty = t;
          events.push({ t, id: 'empty', text: 'Tank empty.', kind: 'bad' });
        }
      }
      const a = push / (dry + Math.max(0, fuel));
      spent += Math.abs(a) * dt;
      v += a * dt;
      x += v * dt;
      t += dt;
      if (t >= next) {
        samples.push({ t, x, y: 0, vx: v, vy: 0, F: push, left: Math.max(0, fuel / load), att: 0 });
        next = t + (push ? 0.2 : 1);
      }
    };
    const leg = (seconds, force, text) => {
      if (!seconds) return;
      events.push({ t, id: text ? 'burn' : 'coast', text: text || 'Coasting. No fuel needed.', kind: 'ok' });
      const dt = force ? 0.05 : 0.25;
      for (let i = 0, n = Math.round(seconds / dt); i < n; i++) step(force, dt);
    };
    leg(d.push, F, 'Thruster on. Pushing forward.');
    leg(d.coast, 0);
    leg(d.brake, -F, 'Pushing backward to brake.');
    const parked = x;
    const speed = v;
    for (let i = 0; i < 40; i++) step(0, 0.25); // watch whether it really stopped
    events.push({ t, id: 'landed', text: Math.abs(speed) < STOPPED ? `Stopped at ${parked.toFixed(1)} m.` : `Still drifting at ${(speed * 100).toFixed(1)} cm/s.`, kind: Math.abs(speed) < STOPPED ? 'ok' : 'warn' });
    let fail = null;
    if (empty !== null) fail = problem('empty', 'Out of propellant', `Only ${dv.toFixed(2)} m/s of delta-v was aboard, and this program needs more.`, 'Use shorter pushes, a bigger tank or faster exhaust.', 'tank');
    else if (Math.abs(speed) >= STOPPED) fail = problem('drift', 'It did not stop', `It is drifting ${speed > 0 ? 'forward' : 'backward'} at ${Math.abs(speed * 100).toFixed(1)} cm/s, forever.`, speed > 0 ? 'Brake a little longer. Match it to the push.' : 'Brake a little less. It got lighter, so it stops faster than it started.', 'brake');
    const miss = Math.abs(parked - this.target);
    const stats = [['Delta-v aboard', `${dv.toFixed(2)} m/s`], ['Delta-v used', `${spent.toFixed(2)} m/s`], ['Cruise speed', `${(((F * d.push) / (dry + load)) * 100).toFixed(1)} cm/s`], ['Final speed', `${(Math.abs(speed) < 0.0005 ? 0 : speed * 100).toFixed(1)} cm/s`]];
    const aux = { label: 'spare delta-v', unit: ' m/s', value: dv - spent };
    return { samples, events, stats, fail, aux, duration: t, frame: { d: 0.1, length: 0.1 * d.size }, value: parked, stars: fail ? 0 : this.marks.filter((m) => miss <= m).length };
  },
  law: {
    middle: 'With no air and no friction, you keep moving until you push the other way. Every change of speed costs delta-v.',
    high: 'Δv = vₑ·ln(m₀/m₁) = spent on both burns. Distance ≈ v·t for the coast. A slower trip needs less propellant.',
  },
};
