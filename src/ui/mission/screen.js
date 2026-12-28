import { clamp } from '../../sim/constants.js';
import { air } from '../../sim/atmosphere.js';
import { MISSIONS } from '../../sim/missions.js';
import { simulate } from '../../sim/flight/index.js';
import { preflight } from '../../sim/preflight.js';
import { FlightScene, CAMERAS } from '../../scene/flight.js';
import { store } from '../store.js';
import { esc, num, setText, missionClock, toast } from '../dom.js';
import { Replay, COUNTDOWN } from './replay.js';
import { Board } from './board.js';
import { Sound } from './audio.js';

const SPEEDS = [1, 2, 5, 10, 50, 200, 1000, 10000, 100000];

// Flight controllers, and the things that turn their light red.
const DESKS = [
  { id: 'BOOSTER', role: 'Engines and tanks', bad: ['chem', 'fit', 'ign', 'hot', 'nozzle', 'sep', 'twr', 'liner'], fail: ['no-oxidizer', 'phase', 'mixture', 'igniters', 'engines-fit', 'nozzle', 'no-liftoff', 'melt', 'liner', 'separation', 'solid', 'weak', 'fell'] },
  { id: 'GNC', role: 'Steering and structure', bad: ['stab', 'steer', 'q', 'asym', 'rcs', 'fairing'], fail: ['unstable', 'asymmetric', 'max-q', 'g-load', 'no-control', 'fairing', 'no-rcs'] },
  { id: 'FIDO', role: 'Trajectory', bad: ['dv', 'restart', 'solid', 'lander'], fail: ['dv', 'low-orbit', 'missed-moon', 'missed-station', 'no-capture', 'escape', 'moon-crash'] },
  { id: 'RETRO', role: 'Return and entry', bad: ['flux', 'load', 'chute', 'shape'], fail: ['shield-flux', 'shield-load', 'entry-g', 'skip', 'missed-earth', 'no-chute', 'chute-fast'] },
  { id: 'EECOM', role: 'Power and systems', bad: ['power'], fail: ['power'] },
  { id: 'CAPCOM', role: 'Crew and payload', bad: ['dock', 'cargo', 'legs', 'crew', 'tower'], fail: ['no-dock', 'cargo', 'no-legs', 'crew-g', 'abort'] },
];

const MILESTONES = {
  hop: [['liftoff', 'Liftoff'], ['maxq', 'Max-Q'], ['seco', 'Cutoff'], ['apogee', 'Space'], ['splash', 'Landing']],
  leo: [['liftoff', 'Liftoff'], ['maxq', 'Max-Q'], ['stage-sep', 'Staging'], ['seco', 'Cutoff'], ['orbit', 'Orbit']],
  station: [['liftoff', 'Liftoff'], ['stage-sep', 'Staging'], ['orbit', 'Orbit'], ['prox', 'Approach'], ['docked', 'Docked']],
  high: [['liftoff', 'Liftoff'], ['stage-sep', 'Staging'], ['orbit', 'Orbit'], ['transfer', 'Transfer'], ['high', 'High orbit']],
  flyby: [['liftoff', 'Liftoff'], ['stage-sep', 'Staging'], ['orbit', 'Orbit'], ['tli', 'Moon burn'], ['perilune', 'Far side']],
  lunar: [['liftoff', 'Liftoff'], ['orbit', 'Orbit'], ['tli', 'Moon burn'], ['lunar-orbit', 'Moon orbit']],
  landing: [['liftoff', 'Liftoff'], ['orbit', 'Orbit'], ['tli', 'Moon burn'], ['lunar-orbit', 'Moon orbit'], ['landed', 'Landed']],
};

const ARC = 2 * Math.PI * 42 * 0.75;
const gauge = (id, label) => `
  <div class="gauge">
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <circle class="g-bg" cx="50" cy="50" r="42" stroke-dasharray="${ARC} 999" transform="rotate(135 50 50)"/>
      <circle class="g-fg" data-arc="${id}" cx="50" cy="50" r="42" stroke-dasharray="0 999" transform="rotate(135 50 50)"/>
    </svg>
    <div class="g-text"><small>${label}</small><b data-v="${id}">0</b><span data-u="${id}"></span></div>
  </div>`;
const row = (id, label) => `<div><dt>${label}</dt><dd data-v="${id}">—</dd></div>`;
const km = (m) => (m < 1000 ? `${num(m)} m` : `${num(m / 1000, m < 100000 ? 1 : 0)} km`);

export class MissionScreen {
  constructor(app) {
    this.app = app;
    this.scene = new FlightScene();
    this.sound = new Sound();
    this.root = document.createElement('div');
    this.root.className = 'mission';
    this.running = false;
  }

  launch(design) {
    this.design = structuredClone(design);
    try {
      this.result = simulate(this.design);
    } catch (e) {
      console.error(e);
      toast('The flight computer could not handle that design. Undo the last change and try again.');
      return false;
    }
    this.replay = new Replay(this.result);
    this.board = new Board(this.replay);
    this.checks = preflight(this.result.vehicle);
    this.t = -COUNTDOWN;
    this.speed = 'auto';
    this.paused = false;
    this.reported = false;
    this.mark = { event: 0, count: COUNTDOWN + 1 };
    this.render();
    this.scene.load(this.replay);
    this.sound.start();
    this.sound.say('This is launch control. All controllers, go or no-go for launch.', true);
    this.running = true;
    this.frames = { slow: 0, n: 0, sum: 0 };
    this.lastWall = performance.now();
    this.lastPanels = 0;
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame((t) => this.frame(t));
    return true;
  }

  render() {
    const { design, result } = this;
    const v = result.vehicle;
    const m = MISSIONS[design.mission.target];
    const bar = (id, name) => `<div class="tank" data-tank="${id}"><span>${name}</span><i><b></b></i><em>100%</em></div>`;
    this.root.innerHTML = `
      <header class="mc-top">
        <div class="mc-id"><div class="patch"><svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="18"/><path d="M20 6l5 12v8h-10v-8zM15 26l-3 6M25 26l3 6"/></svg></div><div><b>${esc(design.name)}</b><small>${esc(m.name)}${design.mission.goHome ? ' and return' : ''}</small></div></div>
        <div class="mc-clock"><small>Mission elapsed time</small><b data-v="clock">T-00:00:12</b></div>
        <div class="mc-status"><span class="live" data-v="status">LIVE</span><b data-v="phase">TERMINAL COUNT</b></div>
      </header>

      <aside class="mc-left">
        <section class="mc-panel"><h3>Flight controllers</h3>
          <ul class="desks">${DESKS.map((d) => `<li data-desk="${d.id}"><b>${d.id}</b><small>${d.role}</small><em>STANDBY</em></li>`).join('')}</ul>
        </section>
        <section class="mc-panel"><h3>Propellant</h3>
          ${v.boosters ? bar('boost', `Boosters ×${v.boosters.count}`) : ''}
          ${v.stages.map((_, i) => bar(i, `Stage ${i + 1}`)).join('')}
          ${v.payload.smDry ? bar('sm', 'Service') : ''}
        </section>
        <section class="mc-panel loop"><h3>Flight director loop</h3><ol class="log"></ol></section>
      </aside>

      <main class="mc-feed">
        <div class="feed-3d"></div>
        <div class="feed-map" hidden><canvas data-map="orbit-big"></canvas><canvas data-map="world-big"></canvas></div>
        <div class="feed-tag"><span>CAM</span><b data-v="cam">PAD</b></div>
        <div class="cams" role="group" aria-label="Camera">${Object.entries(CAMERAS).map(([id, name]) => `<button data-cam="${id}" class="${id === 'auto' ? 'on' : ''}">${name}</button>`).join('')}<button data-cam="map">Map</button></div>
        <div class="count" aria-hidden="true"></div>
        <div class="los" hidden><b>SIGNAL LOST</b><span>Plasma blackout. The data is simulated.</span></div>
        <div class="caption" aria-live="polite"></div>
        <div class="lower">
          ${gauge('speed', 'Speed')}${gauge('alt', 'Altitude')}
          <div class="timeline"><div class="tl-title"><b>${esc(design.name)}</b><span data-v="warp"></span></div>
            <ol>${MILESTONES[design.mission.target].map(([id, name]) => `<li data-mile="${id}"><i></i><span>${name}</span></li>`).join('')}</ol></div>
          ${gauge('g', 'G-force')}${gauge('hot', 'Air load')}
        </div>
      </main>

      <aside class="mc-right">
        <section class="mc-panel screen"><h3>Trajectory</h3><canvas data-map="orbit"></canvas></section>
        <section class="mc-panel screen world"><h3>Ground track</h3><canvas data-map="world"></canvas></section>
        <section class="mc-panel"><h3>Telemetry</h3><dl class="telemetry">
          ${row('vel', 'Velocity')}${row('height', 'Altitude')}${row('range', 'Downrange')}${row('ap', 'Apoapsis')}${row('pe', 'Periapsis')}
          ${row('mass', 'Mass')}${row('thrust', 'Thrust')}${row('q', 'Dynamic pressure')}${row('heat', 'Heat flux')}${row('load', 'Shield used')}
        </dl><p class="explain" data-v="explain"></p></section>
      </aside>

      <footer class="mc-controls">
        <button data-ctl="play" class="ctl wide">Pause</button>
        <button data-ctl="skip" class="ctl" title="Jump to just before the next event (N)">Next event</button>
        <label class="warp">Time <select data-ctl="speed"><option value="auto">Auto</option>${SPEEDS.map((s) => `<option value="${s}">${num(s)}×</option>`).join('')}</select></label>
        <input class="scrub" type="range" min="0" max="10000" value="0" aria-label="Mission time">
        <button data-ctl="sound" class="ctl" aria-pressed="${store.sound}">${store.sound ? 'Sound on' : 'Muted'}</button>
        <button data-ctl="voice" class="ctl" aria-pressed="${store.voice}">${store.voice ? 'Voice on' : 'Voice off'}</button>
        <button data-ctl="abort" class="ctl abort">Abort</button>
        <button data-ctl="report" class="ctl">Report</button>
        <button data-ctl="exit" class="ctl">Back to hangar</button>
      </footer>`;

    const q = (s) => this.root.querySelector(s);
    q('.feed-3d').append(this.scene.el);
    this.ui = {};
    this.root.querySelectorAll('[data-v]').forEach((e) => { this.ui[e.dataset.v] = e; });
    this.arcs = {};
    this.root.querySelectorAll('[data-arc]').forEach((e) => { this.arcs[e.dataset.arc] = e; });
    this.units = {};
    this.root.querySelectorAll('[data-u]').forEach((e) => { this.units[e.dataset.u] = e; });
    this.maps = {};
    this.root.querySelectorAll('[data-map]').forEach((e) => { this.maps[e.dataset.map] = e; });
    this.els = { log: q('.log'), caption: q('.caption'), count: q('.count'), los: q('.los'), scrub: q('.scrub'), map: q('.feed-map'), play: q('[data-ctl="play"]'), abort: q('[data-ctl="abort"]') };
    this.tanks = [...this.root.querySelectorAll('[data-tank]')];
    this.miles = [...this.root.querySelectorAll('[data-mile]')];
    this.desks = [...this.root.querySelectorAll('[data-desk]')];

    this.root.onclick = (e) => this.click(e);
    this.root.onchange = (e) => {
      if (e.target.dataset.ctl === 'speed') this.speed = e.target.value === 'auto' ? 'auto' : +e.target.value;
    };
    this.els.scrub.oninput = (e) => this.seek(this.scrubTime(+e.target.value / 10000));
  }

  // The scrubber is logarithmic, so the launch is not one pixel wide on a week-long trip.
  scrubTime(p) {
    const span = this.replay.end + COUNTDOWN;
    return span < 900 ? p * span - COUNTDOWN : 60 * ((1 + span / 60) ** p - 1) - COUNTDOWN;
  }
  scrubPos(t) {
    const span = this.replay.end + COUNTDOWN;
    const x = t + COUNTDOWN;
    return span < 900 ? x / span : Math.log(1 + x / 60) / Math.log(1 + span / 60);
  }

  click(e) {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.cam) return this.setCamera(b.dataset.cam);
    const c = b.dataset.ctl;
    if (c === 'play') this.togglePlay();
    if (c === 'skip') this.skip();
    if (c === 'abort') this.abort();
    if (c === 'report') this.report();
    if (c === 'exit') this.app.build();
    if (c === 'sound' || c === 'voice') {
      store[c] = !store[c];
      store.persist();
      b.textContent = c === 'sound' ? (store.sound ? 'Sound on' : 'Muted') : (store.voice ? 'Voice on' : 'Voice off');
      b.setAttribute('aria-pressed', store[c]);
      if (!store.sound || !store.voice) window.speechSynthesis?.cancel();
      this.sound.start();
    }
  }

  setCamera(id) {
    this.els.map.hidden = id !== 'map';
    if (id !== 'map') {
      this.scene.mode = id;
      this.scene.orbit = { yaw: 0, pitch: 0, zoom: 1 };
    }
    this.root.querySelectorAll('[data-cam]').forEach((x) => x.classList.toggle('on', x.dataset.cam === id));
  }

  togglePlay() {
    if (this.t >= this.replay.end) {
      this.seek(-COUNTDOWN);
      this.paused = false;
    } else this.paused = !this.paused;
  }

  skip() {
    if (this.t < -4) return this.seek(-3.5);
    const next = this.replay.events.find((e) => e.t > this.t + 4);
    return this.seek(next ? Math.max(this.t + 0.5, next.t - 2.5) : this.replay.duration - 0.5);
  }

  seek(t) {
    this.t = clamp(t, -COUNTDOWN, this.replay.end);
    this.mark.event = this.replay.events.filter((e) => e.t <= this.t).length;
    this.mark.count = this.t < 0 ? Math.ceil(-this.t) : 0;
    this.els.log.innerHTML = '';
    this.replay.events.slice(Math.max(0, this.mark.event - 7), this.mark.event).forEach((e) => this.log(e));
    const last = this.replay.events[this.mark.event - 1];
    if (last) this.showCaption(last); else this.els.caption.classList.remove('show');
    this.scene.focus = null;
  }

  canAbort() {
    const s = this.state;
    return !!s && this.t >= 0 && this.t < this.replay.ascentEnd && (s.phase === 'ASCENT' || s.phase === 'IGNITION') && this.result.outcome.cause?.code !== 'abort';
  }

  abort() {
    if (!this.canAbort()) return;
    try {
      this.result = simulate(this.design, { abortAt: this.t });
    } catch (e) {
      console.error(e);
      return;
    }
    // The recording is identical up to this instant and differs after it.
    this.replay = new Replay(this.result);
    this.board = new Board(this.replay);
    this.scene.load(this.replay, { keepView: true });
    this.reported = false;
    this.mark.event = this.replay.events.filter((e) => e.t < this.t - 0.2).length;
  }

  log(e) {
    const li = document.createElement('li');
    li.className = e.kind;
    li.innerHTML = `<time>${missionClock(e.t)}</time><b>${esc(e.who)}</b><span>${esc(e.text)}</span>`;
    this.els.log.prepend(li);
    while (this.els.log.children.length > 14) this.els.log.lastChild.remove();
  }

  showCaption(e) {
    const c = this.els.caption;
    c.innerHTML = `<b>${esc(e.who)}</b>${esc(e.text)}`;
    c.className = `caption show ${e.kind}`;
    this.captionUntil = performance.now() + 6000;
  }

  announce(wall) {
    if (this.t < 0) {
      const left = Math.ceil(-this.t);
      if (left < this.mark.count) {
        this.mark.count = left;
        if (left <= 10) {
          this.sound.tone(left <= 3 ? 1040 : 780);
          if (left <= 5 || left === 10) this.sound.say(left === 10 ? 'T-10' : String(left), true);
        }
        const i = COUNTDOWN - left - 1;
        if (i >= 0 && i < DESKS.length) {
          const d = DESKS[i];
          const go = !this.checks.some((c) => c.level === 'bad' && d.bad.includes(c.id));
          const e = { who: d.id, text: go ? 'Go, Flight.' : 'No-go! But you are the flight director.', kind: go ? 'ok' : 'bad', t: this.t };
          this.log(e);
          this.showCaption(e);
        }
      }
    }
    const events = this.replay.events;
    while (this.mark.event < events.length && events[this.mark.event].t <= this.t) {
      const e = events[this.mark.event++];
      this.log(e);
      this.showCaption(e);
      this.sound.tone(2525, 0.09, 0.025);
      this.sound.say(e.text, e.kind === 'bad' || e.id === 'liftoff');
      if (e.id === 'boom') this.sound.tone(55, 0.5, 0.4);
    }
    if (this.captionUntil && wall > this.captionUntil) {
      this.els.caption.classList.remove('show');
      this.captionUntil = 0;
    }
  }

  frame(now) {
    if (!this.running) return;
    this.raf = requestAnimationFrame((t) => this.frame(t));
    const real = Math.max(0, (now - this.lastWall) / 1000);
    const dt = Math.min(0.3, real);
    this.lastWall = now;

    let s = this.replay.at(this.t);
    let rate = this.speed === 'auto' ? this.replay.autoWarp(this.t, s) : this.t < 0 ? 1 : this.speed;
    if (!this.paused && this.t < this.replay.end) {
      if (this.t >= this.replay.duration) rate = 1;
      let next = this.t + dt * rate;
      if (this.speed === 'auto' && this.t >= 0) {
        const ahead = this.replay.nextEvent(this.t);
        if (ahead && next > ahead.t + 0.5) next = ahead.t + 0.02; // never skip a callout
      }
      this.t = Math.min(next, this.replay.end);
      s = this.replay.at(this.t);
    } else rate = 0;
    this.state = s;
    this.rate = rate;
    this.announce(now);

    if (this.els.map.hidden) {
      this.scene.update(s, now / 1000, dt);
      this.scene.render(s);
      this.adaptQuality(real);
    }
    if (now - this.lastPanels > 100) {
      this.lastPanels = now;
      this.panels(s);
    }
    const thick = s.body === 'earth' ? Math.sqrt(air(s.alt).rho / 1.225) : 0;
    const burning = s.th > 0 && this.t < this.replay.destroyedAt && !this.paused;
    const entry = Math.min(0.3, s.hf / 200);
    const level = this.paused ? 0 : Math.max(burning ? 0.12 + 0.5 * thick : 0, entry, this.t >= this.replay.destroyedAt && this.t < this.replay.destroyedAt + 2 ? 0.8 : 0);
    this.sound.rumble(level, thick);

    if (this.t >= this.replay.end && !this.reported) this.report();
  }

  // Slow school laptops get fewer pixels instead of a slideshow.
  adaptQuality(real) {
    if (real <= 0 || real > 1) return;
    const f = this.frames;
    f.sum += real;
    f.n++;
    if (f.sum < 2) return;
    const fps = f.n / f.sum;
    const q = this.scene.quality;
    if (fps < 22 && q > 0.5) this.scene.setQuality(Math.max(0.5, q * 0.75));
    else if (fps > 55 && q < Math.min(1.5, devicePixelRatio)) this.scene.setQuality(Math.min(1.5, devicePixelRatio, q * 1.2));
    f.sum = 0;
    f.n = 0;
  }

  setGauge(id, value, max, text, unit) {
    this.arcs[id].setAttribute('stroke-dasharray', `${clamp(value / max, 0, 1) * ARC} 999`);
    setText(this.ui[id], text);
    setText(this.units[id], unit);
  }

  panels(s) {
    const { ui, result } = this;
    const v = result.vehicle;
    const t = this.t;
    setText(ui.clock, missionClock(t));
    const ended = t >= this.replay.duration;
    setText(ui.phase, t < 0 ? 'TERMINAL COUNT' : ended ? (result.outcome.success ? 'MISSION COMPLETE' : 'MISSION ENDED') : s.phase);
    setText(ui.status, this.paused ? 'PAUSED' : ended ? 'REPLAY' : 'LIVE');
    setText(ui.warp, this.rate > 1.05 ? `time ×${num(this.rate)}` : this.paused ? 'paused' : 'real time');
    setText(ui.cam, this.els.map.hidden ? CAMERAS[this.scene.shot] : 'Map');
    setText(this.els.play, t >= this.replay.end ? 'Replay' : this.paused ? 'Play' : 'Pause');
    this.els.abort.disabled = !this.canAbort();
    if (document.activeElement !== this.els.scrub) this.els.scrub.value = this.scrubPos(t) * 10000;
    else if (!this.els.scrub.matches(':active')) this.els.scrub.blur();

    setText(this.els.count, !this.els.map.hidden ? '' : t < 0 ? (t > -2.5 && this.replay.padIgnition ? 'IGNITION' : String(Math.ceil(-t))) : t < 2.5 && this.replay.padIgnition && result.events.some((e) => e.id === 'liftoff' && e.t <= t) ? 'LIFTOFF' : '');

    const speed = t < 0 ? 0 : s.speed;
    const middle = store.level === 'middle';
    if (middle) this.setGauge('speed', speed, 11200, num(speed * 3.6), 'km/h');
    else this.setGauge('speed', speed, 11200, num(speed), 'm/s');
    const logAlt = Math.log10(1 + s.alt / 1000) / Math.log10(400000);
    this.setGauge('alt', logAlt, 1, num(s.alt / 1000, s.alt < 10000 ? 2 : s.alt < 1e6 ? 1 : 0), 'km');
    const g = t < 0 ? 1 : s.g;
    this.setGauge('g', g, 12, num(g, 1), 'g');
    const entry = s.hf > 1;
    setText(this.root.querySelector('[data-arc="hot"]').closest('.gauge').querySelector('small'), entry ? 'Heat' : 'Air load');
    if (entry) this.setGauge('hot', s.hf, v.payload.shieldFlux, num(s.hf), 'W/cm²');
    else this.setGauge('hot', s.q, v.qLimit, num(s.q / 1000, 1), 'kPa');
    this.arcs.hot.classList.toggle('danger', entry ? s.hf > v.payload.shieldFlux * 0.8 : s.q > v.qLimit * 0.8);
    this.arcs.g.classList.toggle('danger', g > (v.payload.crew ? 8 : v.gLimit * 0.85));

    setText(ui.vel, `${num(speed)} m/s`);
    setText(ui.height, km(s.alt));
    setText(ui.range, s.body === 'moon' ? '—' : km(Math.abs(s.downrange)));
    const R = s.body === 'moon' ? 1737400 : 6371000;
    setText(ui.ap, t < 0 || s.phase === 'ON THE MOON' ? '—' : s.el.ra === Infinity ? 'escape' : km(Math.max(0, s.el.ra - R)));
    setText(ui.pe, t < 0 || s.phase === 'ON THE MOON' ? '—' : s.el.rp - R < 0 ? 'below ground' : km(s.el.rp - R));
    setText(ui.mass, `${num(s.m / 1000, 1)} t`);
    setText(ui.thrust, s.th && t >= 0 ? `${num(s.thrust / 1000)} kN` : 'off');
    setText(ui.q, `${num(s.q / 1000, 1)} kPa`);
    setText(ui.heat, `${num(s.hf, 1)} W/cm²`);
    setText(ui.load, `${num(Math.min(100, (100 * s.hl) / v.payload.shieldLoad))}%`);
    setText(ui.explain, this.explain(s, t, g, speed));

    for (const el of this.tanks) {
      const id = el.dataset.tank;
      const n = v.stages.length;
      let f;
      if (id === 'boost') f = s.boosters ? s.bfuel : 0;
      else if (id === 'sm') f = s.stage < n ? 1 : s.sm ? s.fuel : 0;
      else f = +id < s.stage ? 0 : +id === s.stage ? s.fuel : 1;
      el.querySelector('b').style.width = `${f * 100}%`;
      setText(el.querySelector('em'), id === 'boost' && !s.boosters ? 'SEP' : id !== 'sm' && id !== 'boost' && +id < s.stage ? 'SEP' : `${num(f * 100)}%`);
    }

    const polled = t < 0 ? COUNTDOWN - Math.ceil(-t) : 99;
    const cause = result.outcome.cause;
    this.desks.forEach((li, i) => {
      const d = DESKS[i];
      let state = 'wait';
      let label = 'STANDBY';
      if (polled > i) {
        const nogo = this.checks.some((c) => c.level === 'bad' && d.bad.includes(c.id));
        [state, label] = nogo ? ['warn', 'NO-GO'] : ['go', 'GO'];
        if (cause && t >= cause.t && d.fail.includes(cause.code)) [state, label] = ['bad', 'FAILURE'];
      }
      li.className = state;
      setText(li.querySelector('em'), label);
    });

    let current = true;
    for (const li of this.miles) {
      const done = result.events.some((e) => e.id === li.dataset.mile && e.t <= t);
      li.className = done ? 'done' : current ? 'next' : '';
      if (!done) current = false;
    }

    const black = result.events.filter((e) => e.t <= t && (e.id === 'blackout' || e.id === 'reacquire' || e.id === 'boom')).pop();
    this.els.los.hidden = !(black && black.id === 'blackout' && !ended);

    this.board.orbit(this.maps.orbit, s);
    this.board.world(this.maps.world, s);
    if (!this.els.map.hidden) {
      this.board.orbit(this.maps['orbit-big'], s);
      this.board.world(this.maps['world-big'], s);
    }
  }

  // One sentence of physics for whatever is happening right now.
  explain(s, t, g, speed) {
    if (t < 0) return 'Engines light just before zero so computers can check them before release.';
    if (t >= this.replay.duration) return this.result.outcome.where;
    switch (s.phase) {
      case 'IGNITION': return 'Thrust must pass the rocket’s weight before it can rise.';
      case 'ASCENT':
        if (s.alt < 1500) return 'Going straight up first, to get out of the thickest air.';
        if (s.q > this.result.vehicle.qLimit * 0.35) return 'Air load peaks here: q = ½ρv². Speed is rising while air is thinning.';
        if (s.alt < 100000) return 'Tilting east. Orbit is mostly about sideways speed.';
        return `Building sideways speed. Orbit needs about 7,790 m/s. Now at ${num(speed)}.`;
      case 'ENTRY': case 'SKIP': return `Speed is turning into heat. Slowing at ${num(g, 1)} g.`;
      case 'DESCENT': return s.chute ? 'Parachutes add area, so drag balances weight at a gentle speed.' : 'Falling. Drag grows with the square of speed.';
      case 'PHASING': return 'The lower orbit is faster, so the ship is gaining on the station.';
      case 'APPROACH': return 'Matched speed with the station. Tiny nudges close the gap.';
      case 'TRANSLUNAR': return 'Coasting uphill against Earth’s gravity, aimed where the Moon will be.';
      case 'LUNAR ORBIT': return 'Captured. Lunar gravity alone bends the path into a loop.';
      case 'POWERED DESCENT': return 'No air to help. The engine must cancel all the orbital speed.';
      case 'LUNAR ASCENT': return 'One-sixth gravity, so orbit takes only about 1,700 m/s.';
      case 'COMING HOME': return 'Falling back toward Earth, picking up speed the whole way.';
      case 'ON THE MOON': return 'You weigh one-sixth as much here.';
      default: return s.th > 0 ? 'This burn changes the far side of the orbit.' : 'Engines off. Coasting is free, because gravity does the steering.';
    }
  }

  report() {
    this.reported = true;
    if (this.t < this.replay.duration) {
      this.t = this.replay.end;
      this.seek(this.t);
    }
    this.sound.rumble(0);
    this.app.report(this.result, { replay: () => { this.seek(-COUNTDOWN); this.paused = false; } });
  }

  key(e) {
    if (e.key === ' ') {
      e.preventDefault();
      this.togglePlay();
    } else if (e.key.toLowerCase() === 'n') this.skip();
    else if (/^[1-7]$/.test(e.key)) this.setCamera([...Object.keys(CAMERAS), 'map'][+e.key - 1]);
  }

  leave() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.sound.stop();
  }
}
