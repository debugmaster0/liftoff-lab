import { store } from './ui/store.js';
import { el, toast } from './ui/dom.js';
import { renderHome } from './ui/home.js';
import { Hangar } from './ui/hangar.js';
import { BackyardScreen } from './ui/backyard/screen.js';
import { MissionScreen } from './ui/mission/screen.js';
import { openGuide, openRockets } from './ui/dialogs.js';
import { openReport } from './ui/debrief.js';
import { ICON } from './ui/icons.js';

class App {
  constructor(root) {
    root.innerHTML = '';
    this.bar = el(`
      <header class="appbar">
        <button class="brand" data-a="home">${ICON.rocket}<span>LIFTOFF <b>LAB</b></span></button>
        <nav class="crumbs" aria-label="Steps"><button data-a="home" data-step="home">1 Mission</button><button data-a="build" data-step="build">2 Build</button><button data-a="launch" data-step="flight">3 Launch</button><button data-a="backyard" data-step="backyard" class="crumb-backyard">Backyard lab</button></nav>
        <div class="appbar-tools">
          <button data-a="undo" title="Undo (Ctrl+Z)">Undo</button>
          <button data-a="redo" title="Redo (Ctrl+Shift+Z)">Redo</button>
          <button data-a="files">Save / open</button>
          <button data-a="guide">Guide</button>
          <button data-a="toggleCoach" class="coach-switch"></button>
          <label class="level">Level <select data-level><option value="middle">Middle school</option><option value="high">High school</option></select></label>
        </div>
      </header>`);
    this.view = el('<div class="view"></div>');
    root.append(this.bar, this.view);
    this.bar.addEventListener('click', (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (!a) return;
      if (a === 'files') openRockets(this);
      else this[a]();
    });
    const level = this.bar.querySelector('[data-level]');
    level.value = store.level;
    level.addEventListener('change', () => {
      store.level = level.value;
      store.persist();
      if (this.screen === 'build') this.hangar.refresh({ rebuild: true });
      if (this.screen === 'backyard') this.yard.show();
    });
    document.addEventListener('keydown', (e) => this.key(e));
    this.home();
  }

  show(screen, node) {
    if (this.screen === 'flight' && screen !== 'flight') this.mission.leave();
    if (this.screen === 'build' && screen !== 'build') this.hangar.leave();
    if (this.screen === 'backyard' && screen !== 'backyard') this.yard.leave();
    this.screen = screen;
    document.body.dataset.screen = screen;
    this.view.replaceChildren(node);
    this.view.scrollTop = 0;
    this.updateBar();
  }

  updateBar() {
    this.bar.querySelectorAll('[data-step]').forEach((b) => b.classList.toggle('on', b.dataset.step === this.screen));
    const building = this.screen === 'build';
    const coach = this.bar.querySelector('.coach-switch');
    coach.textContent = store.coach ? 'Coach on' : 'Coach off';
    coach.setAttribute('aria-pressed', store.coach);
    this.bar.querySelector('[data-a="files"]').hidden = this.screen === 'backyard';
    for (const [name, list] of [['undo', store.past], ['redo', store.future]]) {
      const b = this.bar.querySelector(`[data-a="${name}"]`);
      b.hidden = !building;
      b.disabled = !list.length;
    }
  }

  home() {
    const node = el('<div class="home-wrap"></div>');
    renderHome(node, this);
    this.show('home', node);
  }

  build(sel) {
    if (sel) store.sel = sel;
    this.hangar ??= new Hangar(this);
    this.show('build', this.hangar.root);
    this.hangar.show();
  }

  open(design, { challenge = null, sel = null } = {}) {
    store.load(design, challenge);
    this.build(sel ?? undefined);
  }

  backyard(id) {
    this.yard ??= new BackyardScreen(this);
    this.show('backyard', this.yard.root);
    this.yard.show(id);
  }

  toggleCoach() { this.setCoach(!store.coach); }

  setCoach(on) {
    store.coach = on;
    store.persist();
    if (this.screen === 'build') this.hangar.refresh({ rebuild: true });
    if (this.screen === 'backyard') this.yard.show();
    this.updateBar();
  }

  launch() {
    this.mission ??= new MissionScreen(this);
    if (this.mission.launch(store.design)) {
      this.show('flight', this.mission.root);
      this.mission.scene.resize();
      document.activeElement?.blur();
    }
  }

  report(result, options) {
    openReport(result, this, options);
  }

  guide() { openGuide(); }

  undo() { this.travel(store.undo()); }
  redo() { this.travel(store.redo()); }
  travel(changed) {
    if (!changed || this.screen !== 'build') return;
    this.hangar.q('.rocket-name').value = store.design.name;
    this.hangar.refresh({ rebuild: true });
  }

  key(e) {
    if (document.querySelector('dialog[open]')) return;
    const t = e.target;
    const typing = t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && ['text', 'number'].includes(t.type));
    if (typing) return;
    if ((e.ctrlKey || e.metaKey) && this.screen === 'build') {
      const k = e.key.toLowerCase();
      if (k === 'z' || k === 'y') {
        e.preventDefault();
        if (k === 'y' || e.shiftKey) this.redo(); else this.undo();
      }
    } else if (this.screen === 'flight' && t.tagName !== 'BUTTON') this.mission.key(e);
    else if (this.screen === 'backyard' && t.tagName !== 'BUTTON') this.yard.key(e);
  }
}

try {
  new App(document.getElementById('app'));
} catch (err) {
  console.error(err);
  document.getElementById('app').innerHTML = '<p class="fatal">Liftoff Lab could not start. It needs WebGL 2, which is in current Chrome, Edge, Firefox and Safari. Check that hardware acceleration is on.</p>';
  toast(String(err.message || err));
}
