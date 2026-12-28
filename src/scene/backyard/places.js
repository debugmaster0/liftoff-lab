import * as THREE from 'three';
import dayURL from '../../assets/earth-day.jpg';

const std = (color, roughness = 0.9) => new THREE.MeshStandardMaterial({ color, roughness });
const rand = (i) => {
  const x = Math.sin(i * 91.7) * 43758.5453;
  return x - Math.floor(x);
};

export function label(text, height = 1, color = '#ffffff') {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 64;
  const g = c.getContext('2d');
  g.font = '700 34px "B612 Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#06172ecc';
  const w = Math.min(506, g.measureText(text).width + 22);
  g.fillRect(256 - w / 2, 8, w, 48);
  g.fillStyle = color;
  g.fillText(text, 256, 33);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, fog: false }));
  s.scale.set(height * 8, height, 1);
  return s;
}

function ground(colors, size, repeat) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = colors[0];
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = colors[1 + (i % (colors.length - 1))];
    g.globalAlpha = 0.25 + 0.4 * rand(i + 0.3);
    g.fillRect(rand(i) * 256, rand(i + 0.7) * 256, 1 + rand(i + 0.1) * 4, 1 + rand(i + 0.2) * 4);
  }
  const map = new THREE.CanvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeat, repeat);
  map.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial({ map, roughness: 1 }));
  m.rotation.x = -Math.PI / 2;
  return m;
}

function tree(g, x, z, h) {
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(h * 0.04, h * 0.06, h * 0.5, 7), std(0x6b4a32));
  trunk.position.set(x, h * 0.25, z);
  g.add(trunk);
  for (let i = 0; i < 3; i++) {
    const top = new THREE.Mesh(new THREE.IcosahedronGeometry(h * (0.3 - i * 0.05), 1), std([0x3f6b35, 0x4d7c3f, 0x5a8a48][i]));
    top.position.set(x + (i - 1) * h * 0.1, h * (0.58 + i * 0.14), z + (i % 2) * h * 0.08);
    g.add(top);
  }
}

// A pole with signs, so height means something.
function ruler(g, x, z, top, step, size, text = (v) => `${v} m`) {
  const pole = new THREE.Mesh(new THREE.BoxGeometry(size * 0.07, top, size * 0.07), std(0xf2a33a));
  pole.position.set(x, top / 2, z);
  g.add(pole);
  for (let v = step; v <= top; v += step) {
    const s = label(text(v), size);
    s.position.set(x - size * 1.9, v, z);
    g.add(s);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(size * 1.2, size * 0.06, size * 0.06), std(0xf2a33a));
    bar.position.set(x, v, z);
    g.add(bar);
  }
}

function person(g, x, z, shirt) {
  const box = (w, h, d, y, color) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), std(color));
    m.position.set(x, y, z);
    g.add(m);
  };
  box(0.26, 0.7, 0.18, 0.35, 0x2c3e57);
  box(0.38, 0.6, 0.22, 1, shirt);
  box(0.22, 0.24, 0.22, 1.45, 0xc99a76);
  box(0.24, 0.05, 0.05, 1.48, 0xf2e45a); // safety glasses
}

function yard() {
  const g = new THREE.Group();
  g.add(ground(['#5d8a45', '#4b763a', '#6d9a50', '#7aa65c'], 3000, 500));
  const box = (w, h, d, x, y, z, color) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), std(color));
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };
  box(9, 5.4, 7, -9, 2.7, -13, 0xd8cbb0);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(7.6, 2.8, 4), std(0x7a3b32));
  roof.position.set(-9, 6.8, -13);
  roof.rotation.y = Math.PI / 4;
  roof.scale.z = 0.8;
  g.add(roof);
  box(1.2, 2.2, 0.1, -8, 1.1, -9.46, 0x5a4030);
  for (const x of [-11.6, -6]) box(1.4, 1.3, 0.1, x, 3.3, -9.46, 0x9cc3d8);
  box(3, 0.06, 9, -8, 0.03, -5, 0x8d8d88);
  for (let i = 0; i < 30; i++) box(0.12, 1.4, 0.05, -3.2 + i * 0.55, 0.7, -8.5, 0xc9a77c);
  box(16.5, 0.12, 0.06, 4.8, 1.1, -8.46, 0xb8946a);
  for (let i = 0; i < 26; i++) tree(g, -36 + i * 3.2 + rand(i) * 2, -20 - rand(i + 5) * 14, 4 + rand(i + 9) * 5);
  tree(g, 7, -5.5, 4.5);
  person(g, -2.4, -1.6, 0xc8372d);
  person(g, -3.1, -2.3, 0x2a78d6);
  // In the plane of flight, so the signs line up with the bottle.
  ruler(g, 2.1, 0, 125, 5, 0.28);
  return g;
}

function field() {
  const g = new THREE.Group();
  g.add(ground(['#7f8f4e', '#6b7c40', '#93a25e', '#a3a56a'], 20000, 900));
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * Math.PI * 2;
    const r = 140 + rand(i) * 90;
    tree(g, Math.cos(a) * r, Math.sin(a) * r, 9 + rand(i + 3) * 9);
  }
  ruler(g, 9, 0, 800, 50, 1.1);
  const goal = new THREE.Mesh(new THREE.TorusGeometry(24, 0.7, 8, 48).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xf2a33a }));
  goal.position.y = 500;
  g.add(goal);
  person(g, -6, -3, 0xf2a33a);
  person(g, -7, -2, 0x35c26b);
  return g;
}

function desert() {
  const g = new THREE.Group();
  g.add(ground(['#c9a875', '#b8935f', '#d6b987', '#9c8660'], 120000, 1400));
  for (let i = 0; i < 70; i++) {
    const a = (i / 70) * Math.PI * 2;
    const r = 5000 + rand(i) * 9000;
    const h = 300 + rand(i + 2) * 900;
    const m = new THREE.Mesh(new THREE.ConeGeometry(h * 2.4, h, 6), std(0x8c7460));
    m.position.set(Math.cos(a) * r, h / 2, Math.sin(a) * r);
    g.add(m);
  }
  ruler(g, 260, 0, 30000, 1000, 60, (v) => `${v / 1000} km`);
  for (let i = 0; i < 3; i++) {
    const tent = new THREE.Mesh(new THREE.ConeGeometry(2.6, 2.4, 4), std([0xd9dcdc, 0x2a78d6, 0xc8372d][i]));
    tent.position.set(-22 + i * 6, 1.2, -24);
    g.add(tent);
  }
  person(g, -9, -6, 0xc8372d);
  return g;
}

function drop() {
  const g = new THREE.Group();
  g.add(ground(['#788d58', '#60794a', '#9aa36b', '#557387'], 900000, 160));
  const spot = new THREE.Mesh(new THREE.RingGeometry(3, 3.8, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xf2a33a }));
  spot.position.y = 0.05;
  g.add(spot);
  for (let i = 0; i < 14; i++) tree(g, -30 + i * 5, -16 - rand(i) * 10, 4 + rand(i + 1) * 4);
  person(g, -2, -2, 0x2a78d6);
  return g;
}

function space() {
  const g = new THREE.Group();
  const map = new THREE.TextureLoader().load(dayURL);
  map.colorSpace = THREE.SRGBColorSpace;
  const R = 6000;
  const earth = new THREE.Mesh(new THREE.SphereGeometry(R, 96, 48), new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0x8899aa, roughness: 1 }));
  earth.position.set(50, -R - 390, -1300);
  earth.rotation.set(1.05, 2.3, 0);
  g.add(earth);
  g.userData.earth = earth;
  const pts = [];
  for (let i = 0; i < 1400; i++) {
    const u = rand(i) * 2 - 1;
    const a = rand(i + 0.5) * Math.PI * 2;
    const w = Math.sqrt(1 - u * u);
    pts.push(new THREE.Vector3(Math.cos(a) * w, u, Math.sin(a) * w).multiplyScalar(40000));
  }
  g.add(new THREE.Points(new THREE.BufferGeometry().setFromPoints(pts), new THREE.PointsMaterial({ color: 0xd8e6f2, size: 1.5, sizeAttenuation: false })));
  const lineMat = new THREE.LineBasicMaterial({ color: 0x7fc7e8 });
  g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-20, -0.5, 0), new THREE.Vector3(200, -0.5, 0)]), lineMat));
  for (let m = -10; m <= 180; m++) {
    const tall = m % 10 === 0;
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(m, -0.5, 0), new THREE.Vector3(m, tall ? -0.36 : -0.46, 0)]), lineMat));
    if (tall) {
      const s = label(`${m} m`, 0.16);
      s.position.set(m, -0.7, 0);
      g.add(s);
    }
  }
  const goal = new THREE.Mesh(new THREE.TorusGeometry(0.65, 0.025, 8, 40).rotateY(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xf2a33a }));
  goal.position.x = 100;
  g.add(goal);
  return g;
}

export const PLACES = { yard, field, desert, drop, space };
