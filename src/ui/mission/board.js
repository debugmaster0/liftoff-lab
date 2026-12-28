import { R_E, R_M, D_M, HIGH_ALT, STATION_ALT, RAD, MU_E, MU_M } from '../../sim/constants.js';
import { groundPoint } from '../../sim/geo.js';
import { isLunar } from '../../sim/missions.js';
import land from '../../assets/land.json';

const INK = { bg: '#04121d', grid: '#0f3346', land: '#123c4c', coast: '#2f7f92', text: '#8fb3c4', track: '#f4b942', plan: '#6c8795', ship: '#ffffff', target: '#6fd3e8' };

function fit(canvas) {
  const dpr = Math.min(2, devicePixelRatio);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return null;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const c = canvas.getContext('2d');
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.fillStyle = INK.bg;
  c.fillRect(0, 0, w, h);
  c.font = '11px "B612 Mono", monospace';
  return { c, w, h };
}

// The big screens at the front of mission control.
export class Board {
  constructor(replay) {
    this.replay = replay;
    const track = [];
    let last = null;
    for (const s of replay.samples) {
      const theta = Math.atan2(s.y, s.x);
      if (last && Math.hypot(s.x - last.x, s.y - last.y) < 60000 && s !== replay.samples[replay.samples.length - 1]) continue;
      track.push({ t: s.t, x: s.x, y: s.y, geo: groundPoint(theta, s.t) });
      last = s;
    }
    this.track = track;
    const { target } = replay.result.design.mission;
    this.target = target;
    const reached = Math.max(...track.map((p) => Math.hypot(p.x, p.y)));
    this.reach = isLunar(target) && replay.result.phase !== null ? Math.max(D_M, Math.min(reached, 8e8))
      : target === 'high' && reached > R_E + 2e6 ? Math.max(R_E + HIGH_ALT, reached)
        : Math.min(Math.max(R_E + 1.2e6, reached), 8e8);
  }

  world(canvas, s) {
    const f = fit(canvas);
    if (!f) return;
    const { c, w, h } = f;
    const X = (lon) => ((lon + 180) / 360) * w;
    const Y = (lat) => ((90 - lat) / 180) * h;
    if (!this.base || this.base.w !== w || this.base.h !== h) {
      const path = new Path2D();
      for (const ring of land) {
        // Unwrap rings that cross the date line, then draw them on both edges of the map.
        const lons = [ring[0]];
        for (let i = 2; i < ring.length; i += 2) {
          let lon = ring[i];
          const prev = lons[lons.length - 1];
          while (lon - prev > 180) lon -= 360;
          while (lon - prev < -180) lon += 360;
          lons.push(lon);
        }
        const polar = Math.abs(lons[lons.length - 1] - lons[0]) > 180; // Antarctica circles the pole
        for (const shift of [-360, 0, 360]) {
          if (shift && !polar && Math.max(...lons) + shift < -180) continue;
          if (shift && !polar && Math.min(...lons) + shift > 180) continue;
          lons.forEach((lon, i) => (i ? path.lineTo(X(lon + shift), Y(ring[i * 2 + 1])) : path.moveTo(X(lon + shift), Y(ring[1]))));
          if (polar) {
            path.lineTo(X(lons[lons.length - 1] + shift), Y(-90));
            path.lineTo(X(lons[0] + shift), Y(-90));
          }
          path.closePath();
        }
      }
      this.base = { w, h, path };
    }
    c.strokeStyle = INK.grid;
    c.beginPath();
    for (let lon = -180; lon <= 180; lon += 30) { c.moveTo(X(lon), 0); c.lineTo(X(lon), h); }
    for (let lat = -60; lat <= 60; lat += 30) { c.moveTo(0, Y(lat)); c.lineTo(w, Y(lat)); }
    c.stroke();
    c.fillStyle = INK.land;
    c.fill(this.base.path, 'evenodd');
    c.strokeStyle = INK.coast;
    c.lineWidth = 0.7;
    c.stroke(this.base.path);

    const line = (from, to, color, width) => {
      c.strokeStyle = color;
      c.lineWidth = width;
      c.beginPath();
      let prev = null;
      for (const p of this.track) {
        if (p.t < from || p.t > to) continue;
        const { lat, lon } = p.geo;
        if (!prev || Math.abs(lon - prev) > 120) c.moveTo(X(lon), Y(lat)); else c.lineTo(X(lon), Y(lat));
        prev = lon;
      }
      c.stroke();
    };
    // Only the last few orbits, or the map fills with spaghetti.
    line(s.t - 17000, s.t, INK.track, 1.6);

    c.strokeStyle = INK.target;
    c.lineWidth = 1;
    c.strokeRect(X(-80.6) - 3, Y(28.5) - 3, 6, 6);
    if (this.target === 'station') {
      const { a0, n } = this.replay.result.station;
      const g = groundPoint(a0 + n * s.t, s.t);
      c.fillStyle = INK.target;
      c.fillRect(X(g.lon) - 3, Y(g.lat) - 3, 6, 6);
      c.fillText('STATION', X(g.lon) + 6, Y(g.lat) - 4);
    }
    const x = X(s.geo.lon);
    const y = Y(s.geo.lat);
    c.strokeStyle = INK.ship;
    c.beginPath();
    c.moveTo(x - 9, y); c.lineTo(x + 9, y); c.moveTo(x, y - 9); c.lineTo(x, y + 9);
    c.stroke();
    c.beginPath();
    c.arc(x, y, 4, 0, Math.PI * 2);
    c.stroke();
  }

  orbit(canvas, s) {
    const f = fit(canvas);
    if (!f) return;
    const { c, w, h } = f;
    const nearMoon = s.body === 'moon' && s.alt < 15e6;
    // Stay zoomed on Earth until the departure burn stretches the orbit.
    const parked = s.body === 'earth' && s.alt < 2.5e6 && s.el.ra < R_E + 3e6;
    const reach = nearMoon ? Math.max(R_M * 2.1, Math.min(16e6, (s.alt + R_M) * 1.15))
      : (parked ? Math.min(this.reach, R_E + 1.2e6) : this.reach) * 1.12;
    const k = Math.min(w, h) / 2 / reach;
    // Launch site at twelve o'clock, flying clockwise toward the east.
    const X = (x, y) => w / 2 + y * k;
    const Y = (x) => h / 2 - x * k;
    const moon = this.replay.result.phase !== null ? s.moon : null;
    const ox = nearMoon ? moon.x : 0;
    const oy = nearMoon ? moon.y : 0;
    const circle = (x, y, r) => {
      c.beginPath();
      c.arc(X(x, y), Y(x, y), Math.max(2, r * k), 0, Math.PI * 2);
    };
    c.strokeStyle = INK.grid;
    c.beginPath();
    c.moveTo(0, h / 2); c.lineTo(w, h / 2); c.moveTo(w / 2, 0); c.lineTo(w / 2, h);
    c.stroke();

    if (!nearMoon) {
      c.setLineDash([2, 4]);
      c.strokeStyle = INK.target;
      const goal = { high: R_E + HIGH_ALT, station: R_E + STATION_ALT, leo: R_E + 200000, hop: R_E + 100000 }[this.target] || D_M;
      if (goal < reach * 1.05) { circle(0, 0, goal); c.stroke(); }
      c.setLineDash([]);
      circle(0, 0, R_E);
      c.fillStyle = '#0e3b5c';
      c.fill();
      c.strokeStyle = INK.coast;
      c.stroke();
      if (moon && this.reach >= D_M) {
        circle(moon.x, moon.y, R_M);
        c.fillStyle = '#9a9a95';
        c.fill();
        c.fillStyle = INK.text;
        c.fillText('MOON', X(moon.x, moon.y) + 7, Y(moon.x, moon.y) + 3);
      }
      if (this.target === 'station') {
        const { a0, n, r } = this.replay.result.station;
        const a = a0 + n * s.t;
        c.fillStyle = INK.target;
        c.fillRect(X(r * Math.cos(a), r * Math.sin(a)) - 3, Y(r * Math.cos(a), r * Math.sin(a)) - 3, 6, 6);
      }
      c.strokeStyle = INK.track;
      c.lineWidth = 1.5;
      c.beginPath();
      let pen = false;
      for (const p of this.track) {
        if (p.t > s.t) break;
        if (p.t < s.t - 6000 && reach < 2e7) continue;
        if (!pen) c.moveTo(X(p.x, p.y), Y(p.x, p.y)); else c.lineTo(X(p.x, p.y), Y(p.x, p.y));
        pen = true;
      }
      if (pen) c.lineTo(X(s.x, s.y), Y(s.x, s.y));
      c.stroke();
    } else {
      circle(0, 0, R_M);
      c.fillStyle = '#555652';
      c.fill();
      c.strokeStyle = '#a6a7a2';
      c.stroke();
    }

    this.conic(c, s.frame, nearMoon || s.body === 'earth' ? (nearMoon ? MU_M : MU_E) : null, nearMoon ? R_M : R_E, X, Y);
    const px = s.x - ox;
    const py = s.y - oy;
    c.fillStyle = INK.ship;
    c.beginPath();
    c.arc(X(px, py), Y(px, py), 3.5, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = INK.text;
    c.fillText(nearMoon ? 'MOON FRAME' : 'EARTH FRAME', 8, 15);
    c.fillText('-- current orbit', 8, h - 8);
  }

  // The orbit the craft would follow if the engines stayed off.
  conic(c, f, mu, radius, X, Y) {
    if (!mu) return;
    const r = Math.hypot(f.x, f.y);
    const h = f.x * f.vy - f.y * f.vx;
    if (Math.abs(h) < 1e6) return;
    const k = f.vx * f.vx + f.vy * f.vy - mu / r;
    const rv = f.x * f.vx + f.y * f.vy;
    const ex = (k * f.x - rv * f.vx) / mu;
    const ey = (k * f.y - rv * f.vy) / mu;
    const e = Math.hypot(ex, ey);
    if (e >= 0.995) return;
    const w = Math.atan2(ey, ex);
    const p = (h * h) / mu;
    c.strokeStyle = INK.plan;
    c.lineWidth = 1;
    c.setLineDash([4, 4]);
    c.beginPath();
    let pen = false;
    for (let a = 0; a <= 360; a += 2) {
      const th = w + a * RAD;
      const R = p / (1 + e * Math.cos(a * RAD));
      if (R < radius) { pen = false; continue; }
      const x = R * Math.cos(th);
      const y = R * Math.sin(th);
      if (pen) c.lineTo(X(x, y), Y(x, y)); else c.moveTo(X(x, y), Y(x, y));
      pen = true;
    }
    c.stroke();
    c.setLineDash([]);
  }
}
