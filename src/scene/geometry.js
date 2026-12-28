import * as THREE from 'three';

// A body of revolution around Y from [radius, y] pairs.
export function lathe(points, segments = 40) {
  return new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(Math.max(1e-4, r), y)), segments);
}

export function noseProfile(kind, radius, length, n = 18) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const x = i / n; // 0 at the tip
    let r;
    if (kind === 'cone') r = x;
    else if (kind === 'dome') r = Math.sqrt(Math.max(0, 1 - (1 - x) ** 2));
    else if (kind === 'flat') r = i === 0 ? 0 : 0.93 + 0.07 * x;
    else if (kind === 'haack') {
      const th = Math.acos(1 - 2 * x);
      r = Math.sqrt(Math.max(0, (th - Math.sin(2 * th) / 2) / Math.PI));
    } else {
      const f = length / radius;
      const rho = (1 + f * f) / 2;
      r = Math.sqrt(Math.max(0, rho * rho - (f - x * f) ** 2)) + 1 - rho;
    }
    pts.push([r * radius, length * (1 - x)]);
  }
  return pts.reverse(); // bottom to tip
}

// Engine centres, using the usual ring layouts.
export function engineLayout(n, spacing, maxRadius) {
  const pts = [];
  if (n === 1) return [[0, 0]];
  const rings = n <= 4 ? [n] : n <= 6 ? [1, n - 1] : n <= 9 ? [1, n - 1] : n <= 19 ? [1, Math.min(6, Math.floor((n - 1) / 2)), n - 1 - Math.min(6, Math.floor((n - 1) / 2))] : [3, 10, n - 13];
  const outer = Math.max(...rings);
  let r = Math.min(maxRadius, Math.max(spacing / 2 / Math.sin(Math.PI / Math.max(2, outer)), spacing * (rings.length - (rings[0] === 1 ? 1 : 0.4))));
  if (r < spacing * 0.55) r = spacing * 0.55;
  rings.forEach((count, i) => {
    if (!count) return;
    if (count === 1) { pts.push([0, 0]); return; }
    const first = rings[0] === 1 ? 0 : -0.6;
    const radius = rings.length === 1 ? r : (r * (i - first)) / (rings.length - 1 - first);
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2 + (i % 2) * 0.2;
      pts.push([Math.cos(a) * radius, Math.sin(a) * radius]);
    }
  });
  return pts;
}

export function dispose(root) {
  root.traverse((o) => {
    o.geometry?.dispose();
    for (const m of [].concat(o.material || [])) {
      if (m.map && !m.map.userData.shared) m.map.dispose();
      m.dispose();
    }
  });
}
