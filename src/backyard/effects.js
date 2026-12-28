import { fieldsOf, points } from './index.js';

function compare(c, base, r) {
  return {
    delta: r.value - base.value,
    aux: r.aux && base.aux ? r.aux.value - base.aux.value : null,
    better: points(c, r) - points(c, base),
    fixes: !!base.fail && !r.fail,
    breaks: r.fail && r.fail.code !== base.fail?.code ? r.fail.title : null,
  };
}

export function nudgeValue(f, value, dir) {
  const size = Math.max(f.step, Math.round((Math.abs(value) * 0.1) / f.step) * f.step);
  return +Math.min(f.max, Math.max(f.min, value + dir * size)).toFixed(2);
}

// What each control would do from here, found by flying it.
export function backyardEffects(c, settings, base) {
  const out = {};
  for (const f of fieldsOf(c)) {
    if (f.when && !f.when(settings)) continue;
    const fly = (value) => ({ value, ...compare(c, base, c.run({ ...settings, [f.key]: value })) });
    if (f.kind === 'slider') {
      const side = (dir) => {
        const value = nudgeValue(f, settings[f.key], dir);
        return value === settings[f.key] ? null : fly(value);
      };
      out[f.key] = { down: side(-1), up: side(1) };
    } else if (f.kind === 'toggle') {
      out[f.key] = { flip: fly(!settings[f.key]) };
    } else {
      out[f.key] = { options: Object.fromEntries(Object.keys(f.options).filter((k) => k !== settings[f.key]).map((k) => [k, fly(k)])) };
    }
  }
  return out;
}
