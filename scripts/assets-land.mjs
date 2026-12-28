// Coastlines for the mission-control world map.
import { readFileSync, writeFileSync } from 'node:fs';
import { feature } from 'topojson-client';

const topo = JSON.parse(readFileSync(new URL('../node_modules/world-atlas/land-110m.json', import.meta.url)));
const geo = feature(topo, topo.objects.land);
const rings = (geo.features || [geo]).flatMap(({ geometry: g }) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).flat());
const flat = rings.map((r) => r.flatMap(([x, y]) => [+x.toFixed(1), +y.toFixed(1)]));
writeFileSync(new URL('../src/assets/land.json', import.meta.url), JSON.stringify(flat));
