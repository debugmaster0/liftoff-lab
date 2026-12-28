import { propellant } from '../sim/propellants.js';
import { engine } from '../sim/engine.js';
import { esc, num } from './dom.js';

// A static-fire stand: live flame, verdict and the efficiency-vs-mixture curve.
export class TestStand {
  constructor(root) {
    root.innerHTML = `
      <div class="stand">
        <canvas width="320" height="150" aria-label="Static fire preview"></canvas>
        <div class="stand-verdict" aria-live="polite"></div>
        <dl class="stand-stats"></dl>
        <div class="stand-curve"></div>
      </div>`;
    this.canvas = root.querySelector('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.verdict = root.querySelector('.stand-verdict');
    this.stats = root.querySelector('.stand-stats');
    this.curve = root.querySelector('.stand-curve');
    const tick = (t) => {
      if (!this.canvas.isConnected) return;
      if (this.stage && this.canvas.offsetParent) this.draw(t / 1000);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  update(s, { seaLevel }) {
    this.stage = s;
    this.seaLevel = seaLevel;
    const { prop, eng, cfg } = s;
    let state = 'good';
    let text = prop.hyper ? (prop.type === 'mono' ? 'Works alone. No igniter needed.' : 'Hypergolic. It lights on contact.') : 'Stable burn.';
    if (!prop.works) [state, text] = ['bad', prop.reason];
    else if (seaLevel && eng.pe < 0.3 * 101325) [state, text] = ['bad', 'Flow separation. Sea-level air is tearing up this nozzle.'];
    else if (s.hot) [state, text] = ['bad', `${num(prop.T)} K is too hot for this cooling. It will melt.`];
    else if (!s.fits) [state, text] = ['bad', 'These nozzles do not fit under this body.'];
    else if (prop.eff < 0.93) [state, text] = ['warn', cfg.mr < prop.best ? 'Burning, but fuel-rich. Some fuel is wasted.' : 'Burning, but oxidizer-rich. Some oxidizer is wasted.'];
    else if (prop.toxic) [state, text] = ['warn', 'It works. It is also very toxic to the pad crew.'];
    this.state = state;
    this.verdict.className = `stand-verdict ${state}`;
    this.verdict.innerHTML = `<b>${{ good: '✓', warn: '!', bad: '✕' }[state]}</b><span>${esc(text)}</span>`;
    const stat = (k, v, hint = '') => `<div title="${esc(hint)}"><dt>${k}</dt><dd>${v}</dd></div>`;
    this.stats.innerHTML =
      stat('Isp in space', `${num(eng.isp)} s`, 'Specific impulse: seconds one kilogram of propellant can lift its own weight')
      + stat('Isp at sea level', `${num(eng.ispSL)} s`)
      + stat('Exhaust speed', `${num(eng.isp * 9.80665)} m/s`)
      + stat('Chamber', prop.works ? `${num(prop.T)} K` : 'cold')
      + stat('Thrust, all', `${num((seaLevel ? s.sl : s.vac) / 1000)} kN`)
      + stat('Burn time', prop.works ? `${num(s.burn)} s` : 'none');
    this.drawCurve(cfg);
  }

  drawCurve(cfg) {
    if (cfg.ox === 'none') { this.curve.innerHTML = ''; return; }
    const base = propellant(cfg.fuel, cfg.ox, cfg.mr);
    const best = propellant(cfg.fuel, cfg.ox, base.best);
    if (!best.works) { this.curve.innerHTML = ''; return; }
    const lo = Math.log(best.lo * 0.75);
    const hi = Math.log(best.hi * 1.25);
    const X = (r) => 8 + ((Math.log(r) - lo) / (hi - lo)) * 304;
    const pts = [];
    for (let i = 0; i <= 40; i++) {
      const r = Math.exp(Math.log(best.lo) + (i / 40) * Math.log(best.hi / best.lo));
      const p = propellant(cfg.fuel, cfg.ox, r);
      if (p.works) pts.push([X(r), engine(p, cfg).isp]);
    }
    const max = Math.max(...pts.map((p) => p[1]));
    const Y = (v) => 78 - (v / max) * 62;
    const now = base.works ? engine(base, cfg).isp : 0;
    const nx = Math.max(8, Math.min(312, X(cfg.mr)));
    const tx = X(best.best);
    this.curve.innerHTML = `
      <svg viewBox="0 0 320 100" role="img" aria-label="Efficiency against mixture ratio. Best is ${best.best.toFixed(2)} to 1.">
        <rect class="dead" x="8" y="10" width="${X(best.lo) - 8}" height="68"/><rect class="dead" x="${X(best.hi)}" y="10" width="${312 - X(best.hi)}" height="68"/>
        <polyline class="series" points="${pts.map(([x, v]) => `${x.toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}"/>
        <path class="best" d="M${tx} 10V78"/><path class="axis" d="M8 78H312"/>
        <circle class="now" cx="${nx}" cy="${Y(now)}" r="5"/>
        <text x="${tx + 4}" y="92">best ${best.best.toFixed(2)}</text>
        <text x="8" y="92">fuel-rich</text><text x="312" y="92" text-anchor="end">oxidizer-rich</text>
      </svg>`;
  }

  draw(t) {
    const c = this.ctx;
    const { prop, eng } = this.stage;
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = '#071018';
    c.fillRect(0, 0, 320, 150);
    c.strokeStyle = '#14283a';
    c.lineWidth = 1;
    c.beginPath();
    for (let x = 0; x <= 320; x += 16) { c.moveTo(x, 0); c.lineTo(x, 150); }
    for (let y = 6; y <= 150; y += 16) { c.moveTo(0, y); c.lineTo(320, y); }
    c.stroke();
    c.fillStyle = '#2a3a47';
    c.fillRect(0, 132, 320, 18);
    c.fillRect(18, 40, 12, 92);
    c.fillRect(18, 48, 40, 7);
    c.fillRect(18, 95, 40, 7);

    const rt = 8;
    const re = Math.min(40, rt * eng.dExit / eng.dThroat * 0.75 + 2);
    const bell = Math.min(62, 20 + re);
    const x = 86;
    const exit = x + 10 + bell;
    c.fillStyle = '#4c5c68';
    c.fillRect(42, 61, 44, 28);
    c.fillStyle = '#8d7a66';
    c.beginPath();
    c.moveTo(x, 75 - rt); c.quadraticCurveTo(x + bell * 0.4, 75 - re, exit, 75 - re);
    c.lineTo(exit, 75 + re); c.quadraticCurveTo(x + bell * 0.4, 75 + re, x, 75 + rt);
    c.fill();
    c.strokeStyle = '#b8c6cf';
    c.stroke();

    c.fillStyle = this.state === 'bad' ? '#ff7b72' : '#8ba3b5';
    c.font = '10px "B612 Mono", monospace';
    c.fillText(this.seaLevel ? 'STATIC FIRE / SEA LEVEL' : 'STATIC FIRE / VACUUM', 10, 14);

    if (!prop.works || !eng.vac) {
      for (let i = 0; i < 22; i++) {
        const k = (t * 0.9 + i / 22) % 1;
        c.globalAlpha = (1 - k) * 0.55;
        c.fillStyle = prop.ox.color;
        c.beginPath();
        c.arc(exit + k * 70, 75 + k * k * 55 + Math.sin(i * 9) * 5, 2 + k * 7, 0, 7);
        c.fill();
      }
      c.globalAlpha = 1;
      return;
    }
    const torn = this.seaLevel && eng.pe < 0.3 * 101325;
    const spread = this.seaLevel ? (torn ? 0.35 : Math.min(1.2, Math.max(0.5, Math.sqrt(eng.pe / 101325)))) : 2.3;
    const power = Math.max(0.25, Math.min(1, eng.isp / 380));
    const len = (300 - exit) * power;
    c.globalCompositeOperation = 'lighter';
    for (let layer = 0; layer < 3; layer++) {
      const jitter = (torn ? 12 : 3) * Math.sin(t * (37 + layer * 13));
      const w = re * [1, 0.62, 0.3][layer];
      const L = len * [1, 0.72, 0.42][layer] + jitter;
      const g = c.createLinearGradient(exit, 0, exit + L, 0);
      g.addColorStop(0, layer === 2 ? '#ffffff' : prop.flame);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.globalAlpha = [0.45, 0.6, 0.8][layer];
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(exit, 75 - w);
      c.quadraticCurveTo(exit + L * 0.35, 75 - w * spread * 1.3, exit + L, 75 + (torn ? jitter * 2 : 0));
      c.quadraticCurveTo(exit + L * 0.35, 75 + w * spread * 1.3, exit, 75 + w);
      c.fill();
    }
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
  }
}
