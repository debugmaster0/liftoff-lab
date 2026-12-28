import { STAGE_GROUPS, BOOSTER_GROUPS, PAYLOAD_GROUPS, MISSION_GROUPS } from './fields.js';
import { num } from './dom.js';

const FIELD = {};
for (const g of [...STAGE_GROUPS, ...BOOSTER_GROUPS, ...PAYLOAD_GROUPS, ...MISSION_GROUPS]) for (const f of g.fields) FIELD[f.key] = f;

const show = (f, v) => (!f ? String(v) : f.kind === 'toggle' ? (v ? 'on' : 'off')
  : f.kind === 'select' ? f.options[v]?.name ?? v
    : `${num(v, Number.isInteger(v) ? 0 : Math.abs(v) < 10 ? 2 : 1)}${f.unit && !f.unit.startsWith(':') && f.unit !== '°' ? ' ' : ''}${f.unit}`);

// A short sentence for the difference between two designs, or null if nothing that flies changed.
export function describeChange(a, b) {
  if (a.stages.length < b.stages.length) return `Added a stage (now ${b.stages.length})`;
  if (a.stages.length > b.stages.length) return `Removed a stage (now ${b.stages.length})`;
  const sections = [...a.stages.map((s, i) => [`Stage ${i + 1}`, s, b.stages[i]]), ['Boosters', a.boosters, b.boosters], ['Payload', a.payload, b.payload], ['Mission', a.mission, b.mission]];
  const diffs = [];
  const where = new Set();
  for (const [name, was, now] of sections) {
    for (const key of Object.keys(now)) {
      if (was[key] === now[key]) continue;
      // A new propellant brings its mixture along, which is not a second change.
      if (key === 'mr' && (was.fuel !== now.fuel || was.ox !== now.ox)) continue;
      where.add(name);
      diffs.push({ name, key, was: was[key], now: now[key] });
    }
  }
  if (!diffs.length) return null;
  if (diffs.length > 2) return `${[...where].join(', ')}: ${diffs.length} settings`;
  return diffs.map((d) => `${d.name} ${(FIELD[d.key]?.label || d.key).toLowerCase()}: ${show(FIELD[d.key], d.was)} → ${show(FIELD[d.key], d.now)}`).join('. ');
}
