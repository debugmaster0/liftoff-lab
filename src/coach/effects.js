import { LIMITS } from '../sim/design.js';
import { analyze } from './analyze.js';

const section = (d, sel) => (sel.startsWith('stage:') ? d.stages[+sel.slice(6)] : d[sel]);
const kindOf = (sel) => (sel.startsWith('stage:') || sel === 'boosters' ? 'stage' : sel);

// A notch is about a tenth of the current value.
export function notch(kind, key, value, dir) {
  const [lo, hi, step] = LIMITS[kind][key];
  let size = Math.max(step, Math.abs(value) * 0.1);
  if (key === 'cargo') size = Math.max(200, size);
  if (key === 'sm') size = Math.max(500, size);
  if (key === 'window') size = 15;
  if (key === 'entry') size = 0.5;
  const next = Math.round((value + dir * size) / step) * step;
  return +Math.min(hi, Math.max(lo, next)).toFixed(3);
}

// What one notch down or up on every slider of the selected part would really do, by flying it.
export function sliderEffects(design, sel, base, emit) {
  const obj = section(design, sel);
  if (!obj) return;
  const kind = kindOf(sel);
  for (const key of Object.keys(LIMITS[kind])) {
    if (!(key in obj)) continue;
    const sides = [-1, 1].map((dir) => {
      const value = notch(kind, key, obj[key], dir);
      if (value === obj[key]) return null;
      const d = structuredClone(design);
      section(d, sel)[key] = value;
      const r = analyze(d);
      // Margins only compare fairly when both flights measured the cost the same way.
      const same = r.measured === base.measured;
      const blocked = r.status === 'blocked' && r.cause?.code !== base.cause?.code;
      return {
        value,
        delta: same ? r.margin - base.margin : r.have - base.have,
        fixes: r.status === 'ok' && base.status !== 'ok',
        breaks: r.status !== 'ok' && (base.status === 'ok' || blocked) ? r.lesson?.title : null,
      };
    });
    emit({ key, down: sides[0], up: sides[1] });
  }
}
