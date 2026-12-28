import { esc, num } from '../dom.js';
import { effectText } from './format.js';

const places = (step) => (step >= 1 ? 0 : String(step).split('.')[1].length);

export function controls(c, d) {
  return c.groups.map((g) => {
    const fields = g.fields.filter((f) => !f.when || f.when(d)).map((f) => {
      const id = `b-${f.key}`;
      const fx = `<div class="fx" data-fx="${f.key}"></div>`;
      const help = `<p class="help">${esc(f.help)}</p>`;
      const v = d[f.key];
      if (f.kind === 'slider') {
        return `<div class="field slider"><div class="row"><label for="${id}">${esc(f.label)}</label><span class="value"><output data-out="${f.key}">${num(v, places(f.step))}</output><i>${esc(f.unit)}</i></span></div>
          <input id="${id}" type="range" data-key="${f.key}" min="${f.min}" max="${f.max}" step="${f.step}" value="${v}">${fx}${help}</div>`;
      }
      if (f.kind === 'toggle') {
        return `<div class="field toggle"><label for="${id}"><span>${esc(f.label)}</span><input id="${id}" type="checkbox" role="switch" data-key="${f.key}" ${v ? 'checked' : ''}></label>${fx}${help}</div>`;
      }
      const note = f.options[v].note;
      return `<div class="field"><label for="${id}">${esc(f.label)}</label>
        <select id="${id}" data-key="${f.key}">${Object.entries(f.options).map(([key, o]) => `<option value="${key}" data-base="${esc(o.name)}" ${key === v ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select>
        ${note ? `<p class="note">${esc(note)}</p>` : ''}${help}</div>`;
    }).join('');
    return `<details open class="group"><summary>${esc(g.title)}</summary>${fields}</details>`;
  }).join('');
}

export function showValue(root, f, value) {
  const out = root.querySelector(`[data-out="${f.key}"]`);
  if (out) out.textContent = num(value, places(f.step));
}

export function clearEffects(root) {
  root.querySelectorAll('[data-fx]').forEach((el) => { el.innerHTML = ''; });
  root.querySelectorAll('option[data-base]').forEach((o) => { o.textContent = o.dataset.base; });
}

export function showEffects(root, c, effects) {
  for (const [key, e] of Object.entries(effects)) {
    if (e.options) {
      for (const o of root.querySelectorAll(`#b-${key} option`)) {
        const x = e.options[o.value];
        if (!x) { o.textContent = o.dataset.base; continue; }
        const { text } = effectText(c, x);
        o.textContent = text === 'no change' ? o.dataset.base : `${o.dataset.base}  (${text})`;
      }
      continue;
    }
    const host = root.querySelector(`[data-fx="${key}"]`);
    if (!host) continue;
    if (e.flip) {
      const { cls, text } = effectText(c, e.flip);
      host.innerHTML = `<small class="${cls}">switching ${e.flip.value ? 'on' : 'off'}: ${esc(text)}</small>`;
      continue;
    }
    host.innerHTML = [e.down, e.up].map((side) => {
      if (!side) return '<span></span>';
      const { cls, text } = effectText(c, side);
      return `<button class="${cls}" data-to="${key}" data-value="${side.value}"><i>${num(side.value, side.value % 1 ? 1 : 0)}</i>${esc(text)}</button>`;
    }).join('');
  }
}
