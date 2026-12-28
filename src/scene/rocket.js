import * as THREE from 'three';
import { lathe, noseProfile, engineLayout } from './geometry.js';

const CAP = Math.PI;

// Builds the rocket from the same dimensions the physics uses. Origin is the tail, +Y is toward the nose.
export function buildRocket(v, { edges = false } = {}) {
  const L = v.length;
  const y = (x) => L - x;
  const root = new THREE.Group();
  const parts = [];
  const engines = [];
  const edgeMat = new THREE.LineBasicMaterial({ color: 0x14222e, transparent: true, opacity: 0.55 });

  const mat = (color, metal = 0.15, rough = 0.45, extra = {}) => new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: rough, side: THREE.DoubleSide, ...extra });
  const mesh = (parent, geo, material, { internal = false, outline = true, angle = 28 } = {}) => {
    const m = new THREE.Mesh(geo, material);
    m.userData.internal = internal;
    parent.add(m);
    if (edges && outline) {
      const line = new THREE.LineSegments(new THREE.EdgesGeometry(geo, angle), edgeMat);
      line.userData.edge = true;
      m.add(line);
    }
    return m;
  };
  const part = (id, sel, explode, lateral = [0, 0]) => {
    const group = new THREE.Group();
    root.add(group);
    const p = { id, sel, group, explode, lateral };
    parts.push(p);
    return p;
  };
  const dark = () => mat(0x252b31, 0.4, 0.5);

  function bells(p, stage, tailY, maxR, owner, center = [0, 0]) {
    const e = stage.eng;
    const rt = e.dThroat / 2;
    const re = e.dExit / 2;
    const bell = Math.max(0.15, e.length - Math.min(1.2, e.dThroat * 2.2));
    const pts = [];
    for (let i = 0; i <= 10; i++) {
      const k = i / 10;
      pts.push([re + (rt - re) * (1 - Math.sqrt(1 - k * k * 0.999)), tailY + k * bell]);
    }
    const head = Math.min(stage.gap * 0.95, e.length + 0.2);
    pts.push([rt * 1.7, tailY + bell + (head - bell) * 0.4], [rt * 1.7, tailY + head], [0, tailY + head]);
    const geo = lathe(pts, stage.cfg.n > 8 ? 14 : 28);
    const material = mat(stage.cfg.cool === 'regen' ? 0x7c6a58 : stage.cfg.cool === 'ablat' ? 0x54402f : 0x5e666d, 0.75, 0.35);
    for (const [ex, ez] of engineLayout(stage.cfg.n, e.dExit * 1.04, Math.max(e.dExit / 2, maxR - e.dExit / 2))) {
      const m = mesh(p.group, geo, material, { angle: 50 });
      m.position.set(ex + center[0], 0, ez + center[1]);
      engines.push({ part: p, owner, x: ex + center[0], z: ez + center[1], y: tailY, r: re, flame: stage.prop.flame, solid: stage.solid, works: stage.prop.works });
    }
  }

  function fins(p, stage, tailY, radius, center = [0, 0]) {
    const { fins: n, finSize, d } = stage.cfg;
    if (!n) return;
    const span = finSize * d;
    const cr = span * 1.1;
    const shape = new THREE.Shape([[0, 0], [span, -0.1 * span], [span, 0.3 * span], [0, cr]].map(([a, b]) => new THREE.Vector2(a, b)));
    const thick = Math.max(0.03, d * 0.025);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false });
    geo.translate(radius * 0.98, tailY, -thick / 2);
    const material = mat(0xc8372d, 0.1, 0.5);
    for (let i = 0; i < n; i++) {
      const m = mesh(p.group, geo, material);
      m.rotation.y = (i / n) * Math.PI * 2;
      m.position.set(center[0], 0, center[1]);
    }
  }

  function internals(p, stage, topY, botY, rTop, rBot, center = [0, 0]) {
    const h = topY - botY;
    const r = Math.min(rTop, rBot) * 0.9;
    const add = (geo, color, at) => {
      const m = mesh(p.group, geo, mat(color, 0.1, 0.6), { internal: true, angle: 40 });
      m.position.set(center[0], at, center[1]);
    };
    const { prop, cfg } = stage;
    if (stage.solid) {
      add(lathe([[r * 0.28, 0], [r, 0], [r, h * 0.95], [r * 0.28, h * 0.95], [r * 0.28, 0]], 32), prop.fuel.color, botY + h * 0.025);
      return;
    }
    const tank = (lo, hi, color) => {
      const H = hi - lo;
      const dome = Math.min(r * 0.5, H / 2);
      const pts = [];
      for (let i = 0; i <= 6; i++) { const a = (i / 6) * Math.PI / 2; pts.push([r * Math.sin(a), dome - dome * Math.cos(a)]); }
      for (let i = 6; i >= 0; i--) { const a = (i / 6) * Math.PI / 2; pts.push([r * Math.sin(a), H - dome + dome * Math.cos(a)]); }
      add(lathe(pts, 32), color, lo);
    };
    if (prop.mono) return tank(botY + h * 0.02, topY - h * 0.02, prop.fuel.color);
    const ov = cfg.mr / prop.ox.rho;
    const k = Math.min(0.92, Math.max(0.08, ov / (ov + 1 / prop.fuel.rho)));
    const split = botY + h * (1 - k);
    tank(botY + h * 0.01, split - h * 0.006, prop.fuel.color);
    tank(split + h * 0.006, topY - h * 0.01, prop.ox.color);
    add(new THREE.CylinderGeometry(r * 0.08, r * 0.08, h * (1 - k) + stage.gap * 0.4, 10), 0x9aa7b1, split - (h * (1 - k) + stage.gap * 0.4) / 2);
  }

  // Stages
  v.stages.forEach((s, i) => {
    const p = part(`stage:${i}`, `stage:${i}`, i);
    const { body, cfg } = s;
    const color = new THREE.Color(s.mat.color);
    const skin = mat(color, cfg.mat === 'steel' || cfg.mat === 'ti' ? 0.7 : 0.12, 0.38);
    const seg = body.sides || 48;
    const k = body.sides === 4 ? Math.SQRT2 : 1;
    const top = y(s.tankTop);
    const bot = y(s.tankEnd);
    let profile;
    if (body.mid) profile = [1, 0.94, 0.8, 0.72, 0.7, 0.72, 0.8, 0.94, 1].map((f, j, a) => [cfg.d / 2 * f, bot + ((top - bot) * j) / (a.length - 1)]);
    else if (cfg.body === 'flare') profile = [[s.base / 2, bot], [cfg.d / 2, bot + (top - bot) * 0.3], [cfg.d / 2, top]];
    else profile = [[(cfg.d / 2) * k, bot], [(s.top / 2) * k, top]];
    const shell = mesh(p.group, lathe(profile, seg), skin);
    if (body.sides) shell.rotation.y = Math.PI / body.sides;

    const adapter = mesh(p.group, lathe([[(s.top / 2) * k, top], [s.joinTop / 2, y(s.x0)]], seg), dark());
    if (body.sides) adapter.rotation.y = Math.PI / body.sides;
    mesh(p.group, new THREE.CylinderGeometry((s.base / 2) * 1.003, (s.base / 2) * 1.003, s.gap * 0.55, seg, 1, true), dark()).position.y = bot - s.gap * 0.275;
    mesh(p.group, new THREE.CircleGeometry(s.base / 2, seg).rotateX(CAP / 2), dark(), { outline: false }).position.y = bot - s.gap * 0.3;

    if (!body.mid && !body.sides && cfg.body !== 'flare') {
      const at = (f) => ((cfg.d + (s.top - cfg.d) * f) / 2) * 1.004;
      const band = (a, b, c) => mesh(p.group, lathe([[at(a), bot + (top - bot) * a], [at(b), bot + (top - bot) * b]], 48), mat(c), { outline: false });
      if (i === 0) {
        band(0.86, 0.92, 0x17324d);
        band(0.93, 0.95, 0xc8372d);
      } else band(0.04, 0.1, 0x17324d);
      // Cable raceway
      const rib = mesh(p.group, new THREE.BoxGeometry(cfg.d * 0.06, (top - bot) * 0.92, cfg.d * 0.09), mat(0x8a949c));
      rib.position.set(0, (top + bot) / 2, -(Math.min(cfg.d, s.top) + cfg.d) / 4);
    }
    const above = v.stages[i + 1];
    if (above) {
      // The interstage hides the next engine and leaves with this stage.
      const r = above.base / 2 * 1.006;
      mesh(p.group, lathe([[s.joinTop / 2 * 1.006, y(s.x0)], [r, y(above.tankEnd + above.gap * 0.5)]], seg), mat(0xd4d8db));
    }
    internals(p, s, top, bot, s.top / 2, cfg.d / 2);
    fins(p, s, y(s.finTail), s.base / 2);
    bells(p, s, y(s.x1), (s.base / 2) * 1.12, i);
  });

  // Boosters
  const b = v.boosters;
  if (b) {
    const core = v.stages[0];
    const radius = Math.max(core.cfg.d, core.base, core.top) / 2 + (Math.max(b.top, b.base) / 2) * 1.05;
    for (let i = 0; i < b.count; i++) {
      const a = (i / b.count) * Math.PI * 2;
      const c = [Math.cos(a) * radius, Math.sin(a) * radius];
      const p = part(`booster:${i}`, 'boosters', 0, [Math.cos(a), Math.sin(a)]);
      const skin = mat(b.mat.color);
      const top = y(b.tankTop);
      const bot = y(b.tankEnd);
      const place = (m) => { m.position.x = c[0]; m.position.z = c[1]; return m; };
      place(mesh(p.group, lathe([[b.base / 2, bot], [b.cfg.d / 2, bot + 0.01 + (top - bot) * 0.2], [b.top / 2, top]], b.body.sides || 28), skin));
      place(mesh(p.group, lathe(noseProfile('ogive', b.top / 2, b.noseLen).map(([r, h]) => [r, h + top]), 28), mat(0x17324d)));
      place(mesh(p.group, new THREE.CylinderGeometry((b.base / 2) * 1.01, (b.base / 2) * 1.01, b.gap * 0.55, 28, 1, true), dark())).position.y = bot - b.gap * 0.275;
      place(mesh(p.group, new THREE.CylinderGeometry((b.top / 2) * 1.01, (b.top / 2) * 1.01, b.cfg.d * 0.12, 28, 1, true), mat(0xc8372d), { outline: false })).position.y = top - b.cfg.d * 0.4;
      for (const h of [0.12, 0.88]) {
        const gap = radius * 0.5;
        const strut = mesh(p.group, new THREE.BoxGeometry(gap, 0.12, 0.12), mat(0x55606a, 0.7));
        strut.position.set(Math.cos(a) * (radius - gap / 2), bot + (top - bot) * h, Math.sin(a) * (radius - gap / 2));
        strut.rotation.y = -a;
      }
      internals(p, b, top, bot, b.top / 2, b.base / 2, c);
      fins(p, b, y(b.finTail), b.base / 2, c);
      bells(p, b, y(b.x1), b.base / 2, 'boost', c);
    }
  }

  // Payload stack
  const pay = v.payload;
  const base = y(pay.len);
  const nStages = v.stages.length;
  const noseY = y(pay.noseLen);
  const craft = part('payload', 'payload', nStages + 1);
  const type = pay.type;
  const smH = pay.smDry ? 0.9 + pay.smProp / 9000 : 0;
  const craftBase = base + smH;

  if (pay.smDry) {
    const sm = part('sm', 'payload', nStages);
    const r = Math.min(pay.d / 2 * 0.9, type.d / 2);
    mesh(sm.group, new THREE.CylinderGeometry(r, r, smH * 0.9, 28), mat(0xc7ccd0, 0.6, 0.35)).position.y = base + smH * 0.55;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      mesh(sm.group, new THREE.BoxGeometry(0.22, 0.4, 0.22), dark()).position.set(Math.cos(a) * r, base + smH * 0.7, Math.sin(a) * r);
    }
    mesh(sm.group, new THREE.CylinderGeometry(r * 0.16, r * 0.36, smH * 0.4, 24, 1, true), mat(0x5e666d, 0.8)).position.y = base;
    engines.push({ part: sm, owner: 'sm', x: 0, z: 0, y: base - smH * 0.15, r: r * 0.34, flame: '#ffb08a', works: true });
  }

  const R = type.d / 2;
  const h = type.h;
  if (pay.capsule) {
    const shape = pay.cfg.shape;
    const shell = mat(pay.crew ? 0xd9dde0 : 0xbfc5ca, 0.45, 0.35);
    const shield = mat(pay.shield.color, 0.2, 0.8);
    if (shape === 'sphere') {
      mesh(craft.group, new THREE.SphereGeometry(R, 32, 20, 0, Math.PI * 2, 0, CAP / 2), shell).position.y = craftBase + R;
      mesh(craft.group, new THREE.SphereGeometry(R, 32, 12, 0, Math.PI * 2, CAP / 2, CAP / 2), shield).position.y = craftBase + R;
    } else if (shape === 'sharp') {
      mesh(craft.group, lathe([[0.02, craftBase], [R, craftBase + h * 0.75], [R * 0.55, craftBase + h]]), shield);
      mesh(craft.group, lathe([[R * 0.6, craftBase + h], [0.02, craftBase + h * 1.05]]), shell);
    } else {
      mesh(craft.group, lathe([[0.01, craftBase], [R * 0.6, craftBase + 0.07], [R * 0.97, craftBase + 0.27], [R, craftBase + 0.4]]), shield);
      mesh(craft.group, lathe([[R, craftBase + 0.4], [R * 0.36, craftBase + h * 0.92], [0.01, craftBase + h]]), shell);
      const slant = Math.atan2(R * 0.64, h * 0.92 - 0.4);
      for (let i = 0; i < (pay.crew ? 4 : 1); i++) {
        const a = i * (CAP / 2);
        const w = mesh(craft.group, new THREE.CircleGeometry(0.24, 16), mat(0x101820, 0.9, 0.1));
        const rr = R * 0.7 + 0.03;
        w.position.set(Math.sin(a) * rr, craftBase + 0.4 + (h * 0.92 - 0.4) * 0.46, Math.cos(a) * rr);
        w.rotation.set(-slant, a, 0, 'YXZ');
      }
    }
  } else {
    const foil = mat(0xd4a53c, 0.8, 0.32);
    if (pay.cfg.type === 'lander') {
      mesh(craft.group, new THREE.CylinderGeometry(R * 0.8, R * 0.85, h * 0.5, 8), foil).position.y = craftBase + h * 0.35;
      mesh(craft.group, new THREE.CylinderGeometry(R * 0.3, R * 0.45, h * 0.4, 12), mat(0xd0d5d8, 0.5)).position.y = craftBase + h * 0.8;
    } else {
      mesh(craft.group, new THREE.BoxGeometry(R * 1.15, h * 0.75, R * 1.15), foil).position.y = craftBase + h * 0.4;
      mesh(craft.group, lathe([[0.01, 0], [R * 0.3, 0.06], [R * 0.6, 0.3]], 24), mat(0xeef2f4)).position.y = craftBase + h * 0.78;
    }
    if (pay.shield.rho) mesh(craft.group, lathe([[0.01, craftBase - 0.05], [R * 0.8, craftBase], [R * 0.9, craftBase + 0.12]]), mat(pay.shield.color));
  }
  if (pay.cfg.dock) mesh(craft.group, new THREE.TorusGeometry(R * 0.3, 0.08, 10, 28).rotateX(CAP / 2), mat(0x3c4650, 0.8)).position.y = craftBase + h;
  if (pay.cfg.rcs) {
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      mesh(craft.group, new THREE.BoxGeometry(0.16, 0.22, 0.16), dark(), { outline: false }).position.set(Math.cos(a) * R * 0.8, craftBase + h * 0.38, Math.sin(a) * R * 0.8);
    }
  }
  // Deployables stay folded away until the flight scene shows them.
  const deploy = new THREE.Group();
  craft.group.add(deploy);
  deploy.visible = false;
  if (pay.cfg.power === 'solar') {
    for (const side of [-1, 1]) {
      mesh(deploy, new THREE.BoxGeometry(type.d * 1.5, type.h * 0.5, 0.05), mat(0x1c3f8c, 0.5, 0.25)).position.set(side * type.d * 1.35, craftBase + h * 0.45, 0);
      mesh(deploy, new THREE.BoxGeometry(type.d * 0.4, 0.06, 0.06), dark()).position.set(side * type.d * 0.5, craftBase + h * 0.45, 0);
    }
  }
  const legs = new THREE.Group();
  craft.group.add(legs);
  const footY = base - smH * 0.25 - 0.5;
  if (pay.cfg.legs) {
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const from = new THREE.Vector3(Math.cos(a) * R * 0.8, craftBase + h * 0.3, Math.sin(a) * R * 0.8);
      const to = new THREE.Vector3(Math.cos(a) * R * 1.6, footY, Math.sin(a) * R * 1.6);
      const m = mesh(legs, new THREE.CylinderGeometry(0.07, 0.07, from.distanceTo(to), 8), mat(0xbca868, 0.7));
      m.position.copy(from).add(to).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), from.clone().sub(to).normalize());
      mesh(legs, new THREE.CylinderGeometry(0.28, 0.28, 0.08, 12), dark()).position.copy(to);
    }
  }

  if (pay.hasFairing || pay.capsule) {
    const rf = pay.d / 2;
    const pts = [[rf, base], [rf, noseY], ...noseProfile(pay.cfg.nose, rf, pay.noseLen).map(([r, yy]) => [r, yy + noseY])];
    for (const side of [-1, 1]) {
      const p = part(side < 0 ? 'fairing:a' : 'fairing:b', 'payload', nStages + 1, [side, 0]);
      const geo = new THREE.LatheGeometry(pts.map(([r, yy]) => new THREE.Vector2(Math.max(1e-4, r), yy)), 24, side > 0 ? 0 : Math.PI, Math.PI);
      mesh(p.group, geo, mat(0xeef1f3, 0.12, 0.35));
      mesh(p.group, new THREE.CylinderGeometry(rf * 1.004, rf * 1.004, 0.25, 24, 1, true, side > 0 ? 0 : Math.PI, Math.PI), mat(0xc8372d), { outline: false }).position.y = base + 0.2;
    }
  }
  if (pay.tower) {
    const p = part('tower', 'payload', nStages + 2);
    const H = Math.max(3, pay.d * 1.1);
    const r = pay.d * 0.08;
    mesh(p.group, new THREE.CylinderGeometry(r, r, H * 0.6, 16), mat(0xe4e7ea)).position.y = L + H * 0.62;
    mesh(p.group, new THREE.ConeGeometry(r, H * 0.15, 16), mat(0xc8372d)).position.y = L + H * 0.995;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const truss = mesh(p.group, new THREE.CylinderGeometry(0.06, 0.06, H * 0.5, 6), mat(0xc8372d));
      truss.position.set(Math.cos(a) * r * 1.7, L + H * 0.1, Math.sin(a) * r * 1.7);
      truss.rotation.z = Math.cos(a) * 0.18;
      truss.rotation.x = -Math.sin(a) * 0.18;
    }
  }

  return { root, parts, engines, deploy, legs, craftBase, craftTop: craftBase + h, footY, height: pay.tower ? L + Math.max(3, pay.d * 1.1) : L };
}
