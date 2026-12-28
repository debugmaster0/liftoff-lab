import * as THREE from 'three';
import { R_E, R_M, LAUNCH, W_E, RAD, D_M } from '../sim/constants.js';
import dayURL from '../assets/earth-day.jpg';
import nightURL from '../assets/earth-night.jpg';
import waterURL from '../assets/earth-water.jpg';
import starsURL from '../assets/stars.jpg';
import moonURL from '../assets/moon.jpg';
import { NOISE } from './effects.js';

export const MM = 1e-6; // the far scene is measured in thousands of kilometres

function geoVector(lat, lon) {
  const a = lat * RAD;
  const o = lon * RAD;
  return new THREE.Vector3(Math.cos(a) * Math.cos(o), Math.sin(a), -Math.cos(a) * Math.sin(o));
}
// The simulation plane on the globe: U through the launch site, V pointing east from it.
export const U = geoVector(LAUNCH.lat, LAUNCH.lon);
export const V = new THREE.Vector3(-Math.sin(LAUNCH.lon * RAD), 0, -Math.cos(LAUNCH.lon * RAD));
const NORMAL = U.clone().cross(V);
export const SUN = U.clone().multiplyScalar(0.72).addScaledVector(V, -0.2).addScaledVector(NORMAL, 0.66).normalize();

export const toGlobe = (x, y) => new THREE.Vector3().addScaledVector(U, x).addScaledVector(V, y);

// Rotation from globe axes into the camera's local frame: +X east, +Y up, +Z out of the orbital plane.
export function localFrame(up) {
  const Y = toGlobe(up[0], up[1]).normalize();
  const X = toGlobe(-up[1], up[0]).normalize();
  const Z = X.clone().cross(Y);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z)).invert();
}

function texture(url, renderer, color = true) {
  const t = new THREE.TextureLoader().load(url);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return t;
}

const worldVert = `
varying vec2 vUv; varying vec3 vW, vN, vP;
void main(){ vUv = uv; vP = normalize(position); vW = (modelMatrix * vec4(position, 1.)).xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;

// Everything far away: Earth, Moon, sky and stars. The spacecraft sits at the origin.
export class World {
  constructor(renderer) {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.0001, 4000);
    this.sun = { value: new THREE.Vector3(1, 0, 0) };

    this.stars = new THREE.Mesh(new THREE.SphereGeometry(2000, 32, 16),
      new THREE.MeshBasicMaterial({ map: texture(starsURL, renderer), side: THREE.BackSide, transparent: true, depthWrite: false, depthTest: false }));
    this.stars.renderOrder = -10;

    this.skyUniforms = { day: { value: 1 }, dens: { value: 1 }, sun: this.sun };
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 24), new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      vertexShader: `varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `varying vec3 vD; uniform float day, dens; uniform vec3 sun;
        void main(){ vec3 d = normalize(vD); float h = max(d.y, 0.);
          vec3 c = mix(vec3(.74, .84, .92), vec3(.16, .38, .66), pow(h, .55));
          c = mix(c, vec3(.04, .1, .25), (1. - dens) * .8) * (.1 + .9 * day);
          float s = max(dot(d, sun), 0.);
          c += vec3(1., .85, .6) * (pow(s, 2600.) * 1.6 + pow(s, 14.) * .07);
          gl_FragColor = vec4(c, dens); }`,
      side: THREE.BackSide, transparent: true, depthWrite: false, depthTest: false,
    }));
    this.sky.renderOrder = -9;

    // Opaque planets must draw after the sky, so they join the transparent queue with alpha 1.
    const R = R_E * MM;
    this.earth = new THREE.Mesh(new THREE.SphereGeometry(R, 256, 128), new THREE.ShaderMaterial({
      uniforms: { dayMap: { value: texture(dayURL, renderer) }, nightMap: { value: texture(nightURL, renderer) }, water: { value: texture(waterURL, renderer, false) }, sun: this.sun },
      vertexShader: worldVert,
      fragmentShader: `varying vec2 vUv; varying vec3 vW, vN, vP; uniform sampler2D dayMap, nightMap, water; uniform vec3 sun; ${NOISE}
        void main(){ vec3 n = normalize(vN), v = normalize(cameraPosition - vW);
          float l = dot(n, sun);
          vec3 c = texture2D(dayMap, vUv).rgb * 1.55;
          vec3 p = vP * 5.;
          p += .7 * vec3(noise(p * 1.7), noise(p * 1.7 + 9.), noise(p * 1.7 + 21.));
          float cl = noise(p) * .5 + noise(p * 2.3) * .25 + noise(p * 5.1) * .15 + noise(p * 13.) * .1 + noise(p * 37.) * .05;
          float cloud = smoothstep(.56, .8, cl) * .8;
          float w = texture2D(water, vUv).r;
          c += w * vec3(1., .85, .6) * pow(max(dot(reflect(-sun, n), v), 0.), 60.) * .55 * (1. - cloud);
          c = mix(c, vec3(.93, .95, .97), cloud);
          float d = smoothstep(-.12, .35, l);
          vec3 night = texture2D(nightMap, vUv).rgb * .85 * (1. - cloud * .7);
          c = mix(night, c * (.3 + .8 * max(l, 0.)), d);
          float rim = pow(1. - max(dot(n, v), 0.), 3.);
          c += vec3(.3, .55, .95) * rim * (.06 + .7 * d);
          gl_FragColor = vec4(c, 1.);
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: true,
    }));

    this.airUniforms = { centre: { value: new THREE.Vector3() }, sun: this.sun, R: { value: R }, show: { value: 1 } };
    this.air = new THREE.Mesh(new THREE.SphereGeometry(R + 0.28, 128, 64), new THREE.ShaderMaterial({
      uniforms: this.airUniforms,
      vertexShader: worldVert,
      fragmentShader: `varying vec3 vW; uniform vec3 centre, sun; uniform float R, show;
        void main(){ vec3 d = normalize(vW - cameraPosition), o = cameraPosition - centre;
          float along = -dot(o, d);
          vec3 p = o + d * max(along, 0.); float h = length(p) - R;
          if (along < 0.) h += .15 * dot(normalize(o), d); // looking up from inside the air
          else if (h < -.006) discard;
          h = max(h, 0.);
          float lit = smoothstep(-.35, .35, dot(normalize(p), sun));
          gl_FragColor = vec4(mix(vec3(.65, .85, 1.), vec3(.15, .4, 1.), min(h / .09, 1.)), exp(-h / .04) * (.08 + .8 * lit) * show); }`,
      side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.air.renderOrder = 2;

    this.moon = new THREE.Mesh(new THREE.SphereGeometry(R_M * MM, 128, 64), new THREE.ShaderMaterial({
      uniforms: { map: { value: texture(moonURL, renderer) }, sun: this.sun },
      vertexShader: worldVert,
      fragmentShader: `varying vec2 vUv; varying vec3 vW, vN, vP; uniform sampler2D map; uniform vec3 sun; ${NOISE}
        float craters(vec3 p){ vec3 i = floor(p), f = fract(p); float r = .2 + .22 * hash(i); float d = length(f - .5) / r;
          return d < 1. ? (d * d - .55) * .5 : (d < 1.3 ? .2 * (1.3 - d) : 0.); }
        void main(){ vec3 n = normalize(vN);
          float k = 1. + craters(vP * 9.) * .5 + craters(vP * 23. + 4.) * .5 + craters(vP * 61. + 9.) * .4 + craters(vP * 170.) * .3 + (noise(vP * 400.) - .5) * .15;
          vec3 c = texture2D(map, vUv).rgb * k;
          gl_FragColor = vec4(c * (.07 + 1.5 * max(dot(n, sun), 0.)), 1.);
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: true,
    }));
    this.scene.add(this.stars, this.sky, this.earth, this.air, this.moon);
  }

  update(s, rot, spin) {
    this.sun.value.copy(SUN).applyQuaternion(rot);
    const ship = toGlobe(s.x, s.y);
    const centre = ship.clone().multiplyScalar(-MM).applyQuaternion(rot);
    this.earth.position.copy(centre);
    this.air.position.copy(centre);
    this.airUniforms.centre.value.copy(centre);
    this.earth.quaternion.copy(rot).multiply(spin);
    this.stars.quaternion.copy(rot);

    const m = s.moon || { x: D_M * -0.5, y: D_M * 0.866 };
    this.moon.position.copy(toGlobe(m.x, m.y).sub(ship).multiplyScalar(MM)).applyQuaternion(rot);
    const mq = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), toGlobe(-m.x, -m.y).normalize());
    this.moon.quaternion.copy(rot).multiply(mq);

    const inAir = s.body === 'earth' && s.alt < 90000;
    const dens = inAir ? Math.exp(-((s.alt / 32000) ** 2)) : 0;
    const day = THREE.MathUtils.smoothstep(this.sun.value.y, -0.2, 0.3);
    this.day = s.body === 'moon' ? Math.max(0.3, day) : day;
    this.skyUniforms.day.value = day;
    this.skyUniforms.dens.value = dens;
    this.sky.visible = dens > 0.01;
    this.stars.material.opacity = 1 - dens * day;
    this.airUniforms.show.value = 1 - dens;
  }

  render(renderer, cam, s) {
    const c = this.camera;
    c.fov = cam.fov;
    c.aspect = cam.aspect;
    c.near = Math.max(2e-5, Math.min(0.05, s.alt * MM * 0.15));
    c.quaternion.copy(cam.quaternion);
    c.position.copy(cam.position).multiplyScalar(MM);
    if (cam.view?.enabled) c.view = { ...cam.view };
    c.updateProjectionMatrix();
    this.sky.position.copy(c.position);
    this.stars.position.copy(c.position);
    this.sky.quaternion.identity();
    renderer.render(this.scene, c);
  }
}

export const earthSpin = (t) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), W_E * t);

// A curved patch of ground under the camera, for when the planet texture would be too blurry.
export class Ground {
  constructor() {
    const rings = 90;
    const geo = new THREE.CircleGeometry(1, 96);
    const pos = [0, 0, 0];
    const idx = [];
    for (let j = 1; j <= rings; j++) {
      const r = 2 * (260000 / 2) ** ((j - 1) / (rings - 1));
      for (let i = 0; i < 96; i++) {
        const a = (i / 96) * Math.PI * 2;
        pos.push(Math.cos(a) * r, 0, Math.sin(a) * r);
        const next = (i + 1) % 96;
        const here = 1 + (j - 1) * 96;
        if (j === 1) idx.push(0, here + next, here + i);
        else idx.push(here - 96 + i, here - 96 + next, here + i, here - 96 + next, here + next, here + i);
      }
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.deleteAttribute('normal');
    geo.deleteAttribute('uv');
    this.uniforms = {
      radius: { value: R_E }, travel: { value: 0 }, sea: { value: 0 }, moon: { value: 0 },
      opacity: { value: 1 }, day: { value: 1 }, height: { value: 0 }, clock: { value: 0 },
    };
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: `uniform float radius; varying vec3 vL, vW;
        void main(){ vec3 p = position; vL = p; p.y -= dot(p.xz, p.xz) / (2. * radius);
          vW = (modelMatrix * vec4(p, 1.)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }`,
      fragmentShader: `varying vec3 vL, vW; uniform float travel, sea, moon, opacity, day, height, clock; ${NOISE}
        float fbm(vec2 p){ return noise(vec3(p, 1.3)) * .55 + noise(vec3(p * 3.1, 4.1)) * .3 + noise(vec3(p * 9.7, 7.7)) * .15; }
        float bowl(vec2 p){ vec2 i = floor(p), f = fract(p); float r = .16 + .24 * hash(vec3(i, 2.)); float d = length(f - .5) / r;
          return d < 1. ? (d * d - .6) * .5 : (d < 1.3 ? .35 * (1.3 - d) : 0.); }
        void main(){
          vec2 p = vec2(vL.x + travel, vL.z); vec3 c;
          float dist = length(vW - cameraPosition);
          if (moon > .5) {
            float k = .42 + .2 * fbm(p * .004) + bowl(p * .004) * .2 + bowl(p * .022 + 3.) * .15 + bowl(p * .11 + 7.) * .12 * exp(-dist / 700.) + bowl(p * .0006) * .3;
            k += (noise(vec3(p * 1.4, 0.)) - .5) * .07 * exp(-dist / 90.);
            c = vec3(k, k * .985, k * .95);
          } else {
            float coast = 520. + (fbm(p.yy * .00025 + 3.) - .5) * 1400. * smoothstep(100., 3000., abs(p.y));
            float water = max(sea, smoothstep(-12., 12., p.x - coast));
            float lagoon = smoothstep(.71, .73, fbm(p * .00035 + 8.)) * smoothstep(300., 900., length(p));
            float f = fbm(p * .004), g = fbm(p * .05);
            vec3 land = mix(vec3(.25, .33, .17), vec3(.4, .41, .26), f);
            land *= .85 + .3 * mix(.5, g, exp(-dist / 2500.));
            land = mix(land, vec3(.8, .75, .6), smoothstep(70., 10., coast - p.x));
            land = mix(land, vec3(.15, .3, .34), lagoon);
            vec3 ocean = mix(vec3(.04, .2, .32), vec3(.1, .36, .42), exp(-max(p.x - coast, 0.) / 900.) * (1. - sea));
            ocean += (noise(vec3(p * .08, clock * .7)) - .5) * .09 * exp(-dist / 1500.);
            c = mix(land, ocean, water);
            float reach = 9000. + sqrt(2. * 6371000. * max(height, 1.)) * .45;
            c = mix(c, vec3(.7, .8, .88), 1. - exp(-dist / reach));
            c *= .1 + .9 * day;
          }
          float a = opacity * (1. - smoothstep(190000., 258000., length(vL)));
          gl_FragColor = vec4(c, a);
        }`,
      transparent: true, depthWrite: true,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -5;
  }

  update(s, y, day, clock) {
    const u = this.uniforms;
    const moon = s.body === 'moon';
    const opacity = moon ? 1 - THREE.MathUtils.smoothstep(s.alt, 6000, 14000) : 1 - THREE.MathUtils.smoothstep(s.alt, 14000, 34000);
    this.mesh.visible = opacity > 0.01;
    this.mesh.position.y = y;
    u.opacity.value = opacity;
    u.moon.value = moon ? 1 : 0;
    u.radius.value = moon ? R_M : R_E;
    u.day.value = day;
    u.height.value = s.alt;
    u.clock.value = clock;
    u.travel.value = moon ? (Math.atan2(s.frame.y, s.frame.x) * R_M) % 50000 : THREE.MathUtils.clamp(s.downrange, -9e5, 9e5);
    u.sea.value = !moon && Math.abs(s.downrange) > 150000 ? 1 : 0;
  }
}
