import { FUELS, OXIDIZERS, PROVEN } from '../sim/propellants.js';
import { FEEDS, COOLING } from '../sim/engine.js';
import { MATERIALS, WALLS, BODIES, NOSES, PAYLOADS, ENTRY_SHAPES, SHIELDS, POWER, WINDS } from '../sim/parts.js';
import { MISSIONS } from '../sim/missions.js';

// Every editable control. `help` shows in middle school mode, `tech` in high school mode.
const slider = (key, label, help, tech, unit = '', extra = {}) => ({ key, label, help, tech, unit, kind: 'slider', ...extra });
const select = (key, label, options, help, tech, extra = {}) => ({ key, label, options, help, tech, kind: 'select', ...extra });
const toggle = (key, label, help, tech, extra = {}) => ({ key, label, help, tech, kind: 'toggle', ...extra });
const liquid = (s) => !(s.ox === 'none' ? FUELS[s.fuel].state === 'solid' : FUELS[s.fuel].state === 'solid' && OXIDIZERS[s.ox].state === 'solid');

export const STAGE_GROUPS = [
  { title: 'Propellant test stand', stand: true, fields: [
    select('fuel', 'Fuel', FUELS, 'The stuff that burns.', 'The reducer. Low molar mass exhaust gives high exhaust velocity.'),
    select('ox', 'Oxidizer', OXIDIZERS, 'What lets it burn, since space has no air.', 'The electron acceptor.', {
      group: (key, s) => (PROVEN[s.fuel].includes(key) ? 'Flight-proven with this fuel' : 'Experimental: may not work'),
    }),
    slider('mr', 'Mixture ratio', 'How many kilograms of oxidizer for each kilogram of fuel.', 'O/F by mass. Peak Isp sits fuel-rich of stoichiometric.', ': 1', { log: true, when: (s) => s.ox !== 'none' }),
  ] },
  { title: 'Body', fields: [
    select('body', 'Body shape', BODIES, 'Shape changes drag, strength and room for fuel.', 'Corners add drag and stress concentrations.', { swatches: 'body' }),
    slider('d', 'Diameter', 'Wider holds much more fuel but hits more air.', 'Volume grows with d². So does frontal area.', 'm', { log: true }),
    slider('len', 'Tank length', 'Longer tanks hold more fuel.', 'Slender bodies bend more easily at max-Q.', 'm', { log: true }),
    select('mat', 'Material', MATERIALS, 'Lighter is better, until it breaks.', 'Specific strength drives the dry mass fraction.'),
    select('wall', 'Wall thickness', WALLS, 'Thicker walls are stronger and heavier.', 'Trades structural margin against mass ratio.'),
  ] },
  { title: 'Engines', fields: [
    slider('n', 'Number of engines', 'More engines push harder.', 'Limited by the base area for nozzles.'),
    slider('size', 'Engine size', 'How big each engine is, by how hard it pushes.', 'Sets throat area: F ≈ 1.6 · pc · At.', 'kN', { log: true }),
    slider('eps', 'Nozzle expansion', 'Small bells for thick air, big bells for space.', 'ε = exit area / throat area. Separation occurs when pe < 0.3 pa.', ': 1', { log: true }),
    slider('gimbal', 'Gimbal swivel', 'Lets engines tilt to steer.', 'Control torque = F · sin δ · arm.', '°'),
    slider('ign', 'Igniters', 'One spark for each time the engine starts.', 'Hypergolic pairs and monopropellant catalysts need none.'),
    select('feed', 'Propellant feed', FEEDS, 'How fuel gets shoved into the engine.', 'Higher chamber pressure allows more expansion for the same exit pressure.', { when: liquid }),
    select('cool', 'Engine cooling', COOLING, 'Keeps the engine from melting.', 'Limits: 1,800 K uncooled, 3,400 K ablative, 4,250 K regenerative.', { when: liquid }),
  ] },
  { title: 'Fins and hardware', fields: [
    slider('fins', 'Number of fins', 'Feathers on a dart. They keep the nose forward.', 'Move the center of pressure aft.'),
    slider('finSize', 'Fin size', 'Bigger fins steady more and drag more.', 'Span as a fraction of body diameter.', '× Ø', { when: (s) => s.fins > 0 }),
    toggle('sep', 'Separation system', 'Lets go of this part when it is empty.', 'Sheds dry mass to improve the next mass ratio.'),
    toggle('insul', 'Tank insulation', 'Stops super-cold fuel from boiling away.', 'Cuts cryogenic boil-off about 30-fold.', { when: liquid }),
  ] },
];

export const BOOSTER_GROUPS = [
  { title: 'Strap-on boosters', fields: [slider('count', 'Number of boosters', 'Extra rockets on the sides for liftoff.', 'Parallel staging. Use symmetric sets so torques cancel.')] },
  ...STAGE_GROUPS,
];

export const PAYLOAD_GROUPS = [
  { title: 'Payload', fields: [
    select('type', 'What are you launching?', PAYLOADS, 'The reason for the whole rocket.', 'Each kilogram here multiplies through every stage below.'),
    slider('cargo', 'Extra cargo', 'More cargo needs much more rocket.', 'Enters both m₀ and m₁ in the rocket equation.', 'kg'),
    select('power', 'Electric power', POWER, 'Keeps the lights, radio and computer on.', 'Energy = power × mission time.'),
  ] },
  { title: 'Nose and fairing', fields: [
    select('nose', 'Nose shape', NOSES, 'A smooth point slips through air.', 'Wave drag depends strongly on nose profile.', { swatches: 'nose' }),
    slider('fineness', 'Nose length', 'How long and pointy it is.', 'Fineness ratio L/D.', '× Ø'),
    slider('width', 'Nose width', 'A bulging nose fits big cargo but can make it flip.', 'A hammerhead moves the center of pressure forward.', '×'),
    toggle('fairing', 'Payload fairing', 'A shell that protects satellites from the wind.', 'Jettisoned near 110 km, where q is negligible.', { when: (p) => !PAYLOADS[p.type].capsule }),
  ] },
  { title: 'Heat shielding and landing', fields: [
    select('shape', 'Re-entry shape', ENTRY_SHAPES, 'Blunt shapes push the hot shock wave away.', 'q ∝ √(ρ / rₙ) v³, so a big nose radius runs cooler.', { when: (p) => !!PAYLOADS[p.type].capsule, swatches: 'shape' }),
    select('shield', 'Heat shield', SHIELDS, 'Protects against the heat of coming home.', 'Check both the peak flux and the total load.', { shield: true }),
    slider('thick', 'Shield thickness', 'Thicker soaks up more heat and weighs more.', 'Load capacity scales with thickness. Flux limit does not.', 'cm', { when: (p) => !SHIELDS[p.shield].fixed }),
    toggle('chute', 'Parachutes', 'For a gentle landing on Earth.', 'Reefed opening, about 7 m/s at touchdown.'),
    toggle('legs', 'Landing legs', 'Feet for landing on the Moon.', 'Widen the base under the center of mass.'),
  ] },
  { title: 'Spacecraft systems', fields: [
    toggle('rcs', 'RCS thrusters', 'Little jets to turn in space.', 'Attitude torque, plus about 150 m/s of small maneuvers.'),
    toggle('dock', 'Docking port', 'A door to connect to a station.', 'Adds 180 kg.'),
    toggle('tower', 'Escape tower', 'Yanks a capsule away from an exploding rocket.', 'Solid motor, about 6 g for 3 seconds.', { when: (p) => !!PAYLOADS[p.type].capsule }),
    slider('sm', 'Service module fuel', 'A small engine and tank that stay with the spacecraft.', 'Storable hypergolic, Isp 318 s, unlimited restarts.', 'kg', { sqrt: true }),
    slider('smThrust', 'Service engine size', 'Moon landers need enough push to hover.', 'Landing requires F > m · 1.62 m/s².', 'kN', { when: (p) => p.sm > 0 }),
  ] },
];

export const MISSION_GROUPS = [
  { title: 'Target', fields: [
    select('target', 'Destination', MISSIONS, 'Where are you trying to go?', 'Each destination has a characteristic delta-v cost.'),
    toggle('goHome', 'Return to Earth', 'Bring it back in one piece.', 'Adds return delta-v, thermal protection and recovery.'),
    slider('window', 'Launch window', 'Where the station is when you lift off. It changes how long you chase it.', 'Initial phase angle. Catch-up rate = n₁ − n₂.', '° ahead', { when: (m) => m.target === 'station' }),
  ] },
  { title: 'Flight computer', fields: [
    slider('turn', 'Gravity turn', 'Low turns sideways early. High climbs straight up longer.', 'Scales the pitch program height. Trades drag against gravity loss.', '×'),
    slider('gLimit', 'Throttle-back g limit', 'Liquid engines ease off when the push gets this strong.', 'Holds T / (m g₀) at or below the limit, down to 30% throttle.', 'g'),
    toggle('bucket', 'Ease off at Max-Q', 'Slow down where the air pushes hardest.', 'Throttle bucket above 60% of the structural q limit.'),
    slider('entry', 'Entry angle adjustment', 'Below zero is flatter, above is steeper. Too flat skips, too steep crushes.', 'Offset from the nominal flight-path angle at 122 km.', '°', { when: (m) => m.goHome }),
    select('wind', 'Launch day winds', WINDS, 'Wind pushes on the nose.', 'Adds angle of attack α = atan(w / v).'),
  ] },
];
