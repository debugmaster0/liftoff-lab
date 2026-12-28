import { esc, num } from './dom.js';

// The dark-surface categorical palette, in fixed order. Color follows the stage, never its rank.
export const SERIES = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#008300', '#9085e9'];
export function segColor(id) {
  if (id === 'boosters') return SERIES[5];
  if (id === 'payload') return SERIES[6];
  return SERIES[id];
}

function ticks(lo, hi, n = 4) {
  const span = hi - lo || 1;
  const mag = 10 ** Math.floor(Math.log10(span / n));
  const step = [1, 2, 2.5, 5, 10].find((s) => (s * mag) >= span / n) * mag;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-6; v += step) out.push(v);
  return out;
}
const short = (v) => (Math.abs(v) >= 1e4 ? `${num(v / 1000)}k` : num(v, Math.abs(v) < 10 && v % 1 ? 1 : 0));

// A single-series line chart with a crosshair, arrow-key reading and a table view.
export function lineChart(host, { title, unit, xUnit, points, height = 150, mark = null }) {
  const W = Math.max(260, host.clientWidth || 330);
  const H = height;
  const m = { l: 46, r: 12, t: 8, b: 24 };
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs, x0 + 1e-6);
  const y0 = Math.min(0, ...ys);
  const y1 = Math.max(1, ...ys) * 1.08;
  const X = (x) => m.l + ((x - x0) / (x1 - x0)) * (W - m.l - m.r);
  const Y = (y) => H - m.b - ((y - y0) / (y1 - y0)) * (H - m.t - m.b);
  const rows = points.filter((_, i) => i % Math.ceil(points.length / 10) === 0 || i === points.length - 1);
  const xt = ticks(x0, x1, 4).filter((v) => X(v) < W - 30);
  host.innerHTML = `
    <figure class="chart">
      <figcaption><span>${esc(title)} <small>${esc(unit)}</small></span><button class="linkish" data-table>Table</button></figcaption>
      <div class="plot" tabindex="0" role="img" aria-label="${esc(title)}. Use arrow keys to read values.">
        <svg viewBox="0 0 ${W} ${H}">
          ${ticks(y0, y1).map((v) => `<path class="grid" d="M${m.l} ${Y(v)}H${W - m.r}"/><text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end">${short(v)}</text>`).join('')}
          ${xt.map((v) => `<text x="${X(v)}" y="${H - 6}" text-anchor="middle">${short(v)}</text>`).join('')}
          <text x="${W - m.r}" y="${H - 6}" text-anchor="end">${esc(xUnit)}</text>
          <path class="axis" d="M${m.l} ${Y(y0)}H${W - m.r}"/>
          <polyline class="series" points="${points.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(' ')}"/>
          ${mark ? `<path class="mark" d="M${X(mark.x)} ${m.t}V${H - m.b}"/><text x="${X(mark.x) + 4}" y="${m.t + 10}">${esc(mark.label)}</text>` : ''}
          <g class="cursor" visibility="hidden"><path d="M0 ${m.t}V${H - m.b}"/><circle r="4"/></g>
        </svg>
        <output class="tip" hidden></output>
      </div>
      <table class="chart-table" hidden><tr><th>${esc(xUnit)}</th><th>${esc(unit)}</th></tr>${rows.map(([x, y]) => `<tr><td>${num(x, 1)}</td><td>${num(y, 1)}</td></tr>`).join('')}</table>
    </figure>`;
  const plot = host.querySelector('.plot');
  const cursor = host.querySelector('.cursor');
  const tip = host.querySelector('.tip');
  let at = 0;
  const show = (i) => {
    at = Math.max(0, Math.min(points.length - 1, i));
    const [x, y] = points[at];
    cursor.setAttribute('visibility', 'visible');
    cursor.querySelector('path').setAttribute('transform', `translate(${X(x)})`);
    cursor.querySelector('circle').setAttribute('transform', `translate(${X(x)} ${Y(y)})`);
    tip.hidden = false;
    tip.innerHTML = `<b>${num(y, Math.abs(y) < 100 ? 1 : 0)} ${esc(unit)}</b> at ${num(x, x1 < 50 ? 1 : 0)} ${esc(xUnit)}`;
    tip.style.left = `${Math.min(68, (X(x) / W) * 100)}%`;
  };
  const hide = () => { cursor.setAttribute('visibility', 'hidden'); tip.hidden = true; };
  plot.onpointermove = (e) => {
    const r = plot.getBoundingClientRect();
    const want = x0 + (((e.clientX - r.left) / r.width) * W - m.l) / (W - m.l - m.r) * (x1 - x0);
    let best = 0;
    points.forEach((p, i) => { if (Math.abs(p[0] - want) < Math.abs(points[best][0] - want)) best = i; });
    show(best);
  };
  plot.onpointerleave = hide;
  plot.onblur = hide;
  plot.onkeydown = (e) => {
    const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (d) { e.preventDefault(); e.stopPropagation(); show(at + d * Math.max(1, Math.round(points.length / 40))); }
  };
  host.querySelector('[data-table]').onclick = (e) => {
    const table = host.querySelector('table');
    table.hidden = !table.hidden;
    plot.hidden = !table.hidden;
    e.target.textContent = table.hidden ? 'Table' : 'Chart';
  };
}

// The budget bar. `need` is measured by the test flight when it can be, otherwise a typical figure.
export function dvBar(budget, { need, measured, blocked = false, text }) {
  const have = budget.reduce((a, s) => a + s.dv, 0);
  const max = Math.max(have, need, 1) * 1.05;
  return `
    <div class="dv-head"><span class="dv-verdict">${text}</span>
      <span class="dv-total">Fuel buys <b>${num(have)}</b> · mission costs ${measured ? '' : 'about '}<b>${num(need)}</b> m/s</span></div>
    <div class="dv-track ${blocked ? 'blocked' : ''}">
      ${budget.map((s) => `<span class="dv-seg" style="width:${(s.dv / max) * 100}%;--c:${segColor(s.id)}" title="${esc(s.label)}: ${num(s.dv)} m/s"></span>`).join('')}
      ${have < need ? `<span class="dv-short" style="width:${((need - have) / max) * 100}%" title="Missing: ${num(need - have)} m/s"></span>` : ''}
      <i class="dv-need" style="left:${(need / max) * 100}%" title="Mission costs ${num(need)} m/s"></i>
    </div>
    <div class="dv-legend">${budget.map((s) => `<span><i style="background:${segColor(s.id)}"></i>${esc(s.label)} <b>${num(s.dv)}</b></span>`).join('')}<span class="need-key"><i></i>Mission cost</span></div>`;
}
