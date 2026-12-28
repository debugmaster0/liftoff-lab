import * as THREE from 'three';

// Launch complex and space station, built from simple solids.
const std = (color, metalness = 0.2, roughness = 0.6) => new THREE.MeshStandardMaterial({ color, metalness, roughness });

function helper(group) {
  const box = new THREE.BoxGeometry(1, 1, 1);
  const cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 16);
  return {
    box(w, h, d, material, x, y, z) {
      const m = new THREE.Mesh(box, material);
      m.scale.set(w, h, d);
      m.position.set(x, y, z);
      group.add(m);
      return m;
    },
    cyl(d, h, material, x, y, z) {
      const m = new THREE.Mesh(cyl, material);
      m.scale.set(d, h, d);
      m.position.set(x, y, z);
      group.add(m);
      return m;
    },
  };
}

// Ground level is y = 0 and the rocket stands on a deck at y = DECK.
export const DECK = 6;

export function launchPad(height, width) {
  const g = new THREE.Group();
  const { box, cyl } = helper(g);
  const concrete = std(0x85837d, 0, 0.95);
  const steel = std(0x66717a, 0.6);
  const red = std(0xa44a35, 0.4);
  const white = std(0xd9dcdc, 0.3);
  const w = Math.max(14, width * 2.5);
  const gap = Math.max(2.6, width * 0.8);

  box(w * 2.3, 1, w * 2.3, concrete, 0, 0.2, 0);
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) box(w * 0.3, DECK - 1, w * 0.3, concrete, x * w * 0.42, (DECK + 1) / 2, z * w * 0.42);
    box(w * 0.28, 1, w, steel, x * (w * 0.36), DECK - 0.5, 0);
  }
  box(w * 0.2, 0.5, w * 1.6, concrete, 0, 0.75, 0);

  const side = Math.max(3.5, Math.min(9, height * 0.09));
  const tx = -(width / 2 + gap + side / 2 + 1.5);
  const th = height * 1.05 + DECK;
  const post = side * 0.07;
  for (const a of [-1, 1]) for (const b of [-1, 1]) box(post, th, post, red, tx + (a * side) / 2, th / 2, (b * side) / 2);
  const floors = Math.min(22, Math.ceil(th / side));
  for (let i = 1; i <= floors; i++) {
    const y = (i / floors) * th;
    for (const a of [-1, 1]) {
      box(side, post * 0.8, post * 0.8, red, tx, y, (a * side) / 2);
      box(post * 0.8, post * 0.8, side, red, tx + (a * side) / 2, y, 0);
      const brace = box(Math.hypot(side, th / floors), post * 0.5, post * 0.5, steel, tx, y - th / floors / 2, (a * side) / 2);
      brace.rotation.z = (i % 2 ? 1 : -1) * Math.atan2(th / floors, side);
    }
  }
  box(side * 0.5, th, side * 0.5, steel, tx, th / 2, 0);
  cyl(0.35, th * 0.16, white, tx, th * 1.08, 0);
  const arms = [];
  for (const f of [0.45, 0.75, 0.93]) {
    const pivot = new THREE.Group();
    pivot.position.set(tx + side / 2, DECK + height * f, 0);
    const len = gap + 1.5;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(len, side * 0.22, side * 0.2), steel);
    arm.position.x = len / 2;
    pivot.add(arm);
    g.add(pivot);
    arms.push(pivot);
  }
  // Lightning masts
  for (const [x, z] of [[-1, -1], [1, -1], [1.2, 0.9]]) {
    const px = x * w * 2.1;
    const pz = z * w * 1.9;
    cyl(0.9, th, steel, px, th / 2, pz);
    cyl(0.3, th * 0.25, white, px, th * 1.12, pz);
  }
  // Tank farm, assembly hall and roads
  for (let i = 0; i < 4; i++) cyl(9, 7, white, -w * 3 - 14, 4, -30 + i * 15);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(8, 20, 12), white);
  ball.position.set(w * 3 + 18, 11, -70);
  g.add(ball);
  box(90, 95, 70, std(0xb9bcb8), -900, 47, -800);
  box(24, 70, 1, std(0x46525c), -900, 35, -764);
  box(700, 0.3, 12, std(0x3f4143, 0, 1), -350 - w, 0.35, 0);
  box(12, 0.3, 500, std(0x3f4143, 0, 1), -700, 0.4, -250);
  g.userData.arms = arms;
  return g;
}

// A generic modular station.
export function spaceStation() {
  const g = new THREE.Group();
  const { box, cyl } = helper(g);
  const hull = std(0xd8dadd, 0.6, 0.35);
  const gold = std(0xb98a2e, 0.5, 0.3);
  const blue = std(0x223a78, 0.5, 0.3);
  const white = std(0xf1f1ee, 0.1, 0.5);
  const along = cyl(4.4, 26, hull, 13, 0, 0);
  along.rotation.z = Math.PI / 2;
  const cross = cyl(4, 18, hull, 18, 0, 0);
  cross.rotation.x = Math.PI / 2;
  cyl(3.6, 8, hull, 8, 5, 0);
  const port = cyl(1.8, 2, std(0x3a424a, 0.8), -0.5, 0, 0);
  port.rotation.z = Math.PI / 2;
  box(3, 2.4, 84, std(0x9aa1a6, 0.7), 16, 4.5, 0);
  for (const side of [-1, 1]) {
    for (const z of [23, 37]) {
      for (const y of [-1, 1]) {
        box(4.5, 20, 0.15, blue, 16, 4.5 + y * 13, side * z);
        box(0.5, 21, 0.4, gold, 16, 4.5 + y * 13, side * z);
      }
    }
    box(3, 12, 0.2, white, 22, -4, side * 12);
  }
  return g;
}
