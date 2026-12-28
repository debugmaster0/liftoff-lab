import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { LESSON_CODES } from '../src/sim/lessons.js';
import { preflight } from '../src/sim/preflight.js';
import { buildVehicle } from '../src/sim/vehicle.js';
import { EXAMPLES, CHALLENGES, blankRocket } from '../src/sim/presets.js';

test('every failure the simulator can report has a lesson', () => {
  const dir = new URL('../src/sim/flight/', import.meta.url);
  const src = readdirSync(dir).map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n')
    + readFileSync(new URL('../src/sim/propellants.js', import.meta.url), 'utf8');
  const codes = [...src.matchAll(/(?:setCause|breakup|entryLoss|tumble|fail|noStart)\((?:n, )?'([a-z0-9-]+)'/g)].map((m) => m[1])
    .concat([...src.matchAll(/dud\((?:base|[^\n]*?\}), '([a-z-]+)'/g)].map((m) => m[1]));
  for (const c of new Set(codes)) assert.ok(LESSON_CODES.includes(c), `no lesson for ${c}`);
});
test('working rockets get no red preflight marks', () => {
  for (const ex of [...EXAMPLES, { id: 'blank', design: blankRocket }]) {
    assert.deepEqual(preflight(buildVehicle(ex.design())).filter((c) => c.level === 'bad'), [], ex.id);
  }
});
test('each broken rocket gets a preflight mark', () => {
  for (const c of CHALLENGES) assert.ok(preflight(buildVehicle(c.design())).length, c.id);
});
