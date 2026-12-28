import { BACKYARD, cleanSettings, fieldsOf, points } from '../../backyard/index.js';
import { backyardEffects } from '../../backyard/effects.js';
import { BackyardView, SHOTS } from '../../scene/backyard/view.js';
import { Sound } from '../mission/audio.js';
import { store } from '../store.js';
import { lineChart } from '../charts.js';
import { esc, num, setText } from '../dom.js';
import { controls, showValue, clearEffects, showEffects } from './controls.js';
import { measure, effectText } from './format.js';

const stars = (n) => [0, 1, 2].map((i) => `<b class="${i < n ? 'on' : ''}">★</b>`).join('');
const SPEEDS = [0.1, 0.25, 1, 4, 16, 64];
const PAD_TIME = 1.6; // a short countdown before release

export class BackyardScreen {
  constructor(app) {
    this.app = app;
    this.view = new BackyardView();
    this.sound = new Sound();
    this.root = document.createElement('div');
    this.root.className = 'backyard';
    this.root.innerHTML = `
      <aside class="by-left">
        <div class="panel-title">Backyard lab</div>
        <nav class="by-list" aria-label="Backyard challenges"></nav>
        <div class="panel-title">Coach</div>
        <div class="coach by-coach" aria-live="polite"></div>
      </aside>
      <main class="by-main">
        <header class="by-head"></header>
        <div class="by-stage">
          <div class="by-host"></div>
          <div class="by-hud" hidden>
            <div class="by-flight-top"><span class="live">LIVE</span><b data-h="clock"></b><span data-h="warp"></span></div>
            <div class="cams">${Object.entries(SHOTS).map(([id, name]) => `<button data-shot="${id}" class="${id === 'auto' ? 'on' : ''}">${name}</button>`).join('')}</div>
            <div class="caption"></div>
            <div class="by-lower">
              ${[['main', 'Height'], ['speed', 'Speed'], ['top', 'Best so far'], ['extra', 'Push']].map(([id, name]) => `<div><small data-l="${id}">${name}</small><b data-h="${id}"></b></div>`).join('')}
            </div>
          </div>
          <div class="by-result" hidden></div>
        </div>
        <footer class="by-foot"></footer>
      </main>
      <aside class="inspector by-controls"></aside>`;
    const q = (s) => this.root.querySelector(s);
    this.q = q;
    q('.by-host').append(this.view.el);
    this.hud = {};
    this.root.querySelectorAll('[data-h]').forEach((e) => { this.hud[e.dataset.h] = e; });
    this.panel = q('.by-controls');
    this.panel.addEventListener('input', (e) => this.slide(e));
    this.panel.addEventListener('change', (e) => this.change(e));
    this.root.addEventListener('click', (e) => this.click(e));
    this.root.addEventListener('input', (e) => {
      if (e.target.matches('.by-scrub')) this.t = +e.target.value;
    });
    this.root.addEventListener('change', (e) => {
      if (e.target.matches('[data-rate]')) this.rate = e.target.value === 'auto' ? 'auto' : +e.target.value;
    });
  }

  saved(id) {
    const all = store.backyard;
    if (!all[id] || typeof all[id] !== 'object') all[id] = {};
    return all[id];
  }

  show(id) {
    this.select(id || this.c?.id || BACKYARD[0].id);
  }

  select(id) {
    this.stop();
    this.c = BACKYARD.find((c) => c.id === id) || BACKYARD[0];
    this.settings = cleanSettings(this.c, this.saved(this.c.id).settings);
    this.changes = [];
    this.lastKey = null;
    this.before = null;
    const { c } = this;
    this.q('.by-head').innerHTML = `
      <div class="by-title"><h2>${esc(c.name)}</h2><p>${esc(c.tagline)}</p></div>
      <div class="by-goal"><small>${esc(c.teaches)}</small><b>${esc(c.goal)}</b><span>${c.marks.map((m, i) => `${'★'.repeat(i + 1)} ${c.target ? 'within ' : ''}${num(m)} ${c.unit}`).join(' · ')}</span></div>
      <p class="by-safety ${c.real ? 'real' : ''}"><b>${c.real ? 'Real experiment' : 'Simulation'}</b>${esc(c.safety)}</p>`;
    this.renderPanel();
    this.renderList();
    this.refresh(true);
  }

  renderList() {
    this.q('.by-list').innerHTML = BACKYARD.map((c) => {
      const s = store.backyard[c.id] || {};
      return `<button class="by-item ${c === this.c ? 'on' : ''}" data-challenge="${c.id}" aria-current="${c === this.c}">
        <span><b>${esc(c.name)}</b><small>${Number.isFinite(s.best) ? `Best: ${esc(measure(c, s.best))}` : esc(c.teaches)}</small></span><span class="stars">${stars(s.stars || 0)}</span></button>`;
    }).join('');
  }

  renderPanel() {
    const top = this.panel.scrollTop;
    this.panel.innerHTML = `<header class="insp-head"><h2>Design choices</h2><p>Each one says what it would change.</p></header>
      ${controls(this.c, this.settings)}
      <section class="math"><h3>The big idea</h3><p>${esc(this.c.law[store.level === 'high' ? 'high' : 'middle'])}</p><button class="btn small" data-reset>Reset this challenge</button></section>`;
    this.panel.scrollTop = top;
  }

  refresh(refit = false) {
    this.stop();
    this.result = this.c.run(this.settings);
    this.view.bench(this.c, this.settings, this.result, refit);
    this.q('.by-foot').innerHTML = `
      <dl class="vitals">${this.result.stats.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
      <button class="launch" data-launch>${this.c.id === 'drop' ? 'Drop' : this.c.id === 'nudge' ? 'Run' : 'Launch'}</button>`;
    clearEffects(this.panel);
    this.effects = null;
    this.renderCoach();
    clearTimeout(this.timer);
    if (!store.coach) return;
    const { c, settings, result } = this;
    this.timer = setTimeout(() => {
      if (result !== this.result) return;
      this.effects = backyardEffects(c, settings, result);
      showEffects(this.panel, c, this.effects);
      this.renderCoach();
    }, 180);
  }

  edit(key, value, rebuild) {
    const before = { settings: { ...this.settings }, result: this.result };
    this.settings[key] = value;
    this.saved(this.c.id).settings = { ...this.settings };
    store.persist();
    if (rebuild) this.renderPanel();
    this.refresh();
    const merge = !rebuild && this.lastKey === key && this.changes.length;
    const from = merge ? this.changes.shift().from : before;
    this.lastKey = rebuild ? null : key;
    if (from.settings[key] !== value) this.changes.unshift({ key, value, from, result: this.result });
    this.changes.length = Math.min(6, this.changes.length);
    this.renderCoach();
  }

  slide(e) {
    if (e.target.type !== 'range') return;
    const f = fieldsOf(this.c).find((x) => x.key === e.target.dataset.key);
    showValue(this.panel, f, +e.target.value);
    this.edit(f.key, +e.target.value, false);
  }

  change(e) {
    const el = e.target;
    if (el.type === 'checkbox') this.edit(el.dataset.key, el.checked, true);
    else if (el.tagName === 'SELECT') this.edit(el.dataset.key, el.value, true);
    else if (el.type === 'range') {
      this.lastKey = null;
      if (el.dataset.key === 'fins') {
        this.renderPanel();
        if (this.effects) showEffects(this.panel, this.c, this.effects);
      }
    }
  }

  // The most useful single changes from here.
  suggestions() {
    if (!this.effects) return [];
    const { c, result } = this;
    if (!result.fail && c.target && Math.abs(result.value - c.target) <= c.marks[2]) return [];
    const found = [];
    for (const f of fieldsOf(c)) {
      const e = this.effects[f.key];
      if (!e) continue;
      let best = null;
      for (const x of [e.down, e.up, e.flip, ...Object.values(e.options || {})]) {
        if (!x || x.breaks) continue;
        const useful = result.fail ? x.fixes : x.better > 0.05;
        if (useful && (!best || x.better > best.better)) best = x;
      }
      if (best) found.push({ f, e: best });
    }
    return found.sort((a, b) => b.e.better - a.e.better).slice(0, 3);
  }

  renderCoach() {
    const box = this.q('.by-coach');
    if (!store.coach) {
      box.innerHTML = '<p class="coach-wait">The coach is off. Launch and find out.</p>';
      return;
    }
    const { c, result: r } = this;
    let html;
    if (r.fail) {
      html = `<div class="verdict bad"><b>✕</b><div><strong>${esc(r.fail.title)}</strong><span>${esc(r.fail.fix)}</span></div></div><p class="coach-why">${esc(r.fail.why)}</p>`;
    } else {
      html = `<div class="verdict good"><b>✓</b><div><strong>${esc(measure(c, r.value))}</strong><span>${esc(c.metric.toLowerCase())}${c.target ? `, ${num(Math.abs(r.value - c.target), 1)} ${c.unit} off target` : ''}</span></div></div>`;
      if (r.aux) html += `<p class="coach-why">${num(r.aux.value, r.aux.value < 10 ? 2 : 0)}${r.aux.unit} ${esc(r.aux.label)}</p>`;
      if (r.note) html += `<p class="coach-next"><b>${esc(r.note.title)}.</b> ${esc(r.note.fix)}</p>`;
    }
    const ideas = this.suggestions();
    if (ideas.length) {
      html += `<h4>${r.fail ? 'Changes that fix it' : 'Biggest gains from here'}</h4><ul class="fixes">${ideas.map(({ f, e }) => {
        const value = f.kind === 'select' ? f.options[e.value].name : f.kind === 'toggle' ? (e.value ? 'on' : 'off') : `${e.value} ${f.unit}`;
        const t = effectText(c, e);
        return `<li><button data-to="${f.key}" data-value="${esc(e.value)}"><span>${esc(f.label)}: ${esc(value)}</span><em class="${t.cls}">${esc(t.text)}</em></button></li>`;
      }).join('')}</ul>`;
    } else if (r.fail && this.effects) {
      html += '<p class="coach-wait">One notch is not enough here. Make a bigger change to the part named above.</p>';
    }
    if (this.changes.length) {
      html += `<h4>What your changes did</h4><ul class="changes">${this.changes.map(({ key, value, from, result }) => {
        const f = fieldsOf(c).find((x) => x.key === key);
        const name = (v) => (f.kind === 'select' ? f.options[v].name : f.kind === 'toggle' ? (v ? 'on' : 'off') : num(v, v % 1 ? 1 : 0));
        const e = {
          delta: result.value - from.result.value,
          better: points(c, result) - points(c, from.result),
          aux: result.aux && from.result.aux ? result.aux.value - from.result.aux.value : null,
          fixes: !!from.result.fail && !result.fail,
          breaks: result.fail && result.fail.code !== from.result.fail?.code ? result.fail.title : null,
        };
        const t = effectText(c, e);
        return `<li><span class="change-what">${esc(f.label)}: ${esc(name(from.settings[key]))} → ${esc(name(value))}</span><span class="change-note ${t.cls}">${esc(t.text)}</span></li>`;
      }).join('')}</ul>`;
    }
    box.innerHTML = html;
  }

  click(e) {
    const b = e.target.closest('button');
    if (!b) return;
    const { challenge, shot, to, act } = b.dataset;
    if (challenge) this.select(challenge);
    if (shot) {
      this.view.shot = shot;
      this.root.querySelectorAll('[data-shot]').forEach((x) => x.classList.toggle('on', x === b));
    }
    if (to) {
      const f = fieldsOf(this.c).find((x) => x.key === to);
      const v = b.dataset.value;
      this.edit(to, f.kind === 'slider' ? +v : f.kind === 'toggle' ? v === 'true' : v, true);
    }
    if (b.dataset.reset !== undefined) {
      delete this.saved(this.c.id).settings;
      store.persist();
      this.select(this.c.id);
    }
    if (b.dataset.launch !== undefined || act === 'again') this.launch();
    if (act === 'bench') this.refresh(true);
    if (act === 'pause') this.paused = !this.paused;
    if (act === 'end') this.t = this.end;
  }

  launch() {
    this.stop();
    clearTimeout(this.timer);
    if (!this.effects && store.coach) {
      this.effects = backyardEffects(this.c, this.settings, this.result);
      showEffects(this.panel, this.c, this.effects);
    }
    this.view.bench(this.c, this.settings, this.result, true);
    this.view.launch(this.settings, this.result);
    this.duration = Math.max(this.result.duration ?? 0, this.result.samples.at(-1).t);
    this.end = this.duration + 1.2;
    this.t = -PAD_TIME;
    this.rate = 'auto';
    this.paused = false;
    this.seen = 0;
    this.finished = false;
    this.q('.by-hud').hidden = false;
    this.q('.by-result').hidden = true;
    this.q('.by-hud .caption').classList.remove('show');
    this.q('.by-foot').innerHTML = `
      <div class="by-transport">
        <button class="ctl wide" data-act="pause">Pause</button>
        <label class="warp">Time <select data-rate><option value="auto">Auto</option>${SPEEDS.map((s) => `<option value="${s}">${s}×</option>`).join('')}</select></label>
        <input class="by-scrub" type="range" min="0" max="${this.end}" step="any" value="0" aria-label="Flight time">
        <button class="ctl" data-act="end">Result</button>
        <button class="ctl" data-act="bench">Back to bench</button>
      </div>`;
    this.sound.start();
    this.running = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame((now) => this.frame(now));
  }

  autoRate(t, s) {
    if (t < 0) return 1;
    const bottle = this.c.id === 'fizz' || this.c.id === 'water';
    // Slow motion for the part that is over in a tenth of a second.
    if (bottle) return t < 0.25 ? 0.12 : t < 0.7 ? 0.45 : 1;
    if (this.c.id === 'nudge') return s.F ? 4 : 15;
    if (this.c.id === 'drop') return t < 4 ? 1 : s.y < 40 ? 1 : s.y < 400 ? 8 : s.chute ? 55 : Math.max(5, Math.min(40, this.duration / 14));
    if (s.F) return t < 1.2 ? 0.6 : 1;
    if (s.chute) return s.y < 15 ? 1 : Math.min(60, Math.max(3, s.y / 40));
    return 1 + Math.min(8, this.duration / 70);
  }

  frame(now) {
    if (!this.running) return;
    this.raf = requestAnimationFrame((next) => this.frame(next));
    const dt = Math.min(0.2, (now - this.last) / 1000);
    this.last = now;
    const t0 = Math.max(0, this.t);
    let s = this.view.sample(Math.min(t0, this.duration));
    const rate = this.rate === 'auto' ? this.autoRate(this.t, s) : this.rate;
    if (!this.paused) this.t = Math.min(this.end, this.t + dt * rate);
    const t = Math.min(Math.max(0, this.t), this.duration);
    s = this.view.sample(t);
    if (this.t < 0) s.F = 0;
    this.view.update(s, now / 1000);
    this.updateHud(s, rate);
    const thrust = this.c.id === 'nudge' ? 0 : Math.abs(s.F);
    this.sound.rumble(thrust && !this.paused ? Math.min(0.5, 0.1 + thrust / 2500) : 0, 0.8);
    if (this.t >= this.end && !this.finished) this.finish();
  }

  updateHud(s, rate) {
    const { hud, c } = this;
    const space = c.id === 'nudge';
    setText(hud.clock, this.t < 0 ? `T-${Math.ceil(-this.t)}` : `T+${s.t.toFixed(s.t < 10 ? 2 : 1)} s`);
    setText(hud.warp, this.paused ? 'paused' : rate < 1 ? `slow motion ${num(rate, 2)}×` : rate > 1 ? `time ×${num(rate)}` : 'real time');
    const labels = this.root.querySelectorAll('[data-l]');
    setText(labels[0], space ? 'Distance' : 'Height');
    setText(hud.main, space ? `${num(s.x, 1)} m` : s.y >= 10000 ? `${num(s.y / 1000, 2)} km` : `${num(s.y, s.y < 100 ? 1 : 0)} m`);
    const v = Math.hypot(s.vx, s.vy);
    setText(hud.speed, space ? `${num(v * 100, 1)} cm/s` : store.level === 'middle' ? `${num(v * 3.6)} km/h` : `${num(v, 1)} m/s`);
    const best = store.backyard[c.id]?.best;
    setText(hud.top, Number.isFinite(best) ? measure(c, best) : '—');
    if (c.id === 'drop') {
      setText(labels[3], 'Shield used');
      setText(hud.extra, `${num((s.used || 0) * 100)}%`);
    } else {
      setText(labels[3], space ? 'Tank' : 'Push');
      setText(hud.extra, space ? `${num((s.left ?? 0) * 100)}%` : s.F ? `${num(s.F)} N` : 'off');
    }
    const seen = this.result.events.filter((e) => e.t <= this.t).length;
    if (seen !== this.seen) {
      const cap = this.q('.by-hud .caption');
      cap.textContent = seen ? this.result.events[seen - 1].text : '';
      cap.classList.toggle('show', seen > 0);
      if (seen > this.seen) this.sound.tone(880, 0.07, 0.03);
      this.seen = seen;
    }
    const scrub = this.q('.by-scrub');
    if (scrub && !scrub.matches(':active')) scrub.value = Math.max(0, this.t);
    setText(this.q('[data-act="pause"]'), this.paused ? 'Play' : 'Pause');
    if (this.finished && this.t < this.end) {
      this.finished = false;
      this.q('.by-result').hidden = true;
    }
  }

  finish() {
    this.finished = true;
    const { c, result: r } = this;
    const save = this.saved(c.id);
    let record = false;
    if (!r.fail) {
      save.stars = Math.max(save.stars || 0, r.stars);
      record = !Number.isFinite(save.best) || points(c, r) > points(c, { value: save.best }) + 1e-6;
      if (record) save.best = r.value;
      store.persist();
      this.renderList();
    }
    const space = c.id === 'nudge';
    const box = this.q('.by-result');
    box.hidden = false;
    box.innerHTML = `
      <div class="big-stars">${stars(r.stars)}</div>
      <p class="eyebrow">${record ? 'New personal best' : esc(c.metric)}</p>
      <h3>${r.fail ? esc(r.fail.title) : esc(measure(c, r.value))}</h3>
      <p>${esc(r.fail ? r.fail.why : c.law[store.level === 'high' ? 'high' : 'middle'])}</p>
      ${r.fail ? `<p class="fix"><b>Try this:</b> ${esc(r.fail.fix)}</p>` : r.note ? `<p class="fix"><b>${esc(r.note.title)}.</b> ${esc(r.note.fix)}</p>` : ''}
      <div class="by-chart"></div>
      <div class="by-result-actions"><button class="btn" data-act="again">Watch again</button><button class="btn primary" data-act="bench">Change the design</button></div>`;
    if (r.samples.length > 3) {
      const every = Math.ceil(r.samples.length / 240);
      const big = !space && r.samples.some((s) => s.y >= 10000);
      lineChart(box.querySelector('.by-chart'), {
        title: space ? 'Distance' : 'Height', unit: big ? 'km' : 'm', xUnit: 's', height: 130,
        points: r.samples.filter((_, i) => i % every === 0 || i === r.samples.length - 1).map((s) => [s.t, space ? s.x : s.y / (big ? 1000 : 1)]),
      });
    }
  }

  stop() {
    cancelAnimationFrame(this.raf);
    if (this.running) this.sound.stop();
    this.running = false;
    this.q('.by-hud').hidden = true;
    this.q('.by-result').hidden = true;
  }

  leave() {
    clearTimeout(this.timer);
    this.stop();
  }

  key(e) {
    if (e.key === ' ' && this.running) {
      e.preventDefault();
      this.paused = !this.paused;
    }
  }
}
