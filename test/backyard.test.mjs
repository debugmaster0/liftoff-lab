import test from 'node:test';
import assert from 'node:assert/strict';
import { BACKYARD, fieldsOf, cleanSettings } from '../src/backyard/index.js';
import { backyardEffects } from '../src/backyard/effects.js';
import { FUELS, OXIDIZERS } from '../src/sim/propellants.js';
import { sanitize } from '../src/sim/design.js';

const challenge = (id) => BACKYARD.find((c) => c.id === id);
const fly = (id, change = {}) => challenge(id).run({ ...challenge(id).defaults, ...change });

// A winning setup for each challenge, to prove three stars can be earned.
const WINNERS = {
  fizz: { count: 10, cork: 'tight', fill: 55, temp: 28, opening: 18 },
  water: { psi: 110, fill: 30, nose: 'ogive', finSize: 0.5 },
  candy: { motor: 'e', tube: 'carbon', d: 42, len: 25, nose: 'ogive', finSize: 0.6, payload: 40, delay: 9.5, chute: 40 },
  hybrid: { ox: 'htp', fuel: 'rubber', d: 13, tank: 9 },
  drop: { height: 220, shield: 'cork', thick: 1.6 },
  nudge: { size: 4, tank: 590, thrust: 150, push: 19.5, coast: 175, brake: 20 },
};

for (const c of BACKYARD) {
  test(`${c.id}: starts working, and three stars are possible`, () => {
    const start = c.run(c.defaults);
    assert.equal(start.fail ?? null, null);
    assert.ok(start.stars < 3, 'there must be something left to improve');
    const best = fly(c.id, WINNERS[c.id]);
    assert.equal(best.stars, 3, `${best.value} ${best.fail?.title}`);
  });

  test(`${c.id}: every setting at both ends gives finite numbers`, () => {
    for (const f of fieldsOf(c)) {
      const values = f.kind === 'select' ? Object.keys(f.options) : f.kind === 'toggle' ? [false, true] : [f.min, f.max];
      for (const v of values) {
        const r = c.run({ ...c.defaults, [f.key]: v });
        assert.ok(Number.isFinite(r.value), `${f.key}=${v}`);
        assert.ok(r.samples.length && r.samples.every((s) => Number.isFinite(s.t + s.x + s.y + s.vx + s.vy)), `${f.key}=${v}`);
      }
    }
  });

  test(`${c.id}: random settings always finish`, () => {
    let seed = 13;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 150; i++) {
      const d = {};
      for (const f of fieldsOf(c)) {
        const keys = f.options && Object.keys(f.options);
        d[f.key] = keys ? keys[Math.floor(random() * keys.length)] : f.kind === 'toggle' ? random() < 0.5
          : f.min + Math.round((random() * (f.max - f.min)) / f.step) * f.step;
      }
      const r = c.run(cleanSettings(c, d));
      assert.ok(Number.isFinite(r.value) && r.samples.every((s) => Number.isFinite(s.x + s.y)), JSON.stringify(d));
    }
  });

  test(`${c.id}: the effect shown is the effect you get`, () => {
    const base = c.run(c.defaults);
    for (const [key, e] of Object.entries(backyardEffects(c, c.defaults, base))) {
      if (!e.up) continue;
      assert.equal(c.run({ ...c.defaults, [key]: e.up.value }).value - base.value, e.up.delta, key);
    }
  });
}

test('bottle rockets land in real-world ranges', () => {
  const water = fly('water').value;
  assert.ok(water > 20 && water < 50, `water ${water}`);
  const fizz = fly('fizz', { count: 7 }).value;
  assert.ok(fizz > 3 && fizz < 20, `fizz ${fizz}`);
});

test('kitchen propellants are gone from the orbital builder', () => {
  for (const id of ['cola', 'water', 'sugar', 'oil', 'gn2', 'wax', 'htp']) assert.equal(FUELS[id], undefined, id);
  for (const id of ['kno3', 'air', 'ln2', 'n2o', 'f2']) assert.equal(OXIDIZERS[id], undefined, id);
});

test('rockets saved with retired parts still open', () => {
  const retired = [];
  const d = sanitize({
    name: 'Old',
    stages: [{ fuel: 'cola', ox: 'none', mr: 1, mat: 'card', d: 3 }, { fuel: 'lh2', ox: 'f2', mr: 7 }],
    payload: { shield: 'choc' },
  }, retired);
  assert.ok(retired.length >= 3);
  for (const s of d.stages) assert.deepEqual([s.fuel, s.ox, s.mr, s.mat], ['rp1', 'lox', 2.56, 'al']);
  assert.equal(d.stages[0].d, 3);
  assert.equal(d.payload.shield, 'none');
});
