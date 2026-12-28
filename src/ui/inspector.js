import { LIMITS } from '../sim/design.js';
import { bestRatio } from '../sim/propellants.js';
import { requiredDv, MISSIONS } from '../sim/missions.js';
import { buildVehicle } from '../sim/vehicle.js';
import { STAGE_GROUPS, BOOSTER_GROUPS, PAYLOAD_GROUPS, MISSION_GROUPS } from './fields.js';
import { store } from './store.js';
import { esc, num, mass } from './dom.js';
import { swatch } from './icons.js';
import { TestStand } from './teststand.js';

export function target(sel, d) {
  if (sel.startsWith('stage:')) {
    const i = +sel.slice(6);
    return { obj: d.stages[i], kind: 'stage', groups: STAGE_GROUPS, title: `Stage ${i + 1}`, sub: i === 0 ? 'Lights on the pad' : `Lights in flight, after stage ${i}` };
  }
  if (sel === 'boosters') {
    const on = d.boosters.count > 0;
    return { obj: d.boosters, kind: 'stage', groups: on ? BOOSTER_GROUPS : BOOSTER_GROUPS.slice(0, 1), title: 'Boosters', sub: on ? `${d.boosters.count} strapped to stage 1` : 'None fitted. Slide up to add some.' };
  }
  if (sel === 'payload') return { obj: d.payload, kind: 'payload', groups: PAYLOAD_GROUPS, title: 'Payload and spacecraft', sub: 'Everything that rides on top' };
  return { obj: d.mission, kind: 'mission', groups: MISSION_GROUPS, title: 'Mission plan', sub: MISSIONS[d.mission.target].goal };
}

function scale(f, [lo, hi]) {
  if (f.log) return { min: 0, max: 1000, to: (v) => (1000 * Math.log(v / lo)) / Math.log(hi / lo), from: (p) => lo * (hi / lo) ** (p / 1000) };
  if (f.sqrt) return { min: 0, max: 1000, to: (v) => 1000 * Math.sqrt((v - lo) / (hi - lo)), from: (p) => lo + (hi - lo) * (p / 1000) ** 2 };
  return { min: lo, max: hi, to: (v) => v, from: (p) => +p };
}
const decimals = (step) => (step >= 1 ? 0 : Math.min(2, String(step).split('.')[1].length));

const fx = (key) => `<div class="fx" data-fx="${key}"></div>`;

function control(f, t) {
  const v = t.obj[f.key];
  const id = `f-${f.key}`;
  const help = store.level === 'high' ? f.tech : f.help;
  const hint = `<p class="help">${esc(help)}</p>`;
  if (f.kind === 'toggle') {
    return `<div class="field toggle"><label for="${id}"><span>${f.label}</span><input id="${id}" type="checkbox" role="switch" data-key="${f.key}" ${v ? 'checked' : ''}></label>${fx(f.key)}${hint}</div>`;
  }
  if (f.kind === 'slider') {
    const lim = LIMITS[t.kind][f.key];
    const s = scale(f, lim);
    const step = f.log || f.sqrt ? 1 : lim[2];
    return `<div class="field slider"><div class="row"><label for="${id}">${f.label}</label>
      <span class="value"><input class="num" type="number" data-num="${f.key}" min="${lim[0]}" max="${lim[1]}" step="any" value="${+v.toFixed(decimals(lim[2]))}" aria-label="${f.label} value"><i>${f.unit}</i></span></div>
      <input id="${id}" type="range" data-key="${f.key}" min="${s.min}" max="${s.max}" step="${step}" value="${s.to(v)}">${fx(f.key)}${hint}</div>`;
  }
  if (f.swatches) {
    return `<div class="field"><span class="label">${f.label}</span><div class="swatches" role="group" aria-label="${f.label}">
      ${Object.entries(f.options).map(([key, o]) => `<button class="swatch ${key === v ? 'on' : ''}" data-pick="${f.key}" data-value="${key}" aria-pressed="${key === v}">${swatch(f.swatches, key)}<span>${esc(o.name)}</span></button>`).join('')}
    </div>${hint}</div>`;
  }
  const groups = {};
  for (const [key, o] of Object.entries(f.options)) {
    const group = f.group ? f.group(key, t.obj) : f.key === 'fuel' ? (o.state === 'solid' ? 'Solid' : 'Liquid') : '';
    (groups[group] ??= []).push([key, o]);
  }
  const order = Object.entries(groups).sort(([a], [b]) => (b.startsWith('Flight') ? 1 : 0) - (a.startsWith('Flight') ? 1 : 0));
  const opts = order.map(([g, list]) => {
    const items = list.map(([key, o]) => {
      const tail = o.f && o.f !== 'none' ? ` · ${o.f}` : f.shield && !o.fixed ? ` · up to ${o.flux} W/cm²` : '';
      return `<option value="${key}" data-base="${esc(o.name + tail)}" ${key === v ? 'selected' : ''}>${esc(o.name + tail)}</option>`;
    }).join('');
    return g ? `<optgroup label="${g}">${items}</optgroup>` : items;
  }).join('');
  const note = f.options[v].note;
  return `<div class="field"><label for="${id}">${f.label}</label><select id="${id}" data-key="${f.key}">${opts}</select>${note ? `<p class="note">${esc(note)}</p>` : ''}${hint}</div>`;
}

export class Inspector {
  constructor(root, onEdit) {
    this.root = root;
    this.onEdit = onEdit;
    root.addEventListener('input', (e) => this.slide(e));
    root.addEventListener('change', (e) => this.change(e));
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-pick]');
      if (b) this.commit(b.dataset.pick, b.dataset.value, true);
      const chip = e.target.closest('[data-step-to]');
      if (chip) this.commit(chip.dataset.stepTo, +chip.dataset.value, true);
      if (e.target.closest('[data-best]')) {
        const { obj } = this.t;
        this.commit('mr', bestRatio(obj.fuel, obj.ox), true);
      }
    });
  }

  field(key) {
    for (const g of this.t.groups) for (const f of g.fields) if (f.key === key) return f;
    return null;
  }

  slide(e) {
    const el = e.target;
    if (el.type !== 'range') return;
    const key = el.dataset.key;
    const lim = LIMITS[this.t.kind][key];
    const raw = scale(this.field(key), lim).from(+el.value);
    const value = +Math.min(lim[1], Math.max(lim[0], Math.round(raw / lim[2]) * lim[2])).toFixed(3);
    const box = this.root.querySelector(`[data-num="${key}"]`);
    if (box) box.value = +value.toFixed(decimals(lim[2]));
    this.commit(key, value, false);
  }

  change(e) {
    const el = e.target;
    if (el.dataset.num) {
      const key = el.dataset.num;
      const [lo, hi, step] = LIMITS[this.t.kind][key];
      let v = el.value === '' || !Number.isFinite(+el.value) ? this.t.obj[key] : Math.min(hi, Math.max(lo, +el.value));
      if (step === 1) v = Math.round(v);
      this.commit(key, v, true);
    } else if (el.type === 'range') {
      // These sliders decide whether other controls appear.
      if (['count', 'fins', 'sm'].includes(el.dataset.key)) this.render(this.v, this.sel);
      store.lastKey = null;
    } else if (el.type === 'checkbox') this.commit(el.dataset.key, el.checked, true);
    else if (el.tagName === 'SELECT') this.commit(el.dataset.key, el.value, true);
  }

  commit(key, value, rebuild) {
    const sel = this.sel;
    store.edit(rebuild ? null : `${sel}.${key}`, (d) => {
      const { obj } = target(sel, d);
      obj[key] = value;
      // A new propellant pair starts at its own best mixture.
      if (key === 'fuel' || key === 'ox') {
        if (obj.ox !== 'none') obj.mr = bestRatio(obj.fuel, obj.ox);
      }
    });
    this.onEdit(rebuild);
  }

  render(v, sel) {
    const same = this.sel === sel;
    const scroll = same ? this.root.scrollTop : 0;
    const focus = same && this.root.contains(document.activeElement) ? document.activeElement.id : '';
    this.v = v;
    this.sel = sel;
    const t = target(sel, store.design);
    this.t = t;
    const groups = t.groups.map((g) => {
      const fields = g.fields.filter((f) => !f.when || f.when(t.obj));
      const mixable = g.stand && t.obj.ox !== 'none';
      return `<details open class="group"><summary>${g.title}</summary>${g.stand ? '<div data-stand></div>' : ''}${fields.map((f) => control(f, t)).join('')}${mixable ? '<button class="btn small" data-best>Jump to best mixture</button>' : ''}</details>`;
    }).join('');
    this.root.innerHTML = `<header class="insp-head"><h2>${t.title}</h2><p>${esc(t.sub)}</p><dl class="insp-stats"></dl></header>${groups}<section class="math"></section>`;
    const host = this.root.querySelector('[data-stand]');
    this.stand = host ? new TestStand(host) : null;
    this.update(v);
    this.root.scrollTop = scroll;
    if (focus) this.root.querySelector(`#${focus}`)?.focus({ preventScroll: true });
  }

  update(v) {
    this.v = v;
    const sel = this.sel;
    const i = sel.startsWith('stage:') ? +sel.slice(6) : -1;
    const s = i >= 0 ? v.stages[i] : sel === 'boosters' ? v.boosters : null;
    let stats = [];
    if (s) stats = [['Propellant', mass(s.propMass)], ['Empty', mass(s.dry)], ['Fuel share', `${num((100 * s.propMass) / (s.propMass + s.dry))}%`]];
    else if (sel === 'payload') stats = [['Spacecraft', mass(v.payload.mass)], ['Shield', mass(v.payload.shieldMass)], ['Shield holds', `${num(v.payload.shieldLoad, 1)} kJ/cm²`]];
    else if (sel === 'mission') stats = [['Delta-v needed', `${num(requiredDv(v.design.mission))} m/s`], ['You have', `${num(v.dv)} m/s`]];
    this.root.querySelector('.insp-stats').innerHTML = stats.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('');
    if (this.stand && s) this.stand.update(s, { seaLevel: i <= 0 });
    this.root.querySelector('.math').innerHTML = this.math(v, s, i);
  }

  clearEffects() {
    this.root.querySelectorAll('[data-fx]').forEach((el) => { el.innerHTML = ''; });
    this.root.querySelectorAll('option[data-base]').forEach((o) => { o.textContent = o.dataset.base; });
  }

  // One slider's test-flown effect, as two buttons.
  showEffect({ key, down, up }) {
    const host = this.root.querySelector(`[data-fx="${key}"]`);
    if (!host) return;
    const f = this.field(key);
    const chip = (side) => {
      if (!side) return '<span></span>';
      const d = Math.round(side.delta);
      const effect = side.fixes ? '✓ fixes it' : side.breaks ? `✕ ${side.breaks.toLowerCase()}` : d ? `${d > 0 ? '▲ +' : '▼ −'}${num(Math.abs(d))} m/s` : 'no change';
      const cls = side.fixes ? 'up' : side.breaks ? 'down' : d > 0 ? 'up' : d < 0 ? 'down' : '';
      return `<button class="${cls}" data-step-to="${key}" data-value="${side.value}" title="Change ${esc(f.label.toLowerCase())} to ${side.value}. ${esc(effect)}"><i>${num(side.value, Number.isInteger(side.value) ? 0 : Math.abs(side.value) < 10 ? 2 : 1)}</i>${esc(effect)}</button>`;
    };
    host.innerHTML = chip(down) + chip(up);
  }

  // For menus and switches: what each choice does to the delta-v the fuel buys.
  showChoices(design) {
    const have = (d) => buildVehicle(d).budget.reduce((a, s) => a + s.dv, 0);
    const now = have(design);
    const change = (key, value) => {
      const d = structuredClone(design);
      const { obj } = target(this.sel, d);
      obj[key] = value;
      if ((key === 'fuel' || key === 'ox') && obj.ox !== 'none') obj.mr = bestRatio(obj.fuel, obj.ox);
      return Math.round(have(d) - now);
    };
    const label = (d) => `${d > 0 ? '+' : '−'}${num(Math.abs(d))} m/s`;
    for (const g of this.t.groups) {
      for (const f of g.fields) {
        if (f.key === 'target' || f.key === 'wind' || f.key === 'goHome') continue;
        if (f.kind === 'toggle') {
          const host = this.root.querySelector(`[data-fx="${f.key}"]`);
          if (!host) continue;
          const d = change(f.key, !this.t.obj[f.key]);
          host.innerHTML = d ? `<small class="${d > 0 ? 'up' : 'down'}">switching ${this.t.obj[f.key] ? 'off' : 'on'}: fuel buys ${label(d)}</small>` : '';
        } else if (f.kind === 'select') {
          for (const o of this.root.querySelectorAll(`#f-${f.key} option`)) {
            if (o.value === this.t.obj[f.key]) continue;
            const d = change(f.key, o.value);
            o.textContent = d ? `${o.dataset.base}  (${label(d)})` : o.dataset.base;
          }
        }
      }
    }
  }

  math(v, s, i) {
    if (!s) return '';
    // A core that empties with its boosters only has the shared burn.
    const seg = (i >= 0 && v.budget.find((b) => b.id === i)) || (i <= 0 && v.budget.find((b) => b.id === 'boosters'));
    if (!seg || !seg.ve) return '';
    const after = seg.m0 - seg.burned;
    if (store.level === 'middle') {
      return `<h3>The big idea</h3><p>When it lights, the rocket weighs <b>${mass(seg.m0)}</b>. When it burns out, <b>${mass(after)}</b>. It gets <b>${(seg.m0 / after).toFixed(1)} times</b> lighter, and that buys <b>${num(seg.dv)} m/s</b> of speed.</p><p>To go faster, throw mass out the back faster or leave less dead weight behind.</p>`;
    }
    return `<h3>The rocket equation, with your numbers</h3>
      <p class="eq">Δv = v<sub>e</sub> · ln(m₀ / m₁)</p>
      <p class="eq">= ${num(seg.ve)} · ln(${num(seg.m0)} / ${num(after)})</p>
      <p class="eq">= <b>${num(seg.dv)} m/s</b></p>
      <p>Exit pressure ${num(s.eng.pe / 1000, 1)} kPa. Mass flow ${num(s.mdot)} kg/s. Exit diameter ${s.eng.dExit.toFixed(2)} m.</p>`;
  }
}
