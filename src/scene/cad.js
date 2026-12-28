import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { fullState, aero } from '../sim/vehicle.js';
import { buildRocket } from './rocket.js';
import { dispose } from './geometry.js';

const AMBER = new THREE.Color(0xf2a33a);
const VIEWS = { iso: [1, 0.42, 1], front: [0, 0, 1], side: [1, 0, 0], top: [0, 1, 0.001], bottom: [0, -1, 0.001] };

export class CadView {
  constructor(onPick) {
    this.el = document.createElement('div');
    this.el.className = 'cad-canvas';
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    this.el.append(this.renderer.domElement);
    this.labels = document.createElement('div');
    this.labels.className = 'cad-labels';
    this.el.append(this.labels);
    this.triad = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.triad.setAttribute('class', 'cad-triad');
    this.triad.setAttribute('viewBox', '-40 -40 80 80');
    this.el.append(this.triad);

    this.scene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.55;
    this.scene.add(new THREE.HemisphereLight(0xdfefff, 0x223344, 0.7));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(4, 7, 6);
    this.scene.add(sun);

    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -500, 2000);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.addEventListener('change', () => this.draw());
    this.clip = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);
    this.opts = { style: 'shaded', section: false, explode: 0, dims: true };
    this.selected = null;

    let down = null;
    this.renderer.domElement.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
    this.renderer.domElement.addEventListener('pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
      const sel = this.pick(e);
      if (sel) onPick(sel);
    });
    new ResizeObserver(() => this.resize()).observe(this.el);
  }

  setVehicle(v, refit = false) {
    const old = this.model;
    if (old) {
      this.scene.remove(old.root, this.overlay);
      dispose(old.root);
      dispose(this.overlay);
    }
    this.v = v;
    this.model = buildRocket(v, { edges: true });
    this.scene.add(this.model.root);
    this.overlay = new THREE.Group();
    this.scene.add(this.overlay);
    this.materials = new Map();
    this.model.root.traverse((o) => {
      if (o.isMesh) this.materials.set(o.material, o.userData.internal);
    });
    for (const m of this.materials.keys()) m.userData.base = m.color.clone();
    this.buildOverlay();
    this.applyOptions();
    if (refit || !old || Math.abs(this.fitH - this.model.height) > this.fitH * 0.12) this.fit(refit || !old ? 'iso' : null);
    this.draw();
  }

  buildOverlay() {
    const { v, model } = this;
    const a = aero(v, fullState(v));
    const H = model.height;
    let halfW = v.width / 2;
    if (v.boosters) halfW = v.stages[0].cfg.d / 2 + v.boosters.cfg.d * 1.1;
    const x = halfW + H * 0.06;
    const line = (...pts) => new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(...p))), new THREE.LineBasicMaterial({ color: 0x7fb6dc, transparent: true, opacity: 0.6 }));
    const notes = [];
    const dim = (y0, y1, off, text) => {
      this.overlay.add(line([off, y0, 0], [off, y1, 0], [off - H * 0.012, y0, 0], [off + H * 0.012, y0, 0], [off - H * 0.012, y1, 0], [off + H * 0.012, y1, 0], [off - H * 0.012, y0 - H * 0.006, 0], [off + H * 0.012, y0 + H * 0.006, 0]));
      notes.push({ at: new THREE.Vector3(off, (y0 + y1) / 2, 0), text, cls: 'dim' });
    };
    dim(0, v.length, x + H * 0.08, `${v.length.toFixed(1)} m`);
    v.stages.forEach((s, i) => dim(v.length - s.x1, v.length - s.x0, x, `S${i + 1}  ${(s.x1 - s.x0).toFixed(1)} m / Ø${s.cfg.d.toFixed(1)}`));
    dim(v.length - v.payload.len, v.length, x, `PL  ${v.payload.len.toFixed(1)} m`);
    const left = -(halfW + H * 0.035);
    for (const [key, at] of [['cg', a.cg], ['cp', a.cp]]) {
      const y = v.length - at;
      this.overlay.add(line([0, y, 0], [left, y, 0]));
      notes.push({ at: new THREE.Vector3(left, y, 0), text: key === 'cg' ? '◉ center of mass' : '⊕ center of pressure', cls: key });
    }
    this.notes = notes;
    this.labels.replaceChildren(...notes.map((n) => {
      const el = document.createElement('span');
      el.className = `cad-note ${n.cls}`;
      el.textContent = n.text;
      n.el = el;
      return el;
    }));
  }

  set(opts) {
    Object.assign(this.opts, opts);
    if (!this.model) return;
    this.applyOptions();
    this.draw();
  }

  select(sel) {
    this.selected = sel;
    if (!this.model) return;
    this.applyOptions();
    this.draw();
  }

  applyOptions() {
    const { style, section, explode, dims } = this.opts;
    this.renderer.localClippingEnabled = section;
    for (const p of this.model.parts) {
      const gap = explode * this.v.length * 0.12;
      p.group.position.set(p.lateral[0] * explode * this.v.width * 1.7, p.explode * gap, p.lateral[1] * explode * this.v.width * 1.7);
      const on = this.selected === p.sel;
      p.group.traverse((o) => {
        if (o.userData.edge) o.visible = style !== 'wire' || !o.parent.userData.internal;
        if (o.isLineSegments) o.material.color.set(style === 'shaded' ? 0x14222e : 0x8fd0ff);
        if (!o.isMesh) return;
        const m = o.material;
        const internal = o.userData.internal;
        const faint = !internal && style !== 'shaded';
        o.visible = !internal || section || style === 'xray' || explode > 0.4;
        if (m.transparent !== faint) m.needsUpdate = true;
        m.transparent = faint;
        m.opacity = !faint ? 1 : style === 'wire' ? 0.02 : on ? 0.28 : 0.14;
        m.depthWrite = !faint;
        m.clippingPlanes = section && !internal ? [this.clip] : null;
        m.color.copy(m.userData.base);
        if (on && !internal) m.color.lerp(AMBER, 0.38);
      });
    }
    this.showDims = dims && explode < 0.02;
    this.overlay.visible = this.showDims;
  }

  fit(view) {
    const H = this.model.height + this.opts.explode * this.v.length * 0.12 * (this.v.stages.length + 2);
    this.fitH = this.model.height;
    const target = new THREE.Vector3(0, H / 2, 0);
    const dir = view ? new THREE.Vector3(...VIEWS[view]) : this.camera.position.clone().sub(this.controls.target);
    this.camera.position.copy(target).addScaledVector(dir.normalize(), H * 2);
    this.controls.target.copy(target);
    const end = view === 'top' || view === 'bottom';
    const w = this.el.clientWidth || 800;
    const h = this.el.clientHeight || 600;
    const wide = this.v.width * 3;
    this.camera.zoom = end ? Math.min(w, h) / wide / 1.2 : Math.min((h * 0.84) / H, (w * 0.9) / (wide + H * 0.2));
    this.camera.updateProjectionMatrix();
    this.controls.update();
    this.draw();
  }

  resize() {
    const w = this.el.clientWidth;
    const h = this.el.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    Object.assign(this.camera, { left: -w / 2, right: w / 2, top: h / 2, bottom: -h / 2 });
    this.camera.updateProjectionMatrix();
    if (this.model) this.fit(this.sized ? null : 'iso');
    this.sized = true;
  }

  pick(e) {
    if (!this.model) return null;
    const r = this.el.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.camera);
    for (const hit of ray.intersectObject(this.model.root, true)) {
      if (!hit.object.isMesh || !hit.object.visible) continue;
      let o = hit.object;
      while (o.parent !== this.model.root) o = o.parent;
      return this.model.parts.find((p) => p.group === o).sel;
    }
    return null;
  }

  draw() {
    if (this.pending) return;
    this.pending = requestAnimationFrame(() => {
      this.pending = 0;
      const w = this.el.clientWidth;
      const h = this.el.clientHeight;
      if (!w || !this.model) return;
      this.renderer.render(this.scene, this.camera);
      const used = { dim: [], cg: [], cp: [] };
      for (const n of this.notes) {
        const p = n.at.clone().project(this.camera);
        const x = ((p.x + 1) / 2) * w;
        let y = ((1 - p.y) / 2) * h;
        const peers = n.cls === 'dim' ? used.dim : used.cg;
        for (let i = 0; i < 8 && peers.some(([px, py]) => Math.abs(px - x) < 70 && Math.abs(py - y) < 17); i++) y += 17;
        peers.push([x, y]);
        n.el.hidden = !this.showDims;
        n.el.style.transform = `translate(${x}px, ${y}px) translate(${n.cls === 'dim' ? '6px' : '-100%'}, -50%)`;
      }
      const inv = this.camera.quaternion.clone().invert();
      this.triad.innerHTML = [['X', '#e5645b'], ['Y', '#6fc47c'], ['Z', '#5da3ee']].map(([name, color], i) => {
        const d = new THREE.Vector3().setComponent(i, 27).applyQuaternion(inv);
        return `<path d="M0 0L${d.x} ${-d.y}" stroke="${color}" stroke-width="2"/><text x="${d.x * 1.3}" y="${-d.y * 1.3 + 3}" fill="${color}">${name}</text>`;
      }).join('');
    });
  }
}
