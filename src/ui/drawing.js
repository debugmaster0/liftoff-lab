import { fullState, aero } from '../sim/vehicle.js';
import { MATERIALS } from '../sim/parts.js';
import { noseProfile, engineLayout } from '../scene/geometry.js';
import { esc, mass, force, num } from './dom.js';

// An engineering sheet: side elevation with cutaway, aft view, parts list and title block.
export function drawing(v, sel) {
  const W = 1400;
  const H = 820;
  let half = v.width / 2;
  const b = v.boosters;
  if (b) half = Math.max(half, v.stages[0].cfg.d / 2 + b.cfg.d * 1.05);
  for (const s of v.stages) if (s.cfg.fins) half = Math.max(half, s.base / 2 + s.cfg.finSize * s.cfg.d);
  const k = Math.min(1230 / v.length, 250 / (2 * half));
  const ox = (W - v.length * k) / 2;
  const cy = 260;
  const X = (x) => +(ox + x * k).toFixed(1);
  const Y = (r) => +(cy + r * k).toFixed(1);
  const poly = (pts, cls, extra = '') => `<polygon class="${cls}" points="${pts.map(([x, r]) => `${X(x)},${Y(r)}`).join(' ')}" ${extra}/>`;
  const sym = (half2) => [...half2, ...half2.map(([x, r]) => [x, -r]).reverse()];
  const cls = (id) => `part${sel === id ? ' picked' : ''}`;
  const out = [];
  const a = aero(v, fullState(v));

  const stageShape = (s, off, id, booster) => {
    const r0 = s.top / 2;
    const r1 = s.cfg.d / 2;
    const rb = s.base / 2;
    const e = s.eng;
    const g = [];
    const body = [[s.tankTop, r0]];
    if (!booster && s.body.mid) {
      for (let i = 1; i < 8; i++) body.push([s.tankTop + (s.len * i) / 8, r1 * (0.7 + 0.3 * (Math.abs(i - 4) / 4) ** 1.6)]);
    }
    if (s.cfg.body === 'flare') body.push([s.tankEnd - s.len * 0.3, r1]);
    body.push([s.tankEnd, rb], [s.tankEnd + s.gap * 0.55, rb]);
    if (booster) body.unshift(...noseProfile('ogive', r0, s.noseLen).slice().reverse().map(([r, y]) => [s.tankTop - y, r]));
    else body.unshift([s.x0, s.joinTop / 2]);
    const shifted = (pts) => pts.map(([x, r]) => [x, r + off]);
    if (s.cfg.fins) {
      const span = s.cfg.finSize * s.cfg.d;
      const t = s.finTail;
      for (const side of [1, -1]) g.push(poly([[t - span * 1.1, side * rb + off], [t - span * 0.3, side * (rb + span) + off], [t + span * 0.1, side * (rb + span) + off], [t, side * rb + off]], cls(id)));
    }
    g.push(poly(shifted(sym(body)), cls(id)));
    const inset = 0.88 * Math.min(r0, r1) * (s.body.mid && !booster ? 0.72 : 1);
    const tank = (from, to, color) => {
      const round = Math.min(inset * k * 0.6, ((to - from) * k) / 2);
      g.push(`<rect class="tank" x="${X(from)}" y="${Y(off - inset)}" width="${((to - from) * k).toFixed(1)}" height="${(2 * inset * k).toFixed(1)}" rx="${round}" style="--fill:${color}"/>`);
    };
    const p = s.prop;
    if (s.solid) {
      tank(s.tankTop + s.len * 0.02, s.tankEnd - s.len * 0.03, p.fuel.color);
      g.push(`<rect class="bore" x="${X(s.tankTop + s.len * 0.08)}" y="${Y(off - inset * 0.25)}" width="${s.len * 0.89 * k}" height="${inset * 0.5 * k}"/>`);
    } else if (p.mono) {
      tank(s.tankTop + 0.05, s.tankEnd - 0.05, p.fuel.color);
    } else {
      const ov = s.cfg.mr / p.ox.rho;
      const split = s.tankTop + s.len * Math.min(0.92, Math.max(0.08, ov / (ov + 1 / p.fuel.rho)));
      tank(s.tankTop + s.len * 0.01, split - s.len * 0.005, p.ox.color);
      tank(split + s.len * 0.005, s.tankEnd - s.len * 0.01, p.fuel.color);
      if ((split - s.tankTop) * k > 48) g.push(`<text class="tank-name" x="${X((s.tankTop + split) / 2)}" y="${Y(off) + 4}" text-anchor="middle">${esc(p.ox.f)}</text>`);
      if ((s.tankEnd - split) * k > 48) g.push(`<text class="tank-name" x="${X((s.tankEnd + split) / 2)}" y="${Y(off) + 4}" text-anchor="middle">${esc(p.fuel.f)}</text>`);
    }
    const seen = new Set();
    const rows = engineLayout(s.cfg.n, e.dExit * 1.04, Math.max(e.dExit / 2, rb * 1.12 - e.dExit / 2));
    for (const [er] of rows) {
      if (seen.has(er.toFixed(1))) continue;
      seen.add(er.toFixed(1));
      const rt = e.dThroat / 2;
      const re = e.dExit / 2;
      const top = s.x1 - e.length;
      const throat = top + Math.min(1.2, e.dThroat * 2.2);
      g.push(poly(shifted([[top, er - rt * 1.6], [throat, er - rt], [(throat + s.x1) / 2, er - re * 0.85], [s.x1, er - re], [s.x1, er + re], [(throat + s.x1) / 2, er + re * 0.85], [throat, er + rt], [top, er + rt * 1.6]]), 'engine'));
    }
    return `<g data-sel="${id}">${g.join('')}</g>`;
  };

  if (b) {
    const off = v.stages[0].cfg.d / 2 + (b.cfg.d / 2) * 1.05;
    out.push(stageShape(b, off, 'boosters', true));
    if (b.count > 1) out.push(stageShape(b, -off, 'boosters', true));
  }
  v.stages.slice(1).forEach((s) => out.push(poly(sym([[s.tankEnd + s.gap * 0.5, s.base / 2], [s.x1, s.base / 2]]), 'interstage')));
  v.stages.forEach((s, i) => out.push(stageShape(s, 0, `stage:${i}`, false)));

  const p = v.payload;
  const shell = [...noseProfile(p.cfg.nose, p.d / 2, p.noseLen).slice().reverse().map(([r, y]) => [p.noseLen - y, r]), [p.len, p.d / 2]];
  const bottom = p.len - (p.smDry ? 0.9 + p.smProp / 9000 : 0);
  const top = Math.max(0.1, bottom - p.type.h);
  const R = p.type.d / 2;
  const inside = p.capsule
    ? [[top, R * 0.3], [bottom - 0.3, R], [bottom, R * 0.5]]
    : [[top + p.type.h * 0.2, R * 0.55], [bottom, R * 0.55]];
  out.push(`<g data-sel="payload">${poly(sym(shell), cls('payload'))}${poly(sym(inside), 'cargo')}${p.smDry ? poly(sym([[bottom, R * 0.85], [p.len - 0.1, R * 0.85]]), 'cargo sm') : ''}</g>`);
  if (p.tower) {
    const h = Math.min(Math.max(3, p.d * 1.1), (ox - 8) / k);
    out.push(poly(sym([[-h, 0], [-h * 0.8, p.d * 0.08], [-h * 0.3, p.d * 0.08], [p.noseLen * 0.15, p.d * 0.03]]), cls('payload')));
  }

  // Dimensions
  const dimY = cy + half * k + 26;
  const dim = (x0, x1, y, text) => `<g class="dim"><path d="M${X(x0)} ${y}H${X(x1)}M${X(x0)} ${y - 7}v14M${X(x1)} ${y - 7}v14M${X(x0) + 7} ${y - 3}l-7 3 7 3M${X(x1) - 7} ${y - 3}l7 3-7 3"/><text x="${(X(x0) + X(x1)) / 2}" y="${y - 6}" text-anchor="middle">${text}</text></g>`;
  out.push(dim(0, p.len, dimY, `${p.len.toFixed(2)} m`));
  v.stages.forEach((s) => out.push(dim(s.x0, s.x1, dimY, `${(s.x1 - s.x0).toFixed(2)} m · Ø${s.cfg.d.toFixed(2)}`)));
  out.push(dim(0, v.length, dimY + 34, `${v.length.toFixed(2)} m OVERALL`));

  const markY = cy - half * k - 18;
  const cg = X(a.cg);
  const cp = X(a.cp);
  const near = Math.abs(cg - cp) < 190;
  out.push(`
    <g class="cg"><path d="M${cg} ${markY}V${cy}"/><circle cx="${cg}" cy="${cy}" r="9"/><path class="fill" d="M${cg} ${cy}v-9a9 9 0 019 9zM${cg} ${cy}v9a9 9 0 01-9-9z"/><text x="${cg}" y="${markY - 5}" text-anchor="middle">CENTER OF MASS</text></g>
    <g class="cp"><path d="M${cp} ${markY - (near ? 24 : 0)}V${cy}"/><circle cx="${cp}" cy="${cy}" r="9"/><circle class="fill" cx="${cp}" cy="${cy}" r="3"/><text x="${cp}" y="${markY - 5 - (near ? 24 : 0)}" text-anchor="middle">CENTER OF PRESSURE</text></g>`);

  // Aft view
  const s0 = v.stages[0];
  const ak = 84 / Math.max(half, 0.1);
  const c = (x, y, r, klass) => `<circle class="${klass}" cx="${130 + x * ak}" cy="${665 + y * ak}" r="${r * ak}"/>`;
  const aft = [c(0, 0, s0.base / 2, cls('stage:0'))];
  for (const [x, y] of engineLayout(s0.cfg.n, s0.eng.dExit * 1.04, Math.max(s0.eng.dExit / 2, (s0.base / 2) * 1.12 - s0.eng.dExit / 2))) aft.push(c(x, y, s0.eng.dExit / 2, 'engine'));
  for (let i = 0; b && i < b.count; i++) {
    const ang = (i / b.count) * Math.PI * 2;
    const r = s0.cfg.d / 2 + (b.cfg.d / 2) * 1.05;
    aft.push(c(Math.cos(ang) * r, Math.sin(ang) * r, b.base / 2, cls('boosters')), c(Math.cos(ang) * r, Math.sin(ang) * r, b.eng.dExit / 2, 'engine'));
  }
  for (let i = 0; i < s0.cfg.fins; i++) {
    const ang = (i / s0.cfg.fins) * Math.PI * 2;
    const r0 = (s0.base / 2) * ak;
    const r1 = r0 + s0.cfg.finSize * s0.cfg.d * ak;
    aft.push(`<path class="fin" d="M${130 + Math.cos(ang) * r0} ${665 + Math.sin(ang) * r0}L${130 + Math.cos(ang) * r1} ${665 + Math.sin(ang) * r1}"/>`);
  }

  const rows = [['PL', p.type.name, p.shield.name, '—', mass(p.mass), '—']];
  for (let i = v.stages.length - 1; i >= 0; i--) {
    const s = v.stages[i];
    rows.push([`S${i + 1}`, s.prop.label, MATERIALS[s.cfg.mat].name, `${s.cfg.n} × ${num(s.cfg.size)} kN`, mass(s.propMass + s.dry), `${num(s.eng.isp)} s`]);
  }
  if (b) rows.push([`B×${b.count}`, b.prop.label, MATERIALS[b.cfg.mat].name, `${b.cfg.n} × ${num(b.cfg.size)} kN`, mass(b.propMass + b.dry), `${num(b.eng.isp)} s`]);
  const cols = [286, 330, 472, 664, 804, 890];
  const bom = [['ITEM', 'DESCRIPTION', 'MATERIAL', 'ENGINES', 'MASS', 'ISP'], ...rows].map((r, i) => {
    const y = 574 + i * 25;
    return `<g class="${i ? '' : 'head'}"><path class="rule" d="M280 ${y + 7}H950"/>${r.map((cell, j) => `<text x="${cols[j]}" y="${y}">${esc(cell)}</text>`).join('')}</g>`;
  }).join('');

  const info = [['LIFTOFF MASS', mass(v.mass)], ['LIFTOFF THRUST', force(v.sl)], ['DELTA-V', `${num(v.dv)} m/s`], ['STABILITY', `${a.margin.toFixed(2)} DIA`], ['EST. COST', `$${num(v.cost)} M`], ['SCALE', `1 : ${num(3780 / k)}`]];
  const grid = [];
  for (let i = 0; i < 16; i++) grid.push(`<text x="${64 + i * 84}" y="24" text-anchor="middle">${i + 1}</text>`);
  'ABCDEFGH'.split('').forEach((l, i) => grid.push(`<text x="16" y="${80 + i * 96}" text-anchor="middle">${l}</text>`));

  return `
    <svg class="sheet" viewBox="0 0 ${W} ${H}" role="img" aria-label="Engineering drawing of ${esc(v.design.name)}">
      <defs><pattern id="minor" width="14" height="14" patternUnits="userSpaceOnUse"><path d="M14 0H0V14" class="minor"/></pattern>
        <pattern id="major" width="70" height="70" patternUnits="userSpaceOnUse"><rect width="70" height="70" fill="url(#minor)"/><path d="M70 0H0V70" class="major"/></pattern></defs>
      <rect width="${W}" height="${H}" class="paper"/><rect x="30" y="34" width="1340" height="756" fill="url(#major)"/>
      <rect class="border" x="30" y="34" width="1340" height="756"/>
      <g class="zones">${grid.join('')}</g>
      <text class="view-name" x="50" y="66">VIEW A · SIDE ELEVATION, CUTAWAY</text>
      <path class="center" d="M${ox - 20} ${cy}H${ox + v.length * k + 20}"/>
      ${out.join('')}
      <text class="view-name" x="50" y="558">VIEW B · AFT</text>${aft.join('')}
      <g class="bom">${bom}</g>
      <g class="titleblock">
        <rect x="970" y="560" width="400" height="230"/><path d="M970 610H1370M970 642H1370"/>
        <text class="tb-name" x="984" y="594">${esc(v.design.name.toUpperCase())}</text>
        <text x="984" y="631">LIFTOFF LAB · DWG LL-${String(Math.round(v.mass) % 10000).padStart(4, '0')} · REV A</text>
        ${info.map(([key, val], i) => `<text class="tb-key" x="${984 + (i % 2) * 200}" y="${666 + Math.floor(i / 2) * 46}">${key}</text><text class="tb-val" x="${984 + (i % 2) * 200}" y="${686 + Math.floor(i / 2) * 46}">${val}</text>`).join('')}
      </g>
    </svg>`;
}
