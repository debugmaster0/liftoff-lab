import * as THREE from 'three';
import { lathe, noseProfile } from '../geometry.js';
import { BACKYARD, fieldsOf } from '../../backyard/index.js';

const NOSE_SHAPE = { none: 'flat', party: 'cone', ball: 'dome', ogive: 'ogive' };
const NOSE_COLOR = { none: 0xb7c3c9, party: 0xe0502a, ball: 0xd6e84a, ogive: 0xf1f3f4 };
const EDGE = new THREE.LineBasicMaterial({ color: 0x16283a, transparent: true, opacity: 0.5 });
const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, side: THREE.DoubleSide, ...extra });

// Colors come from the same option tables the menus use.
const OPTIONS = Object.fromEntries(BACKYARD.map((c) => [c.id, Object.fromEntries(fieldsOf(c).filter((f) => f.options).map((f) => [f.key, f.options]))]));
const colorOf = (id, key, value) => OPTIONS[id][key][value].color;

function kit() {
  const root = new THREE.Group();
  const shells = [];
  const edges = [];
  const add = (geo, material, { shell = false, edge = true, parent = root } = {}) => {
    const m = new THREE.Mesh(geo, material);
    parent.add(m);
    if (shell) shells.push(m);
    if (edge) {
      const line = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), EDGE.clone());
      m.add(line);
      edges.push(line);
    }
    return m;
  };
  return { root, shells, edges, add };
}

function fins(add, parent, { count, size, d, tail, color }) {
  if (!count) return;
  const s = size * d;
  const shape = new THREE.Shape([[0, 0], [s, -0.15 * s], [s, 0.3 * s], [0, 1.05 * s]].map(([x, y]) => new THREE.Vector2(x, y)));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: d * 0.035, bevelEnabled: false });
  geo.translate((d / 2) * 0.97, tail, -d * 0.018);
  for (let i = 0; i < count; i++) add(geo, std(color), { parent }).rotation.y = (i / count) * Math.PI * 2;
}

function bottle(id, d, r) {
  const { root, shells, edges, add } = kit();
  const f = r.frame;
  const R = f.d / 2;
  const top = f.len;
  add(lathe([[0.013, 0], [0.014, 0.022], [0.016, 0.035], [R * 0.6, top * 0.2], [R * 0.97, top * 0.3], [R, top * 0.36], [R, top * 0.95], [R * 0.88, top]], 40), std(0xbfe9df, { transparent: true, opacity: 0.28, depthWrite: false }));
  add(new THREE.CylinderGeometry(R * 1.004, R * 1.004, top * 0.2, 40, 1, true), std(id === 'fizz' ? 0xc8372d : 0x2466b8, { transparent: true, opacity: 0.85 })).position.y = top * 0.72;
  const color = id === 'fizz' ? colorOf(id, 'drink', d.drink) : colorOf(id, 'liquid', d.liquid);
  const geo = lathe([[0.001, 0.003], [0.012, 0.02], [R * 0.56, top * 0.2], [R * 0.92, top * 0.32], [R * 0.93, top * 0.93], [0.001, top * 0.93]], 32);
  const liquid = add(geo, std(color, { transparent: true, opacity: 0.82, roughness: 0.15 }), { edge: false });
  if (id === 'fizz') {
    const mint = std(d.drop === 'marble' ? 0x5fb3e8 : d.drop === 'fruit' ? 0xee6aa0 : 0xf3f3ea);
    for (let i = 0; i < d.count; i++) {
      const m = add(new THREE.SphereGeometry(0.009, 10, 6), mint, { edge: false });
      m.scale.y = 0.5;
      m.position.set(Math.cos(i * 2.4) * R * 0.6, top * (0.3 + (i % 4) * 0.07), Math.sin(i * 2.4) * R * 0.6);
    }
  }
  const nose = noseProfile(NOSE_SHAPE[d.nose], R * 1.01, Math.max(0.02, f.noseLen));
  add(lathe(nose, 36), std(NOSE_COLOR[d.nose]), { shell: true }).position.y = top;
  if (d.ballast) add(new THREE.SphereGeometry(0.016 + d.ballast / 9000, 16, 10), std(0x8a5a3c), { edge: false }).position.y = top + f.noseLen * 0.4;
  fins(add, root, { count: d.fins, size: d.finSize, d: f.d, tail: 0.005, color: 0xc89b62 });
  const level = (left) => {
    const k = Math.max(0.002, (d.fill / 100) * left);
    liquid.scale.y = k;
    liquid.visible = k > 0.01;
  };
  return { root, shells, edges, level, height: f.length, radius: R, nozzle: 0.013 };
}

function tube(id, d, r) {
  const { root, shells, edges, add } = kit();
  const f = r.frame;
  const R = f.d / 2;
  const L = f.length - f.noseLen;
  add(new THREE.CylinderGeometry(R, R, L, 36, 1, true), std(colorOf(id, 'tube', d.tube)), { shell: true }).position.y = L / 2;
  add(new THREE.CylinderGeometry(R * 1.01, R * 1.01, L * 0.06, 36, 1, true), std(0xc8372d), { shell: true, edge: false }).position.y = L * 0.82;
  add(lathe(noseProfile(NOSE_SHAPE[d.nose], R, Math.max(0.01, f.noseLen)), 36), std(NOSE_COLOR[d.nose]), { shell: true }).position.y = L;
  if (id === 'candy') {
    add(new THREE.CylinderGeometry(R * 0.62, R * 0.62, f.motorLen, 20), std(0xf0a6cc)).position.y = f.motorLen / 2;
  } else {
    add(new THREE.CylinderGeometry(R * 0.78, R * 0.78, f.grainLen, 24), std(colorOf(id, 'fuel', d.fuel))).position.y = 0.12 + f.grainLen / 2;
    add(new THREE.CylinderGeometry(R * 0.88, R * 0.88, f.tankLen, 24), std(colorOf(id, 'ox', d.ox), { metalness: 0.4 })).position.y = 0.25 + f.grainLen + f.tankLen / 2;
  }
  if (d.chute) add(new THREE.CylinderGeometry(R * 0.7, R * 0.7, Math.min(L * 0.14, f.d * 1.5), 16), std(0xe0502a), { edge: false }).position.y = L * 0.92;
  if (d.payload) add(new THREE.BoxGeometry(R, R, R), std(0xd4a53c)).position.y = L + f.noseLen * 0.2;
  add(lathe([[R * 0.48, -R * 0.5], [R * 0.25, 0], [R * 0.5, R * 0.2]], 20), std(0x5e666d, { metalness: 0.7 }));
  fins(add, root, { count: d.fins, size: d.finSize, d: f.d, tail: 0.01, color: 0xc8372d });
  return { root, shells, edges, height: f.length, radius: R, nozzle: R * 0.4 };
}

function capsule(id, d) {
  const { root, shells, edges, add } = kit();
  const R = 0.125;
  const none = d.shield === 'none';
  const shield = std(colorOf(id, 'shield', d.shield), { roughness: 0.9 });
  const thick = none ? 0.004 : 0.006 + d.thick / 220;
  let height = 0.3;
  if (d.shape === 'ball') {
    add(new THREE.SphereGeometry(R, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), std(0xe8ecee), { shell: true }).position.y = R;
    add(new THREE.SphereGeometry(R + thick, 28, 14, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), shield).position.y = R;
    height = 2 * R;
  } else if (d.shape === 'dart') {
    add(lathe([[0.002, -thick], [R * 0.55, 0.2], [R * 0.6, 0.3]], 28), shield);
    add(new THREE.CylinderGeometry(R * 0.6, R * 0.6, 0.14, 28, 1, true), std(0xe8ecee), { shell: true }).position.y = 0.37;
    height = 0.44;
  } else {
    add(lathe([[0.001, -thick], [R * 0.6, 0.012 - thick], [R, 0.045], [0.001, 0.03]], 36), shield);
    add(lathe([[R, 0.045], [R * 0.42, 0.22], [0.001, 0.24]], 36), std(0xe8ecee), { shell: true });
    height = 0.24;
  }
  const egg = add(new THREE.SphereGeometry(0.04, 20, 14), std(0xf2dfc2), { edge: false });
  egg.scale.y = 1.3;
  egg.position.y = height * 0.5;
  if (d.padding !== 'none') {
    const pad = std({ towel: 0xf4f4f4, cereal: 0xd7a548, bubble: 0xbfe0ee, foam: 0xf0d060 }[d.padding]);
    for (let i = 0; i < 14; i++) add(new THREE.SphereGeometry(0.019, 8, 6), pad, { edge: false }).position.set(Math.cos(i * 2.4) * 0.052, height * 0.5 + ((i % 4) - 1.5) * 0.025, Math.sin(i * 2.4) * 0.052);
  }
  return { root, shells, edges, height, radius: R, egg, fit: 0.4 };
}

function cubesat(id, d) {
  const { root, shells, edges, add } = kit();
  const wide = d.size > 3 ? 0.2 : 0.1;
  const deep = d.size > 6 ? 0.2 : 0.1;
  const long = Math.max(0.1, Math.ceil(d.size / ((wide * deep) / 0.01)) * 0.1);
  add(new THREE.BoxGeometry(long, wide, deep), std(0xc9a345, { metalness: 0.6 }), { shell: true });
  const r = Math.min(wide, deep) * 0.36;
  const len = Math.min(long * 0.9, 0.02 + d.tank / 3000);
  const tank = add(new THREE.CylinderGeometry(r, r, len, 20), std(colorOf(id, 'prop', d.prop), { metalness: 0.3 }));
  tank.rotation.z = Math.PI / 2;
  for (const side of [-1, 1]) {
    add(new THREE.BoxGeometry(long * 0.9, 0.006, 0.26), std(0x1c3f8c, { metalness: 0.4 })).position.set(0, 0, side * (deep / 2 + 0.14));
    const n = add(new THREE.ConeGeometry(0.018, 0.035, 14, 1, true), std(0x5e666d, { metalness: 0.7 }));
    n.position.x = side * (long / 2 + 0.016);
    n.rotation.z = side * (Math.PI / 2);
  }
  return { root, shells, edges, height: Math.max(0.36, long), radius: 0.3, long, centred: true, fit: Math.max(0.6, long) };
}

export function buildCraft(id, d, r) {
  const build = { fizz: bottle, water: bottle, candy: tube, hybrid: tube, drop: capsule, nudge: cubesat }[id];
  return build(id, d, r);
}
