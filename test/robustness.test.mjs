// Kids will build nonsense. The simulator must always finish with finite numbers and an explanation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LIMITS, sanitize } from '../src/sim/design.js';
import { EXAMPLES } from '../src/sim/presets.js';
import { FUELS, OXIDIZERS, bestRatio } from '../src/sim/propellants.js';
import { FEEDS, COOLING } from '../src/sim/engine.js';
import * as parts from '../src/sim/parts.js';
import { MISSIONS } from '../src/sim/missions.js';
import { simulate } from '../src/sim/flight/index.js';
import { lesson } from '../src/sim/lessons.js';

const CHOICES = {
  fuel: FUELS, ox: OXIDIZERS, body: parts.BODIES, mat: parts.MATERIALS, wall: parts.WALLS, feed: FEEDS, cool: COOLING,
  type: parts.PAYLOADS, nose: parts.NOSES, shape: parts.ENTRY_SHAPES, shield: parts.SHIELDS, power: parts.POWER,
  target: MISSIONS, wind: parts.WINDS,
};

function randomSource(seed) {
  let state = seed;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

function mutate(design, random, chance) {
  const sections = [...design.stages.map((s) => ['stage', s]), ['stage', design.boosters], ['payload', design.payload], ['mission', design.mission]];
  for (const [kind, section] of sections) {
    for (const key of Object.keys(section)) {
      if (random() > chance) continue;
      if (CHOICES[key]) {
        const options = Object.keys(CHOICES[key]);
        section[key] = options[Math.floor(random() * options.length)];
        if ((key === 'fuel' || key === 'ox') && random() < 0.7) section.mr = bestRatio(section.fuel, section.ox);
      } else if (typeof section[key] === 'boolean') {
        section[key] = !section[key];
      } else if (LIMITS[kind][key]) {
        const [lo, hi, step] = LIMITS[kind][key];
        section[key] = lo + Math.round((random() * random() * (hi - lo)) / step) * step;
      }
    }
  }
  if (random() < 0.1) design.stages.reverse();
  return sanitize(design);
}

for (const chance of [0.012, 0.05, 0.2, 0.7]) {
  test(`1,000 random rockets, ${chance * 100}% of settings scrambled`, () => {
    const random = randomSource(Math.round(chance * 100000) + 7);
    for (let i = 0; i < 1000; i++) {
      const design = mutate(EXAMPLES[i % EXAMPLES.length].design(), random, chance);
      const { samples, outcome } = simulate(design);
      const context = () => JSON.stringify(design);
      assert.ok(samples.every((s) => Number.isFinite(s.x + s.y + s.vx + s.vy + s.m + s.q + s.g + s.hf)), context());
      assert.ok(outcome.where, context());
      if (!outcome.success) {
        assert.ok(outcome.cause, context());
        assert.notEqual(lesson(outcome.cause).title, 'Mission not completed', context());
      }
    }
  });
}
