export const MATERIALS = {
  al:      { name: 'Aluminum', mass: 1, str: 1, cost: 1, color: '#dfe3e6' },
  alli:    { name: 'Aluminum-lithium', mass: 0.84, str: 1.05, cost: 1.5, color: '#eef0f1' },
  steel:   { name: 'Stainless steel', mass: 1.5, str: 1.5, cost: 0.6, color: '#aeb6bd' },
  ti:      { name: 'Titanium', mass: 0.9, str: 1.4, cost: 3, color: '#8f9499' },
  carbon:  { name: 'Carbon fiber', mass: 0.68, str: 1.1, cost: 2.5, color: '#3b4249' },
};
export const WALLS = {
  light:  { name: 'Lightweight', mass: 0.78, str: 0.7 },
  normal: { name: 'Standard', mass: 1, str: 1 },
  heavy:  { name: 'Reinforced', mass: 1.35, str: 1.5 },
};
// top and base scale the stage diameter at each end.
export const BODIES = {
  straight: { name: 'Cylinder', top: 1, base: 1, mass: 1, str: 1, drag: 1 },
  taper:    { name: 'Tapered', top: 0.72, base: 1, mass: 1, str: 1.1, drag: 1 },
  flare:    { name: 'Flared', top: 1, base: 1.28, mass: 1.08, str: 1, drag: 1.12 },
  waist:    { name: 'Hourglass', top: 1, base: 1, mid: 0.7, mass: 1.12, str: 0.65, drag: 1.15 },
  square:   { name: 'Square', top: 1, base: 1, sides: 4, mass: 1.4, str: 0.6, drag: 1.7 },
  hex:      { name: 'Hexagon', top: 1, base: 1, sides: 6, mass: 1.15, str: 0.85, drag: 1.25 },
};
// cp = centre of pressure as a fraction of nose length.
export const NOSES = {
  ogive: { name: 'Ogive', drag: 1, cp: 0.466 },
  haack: { name: 'Von Kármán', drag: 0.86, cp: 0.5 },
  cone:  { name: 'Cone', drag: 1.12, cp: 0.666 },
  dome:  { name: 'Round dome', drag: 1.45, cp: 0.4 },
  flat:  { name: 'Flat top', drag: 2.7, cp: 0.1 },
};
export const PAYLOADS = {
  sat:     { name: 'Satellite', mass: 600, d: 1.8, h: 2.2, fragile: true },
  probe:   { name: 'Science probe', mass: 250, d: 1.3, h: 1.5, fragile: true },
  cargo:   { name: 'Cargo capsule', mass: 2800, d: 3.0, h: 3.0, capsule: true },
  capsule: { name: 'Crew capsule (3 people)', mass: 4800, d: 3.7, h: 3.4, capsule: true, crew: true },
  lander:  { name: 'Robot lander', mass: 1100, d: 2.6, h: 2.2, fragile: true },
};
// rn = effective nose radius in diameters. A big radius keeps the shock wave away from the vehicle.
export const ENTRY_SHAPES = {
  blunt:  { name: 'Blunt capsule', rn: 1.2, cd: 1.35, ld: 0.27 },
  sphere: { name: 'Sphere', rn: 0.5, cd: 0.92, ld: 0 },
  sharp:  { name: 'Sharp cone', rn: 0.04, cd: 0.32, ld: 0.2 },
};
// flux in W/cm², load in kJ/cm² per cm of thickness.
export const SHIELDS = {
  none:   { name: 'No heat shield', flux: 25, load: 1.2, rho: 0, fixed: true, cost: 0, color: '#aab4bc' },
  cork:   { name: 'Cork composite', flux: 90, load: 4, rho: 480, cost: 0.2, color: '#a57c4f' },
  sink:   { name: 'Metal heat sink', flux: 130, load: 3.5, rho: 4400, cost: 0.4, color: '#7d8790' },
  tile:   { name: 'Ceramic tile', flux: 75, load: 3.2, rho: 200, cost: 1, color: '#202428' },
  rcc:    { name: 'Reinforced carbon-carbon', flux: 170, load: 4.5, rho: 1600, cost: 2, color: '#44484c' },
  avcoat: { name: 'Epoxy ablator (Apollo type)', flux: 700, load: 10, rho: 510, cost: 1.5, color: '#8a5a3c' },
  pica:   { name: 'Phenolic carbon ablator', flux: 1200, load: 14, rho: 270, cost: 2.5, color: '#2e2926' },
};
export const POWER = {
  battery: { name: 'Batteries (10 hours)', hours: 10, mass: 120 },
  cells:   { name: 'Fuel cells (12 days)', hours: 288, mass: 520 },
  solar:   { name: 'Solar panels (6 months)', hours: 4320, mass: 340 },
};
export const WINDS = {
  calm:   { name: 'Calm', surface: 2, jet: 10 },
  breezy: { name: 'Breezy', surface: 7, jet: 30 },
  storm:  { name: 'Strong jet stream', surface: 14, jet: 80 },
};
