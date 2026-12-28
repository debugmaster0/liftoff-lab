import { makeDesign } from './design.js';

const kero = { fuel: 'rp1', ox: 'lox' };
const hydro = { fuel: 'lh2', ox: 'lox', insul: true, mat: 'alli', cool: 'regen' };
const crewHome = { type: 'capsule', shield: 'avcoat', thick: 4, chute: true, tower: true };

// Original example rockets. Each one completes its mission.
export const EXAMPLES = [
  {
    id: 'sparrow', blurb: 'One stage, four fins, one parachute.',
    design: () => makeDesign({ name: 'Sparrow',
      stages: [{ ...kero, d: 1.6, len: 2.2, size: 105, eps: 8, fins: 4, finSize: 1.2, gimbal: 4, ign: 1 }],
      payload: { type: 'probe', chute: true, power: 'battery', fineness: 2.4 },
      mission: { target: 'hop', goHome: true } }),
  },
  {
    id: 'kestrel', blurb: 'Two kerosene stages carry a satellite to low orbit.',
    design: () => makeDesign({ name: 'Kestrel',
      stages: [{ ...kero, d: 2.4, len: 18, n: 5, size: 290, eps: 16 }, { ...kero, d: 2.4, len: 4.6, size: 150, eps: 80, ign: 4 }],
      payload: { type: 'sat', cargo: 800 },
      mission: { target: 'leo' } }),
  },
  {
    id: 'packmule', blurb: 'A cargo capsule that docks, delivers and flies home.',
    design: () => makeDesign({ name: 'Packmule',
      stages: [{ ...kero, d: 3.6, len: 38, n: 9, size: 840, eps: 16 }, { ...kero, d: 3.6, len: 10, size: 780, eps: 110, ign: 5 }],
      payload: { type: 'cargo', cargo: 3000, sm: 1400, shield: 'pica', thick: 2, chute: true, dock: true },
      mission: { target: 'station', goHome: true } }),
  },
  {
    id: 'highwire', blurb: 'Solid boosters and a hydrogen upper stage.',
    design: () => makeDesign({ name: 'Highwire',
      stages: [{ ...kero, d: 3.6, len: 28, n: 3, size: 1500, eps: 18 }, { ...hydro, d: 3.6, len: 9.5, size: 210, eps: 120, ign: 5 }],
      boosters: { count: 4, d: 1.6, len: 12, size: 1000 },
      payload: { type: 'sat', cargo: 1600, nose: 'haack' },
      mission: { target: 'high' } }),
  },
  {
    id: 'slingshot', blurb: 'Flings a probe behind the Moon.',
    design: () => makeDesign({ name: 'Slingshot',
      stages: [{ fuel: 'ch4', ox: 'lox', d: 3.3, len: 30, n: 7, size: 700, eps: 18 }, { ...hydro, d: 3.3, len: 10, size: 200, eps: 110, ign: 4 }],
      payload: { type: 'probe', cargo: 500, nose: 'haack', fineness: 2 },
      mission: { target: 'flyby' } }),
  },
  {
    id: 'nightingale', blurb: 'Three people to lunar orbit and safely home.',
    design: () => makeDesign({ name: 'Nightingale',
      stages: [
        { ...kero, d: 8.4, len: 30, n: 9, size: 3000, eps: 18, mat: 'alli' },
        { ...hydro, d: 8.4, len: 18, n: 5, size: 800, eps: 50 },
        { ...hydro, d: 6, len: 13, size: 600, eps: 100, ign: 6 },
      ],
      payload: { ...crewHome, sm: 10000, smThrust: 90, power: 'cells' },
      mission: { target: 'lunar', goHome: true } }),
  },
  {
    id: 'dustdevil', blurb: 'A robot lander with its own descent engine.',
    design: () => makeDesign({ name: 'Dust Devil',
      stages: [
        { ...kero, d: 3.8, len: 30, n: 9, size: 780, eps: 16 },
        { ...hydro, d: 3.8, len: 13, size: 420, eps: 110, ign: 5 },
      ],
      payload: { type: 'lander', sm: 3300, smThrust: 30, legs: true },
      mission: { target: 'landing' } }),
  },
  {
    id: 'leviathan', blurb: 'A giant. Lands a crew and brings them back.',
    design: () => makeDesign({ name: 'Leviathan',
      stages: [
        { ...kero, d: 10, len: 36, n: 13, size: 3700, eps: 18, mat: 'alli' },
        { ...hydro, d: 10, len: 24, n: 6, size: 1100, eps: 50 },
        { ...hydro, d: 7.5, len: 17.5, size: 1000, eps: 100, ign: 8 },
      ],
      payload: { ...crewHome, legs: true, sm: 30000, smThrust: 150, power: 'cells' },
      mission: { target: 'landing', goHome: true } }),
  },
];

// Repair jobs. Each fails for one main reason. `fix` is the known repair, used by the tests and by "Show me".
export const CHALLENGES = [
  {
    id: 'wet-match', title: 'The wet match', learn: 'Combustion', level: 1,
    brief: 'The kerosene tanks are full and the pumps are running. Nothing happens at T-0.',
    hint: 'Open stage 1 and read what the test stand says. What does a flame need?',
    design: () => makeDesign({ name: 'Wet Match',
      stages: [{ fuel: 'rp1', ox: 'none', mr: 2.56, d: 1.6, len: 2.2, size: 105, eps: 8, fins: 4, finSize: 1.2, ign: 1 }],
      payload: { type: 'probe', chute: true, power: 'battery' }, mission: { target: 'hop', goHome: true } }),
    fix: (d) => { d.stages[0].ox = 'lox'; d.stages[0].mr = 2.56; },
  },
  {
    id: 'couch', title: 'Couch potato', learn: "Newton's laws", level: 1,
    brief: 'It roars and smokes, and it does not move an inch.',
    hint: 'Thrust has to beat weight. Look at liftoff thrust-to-weight.',
    design: () => makeDesign({ name: 'Couch Potato',
      stages: [{ ...kero, d: 2.4, len: 18, n: 2, size: 290, eps: 16 }, { ...kero, d: 2.4, len: 4.6, size: 150, eps: 80, ign: 4 }],
      payload: { cargo: 800 } }),
    fix: (d) => { d.stages[0].n = 5; },
  },
  {
    id: 'flipflop', title: 'Flip-flop', learn: 'Stability', level: 2,
    brief: 'A cheap little rocket with fixed engines. It flips over seconds after launch.',
    hint: 'Compare the center of mass with the center of pressure. Add something at the tail.',
    design: () => makeDesign({ name: 'Flip-Flop',
      stages: [{ ...kero, d: 1.6, len: 2.2, size: 105, eps: 8, gimbal: 0, ign: 1 }],
      payload: { type: 'probe', chute: true, power: 'battery' }, mission: { target: 'hop', goHome: true } }),
    fix: (d) => { d.stages[0].fins = 6; d.stages[0].finSize = 1.2; },
  },
  {
    id: 'bell', title: 'Too much bell', learn: 'Gas pressure', level: 2,
    brief: 'Bigger nozzles are more efficient, so somebody put space nozzles on the first stage.',
    hint: 'Air pushes back on a nozzle. How does the exit pressure compare with sea level?',
    design: () => makeDesign({ name: 'Big Bell',
      stages: [{ ...kero, d: 3.2, len: 11, n: 1, size: 1400, eps: 90 }, { ...kero, d: 2.4, len: 4.6, size: 150, eps: 80, ign: 4 }],
      payload: { cargo: 400 } }),
    fix: (d) => { d.stages[0].eps = 16; },
  },
  {
    id: 'diet', title: 'Almost orbit', learn: 'The rocket equation', level: 3,
    brief: 'It reaches space beautifully, and then falls into the ocean.',
    hint: 'Check the delta-v bar. Remove dead mass or add upper stage propellant.',
    design: () => makeDesign({ name: 'Nearly',
      stages: [{ ...kero, d: 2.4, len: 18, n: 5, size: 290, eps: 16 }, { ...kero, d: 2.4, len: 4.6, size: 150, eps: 80, ign: 4, mat: 'steel', wall: 'heavy' }],
      payload: { cargo: 3600 } }),
    fix: (d) => { d.payload.cargo = 600; d.stages[1].mat = 'alli'; d.stages[1].wall = 'normal'; },
  },
  {
    id: 'squash', title: 'Crunch time', learn: 'Dynamic pressure', level: 3,
    brief: 'Ultra-light construction saves tons of mass. It also folds up about a minute into flight.',
    hint: 'Max-Q is the peak air pressure. What sets how much the body can take?',
    design: () => makeDesign({ name: 'Origami',
      stages: [{ ...kero, d: 2.4, len: 18, n: 6, size: 290, eps: 14, body: 'waist', wall: 'light' }, { ...kero, d: 2.4, len: 4.6, size: 150, eps: 80, ign: 4, mat: 'al', wall: 'light' }],
      payload: { cargo: 300 }, mission: { bucket: false } }),
    fix: (d) => { d.stages.forEach((s) => { s.body = 'straight'; s.wall = 'normal'; }); d.stages[0].n = 5; d.mission.bucket = true; },
  },
  {
    id: 'toast', title: 'Toasted', learn: 'Energy and heat', level: 4,
    brief: 'The cargo run works perfectly, right up until the trip home.',
    hint: 'A heat shield has two limits: how hot, and how much heat in total.',
    design: () => makeDesign({ name: 'Toaster',
      stages: [{ ...kero, d: 3.6, len: 38, n: 9, size: 840, eps: 16 }, { ...kero, d: 3.6, len: 10, size: 780, eps: 110, ign: 5 }],
      payload: { type: 'cargo', cargo: 2000, sm: 1400, shield: 'cork', thick: 0.5, chute: true, dock: true },
      mission: { target: 'station', goHome: true } }),
    fix: (d) => { d.payload.shield = 'pica'; d.payload.thick = 2; },
  },
  {
    id: 'one-match', title: 'One match left', learn: 'Orbital transfers', level: 4,
    brief: 'It reaches low orbit and then refuses to climb any higher, with fuel still in the tank.',
    hint: 'How many separate burns does a high orbit need? Count the igniters.',
    design: () => makeDesign({ name: 'One Match',
      stages: [{ ...kero, d: 3.6, len: 28, n: 3, size: 1500, eps: 18 }, { ...hydro, d: 3.6, len: 9.5, size: 210, eps: 120, ign: 1 }],
      boosters: { count: 4, d: 1.6, len: 12, size: 1000 },
      payload: { type: 'sat', cargo: 1600 }, mission: { target: 'high' } }),
    fix: (d) => { d.stages[1].ign = 4; },
  },
];

export const blankRocket = () => makeDesign({
  name: 'My first rocket',
  stages: [{ ...kero, d: 1.8, len: 3.6, size: 260, eps: 9, ign: 1, fins: 4, finSize: 1.2 }],
  payload: { type: 'probe', chute: true, power: 'battery' },
  mission: { target: 'hop', goHome: true },
});
