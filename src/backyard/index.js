import fizz from './challenges/fizz.js';
import water from './challenges/water.js';
import candy from './challenges/candy.js';
import hybrid from './challenges/hybrid.js';
import drop from './challenges/drop.js';
import nudge from './challenges/nudge.js';

export const BACKYARD = [fizz, water, candy, hybrid, drop, nudge];
export const fieldsOf = (c) => c.groups.flatMap((g) => g.fields);

// Saved and imported settings only keep values the challenge still offers.
export function cleanSettings(c, raw) {
  const out = { ...c.defaults };
  for (const f of fieldsOf(c)) {
    const v = raw?.[f.key];
    if (f.kind === 'select' && Object.hasOwn(f.options, v)) out[f.key] = v;
    if (f.kind === 'toggle' && typeof v === 'boolean') out[f.key] = v;
    if (f.kind === 'slider' && Number.isFinite(v)) out[f.key] = Math.min(f.max, Math.max(f.min, v));
  }
  return out;
}

// Higher is better, except where there is an exact target.
export function points(c, r) {
  return c.target ? -Math.abs(r.value - c.target) : r.value;
}
