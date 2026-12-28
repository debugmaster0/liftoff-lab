import { analyze } from './analyze.js';
import { findFixes } from './plan.js';
import { sliderEffects } from './effects.js';

/* global COACH_WORKER_SOURCE */

// Test-flies the newest design in a worker. An out-of-date request is simply killed.
export class Coach {
  constructor(receive) {
    this.receive = receive;
    this.id = 0;
    try {
      this.url = URL.createObjectURL(new Blob([COACH_WORKER_SOURCE], { type: 'text/javascript' }));
      this.spawn();
    } catch {
      this.worker = null; // some locked-down browsers refuse workers
    }
  }

  spawn() {
    this.worker?.terminate();
    this.worker = new Worker(this.url);
    this.worker.onmessage = ({ data }) => {
      if (data.id !== this.id) return;
      if (data.kind === 'error') console.error(data.message);
      this.receive(data);
    };
    this.worker.onerror = (e) => {
      e.preventDefault();
      this.worker = null;
    };
    this.used = false;
  }

  cancel() {
    this.id++;
    clearTimeout(this.timer);
  }

  request(design, sel, advise, delay = 110) {
    this.cancel();
    const id = this.id;
    const copy = structuredClone(design);
    this.timer = setTimeout(() => {
      if (this.worker) {
        if (this.used) this.spawn();
        this.used = true;
        this.worker.postMessage({ id, design: copy, sel, advise });
        return;
      }
      const report = analyze(copy);
      this.receive({ id, kind: 'report', report });
      if (!advise) return;
      setTimeout(() => {
        if (id !== this.id) return;
        if (report.status !== 'ok') this.receive({ id, kind: 'fixes', ...findFixes(copy, report) });
        sliderEffects(copy, sel, report, (effect) => this.receive({ id, kind: 'effect', effect }));
      }, 30);
    }, delay);
  }
}
