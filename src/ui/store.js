import { sanitize } from '../sim/design.js';
import { blankRocket } from '../sim/presets.js';

const KEY = 'liftoff-lab/v1';

function read() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    return {}; // private windows and locked-down school browsers can refuse storage
  }
}

class Store {
  constructor() {
    const saved = read();
    this.level = saved.level === 'high' ? 'high' : 'middle';
    this.coach = saved.coach !== false;
    this.backyard = saved.backyard && typeof saved.backyard === 'object' ? saved.backyard : {};
    this.sound = saved.sound !== false;
    this.voice = saved.voice !== false;
    this.rockets = Array.isArray(saved.rockets) ? saved.rockets : [];
    this.badges = saved.badges && typeof saved.badges === 'object' ? saved.badges : {};
    this.solved = saved.solved && typeof saved.solved === 'object' ? saved.solved : {};
    this.challenge = typeof saved.challenge === 'string' ? saved.challenge : null;
    try {
      const retired = [];
      this.design = sanitize(saved.design, retired);
      this.retired = retired.length > 0;
      this.hasWork = true;
    } catch {
      this.design = blankRocket();
      this.hasWork = false;
    }
    this.sel = 'stage:0';
    this.session = 0;
    this.attempted = null;
    this.past = [];
    this.future = [];
    this.lastKey = null;
    this.canPersist = true;
  }

  persist() {
    const { level, coach, sound, voice, rockets, badges, solved, challenge, design, backyard } = this;
    try {
      localStorage.setItem(KEY, JSON.stringify({ level, coach, sound, voice, rockets, badges, solved, challenge, design, backyard }));
    } catch {
      this.canPersist = false;
    }
  }

  // Consecutive edits with the same key (dragging one slider) share one undo step.
  edit(key, change) {
    if (key === null || key !== this.lastKey) {
      this.past.push(structuredClone(this.design));
      if (this.past.length > 100) this.past.shift();
      this.future = [];
    }
    this.lastKey = key;
    change(this.design);
    this.hasWork = true;
    this.persist();
  }

  load(design, challenge = null) {
    this.session++;
    this.attempted = null;
    this.design = design;
    this.challenge = challenge;
    this.past = [];
    this.future = [];
    this.lastKey = null;
    this.sel = 'stage:0';
    this.hasWork = true;
    this.persist();
  }

  travel(from, to) {
    if (!from.length) return false;
    to.push(this.design);
    this.design = from.pop();
    this.lastKey = null;
    this.persist();
    return true;
  }
  undo() { return this.travel(this.past, this.future); }
  redo() { return this.travel(this.future, this.past); }

  saveRocket() {
    const copy = structuredClone(this.design);
    this.rockets = [copy, ...this.rockets.filter((r) => r?.name !== copy.name)].slice(0, 50);
    this.persist();
    return this.canPersist;
  }
}

export const store = new Store();
