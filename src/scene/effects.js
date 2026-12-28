import * as THREE from 'three';
import { R_E, W_EFF, clamp } from '../sim/constants.js';
import { air } from '../sim/atmosphere.js';
import { lathe } from './geometry.js';

const NOISE = `
float hash(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }`;

const glowVert = `
varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main(){ vP = position; vec4 mv = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = -normalize(mv.xyz); gl_Position = projectionMatrix * mv; }`;

function plumeMaterial(additive) {
  return new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color() }, time: { value: 0 }, power: { value: 1 } },
    vertexShader: glowVert,
    fragmentShader: `varying vec3 vN, vV, vP; uniform vec3 color; uniform float time, power; ${NOISE}
      void main(){
        float k = clamp(-vP.y, 0., 1.);
        float n = noise(vec3(vP.x * 3., vP.y * 9. + time * 22., vP.z * 3.));
        float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.6);
        float a = sqrt(edge) * pow(1. - k, 1.05) * (.9 + .7 * n) * power;
        vec3 hot = mix(color, vec3(1., .4, .08), smoothstep(.3, 1., k) * .5);
        vec3 c = mix(vec3(1., .98, .9), hot, smoothstep(.02, .45, k + (1. - edge) * .2));
        gl_FragColor = vec4(c, clamp(a, 0., 1.));
      }`,
    transparent: true, depthWrite: false, side: THREE.FrontSide,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}
const PLUME = lathe([[0.02, -1], [0.55, -0.85], [1, -0.55], [1.12, -0.3], [1, -0.1], [0.85, 0]].map(([r, y]) => [r, y]), 20);

export class Plumes {
  constructor(model) {
    this.items = model.engines.map((e) => {
      const group = new THREE.Group();
      group.position.set(e.x, e.y, e.z);
      const outer = new THREE.Mesh(PLUME, plumeMaterial(false));
      const inner = new THREE.Mesh(PLUME, plumeMaterial(true));
      group.add(outer, inner);
      outer.material.uniforms.color.value.set(e.flame);
      inner.material.uniforms.color.value.set(e.flame);
      e.part.group.add(group);
      group.visible = false;
      return { e, group, outer, inner };
    });
    this.model = model;
  }

  update(s, clock, vehicle) {
    const pa = s.body === 'moon' ? 0 : air(s.alt).p / 101325;
    const n = vehicle.stages.length;
    // Crowded engines share one big plume shape, so each gets a slightly longer, softer flame.
    for (const it of this.items) {
      const { e } = it;
      let on = false;
      if (s.th > 0 && e.works && s.phase !== 'ABORT') {
        if (e.owner === 'sm') on = s.stage === n && s.sm;
        else if (e.owner === 'boost') on = s.boosters && s.boosting;
        else on = s.stage === e.owner && s.coreOn;
      }
      it.group.visible = on;
      if (!on) continue;
      const bloom = 1 + 2.6 * (1 - Math.sqrt(pa));
      const th = e.solid ? 1 : Math.max(0.35, s.th);
      const flick = 1 + 0.06 * Math.sin(clock * 47 + e.x * 3 + e.z);
      const len = e.r * (e.solid ? 30 : 22) * th * flick * (0.8 + 0.2 * bloom);
      it.outer.scale.set(e.r * bloom * 1.15, len, e.r * bloom * 1.15);
      it.inner.scale.set(e.r * (0.55 + bloom * 0.2), len * 0.42, e.r * (0.55 + bloom * 0.2));
      it.outer.material.uniforms.time.value = clock;
      it.inner.material.uniforms.time.value = clock + 3;
      it.outer.material.uniforms.power.value = 0.45 + 1.05 * Math.sqrt(pa);
    }
  }
}

// Points that can each have their own size, color and opacity.
export class Puffs {
  constructor(count, additive = false) {
    this.count = count;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(count * 3);
    this.col = new Float32Array(count * 4);
    this.size = new Float32Array(count);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('tint', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.uniforms = { scale: { value: 500 } };
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: `attribute vec4 tint; attribute float size; uniform float scale; varying vec4 vTint; varying float vSeed;
        void main(){ vTint = tint; vSeed = fract(float(gl_VertexID) * .618);
          vec4 mv = modelViewMatrix * vec4(position, 1.);
          gl_PointSize = min(420., size * scale / max(1., -mv.z));
          gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec4 vTint; varying float vSeed; ${NOISE}
        void main(){ vec2 p = gl_PointCoord * 2. - 1.; float d = length(p);
          float n = noise(vec3(p * 3., vSeed * 31.));
          float a = smoothstep(1., .35, d + (n - .5) * .5) * (1. - smoothstep(.7, 1., d)) * vTint.a;
          if (a < .01) discard;
          gl_FragColor = vec4(vTint.rgb * (.78 + .22 * n - .1 * p.y), a); }`,
      transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    }));
    this.points.frustumCulled = false;
    this.n = 0;
  }
  begin(scale) { this.n = 0; this.uniforms.scale.value = scale; }
  add(x, y, z, size, r, g, b, a) {
    const i = this.n;
    if (i >= this.count) return;
    this.n++;
    this.pos.set([x, y, z], i * 3);
    this.col.set([r, g, b, a], i * 4);
    this.size[i] = size;
  }
  commit() {
    const g = this.points.geometry;
    g.setDrawRange(0, this.n);
    this.points.visible = this.n > 0;
    for (const key of ['position', 'tint', 'size']) g.attributes[key].needsUpdate = true;
  }
}

const rand = (i, k = 0) => {
  const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

// Every particle is a pure function of mission time, so pausing, warping and scrubbing all work.
export class Particles {
  constructor() {
    this.smoke = new Puffs(900);
    this.fire = new Puffs(260, true);
    this.group = new THREE.Group();
    this.fire.points.renderOrder = 1;
    this.group.add(this.smoke.points, this.fire.points);
  }

  update(replay, s, { scale, width, height, tail }) {
    const { smoke, fire } = this;
    smoke.begin(scale);
    fire.begin(scale);
    const t = s.clock;
    const v = replay.vehicle;
    const earth = s.body === 'earth';
    const planar = s.theta - W_EFF * s.t;
    const groundY = -s.alt - 1;
    const downrange = s.downrange;

    // Exhaust trail
    if (earth && s.alt < 45000 && replay.padIgnition && t > 0) {
      const solid = v.stages[0].solid || v.boosters?.solid;
      const hydrogen = v.stages[0].cfg.fuel === 'lh2' && !solid;
      const step = 0.14;
      const newest = Math.floor(t / step);
      for (let i = newest; i >= 0 && i > newest - 220; i--) {
        const ti = i * step;
        const rec = replay.samples[replay.index(ti)];
        if (!rec.th || rec.phase === 'ABORT' || ti > replay.destroyedAt || ti > replay.wreckAt) continue;
        const next = replay.samples[Math.min(replay.index(ti) + 1, replay.samples.length - 1)];
        const k = next.t > rec.t ? (ti - rec.t) / (next.t - rec.t) : 0;
        const x = rec.x + (next.x - rec.x) * k;
        const y = rec.y + (next.y - rec.y) * k;
        const r = Math.hypot(x, y);
        const age = t - ti;
        const rel = Math.atan2(y, x) - W_EFF * ti - planar;
        const dx = rel * R_E + tail[0] + age * (2 + 4 * rand(i));
        const dy = Math.max(groundY + 2, r - R_E - s.alt + tail[1] - width * 2.2 - age * 2 + (rand(i, 1) - 0.5) * width);
        const fade = clamp(1 - age / 30, 0, 1) * clamp((45000 - (r - R_E)) / 12000, 0, 1);
        const grey = solid ? 0.86 : 0.72;
        const alpha = fade * (solid ? 0.75 : hydrogen ? 0.12 : 0.4) * clamp(age / 0.1, 0, 1);
        if (alpha > 0.01) smoke.add(dx, dy, (rand(i, 2) - 0.5) * (width + age * 2), width * 1.8 + age * (solid ? 8 : 4.5) + Math.hypot(rec.vx + W_EFF * rec.y, rec.vy - W_EFF * rec.x) * step * 1.5, grey, grey, grey + 0.02, alpha);
      }
    }

    // Billows around the pad
    if (earth && replay.padIgnition && t > -2.5 && t < 70 && s.alt < 6000) {
      const age = t + 2.5;
      for (let i = 0; i < 190; i++) {
        const a = age - i * 0.06;
        if (a < 0) break;
        const ang = rand(i) * Math.PI * 2;
        const out = width + (1 - Math.exp(-a / 5)) * height * (0.35 + 0.8 * rand(i, 1));
        smoke.add(-downrange + Math.cos(ang) * out + a * 1.5, groundY - 5 + rand(i, 2) * 8 + a * (0.4 + rand(i, 3)), Math.sin(ang) * out, width * 2 + Math.sqrt(a) * height * 0.08, 0.9, 0.89, 0.87, 0.5 * clamp(1 - a / 42, 0, 1) * clamp(a * 2, 0, 1));
      }
    }

    // Explosions
    const boom = (at, ox, oy) => {
      const a = t - at;
      if (a < 0 || a > 16) return;
      const R = clamp(height * 0.5, 7, 80);
      for (let i = 0; i < 120; i++) {
        const th = rand(i) * Math.PI * 2;
        const u = rand(i, 1) * 2 - 1;
        const w = Math.sqrt(1 - u * u);
        const speed = R * (0.4 + rand(i, 2));
        const d = (1 - Math.exp(-a * 1.4)) * speed;
        const x = ox + Math.cos(th) * w * d;
        const y = Math.max(earth ? groundY : -1e9, oy + u * d + a * 2);
        const z = Math.sin(th) * w * d;
        if (i < 70) fire.add(x, y, z, R * (0.35 + 0.25 * a), 1, 0.42 * Math.exp(-a * 0.5) + 0.1, 0.04, Math.exp(-a * 0.45) * 0.5);
        smoke.add(x * 1.1 - ox * 0.1, y, z, R * (0.2 + 0.14 * a), 0.22, 0.2, 0.19, clamp((a - 0.4) * 0.2, 0, 0.38) * clamp(1 - a / 16, 0, 1));
      }
      fire.add(ox, oy, 0, R * 4, 1, 0.75, 0.4, Math.exp(-a * 4));
    };
    boom(replay.destroyedAt, 0, 0);
    if (Number.isFinite(replay.wreckAt) && t >= replay.wreckAt) {
      const w = replay.at(replay.wreckAt);
      boom(replay.wreckAt, w.downrange - downrange, w.alt - s.alt);
    }

    // Dust on the Moon, spray at splashdown
    if (!earth && s.th > 0 && s.alt < 120) {
      for (let i = 0; i < 120; i++) {
        const p = (s.t * 0.9 + rand(i)) % 1;
        const ang = rand(i, 1) * Math.PI * 2;
        smoke.add(Math.cos(ang) * (2 + p * 45), groundY + p * 2.5, Math.sin(ang) * (2 + p * 45), 2 + p * 6, 0.55, 0.53, 0.5, (1 - p) * 0.22 * (1 - s.alt / 120));
      }
    }
    const splash = replay.events.find((e) => e.id === 'splash');
    if (splash && t >= splash.t && t < splash.t + 4 && Math.abs(downrange) > 3000) {
      const a = t - splash.t;
      for (let i = 0; i < 90; i++) {
        const ang = rand(i) * Math.PI * 2;
        smoke.add(Math.cos(ang) * (2 + a * 6), groundY + Math.max(0, a * (4 + 6 * rand(i, 1)) - 4.9 * a * a), Math.sin(ang) * (2 + a * 6), 2.2, 0.9, 0.95, 1, 0.6 * (1 - a / 4));
      }
    }
    smoke.commit();
    fire.commit();
  }
}

// Shock-heated plasma around the capsule's heat shield.
export function plasma() {
  const pts = [[0.02, -0.5], [0.7, -0.4], [1.05, -0.05], [1.12, 0.5], [0.85, 1.6], [0.4, 3.2], [0.03, 5]];
  return new THREE.Mesh(lathe(pts, 28), new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, heat: { value: 0 } },
    vertexShader: glowVert,
    fragmentShader: `varying vec3 vN, vV, vP; uniform float time, heat; ${NOISE}
      void main(){ float k = clamp((vP.y + .5) / 5.5, 0., 1.);
        float n = noise(vec3(vP.x * 5., vP.y * 3. - time * 18., vP.z * 5.));
        float e = .35 + .65 * (1. - abs(dot(normalize(vN), normalize(vV))));
        vec3 c = mix(mix(vec3(1., .95, .8), vec3(1., .45, .12), smoothstep(0., .22, k)), vec3(.8, .2, .45), smoothstep(.2, .8, k));
        gl_FragColor = vec4(c, heat * pow(1. - k, 1.5) * n * e * 1.6); }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  }));
}

export function parachutes(d) {
  const g = new THREE.Group();
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 4;
  const c = canvas.getContext('2d');
  for (let i = 0; i < 16; i++) {
    c.fillStyle = i % 2 ? '#f4f1e8' : '#e0502a';
    c.fillRect(i * 8, 0, 8, 4);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const make = (radius, up, out, angle) => {
    const chute = new THREE.Group();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(radius, 24, 8, 0, Math.PI * 2, 0, Math.PI * 0.42), new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, roughness: 1 }));
    dome.position.y = up;
    chute.add(dome);
    const rim = radius * Math.sin(Math.PI * 0.42);
    const rimY = up + radius * Math.cos(Math.PI * 0.42);
    const pts = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      pts.push(new THREE.Vector3(0, 0, 0), new THREE.Vector3(Math.cos(a) * rim, rimY, Math.sin(a) * rim));
    }
    chute.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xdddddd })));
    chute.rotation.set(Math.sin(angle) * out, 0, Math.cos(angle) * out);
    return chute;
  };
  const drogue = make(d * 0.7, d * 3, 0, 0);
  const mains = new THREE.Group();
  for (let i = 0; i < 3; i++) mains.add(make(d * 1.7, d * 4.2, 0.36, (i * Math.PI * 2) / 3 + 0.5));
  g.add(drogue, mains);
  g.userData = { drogue, mains };
  return g;
}

export { NOISE };
