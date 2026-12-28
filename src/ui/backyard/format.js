import { num } from '../dom.js';

export function measure(c, v) {
  return `${num(v, Math.abs(v) < 20 && v % 1 ? 1 : 0)} ${c.unit}`;
}

// The effect of one change, in the units that challenge cares about.
export function effectText(c, e) {
  if (e.fixes) return { cls: 'up', text: '✓ fixes it' };
  if (e.breaks) return { cls: 'down', text: `✕ ${e.breaks.toLowerCase()}` };
  const sign = (x) => (x > 0 ? '+' : '−');
  if (Math.abs(e.delta) >= 0.05) {
    const a = Math.abs(e.delta);
    const cls = e.better > 0.001 ? 'up' : e.better < -0.001 ? 'down' : '';
    return { cls, text: `${e.delta > 0 ? '▲' : '▼'} ${sign(e.delta)}${num(a, a < 10 ? 1 : 0)} ${c.unit}` };
  }
  if (e.aux !== null && Math.abs(e.aux) >= 0.05) {
    const unit = c.id === 'drop' ? '% safety' : ' m/s spare';
    return { cls: e.aux > 0 ? 'up' : 'down', text: `${sign(e.aux)}${num(Math.abs(e.aux), Math.abs(e.aux) < 1 ? 2 : 0)}${unit}` };
  }
  return { cls: '', text: 'no change' };
}
