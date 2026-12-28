import { G0, RAD, clamp, lerp } from './constants.js';
import { propellant } from './propellants.js';
import { engine, COOLING } from './engine.js';
import { MATERIALS, WALLS, BODIES, NOSES, PAYLOADS, SHIELDS, ENTRY_SHAPES, POWER } from './parts.js';

// Diameter of the smallest circle holding n engine nozzles, measured in nozzle diameters.
const PACK = [0, 1, 2, 2.155, 2.414, 2.701, 3, 3, 3.305, 3.613, 3.813, 3.924, 4.029, 4.236, 4.328, 4.521, 4.615, 4.792, 4.864, 4.864, 5.122];
export const packing = (n) => PACK[n] || 1.15 * Math.sqrt(n);

function buildStage(cfg, isBooster) {
  const prop = propellant(cfg.fuel, cfg.ox, cfg.mr);
  const eng = engine(prop, cfg);
  const body = BODIES[cfg.body];
  const mat = MATERIALS[cfg.mat];
  const wall = WALLS[cfg.wall];
  const solid = eng.solid;
  const top = cfg.d * body.top;
  const base = cfg.d * body.base;
  const r0 = top / 2;
  const r1 = cfg.d / 2;
  let volume = (Math.PI * cfg.len * (r0 * r0 + r0 * r1 + r1 * r1)) / 3;
  if (body.mid) volume *= 0.76;
  if (body.sides === 4) volume *= 4 / Math.PI;
  if (body.sides === 6) volume *= 0.9;
  const fill = solid ? 0.88 : prop.type === 'hybrid' ? 0.8 : 0.94;
  const propMass = volume * fill * prop.bulk;
  const structure = mat.mass * wall.mass * body.mass;
  const area = Math.PI * ((top + cfg.d) / 2) * cfg.len + (Math.PI * cfg.d * cfg.d) / 2;
  const pressurized = !solid && cfg.feed === 'pressure';
  const tank = solid ? 0.085 * propMass * structure : (area * (4 + 4.1 * cfg.d) + (pressurized ? volume * 22 : 0)) * structure;
  const engines = cfg.n * eng.mass;
  const mount = (0.006 * cfg.n * cfg.size * 1000) / G0;
  const finArea = cfg.fins ? cfg.fins * 0.75 * cfg.finSize * cfg.d * cfg.finSize * cfg.d : 0;
  const dry = tank + engines + mount + finArea * 22 * mat.mass
    + (cfg.insul && !solid ? area * 2.2 : 0) + (cfg.sep ? 0.003 * propMass + 40 : 0) + cfg.ign * 8;
  const mdot = cfg.n * eng.mdot;
  return {
    cfg, prop, eng, mat, body, solid, top, base, volume, propMass, dry, area, mdot,
    len: cfg.len,
    gap: eng.length + 0.25,
    vac: cfg.n * eng.vac,
    sl: cfg.n * eng.thrust(101325),
    burn: propMass / mdot,
    str: mat.str * wall.str * body.str,
    fits: packing(cfg.n) * eng.dExit <= base * (isBooster ? 1.25 : 1.18),
    needsIgniter: !prop.hyper,
    hot: prop.works && !solid && prop.T > COOLING[cfg.cool].limit,
    boiloff: solid ? 0 : (prop.cryo * (cfg.insul ? 0.03 : 1)) / 100,
    parts: { tank, engines, mount },
  };
}

function buildPayload(p, topDiameter) {
  const type = PAYLOADS[p.type];
  const shield = SHIELDS[p.shield];
  const thick = shield.fixed ? 1 : p.thick;
  const shieldMass = ((Math.PI * type.d * type.d) / 4) * 1.15 * (thick / 100) * shield.rho;
  let mass = type.mass + p.cargo + shieldMass + POWER[p.power].mass;
  if (p.chute) mass += 60 + 0.03 * (type.mass + p.cargo);
  if (p.dock) mass += 180;
  if (p.legs) mass += 90 + 0.025 * (type.mass + p.cargo);
  if (p.rcs) mass += 0.06 * mass + 50;
  const capsule = !!type.capsule;
  // A capsule carries its own pointed boost cover. Anything else needs a fairing.
  const hasFairing = !capsule && p.fairing;
  const d = Math.max(topDiameter, type.d + 0.3) * p.width;
  const noseLen = p.nose === 'flat' ? 0.3 : d * p.fineness;
  const barrel = type.h + Math.min(3, p.cargo / 5000) + (p.sm > 0 ? 0.9 + p.sm / 9000 : 0);
  const fairArea = Math.PI * d * (barrel + noseLen * 0.6);
  const fairing = hasFairing ? fairArea * 12 + 40 : capsule ? 150 : 0;
  return {
    cfg: p, type, capsule, crew: !!type.crew, shield, mass, shieldMass, d, noseLen, barrel, hasFairing, fairing,
    len: noseLen + barrel,
    exposed: !!type.fragile && !p.fairing,
    tower: p.tower && capsule ? 0.5 * type.mass + 300 : 0,
    smDry: p.sm > 0 ? 120 + 0.1 * p.sm + p.smThrust * 1.4 : 0,
    smProp: p.sm,
    smThrust: p.smThrust * 1000,
    smIsp: 318,
    shape: ENTRY_SHAPES[p.shape],
    shieldFlux: shield.flux,
    shieldLoad: shield.load * thick,
    hours: POWER[p.power].hours,
  };
}

export function buildVehicle(design) {
  const stages = design.stages.map((s) => buildStage(s));
  const bc = design.boosters;
  const boosters = bc.count ? { ...buildStage(bc, true), count: bc.count } : null;
  const payload = buildPayload(design.payload, stages[stages.length - 1].top);

  // x runs from the nose tip (0) down to the tail, the same way rocketry textbooks do.
  let x = payload.len;
  for (let i = stages.length - 1; i >= 0; i--) {
    const s = stages[i];
    s.x0 = x;
    s.joinTop = i === stages.length - 1 ? payload.d : stages[i + 1].base;
    s.adapter = Math.max(0.3, Math.abs(s.joinTop - s.top) * 1.1);
    s.tankTop = x + s.adapter;
    s.tankEnd = s.tankTop + s.len;
    s.x1 = s.tankEnd + s.gap;
    s.finTail = s.tankEnd + s.gap * 0.6; // fins sit on the engine skirt
    x = s.x1;
  }
  const first = stages[0];
  if (boosters) {
    boosters.noseLen = boosters.cfg.d * 1.3;
    boosters.x1 = first.x1;
    boosters.tankEnd = first.x1 - boosters.gap;
    boosters.tankTop = boosters.tankEnd - boosters.len;
    boosters.x0 = boosters.tankTop - boosters.noseLen;
    boosters.finTail = boosters.tankEnd + boosters.gap * 0.6;
  }
  const v = { design, stages, boosters, payload, length: x };
  const full = fullState(v);
  v.mass = massOf(v, full);
  v.width = Math.max(payload.d, ...stages.map((s) => s.base));
  v.sl = first.sl + (boosters ? boosters.sl * boosters.count : 0);
  v.twr = v.sl / (v.mass * G0);
  v.budget = deltaV(v);
  v.dv = v.budget.reduce((a, s) => a + s.dv, 0);
  v.aero = aero(v, full);
  v.str = Math.min(...stages.map((s) => s.str), boosters ? boosters.str : 99);
  v.slender = v.length / (first.cfg.d * 0.5 + Math.max(...stages.map((s) => s.cfg.d)) * 0.5);
  v.qLimit = 68000 * v.str * Math.min(1, (17 / v.slender) ** 1.3);
  v.gLimit = 10 * v.str;
  v.cost = cost(v);
  return v;
}

export function fullState(v) {
  return {
    active: 0,
    prop: v.stages.map((s) => s.propMass),
    boost: v.boosters ? v.boosters.propMass : 0,
    boostersOn: !!v.boosters,
    fairingOn: true,
    towerOn: true,
    sm: v.payload.smProp,
    smOn: v.payload.cfg.sm > 0,
  };
}

export function massOf(v, st) {
  const p = v.payload;
  let m = p.mass + (st.fairingOn ? p.fairing : 0) + (st.towerOn ? p.tower : 0) + (st.smOn ? p.smDry + st.sm : 0);
  for (let i = st.active; i < v.stages.length; i++) m += v.stages[i].dry + st.prop[i];
  if (st.boostersOn) m += v.boosters.count * (v.boosters.dry + st.boost);
  return m;
}

// Centre of mass and centre of pressure (Barrowman method).
export function aero(v, st) {
  const p = v.payload;
  const pm = p.mass + (st.fairingOn ? p.fairing : 0) + (st.towerOn ? p.tower : 0) + (st.smOn ? p.smDry + st.sm : 0);
  let m = pm;
  let mx = pm * (p.noseLen + p.barrel * 0.45);
  const add = (mass, at) => { m += mass; mx += mass * at; };
  for (let i = st.active; i < v.stages.length; i++) {
    const s = v.stages[i];
    const low = s.parts.engines + s.parts.mount;
    add(low, s.tankEnd + s.gap * 0.4);
    add(s.dry - low, s.tankTop + s.len * 0.52);
    const left = s.propMass ? st.prop[i] / s.propMass : 0;
    // Liquids drain downward. Solid grains burn from the middle outward.
    add(st.prop[i], s.solid ? s.tankTop + s.len * 0.5 : s.tankEnd - (s.len * left) / 2);
  }
  if (st.boostersOn) {
    const b = v.boosters;
    const left = b.propMass ? st.boost / b.propMass : 0;
    add(b.count * b.dry, b.tankTop + b.len * 0.65);
    add(b.count * st.boost, b.solid ? b.tankTop + b.len / 2 : b.tankEnd - (b.len * left) / 2);
  }

  const ref = (Math.PI * p.d * p.d) / 4;
  let cn = 2;
  let cnx = 2 * p.noseLen * NOSES[p.cfg.nose].cp;
  let prev = p.d;
  let bottom = p.len;
  let side = p.d * p.len;
  let sidex = side * p.len * 0.5;
  const step = (next, at) => {
    const c = 2 * ((next / p.d) ** 2 - (prev / p.d) ** 2);
    cn += c; cnx += c * at; prev = next;
  };
  for (let i = v.stages.length - 1; i >= st.active; i--) {
    const s = v.stages[i];
    step(s.top, s.x0 + s.adapter / 2);
    if (s.cfg.d !== s.top) step(s.cfg.d, s.tankTop + s.len * 0.6);
    if (s.base !== s.cfg.d) step(s.base, s.tankEnd - s.gap * 0.2);
    bottom = s.x1;
    const a = s.cfg.d * (s.x1 - s.x0);
    side += a; sidex += a * (s.x0 + s.x1) / 2;
    if (s.cfg.fins) {
      const span = s.cfg.finSize * s.cfg.d;
      const cr = span * 1.1;
      const ct = span * 0.4;
      const mid = Math.hypot(span, 0.35 * span);
      const r = s.base / 2;
      const c = ((1 + r / (span + r)) * 4 * s.cfg.fins * (span / p.d) ** 2) / (1 + Math.sqrt(1 + ((2 * mid) / (cr + ct)) ** 2));
      cn += c; cnx += c * (s.finTail - cr * 0.4);
    }
  }
  if (st.boostersOn) {
    const b = v.boosters;
    const c = 2 * b.count * (b.cfg.d / p.d) ** 2 * 0.8;
    cn += c; cnx += c * (b.x0 + b.noseLen * 0.47);
    if (b.cfg.fins) {
      const f = 2.2 * b.count * ((b.cfg.finSize * b.cfg.d) / p.d) ** 2;
      cn += f; cnx += f * (b.finTail - b.cfg.d * 0.3);
    }
  }
  // Long bodies add a little lift near the middle when flying at an angle.
  const crossflow = (1.1 * side * 0.06) / ref;
  cn += crossflow; cnx += crossflow * (sidex / side);
  const cp = cnx / Math.max(cn, 0.2);
  const cg = mx / m;
  return { cg, cp, cn, ref, bottom, margin: (cp - cg) / v.width };
}

const cdMach = (m) => {
  if (m < 0.8) return 0.22;
  if (m < 1.15) return lerp(0.22, 0.48, (m - 0.8) / 0.35);
  if (m < 3) return lerp(0.48, 0.27, (m - 1.15) / 1.85);
  if (m < 6) return lerp(0.27, 0.22, (m - 3) / 3);
  return 0.22;
};

// Drag area (Cd x A).
export function dragArea(v, st, mach) {
  const p = v.payload;
  const base = cdMach(mach);
  let drag = 1;
  let width = p.d;
  let fins = 0;
  for (let i = st.active; i < v.stages.length; i++) {
    const s = v.stages[i];
    drag = Math.max(drag, s.body.drag);
    width = Math.max(width, s.base);
    if (s.cfg.fins) fins += s.cfg.fins * 0.75 * (s.cfg.finSize * s.cfg.d) ** 2 * 0.035;
  }
  const nose = NOSES[p.cfg.nose].drag * clamp((1.8 / p.cfg.fineness) ** 0.25, 0.85, 1.4) * (p.exposed && st.fairingOn ? 1.6 : 1);
  let cda = base * ((Math.PI * width * width) / 4) * drag * nose + fins;
  if (st.boostersOn) {
    const b = v.boosters;
    cda += b.count * base * 1.1 * ((Math.PI * b.cfg.d * b.cfg.d) / 4) * b.body.drag;
  }
  return cda;
}

// Rocket equation for whatever fuel is left in `state`, burned in the order the flight burns it.
// Vacuum exhaust speed is used throughout. Losses to air pressure appear in what the mission costs.
export function deltaV(v, state = fullState(v)) {
  const st = { ...state, prop: [...state.prop] };
  const out = [];
  const burn = (label, id, thrust, mdot, burned, onPad, use) => {
    if (burned <= 1 || !mdot) return use();
    const m0 = massOf(v, st);
    const ve = thrust / mdot;
    out.push({ label, id, m0, burned, ve, thrust, dv: ve * Math.log(m0 / Math.max(1, m0 - burned)), sl: onPad ? v.sl / (m0 * G0) : null });
    return use();
  };
  for (let i = st.active; i < v.stages.length; i++) {
    const s = v.stages[i];
    st.active = i;
    if (i > state.active) { st.fairingOn = false; st.towerOn = false; }
    const b = i === state.active && st.boostersOn ? v.boosters : null;
    if (b && st.boost > 0) {
      const t = Math.min(st.boost / b.mdot, st.prop[i] / s.mdot);
      burn('Boosters + core', 'boosters', s.vac + b.count * b.vac, s.mdot + b.count * b.mdot, t * (s.mdot + b.count * b.mdot), i === 0, () => {
        st.prop[i] = Math.max(0, st.prop[i] - s.mdot * t);
        st.boost = Math.max(0, st.boost - b.mdot * t);
      });
      // Boosters that outlast the core keep pushing the whole stack.
      if (st.boost > 1) burn('Boosters alone', 'boosters', b.count * b.vac, b.count * b.mdot, b.count * st.boost, false, () => { st.boost = 0; });
    }
    if (b && b.cfg.sep) st.boostersOn = false;
    burn(`Stage ${i + 1}`, i, s.vac, s.mdot, st.prop[i], i === 0 && !b, () => { st.prop[i] = 0; });
  }
  if (st.smOn && st.sm > 0) {
    st.active = v.stages.length;
    st.boostersOn = false; st.fairingOn = false; st.towerOn = false;
    const ve = v.payload.smIsp * G0;
    burn('Service module', 'payload', v.payload.smThrust, v.payload.smThrust / ve, st.sm, false, () => { st.sm = 0; });
  }
  return out;
}

function cost(v) {
  const one = (s) => (s.dry * 0.00022 * s.mat.cost + s.cfg.n * (s.solid ? 0.15 : (s.cfg.size / 1000) ** 0.7 * 1.6 * (s.cfg.feed === 'staged' ? 1.8 : s.cfg.feed === 'pressure' ? 0.5 : 1)) + s.propMass * 0.0000015);
  let c = v.stages.reduce((a, s) => a + one(s), 0);
  if (v.boosters) c += v.boosters.count * one(v.boosters);
  const p = v.payload;
  return c + (p.crew ? 28 : 6) + p.shield.cost + (p.cfg.sm ? 4 : 0) + p.cfg.cargo * 0.0002;
}

// Can gimbals and fins hold the nose into the wind?
export function steering(v, st, { q, thrust, windAngle }) {
  const a = aero(v, st);
  const s = v.stages[st.active];
  const gimbal = s ? Math.max(s.cfg.gimbal, st.boostersOn ? v.boosters.cfg.gimbal * 0.8 : 0) : 0;
  const control = thrust * Math.sin(gimbal * RAD) * Math.max(0.5, a.bottom - a.cg);
  const upset = a.cp < a.cg ? q * a.ref * a.cn * windAngle * (a.cg - a.cp) : 0;
  return { ...a, gimbal, control, upset, ok: upset <= control || upset < 50 };
}

