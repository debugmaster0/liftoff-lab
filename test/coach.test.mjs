// The coach must never disagree with a real launch, and its numbers must add up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EXAMPLES, CHALLENGES } from '../src/sim/presets.js';
import { simulate } from '../src/sim/flight/index.js';
import { buildVehicle } from '../src/sim/vehicle.js';
import { analyze } from '../src/coach/analyze.js';
import { findFixes } from '../src/coach/plan.js';
import { sanitize } from '../src/sim/design.js';

const example = (id) => EXAMPLES.find((e) => e.id === id).design();

for (const ex of EXAMPLES) {
  test(`ledger for ${ex.id} adds up`, () => {
    const r = analyze(ex.design());
    assert.equal(r.status, 'ok');
    assert.ok(r.measured);
    const total = r.spends.reduce((sum, row) => sum + row.dv, 0);
    assert.ok(Math.abs(total - r.need) < 10, `${total} vs ${r.need}`);
    assert.ok(Math.abs(r.have - r.need - r.margin) < 1e-6);
    assert.ok(r.margin >= 0);
  });
}

for (const c of CHALLENGES) {
  test(`coach fixes ${c.id} with changes that really fly`, () => {
    const d = c.design();
    const { singles, plan, solved } = findFixes(d, analyze(d));
    assert.ok(solved);
    for (const step of [...singles, ...plan.slice(-1)]) assert.equal(simulate(step.design).outcome.success, true, step.text);
  });
}

test('the verdict always matches a launch', () => {
  for (let i = 0; i < 200; i++) {
    const d = EXAMPLES[i % EXAMPLES.length].design();
    const top = d.stages[d.stages.length - 1];
    top.len *= 0.5 + ((i * 7) % 11) / 10;
    top.size *= 0.4 + ((i * 3) % 13) / 8;
    d.payload.cargo += (i * 137) % 2500;
    const design = sanitize(d);
    assert.equal(analyze(design).status === 'ok', simulate(design).outcome.success, JSON.stringify(design));
  }
});

test('shortfall is measured for a rocket that runs dry', () => {
  const r = analyze(CHALLENGES.find((c) => c.id === 'diet').design());
  assert.equal(r.status, 'short');
  assert.ok(r.measured && r.short > 300);
  assert.ok(Math.abs(r.margin + r.short) < 150);
});

test('booster fuel that outlasts the core is counted', () => {
  const d = example('highwire');
  d.stages[0].len = 14;
  d.boosters.len = 22;
  const budget = buildVehicle(d).budget;
  assert.ok(budget.some((s) => s.label === 'Boosters alone' && s.dv > 100));
});

test('boil-off shows up as a cost', () => {
  const wet = example('dustdevil');
  wet.stages[1].insul = false;
  const dry = example('dustdevil');
  const other = (r) => r.spends.find((s) => s.id === 'other')?.dv ?? 0;
  assert.ok(other(analyze(wet)) > other(analyze(dry)));
});
