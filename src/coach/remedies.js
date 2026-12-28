import { LIMITS, MAX_STAGES, defaultStage } from '../sim/design.js';
import { FUELS, OXIDIZERS, bestRatio } from '../sim/propellants.js';
import { SHIELDS, MATERIALS } from '../sim/parts.js';
import { buildVehicle, packing } from '../sim/vehicle.js';

const fit = (kind, key, value) => {
  const [lo, hi, step] = LIMITS[kind][key];
  return +Math.min(hi, Math.max(lo, Math.round(value / step) * step)).toFixed(3);
};
const part = (key) => (key === 'boosters' ? 'boosters' : `stage ${key + 1}`);
const at = (d, key) => (key === 'boosters' ? d.boosters : d.stages[key]);

// Candidate changes for one failure. Every one gets test-flown before a student sees it.
export function remedies(design, report) {
  const v = buildVehicle(design);
  const out = [];
  const { payload: p, mission: m, stages } = design;
  const top = stages.length - 1;
  const add = (id, text, sel, apply) => out.push({ id, text, sel, apply });
  const keys = stages.map((_, i) => i);
  if (design.boosters.count) keys.push('boosters');
  // When the failure names a part, only that part needs fixing.
  const named = report.cause?.detail.stage;
  const culprit = named === 'booster' ? 'boosters' : named ? named - 1 : null;
  const suspects = keys.includes(culprit) ? [culprit] : keys;
  const built = (key) => (key === 'boosters' ? v.boosters : v.stages[key]);
  const selOf = (key) => (key === 'boosters' ? 'boosters' : `stage:${key}`);

  const set = (key, field, value, text) => {
    if (at(design, key)[field] === value) return;
    add(`${key}.${field}=${value}`, text, selOf(key), (d) => { at(d, key)[field] = value; });
  };
  const setPayload = (field, value, text) => {
    if (p[field] !== value) add(`payload.${field}=${value}`, text, 'payload', (d) => { d.payload[field] = value; });
  };
  const setMission = (field, value, text) => {
    if (m[field] !== value) add(`mission.${field}=${value}`, text, 'mission', (d) => { d.mission[field] = value; });
  };
  const scale = (key, field, k, text) => {
    const old = at(design, key)[field];
    const value = fit('stage', field, old * k);
    if (value !== old) set(key, field, value, text(old, value));
  };
  const engineSize = (key, k) => scale(key, 'size', k, (a, b) => `${b > a ? 'Bigger' : 'Smaller'} ${part(key)} engine${at(design, key).n > 1 ? 's' : ''}: ${a} to ${b} kN`);
  const tankLength = (key, k) => scale(key, 'len', k, (a, b) => `${b > a ? 'Lengthen' : 'Shorten'} ${part(key)}: ${a} to ${b} m`);
  const enginesToFit = (key, eps) => {
    const s = built(key);
    const most = (((s.base * (key === 'boosters' ? 1.2 : 1.12)) / packing(s.cfg.n)) / s.eng.dThroat) ** 2;
    return Math.floor(Math.min(eps, most));
  };

  const pairFix = () => {
    for (const key of suspects) {
      const s = built(key);
      if (s.prop.works) continue;
      const { fuel, ox } = s.cfg;
      const name = part(key);
      if (s.prop.code === 'mixture') {
        set(key, 'mr', bestRatio(fuel, ox), `Move the ${name} mixture to its peak, ${bestRatio(fuel, ox)} : 1`);
      }
      for (const good of FUELS[fuel].state === 'solid' ? ['ap', 'lox'] : ['lox', 'n2o4']) {
        if (good === ox) continue;
        add(`${key}.ox=${good}`, `Give ${name} ${OXIDIZERS[good].name.toLowerCase()} to burn with`, selOf(key), (d) => {
          const o = at(d, key);
          o.ox = good;
          o.mr = bestRatio(o.fuel, good);
        });
      }
      add(`${key}.pair`, `Switch ${name} to kerosene and liquid oxygen`, selOf(key), (d) => {
        Object.assign(at(d, key), { fuel: 'rp1', ox: 'lox', mr: bestRatio('rp1', 'lox'), cool: 'regen' });
      });
    }
  };

  const liftoff = () => {
    const s = v.stages[0];
    if (v.sl > 0 && v.twr < 1.5) {
      const k = (1.38 * (v.mass * 9.81) - (v.sl - s.sl)) / Math.max(1, s.sl);
      if (k > 1) {
        const n = Math.ceil(s.cfg.n * k);
        if (n <= 33) {
          add(`0.engines=${n}`, `Go from ${s.cfg.n} to ${n} engines on stage 1`, 'stage:0', (d) => {
            const o = d.stages[0];
            o.n = n;
            // Keep them under the body.
            const most = (((s.base * 1.12) / packing(n)) / s.eng.dThroat) ** 2;
            if (most < o.eps) o.eps = Math.max(3, Math.floor(most));
          });
        }
        engineSize(0, k);
        engineSize(0, k * 1.1);
        tankLength(0, 1 / k);
      }
      if (!design.boosters.count) addBoosters(4);
    }
    if (p.cargo > 0) setPayload('cargo', fit('payload', 'cargo', p.cargo * 0.5), 'Carry half the cargo');
  };

  const addBoosters = (count) => {
    const d1 = +Math.max(0.5, stages[0].d * 0.45).toFixed(1);
    const size = fit('stage', 'size', (v.mass * 9.81 * 0.9) / 1000 / count);
    add(`boosters+${count}`, `Strap on ${count} solid boosters`, 'boosters', (d) => {
      Object.assign(d.boosters, {
        count, fuel: 'al', ox: 'ap', mr: bestRatio('al', 'ap'), d: d1, len: fit('stage', 'len', stages[0].len * 0.42),
        n: 1, size, eps: 9, sep: true, ign: 1, body: 'straight', mat: 'al', wall: 'normal',
      });
    });
  };

  const stability = () => {
    const g = stages[0].gimbal;
    for (const angle of [5, 8, 10]) if (angle > g) set(0, 'gimbal', angle, `Let stage 1 engines swivel ${angle}°`);
    for (const [fins, finSize] of [[4, 0.7], [4, 1.1], [6, 1.2], [6, 1.5]]) {
      if (stages[0].fins >= fins && stages[0].finSize >= finSize) continue;
      add(`fins=${fins}/${finSize}`, `Put ${fins} fins of size ${finSize} on stage 1`, 'stage:0', (d) => Object.assign(d.stages[0], { fins, finSize }));
    }
    if (p.width > 1) setPayload('width', 1, 'Narrow the bulging nose');
    if (m.wind !== 'breezy' && m.wind !== 'calm') setMission('wind', 'breezy', 'Wait for a calmer launch day');
  };

  const strength = () => {
    setMission('bucket', true, 'Turn on the Max-Q throttle-down');
    for (const key of keys) {
      const c = at(design, key);
      const s = built(key);
      if (s.str > v.str * 1.01) continue; // only the weakest part sets the limit
      if (c.body !== 'straight') set(key, 'body', 'straight', `Make ${part(key)} a plain cylinder`);
      if (c.wall === 'light') set(key, 'wall', 'normal', `Standard walls on ${part(key)}`);
      if (c.wall !== 'heavy') set(key, 'wall', 'heavy', `Reinforce the walls of ${part(key)}`);
      if (MATERIALS[c.mat].str < 1.4) set(key, 'mat', 'ti', `Build ${part(key)} from titanium`);
    }
    for (const turn of [1.3, 1.6]) if (turn > m.turn) setMission('turn', turn, `Climb more steeply through the thick air: gravity turn ${turn}×`);
    engineSize(0, 0.8);
    if (design.boosters.count) engineSize('boosters', 0.75);
  };

  const upperPush = () => {
    for (let i = Math.min(1, top); i <= top; i++) {
      engineSize(i, 1.4);
      engineSize(i, 2);
      tankLength(i, 0.75);
    }
    for (const turn of [1.25, 1.55]) if (turn > m.turn) setMission('turn', turn, `Climb more steeply: gravity turn ${turn}×`);
  };

  const moreDv = () => {
    if (p.cargo > 0) {
      const floor = m.target === 'station' ? 1000 : 0;
      for (const k of [0.75, 0.5, 0]) {
        const cargo = Math.max(floor, fit('payload', 'cargo', p.cargo * k));
        if (cargo < p.cargo) setPayload('cargo', cargo, `Cut cargo from ${p.cargo.toLocaleString('en-US')} to ${cargo.toLocaleString('en-US')} kg`);
      }
    }
    for (const key of keys) {
      const c = at(design, key);
      tankLength(key, 1.2);
      if (key === top || key === 'boosters') tankLength(key, 1.5);
      if (key !== 0 && key !== 'boosters') {
        engineSize(key, 1.4);
        engineSize(key, 0.75);
        if (c.eps < 120) {
          const eps = enginesToFit(key, Math.min(140, c.eps * 1.8));
          if (eps > c.eps * 1.1) set(key, 'eps', eps, `Longer vacuum nozzle on ${part(key)}: ${c.eps} to ${eps}`);
        }
        if (c.fuel !== 'lh2') {
          add(`${key}.hydrogen`, `Hydrogen and oxygen in ${part(key)}, with longer insulated tanks`, selOf(key), (d) => {
            Object.assign(d.stages[key], { fuel: 'lh2', ox: 'lox', mr: bestRatio('lh2', 'lox'), insul: true, cool: 'regen', len: fit('stage', 'len', c.len * 2.3) });
          });
        }
        if (c.mat !== 'alli' && c.mat !== 'carbon') set(key, 'mat', 'alli', `Lighter aluminum-lithium in ${part(key)}`);
        if (c.wall === 'heavy') set(key, 'wall', 'normal', `Standard walls on ${part(key)}`);
      }
      if (c.feed !== 'staged' && !built(key).solid) set(key, 'feed', 'staged', `Staged-combustion engines on ${part(key)}`);
      if (!c.insul && built(key).prop.cryo > 0.5) set(key, 'insul', true, `Insulate ${part(key)} so less boils away`);
    }
    // A bigger first stage only helps if its engines grow with it.
    for (const k of [1.3, 1.7]) {
      const s = stages[0];
      if (s.len * k > LIMITS.stage.len[1]) continue;
      add(`0.grow=${k}`, `${Math.round((k - 1) * 100)}% more stage 1 fuel and thrust`, 'stage:0', (d) => {
        d.stages[0].len = fit('stage', 'len', s.len * k);
        d.stages[0].size = fit('stage', 'size', s.size * k);
        d.stages[0].eps = Math.max(3, Math.min(s.eps, enginesToFit(0, s.eps / k)));
      });
    }
    if (stages.length < MAX_STAGES && (stages.length === 1 || m.target !== 'hop')) {
      const t = stages[top];
      const len = fit('stage', 'len', Math.max(1, t.len * (stages.length === 1 ? 0.35 : 0.42)));
      const hydrogen = stages.length > 1;
      add('stage+', `Add a small ${hydrogen ? 'hydrogen ' : ''}upper stage`, `stage:${stages.length}`, (d) => {
        const s = { ...defaultStage(), d: t.d, len: hydrogen ? fit('stage', 'len', len * 1.6) : len, ign: 5 };
        if (hydrogen) Object.assign(s, { fuel: 'lh2', ox: 'lox', insul: true, mat: 'alli' });
        s.mr = bestRatio(s.fuel, s.ox);
        d.stages.push(s);
        // Size the engine for about 0.8 g at ignition, with a nozzle that fits.
        const b = buildVehicle(d);
        const newest = b.stages[b.stages.length - 1];
        s.size = fit('stage', 'size', ((newest.propMass + newest.dry + b.payload.mass + b.payload.smDry + b.payload.smProp) * 8) / 1000);
        const e = buildVehicle(d).stages[b.stages.length - 1];
        s.eps = fit('stage', 'eps', Math.min(90, ((e.base * 1.05) / e.eng.dThroat) ** 2));
      });
    }
    if (stages.length > 1 && stages.every((s) => s.len * 1.4 <= LIMITS.stage.len[1] && s.size * 1.4 <= LIMITS.stage.size[1])) {
      add('scale', '40% more fuel and thrust in every stage', `stage:${top}`, (d) => {
        d.stages.forEach((s, i) => {
          s.len = fit('stage', 'len', s.len * 1.4);
          s.size = fit('stage', 'size', s.size * 1.4);
          s.eps = Math.max(3, Math.min(s.eps, enginesToFit(i, s.eps / 1.4)));
        });
      });
    }
    const deep = m.target !== 'hop' && m.target !== 'leo';
    if (deep && p.sm < LIMITS.payload.sm[1]) {
      for (const k of [1, 2]) {
        const sm = fit('payload', 'sm', Math.max(1500, (p.sm || v.payload.mass * 0.5) * (1 + 0.5 * k)));
        if (sm <= p.sm) continue;
        add(`sm=${sm}`, `Service module with ${sm.toLocaleString('en-US')} kg of fuel`, 'payload', (d) => {
          d.payload.sm = sm;
          d.payload.smThrust = Math.max(d.payload.smThrust, fit('payload', 'smThrust', ((v.payload.mass + sm * 1.2) * 3.5) / 1000));
        });
      }
    }
    if (!design.boosters.count && m.target !== 'hop') {
      addBoosters(2);
      addBoosters(4);
    } else if (design.boosters.count > 1 && design.boosters.count < 7) {
      set('boosters', 'count', design.boosters.count + 2, `Use ${design.boosters.count + 2} boosters`);
    }
  };

  const igniters = () => {
    for (const key of suspects) {
      const s = built(key);
      if (!s.needsIgniter) continue;
      for (const n of key === 0 || key === 'boosters' ? [1, 2] : [2, 4, 6, 8]) {
        if (n > s.cfg.ign) set(key, 'ign', n, `${n} igniter${n > 1 ? 's' : ''} on ${part(key)}`);
      }
    }
  };

  const engineFit = () => {
    for (const key of suspects) {
      const s = built(key);
      if (s.fits) continue;
      const eps = enginesToFit(key, s.cfg.eps);
      if (eps >= 3) set(key, 'eps', eps, `Shorter nozzles on ${part(key)}: ${s.cfg.eps} to ${eps}`);
      const d = fit('stage', 'd', (packing(s.cfg.n) * s.eng.dExit) / 1.1 / s.body.base);
      if (d > s.cfg.d) set(key, 'd', d, `Widen ${part(key)} to ${d} m`);
    }
  };

  const nozzle = () => {
    for (const key of suspects) {
      const s = built(key);
      for (const eps of [20, 16, 12, 8]) {
        if (eps < s.cfg.eps) set(key, 'eps', eps, `Cut the ${part(key)} nozzle expansion to ${eps}`);
      }
      if (!s.solid && s.cfg.feed === 'pressure') set(key, 'feed', 'pump', `Pump-fed engines on ${part(key)}`);
    }
  };

  const cooling = () => {
    for (const key of suspects) if (!built(key).solid) set(key, 'cool', 'regen', `Regenerative cooling on ${part(key)}`);
  };

  const gForce = () => {
    for (const g of [4, 3]) if (g < m.gLimit) setMission('gLimit', g, `Throttle back at ${g} g`);
    for (const key of keys) engineSize(key, 0.65);
    strength();
  };

  const shield = () => {
    if (!v.payload.capsule) {
      add('capsule', 'Ride home in a cargo capsule with a heat shield and parachutes', 'payload', (d) => {
        Object.assign(d.payload, { type: 'cargo', shield: 'pica', thick: 4, chute: true, shape: 'blunt', rcs: true });
      });
    }
    for (const id of ['cork', 'tile', 'pica', 'avcoat']) {
      if (SHIELDS[id].flux <= SHIELDS[p.shield].flux) continue;
      for (const thick of [2, 4]) {
        add(`shield=${id}/${thick}`, `${SHIELDS[id].name} heat shield, ${thick} cm thick`, 'payload', (d) => Object.assign(d.payload, { shield: id, thick }));
      }
    }
    for (const thick of [2, 3, 4, 6, 9]) if (thick > p.thick) setPayload('thick', thick, `Thicken the heat shield to ${thick} cm`);
    setPayload('shape', 'blunt', 'Use a blunt capsule');
  };

  const entryAngle = (dir) => {
    for (const step of [0.5, 1, 2, 3]) {
      const entry = fit('mission', 'entry', m.entry + dir * step);
      setMission('entry', entry, `Set the entry angle adjustment to ${entry}°`);
    }
    setPayload('rcs', true, 'Add RCS so the capsule can steer its lift');
    setPayload('shape', 'blunt', 'Use a blunt capsule');
  };

  const liquidTop = () => {
    for (const key of keys) {
      if (!built(key).solid || key === 'boosters') continue;
      add(`${key}.liquid`, `Liquid propellant in ${part(key)}, so it can shut down`, selOf(key), (d) => {
        Object.assign(d.stages[key], { fuel: 'rp1', ox: 'lox', mr: bestRatio('rp1', 'lox'), ign: 4 });
      });
    }
  };

  const plans = {
    'no-oxidizer': [pairFix], phase: [pairFix], mixture: [pairFix],
    igniters: [igniters],
    'engines-fit': [engineFit],
    nozzle: [nozzle, engineFit],
    'no-liftoff': [liftoff],
    unstable: [stability],
    asymmetric: [() => set('boosters', 'count', 2, 'Use 2 boosters so they balance')],
    'max-q': [strength],
    'g-load': [gForce],
    'crew-g': [gForce],
    fairing: [() => setPayload('fairing', true, 'Put the fairing on')],
    melt: [cooling],
    liner: [cooling],
    separation: [() => suspects.forEach((key) => set(key, 'sep', true, `Fit a separation system to ${part(key)}`))],
    dv: [moreDv, upperPush],
    'low-orbit': [upperPush, igniters, moreDv, liquidTop],
    fell: [upperPush, liftoff, moreDv],
    solid: [liquidTop],
    escape: [liquidTop],
    weak: [upperPush, () => setPayload('smThrust', fit('payload', 'smThrust', p.smThrust * 2), 'A stronger service engine')],
    'no-control': [() => setPayload('rcs', true, 'Add RCS thrusters'), () => keys.forEach((key) => set(key, 'gimbal', 5, `Let ${part(key)} engines swivel`))],
    power: [() => setPayload('power', 'solar', 'Switch to solar panels'), () => setPayload('power', 'cells', 'Switch to fuel cells')],
    'no-dock': [() => setPayload('dock', true, 'Add a docking port')],
    'no-rcs': [() => setPayload('rcs', true, 'Add RCS thrusters'), moreDv],
    cargo: [() => setPayload('cargo', 1000, 'Load the 1,000 kg the station ordered')],
    'missed-station': [upperPush, igniters, liquidTop],
    'missed-moon': [upperPush, igniters, liquidTop],
    'no-capture': [moreDv, upperPush],
    'moon-crash': [() => setPayload('smThrust', fit('payload', 'smThrust', p.smThrust * 1.8), 'A stronger landing engine'), moreDv, igniters],
    'no-legs': [() => setPayload('legs', true, 'Add landing legs')],
    'shield-flux': [shield],
    'shield-load': [shield, () => entryAngle(1)],
    'entry-g': [() => entryAngle(-1)],
    skip: [() => entryAngle(1)],
    'missed-earth': [igniters, moreDv, () => entryAngle(1)],
    'no-chute': [() => setPayload('chute', true, 'Pack parachutes')],
    'chute-fast': [() => setPayload('shape', 'blunt', 'Use a blunt capsule')],
  };

  const code = report.cause?.code;
  // A short budget is the real story whatever the crash looked like.
  if (report.short > 0) moreDv();
  for (const make of plans[code] || []) make();
  const seen = new Set();
  return out.filter((r) => !seen.has(r.id) && seen.add(r.id));
}
