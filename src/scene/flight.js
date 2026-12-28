import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { clamp, STATION_ALT, R_E } from '../sim/constants.js';
import { buildRocket } from './rocket.js';
import { dispose } from './geometry.js';
import { World, Ground, localFrame, earthSpin } from './world.js';
import { Plumes, Particles, plasma, parachutes } from './effects.js';
import { launchPad, spaceStation, DECK } from './props.js';

export const CAMERAS = { auto: 'Director', pad: 'Pad', track: 'Tracking', chase: 'Chase', onboard: 'Onboard', wide: 'Wide' };

const LOWER_STRIP = 130;

// Two passes: a far scene in megametres, then a near scene in metres around the craft.
export class FlightScene {
  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'flight-canvas';
    const r = new THREE.WebGLRenderer({ antialias: true });
    this.renderer = r;
    r.autoClear = false;
    this.quality = Math.min(1.5, devicePixelRatio);
    r.setPixelRatio(this.quality);
    this.el.append(r.domElement);
    this.world = new World(r);
    this.scene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(r);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.hemi = new THREE.HemisphereLight(0xcfe4ff, 0x3a3a36, 0.8);
    this.light = new THREE.DirectionalLight(0xfff2dc, 2.4);
    this.flare = new THREE.PointLight(0xffaa55, 0, 0, 2);
    this.scene.add(this.hemi, this.light, this.flare);
    this.ground = new Ground();
    this.particles = new Particles();
    this.station = spaceStation();
    this.scene.add(this.ground.mesh, this.particles.group, this.station);
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.3, 600000);
    this.mode = 'auto';
    this.shot = 'pad';
    this.orbit = { yaw: 0, pitch: 0, zoom: 1 };
    this.bindPointer();
    new ResizeObserver(() => this.resize()).observe(this.el);
  }

  bindPointer() {
    const c = this.renderer.domElement;
    let last = null;
    c.addEventListener('pointerdown', (e) => {
      last = [e.clientX, e.clientY];
      c.setPointerCapture(e.pointerId);
    });
    c.addEventListener('pointermove', (e) => {
      if (!last) return;
      this.orbit.yaw -= (e.clientX - last[0]) * 0.006;
      this.orbit.pitch = clamp(this.orbit.pitch + (e.clientY - last[1]) * 0.004, -0.9, 1.1);
      last = [e.clientX, e.clientY];
    });
    c.addEventListener('pointerup', () => { last = null; });
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.orbit.zoom = clamp(this.orbit.zoom * Math.exp(e.deltaY * 0.001), 0.35, 6);
    }, { passive: false });
  }

  load(replay, { keepView = false } = {}) {
    for (const o of [this.rocket, this.pad]) {
      if (o) { this.scene.remove(o); dispose(o); }
    }
    this.replay = replay;
    const v = replay.vehicle;
    this.model = buildRocket(v);
    this.model.root.traverse((o) => { if (o.userData.internal) o.visible = false; });
    this.plumes = new Plumes(this.model);
    const d = v.payload.type.d;
    this.plasma = plasma();
    this.plasma.scale.setScalar(d / 2);
    this.plasma.position.y = this.model.craftBase + 0.3;
    this.chutes = parachutes(d);
    this.chutes.position.y = this.model.craftTop;
    this.rocket = new THREE.Group();
    this.rocket.add(this.model.root);
    this.model.root.add(this.plasma, this.chutes);
    this.scene.add(this.rocket);
    this.fullWidth = Math.max(v.width, v.boosters ? v.stages[0].cfg.d + 2 * v.boosters.cfg.d : 0);
    this.pad = launchPad(v.length, this.fullWidth);
    this.scene.add(this.pad);
    if (!keepView) {
      this.orbit = { yaw: 0, pitch: 0, zoom: 1 };
      this.mode = 'auto';
      this.focus = null;
    }
    this.resize();
  }

  resize() {
    const w = this.el.clientWidth;
    const h = this.el.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    // Centre shots in the space above the telemetry strip.
    this.camera.setViewOffset(w, h, 0, LOWER_STRIP / 2, w, h);
  }

  setQuality(q) {
    this.quality = q;
    this.renderer.setPixelRatio(q);
    this.resize();
  }

  // The slice of the stack that is still attached, measured from the tail.
  extent(s) {
    const v = this.replay.vehicle;
    const m = this.model;
    const n = v.stages.length;
    let bottom;
    if (s.stage < n) bottom = v.length - v.stages[s.stage].x1;
    else if (v.payload.cfg.legs) bottom = m.footY;
    else if (s.sm) bottom = v.length - v.payload.len - 0.2;
    else bottom = m.craftBase;
    let top = s.tower && v.payload.tower ? m.height : s.fairing ? v.length : m.craftTop;
    if (s.chute) top += v.payload.type.d * (s.chute === 2 ? 6.6 : 3.4);
    return { bottom, top: Math.max(top, bottom + 2) };
  }

  chooseShot(s) {
    if (this.mode !== 'auto') return this.mode;
    const t = s.clock;
    const ev = this.replay.lastEvent(t);
    if (t >= this.replay.destroyedAt) return s.alt < 8000 ? 'track' : 'wide';
    if (t < 2.5 || (s.alt < 40 && Math.abs(s.downrange) < 500)) return t > -7.5 && t < -3.5 ? 'track' : 'pad';
    if (s.body === 'earth' && s.phase === 'ASCENT' && s.stage === 0) {
      if (s.alt < 2500) return 'track';
      if (s.alt < 7000) return 'onboard';
      if (s.alt < 14000) return 'chase';
      if (s.alt < 24000) return 'track';
      if (s.alt < 38000) return 'onboard';
    }
    if (ev && t - ev.t < 7 && ['stage-sep', 'booster-sep', 'fairing', 'docked', 'prox'].includes(ev.id)) return 'chase';
    if (s.phase === 'ASCENT' && s.alt > 140000 && t % 90 < 30) return 'onboard';
    if (!s.th && ['ORBIT', 'COAST', 'PHASING', 'TRANSLUNAR', 'LUNAR ORBIT', 'COMING HOME', 'FAR SIDE'].includes(s.phase)) return 'wide';
    return 'chase';
  }

  update(s, wall, dt) {
    const { replay } = this;
    const v = replay.vehicle;
    const rot = localFrame(s.up);
    this.world.update(s, rot, earthSpin(s.t));
    const day = this.world.day;
    this.hemi.intensity = 0.45 + 0.5 * day;
    this.scene.environmentIntensity = 0.15 + 0.35 * day;
    this.light.position.copy(this.world.sun.value).multiplyScalar(100);
    this.light.intensity = 0.5 + 2 * day;

    const [ux, uy] = s.up;
    const dx = Math.cos(s.att);
    const dy = Math.sin(s.att);
    let lean = Math.atan2(-dx * uy + dy * ux, dx * ux + dy * uy);
    if (s.clock < 0.01 || s.phase === 'PAD' || s.phase === 'IGNITION') lean = 0;
    if (s.chute) lean = Math.sin(wall * 0.9) * 0.04;
    this.rocket.rotation.z = -lean;

    const { bottom, top } = this.extent(s);
    const goal = { mid: (bottom + top) / 2, size: top - bottom };
    if (!this.focus || dt > 0.5) this.focus = { ...goal };
    const k = 1 - Math.exp(-dt * 2.5);
    this.focus.mid += (goal.mid - this.focus.mid) * k;
    this.focus.size += (goal.size - this.focus.size) * k;
    const axis = new THREE.Vector3(Math.sin(lean), Math.cos(lean), 0);
    const nearGround = clamp(1 - s.alt / 400, 0, 1);
    // Near the ground the craft stands on its feet. High up it pivots about its middle.
    const pivot = bottom * nearGround + this.focus.mid * (1 - nearGround);
    this.rocket.position.copy(axis).multiplyScalar(-pivot);
    const centre = axis.clone().multiplyScalar(this.focus.mid - pivot);

    this.updateParts(s);
    this.plumes.update(s, wall, v);

    const heat = s.body === 'earth' && (s.phase === 'ENTRY' || s.phase === 'DESCENT' || s.phase === 'SKIP') ? clamp((s.hf - 6) / 70, 0, 1.4) : 0;
    this.plasma.visible = heat > 0;
    this.plasma.material.uniforms.time.value = wall;
    this.plasma.material.uniforms.heat.value = heat;
    this.chutes.visible = s.chute > 0 && s.clock < replay.destroyedAt;
    this.chutes.userData.drogue.visible = s.chute === 1;
    this.chutes.userData.mains.visible = s.chute === 2;

    const home = s.body === 'earth' && Math.abs(s.downrange) < 40000 && s.alt < 34000;
    // The rocket stands on the deck, so Earth's ground sits one deck below zero altitude.
    const deck = home ? DECK : 0;
    const groundY = -s.alt - deck;
    this.ground.update(s, groundY - 0.05, day, wall);
    this.pad.visible = home;
    this.pad.position.set(-s.downrange, groundY, 0);
    this.pad.userData.arms.forEach((a) => { a.rotation.y = clamp((s.clock + 3.5) / 4, 0, 1) * 1.5; });

    this.updateStation(s);
    const plumeSize = (v.stages[Math.min(s.stage, v.stages.length - 1)].eng.dExit || 2) * 4;
    this.flare.intensity = s.th > 0 ? 90 * plumeSize * (s.alt < 300 && s.body === 'earth' ? 3 : 1) : 0;
    this.flare.position.copy(axis).multiplyScalar(bottom - pivot - plumeSize);

    this.placeCamera(s, wall, { centre, axis, groundY, deck, size: this.focus.size, width: this.fullWidth });
    const h = this.renderer.domElement.height;
    this.particles.update(replay, s, { scale: h / (2 * Math.tan((this.camera.fov * Math.PI) / 360)), width: this.fullWidth, height: v.length, tail: [this.flare.position.x, this.flare.position.y] });
  }

  updateParts(s) {
    const { replay, model } = this;
    const n = replay.vehicle.stages.length;
    const t = s.clock;
    const destroyed = t >= replay.destroyedAt;
    for (const p of model.parts) {
      const key = p.id.startsWith('booster') ? 'booster' : p.id.startsWith('fairing') ? 'fairing' : p.id;
      const at = replay.detached.get(key);
      const gone = at !== undefined && t >= at;
      const g = p.group;
      g.position.set(0, 0, 0);
      g.rotation.set(0, 0, 0);
      let show = !destroyed;
      if (gone) {
        const age = t - at;
        // Discarded hardware drifts off for a few seconds, then is hidden.
        show = show && age < 14 && t < replay.wreckAt;
        if (key === 'booster' || key === 'fairing') {
          const out = age * 3 + age * age * 1.2;
          g.position.set(p.lateral[0] * out, -age * age * (key === 'booster' ? 4 : 2), p.lateral[1] * out);
          g.rotation.set(p.lateral[1] * age * 0.05, 0, -p.lateral[0] * age * 0.05);
        } else if (key === 'tower') {
          g.position.set(age * 4, age * age * 14 + age * 8, 0);
        } else {
          g.position.y = -(age * 2 + age * age * 0.8);
          g.rotation.z = Math.max(0, age - 1.5) * 0.02;
        }
      }
      g.visible = show;
    }
    model.deploy.visible = s.stage >= n && !s.fairing && s.alt > 120000 && !['ENTRY', 'DESCENT', 'SKIP'].includes(s.phase) && (s.sm || !replay.vehicle.payload.smDry);
    model.legs.visible = s.stage >= n && (s.body === 'moon' || s.alt < 3000);
  }

  updateStation(s) {
    const st = this.station;
    const { a0, n } = this.replay.result.station;
    st.visible = false;
    if (this.replay.result.design.mission.target !== 'station' || s.body !== 'earth' || Math.abs(s.alt - STATION_ALT) > 15000) return;
    const a = a0 + n * s.t;
    const r = R_E + STATION_ALT;
    const rx = r * Math.cos(a) - s.x;
    const ry = r * Math.sin(a) - s.y;
    const gap = Math.hypot(rx, ry);
    if (gap > 30000) return;
    st.visible = true;
    const [ux, uy] = s.up;
    st.position.set(-rx * uy + ry * ux + this.focus.size / 2 + 1.6, rx * ux + ry * uy, 0);
    const after = this.replay.events.find((e) => e.id === 'undock');
    if (after && s.t > after.t) st.position.x += (s.t - after.t) * 2;
  }

  placeCamera(s, wall, { centre, axis, groundY, deck, size, width }) {
    const cam = this.camera;
    let shot = this.chooseShot(s);
    const onEarth = s.body === 'earth';
    const padDist = Math.hypot(s.downrange, s.alt);
    if ((shot === 'track' || shot === 'pad') && (!onEarth || padDist > (shot === 'pad' ? 9000 : 75000))) shot = 'chase';
    this.shot = shot;
    const { yaw, pitch, zoom } = this.orbit;
    const H = Math.max(7, size, width * 1.6);
    const look = centre.clone();
    cam.up.set(0, 1, 0);
    let fov = 40;

    if (shot === 'pad') {
      const L = this.replay.vehicle.length;
      const a = 1.12 + yaw;
      cam.position.set(-s.downrange + Math.cos(a) * L * 2.1 * zoom, groundY + Math.max(4, L * (0.16 + pitch)), Math.sin(a) * L * 2.1 * zoom);
      if (s.alt < L * 0.3) look.set(-s.downrange, groundY + deck + L * 0.52, 0);
      fov = 42;
    } else if (shot === 'track') {
      const L = this.replay.vehicle.length;
      const far = Math.max(450, L * 11);
      cam.position.set(-s.downrange - far * 0.35 * Math.cos(yaw), groundY + 14, far * Math.cos(yaw) + far * 0.2 * Math.sin(yaw));
      const dist = cam.position.distanceTo(look);
      fov = clamp((Math.atan(((H * 1.85 + width * 5) * zoom) / 2 / dist) * 360) / Math.PI, 0.05, 55);
      // An operator's hand on a long lens
      const wobble = dist * Math.tan((fov * Math.PI) / 360) * 0.035;
      look.x += Math.sin(wall * 1.3) * wobble;
      look.y += Math.sin(wall * 1.9) * wobble - H * 0.03;
    } else if (shot === 'onboard') {
      const side = new THREE.Vector3(axis.y, -axis.x, 0);
      const off = new THREE.Vector3(0, 0, 1).applyAxisAngle(axis, yaw + 0.6);
      cam.position.copy(centre).addScaledVector(axis, size * 0.28).addScaledVector(off, width * 0.85 + 2);
      look.copy(centre).addScaledVector(axis, -size * 0.75).addScaledVector(off, width * 0.2);
      cam.up.copy(side);
      fov = 68;
    } else {
      const wide = shot === 'wide';
      const high = s.alt > 60000;
      const a = 1.25 + yaw + (wide ? wall * 0.025 : Math.sin(wall * 0.06) * 0.25);
      // Far out, look back down so the planet is in the picture.
      const distant = wide && s.alt > 3e6;
      if (distant) fov = 54;
      const e = clamp((distant ? 1.19 : wide ? 0.32 : high ? 0.27 : 0.08) + pitch, -1.2, 1.35);
      const dist = (H * (wide ? 3.4 : 2) + (this.station.visible && this.station.position.length() < 250 ? 75 : 0)) * zoom;
      cam.position.set(centre.x + Math.cos(a) * Math.cos(e) * dist, centre.y + Math.sin(e) * dist, centre.z + Math.sin(a) * Math.cos(e) * dist);
      if (wide) look.y += dist * 0.06;
      if (s.th > 0) look.addScaledVector(axis, -H * 0.12);
    }
    if (this.ground.mesh.visible) cam.position.y = Math.max(cam.position.y, groundY + 2.5);
    if (s.th > 0 && onEarth && s.alt < 25000 && shot !== 'track') {
      const shake = (1 - s.alt / 25000) * H * 0.002;
      look.x += Math.sin(wall * 53) * shake;
      look.y += Math.sin(wall * 61) * shake;
    }
    cam.fov = fov;
    cam.near = shot === 'track' ? 20 : 0.5;
    cam.lookAt(look);
    cam.updateProjectionMatrix();
  }

  render(s) {
    const r = this.renderer;
    r.setClearColor(0x000000, 1);
    r.clear();
    this.world.render(r, this.camera, s);
    r.clearDepth();
    r.render(this.scene, this.camera);
  }
}
