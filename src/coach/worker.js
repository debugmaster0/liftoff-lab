import { analyze } from './analyze.js';
import { findFixes } from './plan.js';
import { sliderEffects } from './effects.js';

// Off the main thread, so test flights never make a slider stutter.
self.onmessage = ({ data: { id, design, sel, advise } }) => {
  try {
    const report = analyze(design);
    self.postMessage({ id, kind: 'report', report });
    if (!advise) return;
    if (report.status !== 'ok') {
      const { singles, plan, solved } = findFixes(design, report);
      self.postMessage({ id, kind: 'fixes', singles, plan, solved });
    }
    sliderEffects(design, sel, report, (effect) => self.postMessage({ id, kind: 'effect', effect }));
  } catch (e) {
    self.postMessage({ id, kind: 'error', message: String(e?.stack || e) });
  }
};
