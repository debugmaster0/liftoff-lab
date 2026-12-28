// Checks the model against published real-world numbers and textbook results.
import test from 'node:test';
import assert from 'node:assert/strict';
import { air } from '../src/sim/atmosphere.js';
import { propellant } from '../src/sim/propellants.js';
import { engine } from '../src/sim/engine.js';
import { elements, coastStep, coastDt, period } from '../src/sim/orbits.js';
import { MU_E, R_E, D_M, W_M, W_EFF } from '../src/sim/constants.js';
import { makeDesign, sanitize } from '../src/sim/design.js';
import { buildVehicle, fullState, massOf } from '../src/sim/vehicle.js';
import { simulate } from '../src/sim/flight/index.js';
import { EXAMPLES, CHALLENGES, blankRocket } from '../src/sim/presets.js';

const near = (got, want, pct, what) => {
  const err = Math.abs(got / want - 1) * 100;
  console.log(`REF | ${what} | model ${(+got.toPrecision(4))} | reference ${want} | ${err.toFixed(1)}%`);
  assert.ok(err <= pct, `${what}: ${got} vs ${want}`);
};

test('atmosphere matches US Standard 1976', () => {
  near(air(0).rho, 1.225, 0.5, 'air density, sea level');
  near(air(11000).p, 22700, 1, 'pressure at 11 km');
  near(air(30000).rho, 0.01841, 1, 'density at 30 km');
  near(air(50000).rho, 0.001027, 2, 'density at 50 km');
  near(air(80000).rho, 1.846e-5, 3, 'density at 80 km');
});

const isp = (f, o, mr, eps, feed = 'pump', cool = 'regen') => engine(propellant(f, o, mr), { size: 800, eps, feed, cool });
test('engines match real hardware', () => {
  near(isp('rp1', 'lox', 2.36, 16).isp, 311, 3, 'Merlin 1D vacuum Isp');
  near(isp('rp1', 'lox', 2.36, 16).ispSL, 282, 4, 'Merlin 1D sea level Isp');
  near(isp('rp1', 'lox', 2.36, 165).isp, 348, 3, 'Merlin Vacuum Isp');
  near(isp('lh2', 'lox', 5.5, 84).isp, 450, 5, 'RL10 Isp');
  near(isp('lh2', 'lox', 6.0, 69, 'staged').isp, 452, 4, 'RS-25 Isp');
  near(isp('ch4', 'lox', 3.6, 34, 'staged').isp, 350, 4, 'Raptor Isp');
  near(isp('udmh', 'n2o4', 1.6, 62.5, 'pressure').isp, 314, 4, 'Apollo service engine Isp');
  near(isp('al', 'ap', 2.2, 7.7).isp, 268, 4, 'Shuttle solid booster Isp');
});

test('orbits match textbook values', () => {
  const r = R_E + 200000;
  near(Math.sqrt(MU_E / r), 7788, 0.3, 'circular speed at 200 km');
  near(period(R_E + 420000) / 60, 92.9, 0.5, 'station period, minutes');
  near(period(R_E + 35786000) / 3600, 23.934, 0.3, 'high orbit period, hours');
  near((2 * Math.PI) / W_M / 86400, 27.32, 1, 'lunar month, days');
  near(D_M * W_M, 1022, 1, 'Moon orbital speed');
  near(R_E * W_EFF, 408, 1, 'launch-site boost from Earth spin');
});

test('integrator conserves energy and angular momentum', () => {
  const r = R_E + 300000;
  const s = { x: r, y: 0, vx: 0, vy: 9000, t: 0 };
  const a = elements(s.x, s.y, s.vx, s.vy);
  while (s.t < 86400) coastStep(s, coastDt(s, null), null);
  const b = elements(s.x, s.y, s.vx, s.vy);
  assert.ok(Math.abs(b.energy / a.energy - 1) < 1e-5);
  assert.ok(Math.abs(b.h / a.h - 1) < 1e-5);
});

test('vehicle delta-v is the rocket equation', () => {
  const v = buildVehicle(EXAMPLES[1].design());
  const last = v.budget.at(-1);
  assert.ok(Math.abs(last.dv - last.ve * Math.log(last.m0 / (last.m0 - last.burned))) < 1e-6);
  assert.ok(Math.abs(massOf(v, fullState(v)) - v.mass) < 1e-6);
});

test('a Falcon 9 sized rocket behaves like one', () => {
  const d = makeDesign({
    stages: [{ fuel: 'rp1', ox: 'lox', mr: 2.36, d: 3.66, len: 40, n: 9, size: 845, eps: 16 },
      { fuel: 'rp1', ox: 'lox', mr: 2.36, d: 3.66, len: 10.5, size: 820, eps: 140, ign: 3 }],
    payload: { type: 'sat', cargo: 14000 },
  });
  const r = simulate(d);
  near(r.vehicle.mass / 1000, 549, 7, 'Falcon 9 liftoff mass, t');
  near(r.vehicle.sl / 1000, 7607, 6, 'Falcon 9 liftoff thrust, kN');
  near(r.events.find((e) => e.id === 'meco').t, 155, 15, 'first stage burn, s');
  near(r.events.find((e) => e.id === 'maxq').t, 72, 25, 'time of max-Q, s');
  near(r.used, 9300, 4, 'delta-v to low orbit');
  assert.equal(r.outcome.success, true);
});

test('lunar trip matches Apollo', () => {
  const r = simulate(EXAMPLES.find((e) => e.id === 'nightingale').design());
  const t = (id) => r.events.find((e) => e.id === id).t;
  near((t('lunar-orbit') - t('tli')) / 3600, 73, 20, 'Earth to Moon, hours');
  const entry = r.samples.find((s) => s.phase === 'ENTRY');
  near(Math.hypot(entry.vx, entry.vy), 11040, 2, 'lunar return entry speed');
});

for (const ex of EXAMPLES) {
  test(`example ${ex.id} completes its mission`, () => {
    const r = simulate(ex.design());
    assert.equal(r.outcome.success, true, JSON.stringify(r.outcome));
    assert.equal(r.outcome.stars, 3);
  });
}
for (const c of CHALLENGES) {
  test(`challenge ${c.id} fails, then its fix works`, () => {
    assert.equal(simulate(c.design()).outcome.success, false);
    const d = c.design();
    c.fix(d);
    assert.equal(simulate(d).outcome.success, true);
  });
}
test('starter rocket flies', () => assert.equal(simulate(blankRocket()).outcome.success, true));
test('imported files are sanitized', () => {
  const d = sanitize(JSON.parse('{"name":"<img src=x onerror=alert(1)>","stages":[{"fuel":"__proto__","d":1e9,"len":"x"}],"payload":{"type":"constructor"}}'));
  assert.equal(d.stages[0].fuel, 'rp1');
  assert.equal(d.stages[0].d, 12);
  assert.equal(d.payload.type, 'sat');
});
