import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { clamp, lerp } from '../../sim/constants.js';
import { dispose, lathe } from '../geometry.js';
import { Puffs, parachutes } from '../effects.js';
import { buildCraft } from './models.js';
import { PLACES, label } from './places.js';

export const SHOTS = { auto: 'Director', spectator: 'Spectator', follow: 'Follow', wide: 'Wide' };

const SKY = new THREE.Color(0x8fb9dd);
const NIGHT = new THREE.Color(0x040a16);
const rand = (i, k = 0) => {
  const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const SPRAY = { diet: [0.5, 0.32, 0.22], regular: [0.46, 0.28, 0.18], flat: [0.5, 0.32, 0.22], lemon: [0.8, 0.92, 0.7], seltzer: [0.85, 0.94, 1], juice: [0.85, 0.64, 0.25] };

// One canvas for both the CAD bench and the flight.
export class BackyardView {
  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'by-canvas';
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(1.5, devicePixelRatio));
    this.el.append(this.renderer.domElement);
    this.scene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.4;
    this.scene.add(new THREE.HemisphereLight(0xdfefff, 0x4a4a3c, 1.1));
    const sun = new THREE.DirectionalLight(0xfff2dc, 1.8);
    sun.position.set(5, 8, 7);
    this.scene.add(sun);
    this.camera = new THREE.PerspectiveCamera(35, 1, 0.05, 200000);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enablePan = false;
    this.controls.addEventListener('change', () => this.mode === 'bench' && this.draw());
    this.spray = new Puffs(520);
    this.spray.points.renderOrder = 2;
    this.scene.add(this.spray.points);
    this.flame = new THREE.Mesh(lathe([[0.01, -1], [0.6, -0.6], [1, -0.2], [0.7, 0]]), new THREE.MeshBasicMaterial({ color: 0xffb04a, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.flame.visible = false;
    this.scene.add(this.flame);
    this.places = {};
    this.shot = 'auto';
    new ResizeObserver(() => this.resize()).observe(this.el);
  }

  // The design on the bench.
  bench(challenge, settings, result, refit) {
    this.mode = 'bench';
    this.challenge = challenge;
    this.settings = settings;
    this.result = result;
    this.clearPlace();
    for (const o of [this.craft?.root, this.marks, this.chute, this.balloon]) {
      if (o) { this.scene.remove(o); dispose(o); }
    }
    this.chute = null;
    this.balloon = null;
    this.spray.begin(1);
    this.spray.commit();
    this.flame.visible = false;

    const craft = buildCraft(challenge.id, settings, result);
    this.craft = craft;
    craft.level?.(1);
    for (const m of craft.shells) {
      m.material.transparent = true;
      m.material.opacity = 0.42;
      m.material.depthWrite = false;
    }
    this.scene.add(craft.root);
    this.marks = new THREE.Group();
    this.scene.add(this.marks);
    this.addMarks(craft, result.frame);
    this.controls.enabled = true;
    const H = craft.height;
    if (refit || !this.benchHeight || Math.abs(H - this.benchHeight) > this.benchHeight * 0.15) {
      this.benchHeight = H;
      const y = craft.centred ? 0 : H / 2;
      this.controls.target.set(0, y, 0);
      const fit = craft.fit || H;
      this.camera.position.set(fit * 1.15, y + fit * 0.5, fit * 1.85);
      this.camera.up.set(0, 1, 0);
      this.camera.fov = 35;
      this.camera.near = 0.01;
      this.camera.updateProjectionMatrix();
      this.controls.update();
    }
    this.draw();
  }

  addMarks(craft, f) {
    const H = craft.height;
    const size = H * 0.06;
    const material = new THREE.LineBasicMaterial({ color: 0x9fd0f0 });
    const line = (...pts) => this.marks.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(...p))), material));
    const note = (text, x, y, color) => {
      const s = label(text, size, color);
      s.position.set(x, y, 0);
      this.marks.add(s);
    };
    const x = craft.radius + H * 0.1;
    if (craft.centred) {
      line([-craft.long / 2, -0.14, 0], [craft.long / 2, -0.14, 0]);
      note(`${(craft.long * 100).toFixed(0)} cm`, 0, -0.18);
      return;
    }
    line([x, 0, 0], [x, H, 0], [x - H * 0.02, 0, 0], [x + H * 0.02, 0, 0], [x - H * 0.02, H, 0], [x + H * 0.02, H, 0]);
    note(H >= 1 ? `${H.toFixed(2)} m` : `${(H * 100).toFixed(0)} cm`, x + size * 1.5, H / 2);
    if (f.cg === undefined) return;
    const left = -craft.radius - H * 0.12;
    const cg = f.length - f.cg;
    const cp = f.length - f.cp;
    const apart = Math.abs(cg - cp) < size ? (size - Math.abs(cg - cp)) / 2 : 0;
    const up = cg >= cp ? 1 : -1;
    line([0, cg, 0], [left, cg + up * apart, 0], [0, cp, 0], [left, cp - up * apart, 0]);
    note('center of mass', left - size * 2.9, cg + up * apart, '#ffd27a');
    note('center of pressure', left - size * 3.7, cp - up * apart, '#8ff0c8');
  }

  clearPlace() {
    if (this.place) this.scene.remove(this.place);
    this.place = null;
    this.scene.background = null;
    this.scene.fog = null;
  }

  launch(settings, result) {
    this.mode = 'flight';
    this.result = result;
    this.settings = settings;
    this.controls.enabled = false;
    this.marks.visible = false;
    const id = this.challenge.place;
    this.clearPlace();
    this.places[id] ??= PLACES[id]();
    this.place = this.places[id];
    this.scene.add(this.place);
    for (const m of this.craft.shells) {
      m.material.transparent = false;
      m.material.opacity = 1;
      m.material.depthWrite = true;
      m.material.needsUpdate = true;
    }
    for (const e of this.craft.edges) e.visible = false;
    if (settings.chute) {
      this.chute = parachutes(Math.max(0.22, this.craft.radius * 3.4));
      this.chute.visible = false;
      this.chute.userData.mains.visible = false;
      this.scene.add(this.chute);
    }
    if (this.challenge.id === 'drop') {
      this.balloon = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshStandardMaterial({ color: 0xf3f0e4, roughness: 0.4 }));
      this.balloon.scale.y = 1.2;
      this.scene.add(this.balloon);
    }
  }

  update(s, clock) {
    const { craft, challenge, result } = this;
    const id = challenge.id;
    const space = id === 'nudge';
    const alt = space ? 0 : s.y;
    this.scene.background = space ? NIGHT : (this.sky ??= new THREE.Color()).copy(SKY).lerp(NIGHT, clamp(alt / 55000, 0, 0.97));
    if (space) this.place.userData.earth.rotation.y = 2.3 + clock * 0.004;

    const root = craft.root;
    let lean = -s.att;
    if (s.chute || id === 'drop') lean = Math.sin(clock * 1.7) * (s.chute ? 0.12 : 0.05);
    const half = craft.height / 2;
    let middle = s.y + half + (id === 'drop' ? 0.03 : 0);
    if (s.landed && id !== 'drop' && !space) {
      // Rockets end up lying on the ground.
      lean = Math.PI / 2;
      middle = craft.radius + 0.03;
    }
    root.rotation.z = space ? 0 : lean;
    // Turn about the middle, so a nose-down rocket does not bury itself.
    if (space) root.position.set(s.x, 0, 0);
    else root.position.set(s.x + Math.sin(lean) * half, middle - Math.cos(lean) * half, 0);
    const burst = s.broken && (id === 'water' || id === 'hybrid' || id === 'candy');
    root.visible = !burst;
    craft.level?.(s.left ?? 1);
    if (craft.egg) craft.egg.material.color.set(s.broken ? 0x6b4526 : 0xf2dfc2);

    if (this.chute) {
      this.chute.visible = !!s.chute && !(s.landed && id !== 'drop');
      this.chute.userData.drogue.visible = true;
      this.chute.position.set(s.x, s.y + craft.height, 0);
      this.chute.rotation.z = lean * 0.6;
    }
    if (this.balloon) {
      const r = 0.6 + s.t * 2.5;
      this.balloon.visible = s.t < 8;
      this.balloon.position.set(s.t * 0.6, result.samples[0].y + 1.7 + s.t * 1.5, 0);
      this.balloon.scale.set(Math.min(r, 1.1), Math.min(r * 1.2, 1.3), Math.min(r, 1.1));
    }

    const burning = s.F !== 0 && (id === 'candy' || id === 'hybrid') && !burst;
    const glowing = id === 'drop' && s.heat > 0.15 && !s.chute;
    this.flame.visible = burning || glowing;
    if (glowing) {
      const r = craft.radius * 1.25;
      this.flame.position.set(s.x, s.y, 0);
      this.flame.rotation.z = Math.PI;
      this.flame.scale.set(r, r * Math.min(6, 2 + s.heat), r);
      this.flame.material.opacity = Math.min(0.8, 0.15 + s.heat / 8);
    } else this.flame.material.opacity = 0.8;
    if (burning) {
      const r = craft.radius;
      this.flame.position.copy(root.position);
      this.flame.rotation.z = root.rotation.z;
      this.flame.scale.set(r * 0.8, r * (9 + Math.sin(clock * 50) * 1.5), r * 0.8);
    }
    this.placeCamera(s, clock);
    this.drawSpray(s);
    this.renderer.render(this.scene, this.camera);
  }

  placeCamera(s, clock) {
    const { craft, challenge, result } = this;
    const cam = this.camera;
    const id = challenge.id;
    const H = craft.height;
    if (id === 'nudge') {
      const wide = this.shot === 'wide';
      cam.position.set(s.x + (wide ? -5 : 0.7), wide ? 3 : 0.45, wide ? 9 : 2.1);
      cam.lookAt(s.x + (wide ? 5 : 0), -0.15, 0);
      cam.fov = 40;
      cam.near = 0.05;
      cam.updateProjectionMatrix();
      return;
    }
    const peak = Math.max(3, result.max?.h ?? 3);
    const at = new THREE.Vector3(s.x, s.y + H * 0.5 + (s.chute ? H : 0), 0);
    let shot = this.shot;
    if (id === 'drop') shot = shot === 'spectator' && s.y > 400 ? 'follow' : shot;
    if (shot === 'auto') {
      if (id === 'fizz' || id === 'water') shot = 'spectator';
      else if (id === 'drop') shot = 'follow';
      else shot = s.y < Math.max(18, H * 12) ? 'spectator' : 'follow';
    }
    let fov = 40;
    if (shot === 'spectator') {
      const small = id === 'fizz' || id === 'water';
      const dist = small ? 9 : Math.max(5, H * 5);
      cam.position.set(-dist * 0.2, small ? 0.75 : 1.3, dist);
      const span = Math.max(H * 3.2 + (s.chute ? 1.5 : 0), small ? Math.min(6, 2 + s.y * 0.17) : s.y * 0.12);
      // Keep the horizon in the picture near the ground.
      at.y = Math.max(at.y, span * 0.3);
      fov = clamp((Math.atan(span / 2 / cam.position.distanceTo(at)) * 360) / Math.PI, 0.3, 62);
    } else if (shot === 'wide') {
      const top = id === 'drop' ? Math.max(20, s.y * 1.1) : peak;
      cam.position.set(top * 0.1, top * 0.4 + 1.7, top * 1.5 + 4);
      at.set(s.x * 0.5, id === 'drop' ? top * 0.5 : top * 0.48, 0);
    } else {
      const d = (s.chute ? H * 4 + craft.radius * 22 : H * 2.5 + craft.radius * 4) + 0.25;
      const a = 0.5 + clock * 0.05;
      cam.position.set(at.x + Math.sin(a) * d, Math.max(0.3, at.y + d * 0.22), Math.cos(a) * d);
    }
    cam.fov = fov;
    // Stretch the near plane with altitude so the distant ground does not shimmer.
    cam.near = clamp(cam.position.distanceTo(at) * 0.05, 0.01, 20);
    cam.lookAt(at);
    cam.updateProjectionMatrix();
  }

  drawSpray(s) {
    const { challenge, result, settings, craft } = this;
    const id = challenge.id;
    const h = this.renderer.domElement.height;
    const p = this.spray;
    p.begin(h / (2 * Math.tan((this.camera.fov * Math.PI) / 360)));
    const S = result.samples;
    if (id === 'nudge' && s.F) {
      const dir = -Math.sign(s.F);
      for (let i = 0; i < 40; i++) {
        const k = (s.t * 2 + rand(i)) % 1;
        p.add(s.x + dir * (craft.long / 2 + k * 0.5), (rand(i, 1) - 0.5) * k * 0.16, (rand(i, 2) - 0.5) * k * 0.16, 0.04 + k * 0.08, 0.85, 0.92, 1, 0.35 * (1 - k));
      }
    }
    if (id === 'fizz' || id === 'water' || id === 'candy' || id === 'hybrid') {
      const liquid = id === 'fizz' || id === 'water';
      const life = liquid ? 1.4 : 5;
      const color = id === 'fizz' ? SPRAY[settings.drink] : id === 'water' ? (settings.liquid === 'oil' ? [0.85, 0.78, 0.4] : [0.75, 0.88, 0.98]) : [0.86, 0.84, 0.8];
      const size = liquid ? 0.08 : craft.radius * 4;
      let n = 0;
      for (let i = this.index(s.t); i >= 0 && n < 420; i--) {
        const e = S[i];
        const age = s.t - e.t;
        if (age > life) break;
        if (!e.F || (liquid && !e.left)) continue;
        if (!liquid && i % 3) continue;
        const dx = Math.sin(e.att);
        const dy = Math.cos(e.att);
        for (let k = 0; k < (liquid ? 4 : 1) && n < 420; k++, n++) {
          const j = i * 7 + k;
          const speed = liquid ? 5 + rand(j) * 5 : 0;
          const spread = (rand(j, 1) - 0.5) * (liquid ? 1.6 : 1) * age;
          const y = Math.max(0.04, e.y + (e.vy * 0.4 - dy * speed) * age - (liquid ? 4.9 : -0.3) * age * age - (liquid ? 0 : craft.radius));
          p.add(e.x + (e.vx * 0.4 - dx * speed) * age + spread, y, (rand(j, 2) - 0.5) * (0.15 + age), size * (1 + age * (liquid ? 2 : 1.5)), color[0], color[1], color[2], (liquid ? 0.55 : 0.4) * (1 - age / life));
        }
      }
    }
    if (s.broken) {
      const first = S.find((e) => e.broken);
      const age = s.t - first.t;
      if (age >= 0 && age < 3 && id !== 'nudge') {
        for (let i = 0; i < 90; i++) {
          const k = (1 - Math.exp(-age * 3)) * (1 + craft.height) * (0.5 + rand(i));
          const a = rand(i, 1) * Math.PI * 2;
          p.add(s.x + Math.cos(a) * k, Math.max(0.04, s.y + (rand(i, 2) - 0.35) * k * 2), Math.sin(a) * k, craft.height * 0.3, 0.75, 0.7, 0.65, 0.6 * (1 - age / 3));
        }
      }
    }
    p.commit();
  }

  index(t) {
    const a = this.result.samples;
    let lo = 0;
    let hi = a.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (a[mid].t <= t) lo = mid; else hi = mid - 1;
    }
    return lo;
  }

  sample(t) {
    const S = this.result.samples;
    const i = this.index(t);
    const a = S[i];
    const b = S[Math.min(i + 1, S.length - 1)];
    const k = b.t > a.t ? clamp((t - a.t) / (b.t - a.t), 0, 1) : 0;
    return { ...a, t, x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), vx: lerp(a.vx, b.vx, k), vy: lerp(a.vy, b.vy, k) };
  }

  resize() {
    const w = this.el.clientWidth;
    const h = this.el.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.mode === 'bench') this.draw();
  }

  draw() {
    if (this.pending) return;
    this.pending = requestAnimationFrame(() => {
      this.pending = 0;
      if (this.mode === 'bench') this.renderer.render(this.scene, this.camera);
    });
  }
}
