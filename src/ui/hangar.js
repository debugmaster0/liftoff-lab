import { buildVehicle, fullState, aero } from '../sim/vehicle.js';
import { preflight } from '../sim/preflight.js';
import { MAX_STAGES, defaultStage } from '../sim/design.js';
import { MISSIONS, requiredDv } from '../sim/missions.js';
import { CHALLENGES } from '../sim/presets.js';
import { CadView } from '../scene/cad.js';
import { store } from './store.js';
import { Inspector } from './inspector.js';
import { drawing } from './drawing.js';
import { dvBar, segColor } from './charts.js';
import { Coach } from '../coach/client.js';
import { coachPanel, verdict } from './coach-panel.js';
import { budgetView } from './budget.js';
import { describeChange } from './changes.js';
import { ICON } from './icons.js';
import { esc, num, mass, force, toast } from './dom.js';

export class Hangar {
  constructor(app) {
    this.app = app;
    this.tab = 'model';
    this.root = document.createElement('div');
    this.root.className = 'hangar';
    this.root.innerHTML = `
      <aside class="tree-panel">
        <div class="panel-title">Assembly</div>
        <input class="rocket-name" maxlength="40" aria-label="Rocket name">
        <nav class="tree" aria-label="Rocket parts"></nav>
        <button class="btn add-stage" data-act="add">+ Add stage</button>
        <div class="panel-title coach-title">Delta-v coach <button class="linkish" data-tab="budget">Full breakdown</button></div>
        <div class="coach" aria-live="polite"></div>
        <div class="panel-title">Preflight check <span class="check-count"></span></div>
        <ul class="checks"></ul>
      </aside>
      <main class="viewport">
        <div class="challenge-bar" hidden></div>
        <div class="toolbar">
          <div class="seg" data-group="tab"><button data-tab="model" class="on">3D model</button><button data-tab="drawing">Drawing</button><button data-tab="budget">Delta-v</button></div>
          <div class="model-tools">
            <div class="seg"><button data-view="iso">Iso</button><button data-view="front">Front</button><button data-view="side">Side</button><button data-view="top">Top</button><button data-view="bottom">Aft</button></div>
            <div class="seg" data-group="style"><button data-style="shaded" class="on">Shaded</button><button data-style="xray">X-ray</button><button data-style="wire">Lines</button></div>
            <button class="tool" data-section aria-pressed="false">Section cut</button>
            <button class="tool on" data-dims aria-pressed="true">Dimensions</button>
            <label class="explode">Explode <input type="range" min="0" max="1" step="0.01" value="0" data-explode></label>
          </div>
        </div>
        <div class="stage-area"><div class="model-host"></div><div class="sheet-host" hidden></div><div class="budget-host" hidden></div></div>
        <div class="summary"><dl class="vitals"></dl><div class="dv"></div><button class="launch" data-act="launch">Launch <small>to mission control</small></button></div>
      </main>
      <aside class="inspector"></aside>`;
    const q = (s) => this.root.querySelector(s);
    this.q = q;
    this.cad = new CadView((sel) => this.select(sel));
    q('.model-host').append(this.cad.el);
    this.inspector = new Inspector(q('.inspector'), (rebuild) => this.refresh({ rebuild }));
    this.coach = new Coach((message) => this.hear(message));
    this.changes = [];
    q('.rocket-name').addEventListener('input', (e) => {
      store.edit('name', (d) => { d.name = e.target.value || 'Untitled rocket'; });
      if (this.tab === 'drawing') this.renderDrawing();
    });
    q('[data-explode]').addEventListener('input', (e) => {
      this.cad.set({ explode: +e.target.value });
      this.cad.fit(null);
    });
    this.root.addEventListener('click', (e) => this.click(e));
  }

  show() {
    if (!this.valid(store.sel)) store.sel = 'stage:0';
    this.q('.rocket-name').value = store.design.name;
    this.q('.challenge-bar').dataset.hint = '';
    if (this.session !== store.session) {
      // A different rocket: forget the last one's history.
      this.session = store.session;
      this.changes = [];
      this.baseline = null;
      this.report = null;
      this.fixes = null;
      this.flownKey = null;
    }
    this.refresh({ rebuild: true, refit: true });
    this.cad.select(store.sel);
    if (store.retired) {
      store.retired = false;
      toast('Kitchen and hobby parts moved to the Backyard lab. This rocket now uses flight-grade parts.');
    }
  }

  // Repair jobs keep the answer hidden until a hint, or until it has been flown.
  secret() {
    const id = store.challenge;
    return !!id && this.q('.challenge-bar').dataset.hint !== id && store.attempted !== id;
  }

  leave() {
    this.coach.cancel();
  }

  askCoach() {
    if (!store.coach) {
      this.coach.cancel();
      this.report = null;
      this.inspector.clearEffects();
      return this.renderCoach();
    }
    const key = JSON.stringify({ ...store.design, name: '' });
    this.stale = key !== this.flownKey;
    if (this.stale) {
      this.fixes = null;
      this.renderCoach();
    }
    this.inspector.clearEffects();
    this.sent = { key, design: structuredClone(store.design), edit: store.lastKey };
    this.coach.request(store.design, store.sel, !this.secret());
  }

  hear(message) {
    if (message.kind === 'report') {
      const { key, design, edit } = this.sent;
      this.report = message.report;
      if (key !== this.flownKey) this.logChange(design, edit, message.report);
      this.flownKey = key;
      this.stale = false;
      if (!this.secret()) this.inspector.showChoices(design);
      this.renderSummary();
      this.renderTree();
      this.renderCoach();
      if (this.tab === 'budget') this.renderBudget();
    } else if (message.kind === 'fixes') {
      this.fixes = message;
      this.renderCoach();
    } else if (message.kind === 'effect') {
      this.inspector.showEffect(message.effect);
    }
  }

  logChange(design, edit, report) {
    if (!this.baseline) {
      this.baseline = { design, report };
      return;
    }
    // One slider drag is one change, however many test flights it took.
    const merge = edit && this.changes[0]?.edit === edit;
    const from = merge ? this.changes[0].from : this.baseline;
    if (merge) this.changes.shift();
    this.baseline = { design, report };
    const text = describeChange(from.design, design);
    if (!text) return;
    const was = from.report;
    let note = '';
    let good = false;
    if (report.status === 'ok' && was.status !== 'ok') {
      note = 'Now it works';
      good = true;
    } else if (report.status !== 'ok' && report.lesson.title !== was.lesson?.title) {
      note = `${was.status === 'ok' ? 'Broke it' : 'Next problem'}: ${report.lesson.title}`;
    }
    this.changes.unshift({
      text, edit, from, note, good,
      have: report.have - was.have,
      need: report.measured && was.measured ? report.need - was.need : design.mission.target !== from.design.mission.target || design.mission.goHome !== from.design.mission.goHome ? report.need - was.need : null,
    });
    this.changes.length = Math.min(this.changes.length, 8);
  }

  renderCoach() {
    this.q('.coach').innerHTML = store.coach
      ? coachPanel({ report: this.report, fixes: this.fixes, changes: this.changes, secret: this.secret(), stale: this.stale })
      : '<p class="coach-wait">The coach is off. Launch to find out what happens. <button class="linkish" data-act="coach">Turn it on</button></p>';
  }

  renderBudget() {
    this.q('.budget-host').innerHTML = budgetView(this.v, store.coach ? this.report : null, this.secret());
  }

  valid(sel) {
    return !sel.startsWith('stage:') || +sel.slice(6) < store.design.stages.length;
  }

  select(sel) {
    store.sel = this.valid(sel) ? sel : 'stage:0';
    store.lastKey = null;
    this.cad.select(store.sel);
    this.inspector.render(this.v, store.sel);
    this.renderTree();
    this.askCoach();
    if (this.tab === 'drawing') this.renderDrawing();
  }

  refresh({ rebuild = false, refit = false } = {}) {
    this.v = buildVehicle(store.design);
    if (!this.valid(store.sel)) store.sel = 'stage:0';
    this.cad.selected = store.sel;
    this.cad.setVehicle(this.v, refit);
    if (rebuild) this.inspector.render(this.v, store.sel);
    else this.inspector.update(this.v);
    this.renderTree();
    this.renderSummary();
    this.renderChallenge();
    if (this.tab === 'drawing') this.renderDrawing();
    if (this.tab === 'budget') this.renderBudget();
    this.app.updateBar();
    this.askCoach();
  }

  renderTree() {
    const { v } = this;
    const d = v.design;
    const sel = store.sel;
    // Each part wears the color and size of its slice of the delta-v bar.
    const share = {};
    for (const s of v.budget) {
      const id = s.id === 'boosters' || s.id === 'payload' ? s.id : `stage:${s.id}`;
      share[id] = { color: segColor(s.id), dv: (share[id]?.dv || 0) + s.dv };
    }
    const slice = (id) => (share[id] ? `<em class="node-dv"><i style="background:${share[id].color}"></i>${num(share[id].dv)} m/s</em>` : '');
    const node = (id, icon, title, sub, tools = '') => `
      <div class="node ${sel === id ? 'on' : ''}">
        <button class="node-main" data-select="${id}" aria-current="${sel === id}">${icon}<span><b>${title}${slice(id)}</b><small>${esc(sub)}</small></span></button>${tools}
      </div>`;
    const stages = v.stages.map((s, i) => node(`stage:${i}`, ICON.stage, `Stage ${i + 1}`, `${s.prop.label}, ${s.cfg.n} engine${s.cfg.n > 1 ? 's' : ''}`, `
      <span class="node-tools">
        <button data-act="up" data-i="${i}" title="Move up" aria-label="Move stage ${i + 1} up" ${i === v.stages.length - 1 ? 'disabled' : ''}>↑</button>
        <button data-act="down" data-i="${i}" title="Move down" aria-label="Move stage ${i + 1} down" ${i === 0 ? 'disabled' : ''}>↓</button>
        <button data-act="copy" data-i="${i}" title="Duplicate" aria-label="Duplicate stage ${i + 1}" ${v.stages.length >= MAX_STAGES ? 'disabled' : ''}>⧉</button>
        <button data-act="del" data-i="${i}" title="Remove" aria-label="Remove stage ${i + 1}" ${v.stages.length === 1 ? 'disabled' : ''}>×</button>
      </span>`)).reverse().join('');
    this.q('.tree').innerHTML =
      node('mission', ICON.mission, 'Mission plan', `${MISSIONS[d.mission.target].short}${d.mission.goHome ? ' and back' : ''}`)
      + node('payload', ICON.payload, 'Payload', v.payload.type.name)
      + stages
      + node('boosters', ICON.boosters, 'Boosters', d.boosters.count ? `${d.boosters.count} × ${v.boosters.prop.label}` : 'None fitted');
    this.q('.add-stage').disabled = v.stages.length >= MAX_STAGES;
  }

  renderSummary() {
    const { v } = this;
    const margin = aero(v, fullState(v)).margin;
    const gimbal = v.stages[0].cfg.gimbal > 0;
    const lift = v.twr > 1.02;
    const stable = margin > 0;
    this.q('.vitals').innerHTML = [
      ['Liftoff mass', mass(v.mass)],
      ['Thrust', force(v.sl)],
      ['Thrust ÷ weight', `<i class="${lift ? 'good' : 'bad'}">${lift ? '✓' : '✕'}</i>${v.twr.toFixed(2)}`],
      ['Stability', stable ? '<i class="good">✓</i>Stable' : gimbal ? '<i class="warn">!</i>Gimbal' : '<i class="bad">✕</i>Unstable'],
      ['Cost', `$${num(v.cost)} M`],
    ].map(([k, val]) => `<div><dt>${k}</dt><dd>${val}</dd></div>`).join('');
    const report = store.coach && !this.secret() ? this.report : null;
    const state = verdict(store.coach ? this.report : null, this.secret());
    this.q('.dv').innerHTML = dvBar(v.budget, {
      need: report?.need ?? requiredDv(v.design.mission),
      measured: !!report?.measured,
      blocked: report?.status === 'blocked',
      text: store.coach ? `<i class="${state.cls}">${state.icon}</i><strong>${esc(state.title)}</strong> <small>${esc(state.text)}</small>` : '<strong>Delta-v budget</strong>',
    });

    // The test flight replaces guesswork about delta-v.
    const checks = preflight(v).filter((c) => !(report && c.id === 'dv'));
    const hidden = this.secret();
    const bad = checks.filter((c) => c.level === 'bad').length;
    this.q('.check-count').textContent = hidden ? '' : bad ? `${bad} problem${bad > 1 ? 's' : ''}` : checks.length ? `${checks.length} caution${checks.length > 1 ? 's' : ''}` : 'all go';
    this.q('.check-count').className = `check-count ${bad ? 'bad' : checks.length ? 'warn' : 'good'}`;
    this.q('.checks').innerHTML = hidden ? '<li class="check-ok">Hidden during a repair job. Press Hint to see it.</li>' : checks.length
      ? checks.map((c) => `<li><button data-select="${c.sel}" class="check ${c.level}"><b>${c.level === 'bad' ? '✕' : '!'}</b><span>${esc(c.text)}</span></button></li>`).join('')
      : `<li class="check-ok">${report && report.status !== 'ok' ? 'No warnings. See the coach for what the test flight found.' : '<b>✓</b> Every system reports GO.'}</li>`;
  }

  renderChallenge() {
    const bar = this.q('.challenge-bar');
    const c = CHALLENGES.find((x) => x.id === store.challenge);
    bar.hidden = !c;
    if (!c) return;
    const hinted = bar.dataset.hint === c.id;
    bar.innerHTML = `<b>Repair job: ${esc(c.title)}</b><span>${esc(hinted ? `Hint: ${c.hint}` : c.brief)}</span><button class="btn small" data-act="hint">${hinted ? 'Show the problem again' : 'Hint'}</button><button class="btn small" data-act="solve">Show me a fix</button><button class="linkish" data-act="leave">Leave job</button>`;
  }

  renderDrawing() {
    this.q('.sheet-host').innerHTML = drawing(this.v, store.sel);
  }

  click(e) {
    const t = e.target.closest('button, [data-sel]');
    if (!t) return;
    const { tab, view, style, act, select, sel, apply } = t.dataset;
    if (apply) return this.applyFix(apply);
    if (select || sel) return this.select(select || sel);
    if (tab) {
      this.tab = tab;
      this.root.querySelectorAll('.seg [data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
      this.q('.budget-host').hidden = tab !== 'budget';
      if (tab === 'budget') this.renderBudget();
      this.q('.model-host').hidden = tab !== 'model';
      this.q('.model-tools').hidden = tab !== 'model';
      this.q('.sheet-host').hidden = tab !== 'drawing';
      if (tab === 'drawing') this.renderDrawing();
      if (tab === 'model') this.cad.draw();
    }
    if (view) this.cad.fit(view);
    if (style) {
      this.root.querySelectorAll('[data-style]').forEach((b) => b.classList.toggle('on', b === t));
      this.cad.set({ style });
    }
    if (t.dataset.section !== undefined || t.dataset.dims !== undefined) {
      const on = !t.classList.contains('on');
      t.classList.toggle('on', on);
      t.setAttribute('aria-pressed', on);
      if (t.dataset.section !== undefined) {
        if (on) this.cad.fit('front');
        this.cad.set({ section: on });
      } else this.cad.set({ dims: on });
    }
    if (act) this.action(act, +t.dataset.i);
  }

  applyFix(which) {
    const [list, i] = which.split(':');
    const step = (list === 'single' ? this.fixes?.singles : this.fixes?.plan)?.[+i];
    if (!step) return;
    const { name } = store.design;
    store.edit(null, () => {});
    store.design = { ...structuredClone(step.design), name };
    store.persist();
    store.sel = step.sel;
    this.refresh({ rebuild: true });
    toast('Applied. Undo puts it back.');
  }

  action(act, i) {
    if (act === 'launch') return this.app.launch();
    if (act === 'hint') {
      const bar = this.q('.challenge-bar');
      bar.dataset.hint = bar.dataset.hint === store.challenge ? '' : store.challenge;
      this.fixes = null;
      return this.refresh();
    }
    if (act === 'leave') {
      store.challenge = null;
      store.persist();
      this.fixes = null;
      return this.refresh();
    }
    if (act === 'coach') return this.app.setCoach(true);
    if (act === 'solve') {
      const c = CHALLENGES.find((x) => x.id === store.challenge);
      store.edit(null, c.fix);
      toast('Fix applied. Press Undo to compare, then launch to test it.');
      return this.refresh({ rebuild: true });
    }
    let sel = store.sel;
    store.edit(null, (d) => {
      const s = d.stages;
      if (act === 'add') {
        const top = s[s.length - 1];
        // A sensible upper stage: smaller, one vacuum engine, able to restart.
        s.push({ ...defaultStage(), fuel: top.fuel, ox: top.ox, mr: top.mr, d: top.d, len: +Math.max(0.5, top.len * 0.35).toFixed(1), size: Math.max(10, Math.round((top.n * top.size * 0.18) / 5) * 5), eps: Math.min(80, Math.round(top.eps * 4)), ign: 4 });
        sel = `stage:${s.length - 1}`;
      }
      if (act === 'copy') {
        s.splice(i + 1, 0, structuredClone(s[i]));
        sel = `stage:${i + 1}`;
      }
      if (act === 'del') {
        s.splice(i, 1);
        sel = `stage:${Math.min(i, s.length - 1)}`;
      }
      if (act === 'up' || act === 'down') {
        const j = act === 'up' ? i + 1 : i - 1;
        [s[i], s[j]] = [s[j], s[i]];
        sel = `stage:${j}`;
      }
    });
    store.sel = sel;
    return this.refresh({ rebuild: true });
  }
}
