import { fullState, aero, steering } from './vehicle.js';
import { MISSIONS, requiredDv, requiredHours, isLunar } from './missions.js';

// Advice only. A rocket with red marks can still be launched.
export function preflight(v) {
  const { mission, stages } = v.design;
  const p = v.payload;
  const out = [];
  const add = (level, text, sel, id) => out.push({ level, text, sel, id });
  const all = v.stages.map((s, i) => ({ s, sel: `stage:${i}`, name: `Stage ${i + 1}`, i }));
  if (v.boosters) all.push({ s: v.boosters, sel: 'boosters', name: 'Boosters', i: 0 });

  for (const { s, sel, name, i } of all) {
    if (!s.prop.works) add('bad', `${name}: propellant will not burn.`, sel, 'chem');
    if (!s.fits) add('bad', `${name}: nozzles are too wide for the body.`, sel, 'fit');
    if (s.needsIgniter && s.cfg.ign < 1) add('bad', `${name}: no igniter.`, sel, 'ign');
    if (s.hot) add('bad', `${name}: flame is hotter than the engine cooling allows.`, sel, 'hot');
    if (!s.solid && s.cfg.cool === 'ablat' && s.burn > 220) add('warn', `${name}: the liner lasts 220 s and the burn is ${Math.round(s.burn)} s.`, sel, 'liner');
    if (i === 0 && s.prop.works && s.eng.pe < 0.3 * 101325) add('bad', `${name}: nozzle is too big for sea-level air.`, sel, 'nozzle');
    if (!s.cfg.sep) add('bad', `${name}: no separation system.`, sel, 'sep');
  }

  if (v.twr <= 1.02) add('bad', `Liftoff thrust-to-weight is ${v.twr.toFixed(2)}. It must beat 1.`, 'stage:0', 'twr');
  else if (v.twr < 1.15) add('warn', `Liftoff thrust-to-weight is only ${v.twr.toFixed(2)}. Expect big gravity losses.`, 'stage:0', 'twr');
  else if (v.twr > 2.6) add('warn', `Thrust-to-weight of ${v.twr.toFixed(1)} means very high speed in thick air.`, 'stage:0', 'twr');

  if (v.boosters?.count === 1) add('bad', 'One booster gives lopsided thrust.', 'boosters', 'asym');

  const margin = worstMargin(v);
  const gimbal = Math.max(stages[0].gimbal, v.boosters ? v.boosters.cfg.gimbal : 0);
  if (margin < 0 && !gimbal) add('bad', 'It becomes unstable and the engines cannot steer. Add fins or gimbal.', 'stage:0', 'stab');
  else if (margin < 0 && !steerableAtMaxQ(v)) add('warn', 'Little steering in reserve. A gust could flip it. Add fins or gimbal.', 'stage:0', 'stab');
  if (!gimbal && mission.target !== 'hop') add('warn', 'Stage 1 cannot steer the turn toward orbit.', 'stage:0', 'steer');

  if (v.qLimit < 25000) add('bad', `The body crushes at ${(v.qLimit / 1000).toFixed(0)} kPa. Launches often pass 30.`, 'stage:0', 'q');
  else if (v.qLimit < 40000) add('warn', 'The structure is delicate around Max-Q.', 'stage:0', 'q');
  if (p.exposed) add('bad', 'The payload has no fairing to protect it.', 'payload', 'fairing');

  const need = requiredDv(mission);
  if (v.dv < need * 0.965) add('bad', `Delta-v is short by about ${Math.round(need - v.dv).toLocaleString()} m/s.`, 'mission', 'dv');
  else if (v.dv < need * 1.025) add('warn', 'Delta-v is very tight for this mission.', 'mission', 'dv');

  const target = mission.target;
  if (target !== 'hop' && !p.cfg.rcs) add(target === 'leo' && !mission.goHome ? 'warn' : 'bad', 'No RCS thrusters to point the ship in space.', 'payload', 'rcs');
  if (p.hours < requiredHours(mission)) add('bad', `Power lasts ${p.hours} h. This trip takes about ${Math.round(requiredHours(mission))} h.`, 'payload', 'power');
  if (target === 'station') {
    if (!p.cfg.dock) add('bad', 'A station delivery needs a docking port.', 'payload', 'dock');
    if (p.cfg.cargo < 1000) add('bad', 'The station ordered at least 1,000 kg of cargo.', 'payload', 'cargo');
  }
  if (target === 'landing') {
    if (!p.cfg.legs) add('bad', 'A Moon landing needs landing legs.', 'payload', 'legs');
    if (p.smProp > 0 && p.smThrust / (p.mass + p.smDry + p.smProp) < 1.9) add('warn', 'The lander engine is weak for lunar gravity.', 'payload', 'lander');
  }

  const last = v.stages.at(-1);
  const burns = { hop: 1, leo: 1, station: 3, high: 3, flyby: 2, lunar: 2, landing: 2 }[target];
  if (!p.smProp && last.needsIgniter && last.cfg.ign > 0 && last.cfg.ign < burns) {
    add('warn', `The last stage has ${last.cfg.ign} igniter(s). This trip may need ${burns} separate burns.`, `stage:${v.stages.length - 1}`, 'restart');
  }
  if (target !== 'hop' && last.solid && !p.smProp) add('warn', 'A solid final stage cannot shut down on target.', `stage:${v.stages.length - 1}`, 'solid');

  const returning = mission.goHome || target === 'hop';
  if (p.crew && !mission.goHome) add('warn', 'There are people aboard and no plan to bring them home.', 'mission', 'crew');
  if (returning) {
    if (mission.goHome && !p.cfg.chute) add('bad', 'No parachute for landing.', 'payload', 'chute');
    if (target !== 'hop') {
      const fast = isLunar(target) || target === 'high';
      const flux = (fast ? 125 : 55) * Math.sqrt((1.2 * 3.7) / Math.max(0.05, p.shape.rn * p.type.d));
      const load = fast ? 20 : 15;
      if (!p.capsule) add('warn', 'This payload is not shaped for re-entry. Use a capsule.', 'payload', 'shape');
      if (p.shieldFlux < flux) add('bad', `The heat shield handles ${p.shieldFlux} W/cm². Expect about ${Math.round(flux)}.`, 'payload', 'flux');
      else if (p.shieldLoad < load) add('warn', `The heat shield holds ${p.shieldLoad.toFixed(0)} kJ/cm². Expect about ${load}.`, 'payload', 'load');
    }
  }
  if (p.crew && !p.cfg.tower) add('warn', 'The crew has no launch escape tower.', 'payload', 'tower');
  if (v.cost > MISSIONS[target].budget * (mission.goHome ? 1.5 : 1)) add('warn', 'Over budget. That costs you the third star.', 'mission', 'cost');

  const rank = { bad: 0, warn: 1 };
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}

// A rough look at Max-Q: can the engines out-muscle a gust?
function steerableAtMaxQ(v) {
  const st = fullState(v);
  st.prop[0] *= 0.5;
  if (v.boosters) st.boost *= 0.5;
  return steering(v, st, { q: 35000, thrust: v.sl * 1.05, windAngle: 0.05 }).ok;
}

// Stability changes as the tanks drain, so check all the way through the first stage.
export function worstMargin(v) {
  const st = fullState(v);
  let worst = Infinity;
  for (let i = 0; i <= 10; i++) {
    const k = 1 - i / 10;
    st.prop[0] = v.stages[0].propMass * k;
    if (v.boosters) st.boost = v.boosters.propMass * k;
    worst = Math.min(worst, aero(v, st).margin);
  }
  return worst;
}
