import { buildVehicle } from '../sim/vehicle.js';
import { analyze } from './analyze.js';
import { remedies } from './remedies.js';

const WIDTH = 2; // how many partial fixes to keep exploring
const DEPTH = 7;
const FLIGHTS = 260;
const TIME_LIMIT = 5000; // ms

function score(r) {
  if (r.status === 'ok') return 1e6 + r.stars * 1000 - r.cost;
  const measuredShort = r.status === 'short' && r.measured;
  return (r.achieved ? 20000 : 0) + r.progress * 1500
    + (measuredShort ? 9000 - r.short * 2 : Math.min(0, r.margin) * 0.5)
    + Math.min(1.3, r.twr) * 2000;
}

// Searches for changes that make the rocket work, flying every candidate.
export function findFixes(design, report) {
  if (report.status === 'ok') return { singles: [], plan: [], solved: true };
  let beam = [{ design, report, steps: [] }];
  let singles = [];
  let flown = 0;
  const deadline = Date.now() + TIME_LIMIT;
  let best = null;
  const tried = new Set([JSON.stringify(design)]);
  for (let depth = 0; depth < DEPTH && flown < FLIGHTS && Date.now() < deadline; depth++) {
    const next = [];
    for (const node of beam) {
      for (const r of remedies(node.design, node.report)) {
        if (flown >= FLIGHTS || Date.now() > deadline) break;
        const d = structuredClone(node.design);
        r.apply(d);
        const key = JSON.stringify(d);
        if (tried.has(key)) continue;
        tried.add(key);
        flown++;
        const before = node.report;
        const after = analyze(d);
        const step = {
          text: r.text, sel: r.sel, design: d, ok: after.status === 'ok',
          gain: buildVehicle(d).dv - buildVehicle(node.design).dv,
          was: before.lesson?.title,
        };
        next.push({ design: d, report: after, steps: [...node.steps, step], score: score(after), step, order: next.length });
      }
    }
    if (!next.length) break;
    next.sort((a, b) => b.score - a.score);
    if (depth === 0) {
      // Offer the mildest changes first.
      singles = next.filter((n) => n.step.ok).sort((a, b) => a.order - b.order).slice(0, 4).map((n) => n.step);
      if (singles.length) return { singles, plan: [], solved: true };
    }
    best = next[0];
    if (best.report.status === 'ok') return { singles, plan: best.steps, solved: true };
    beam = next.slice(0, WIDTH);
  }
  return { singles, plan: best ? best.steps.slice(0, 3) : [], solved: false };
}
