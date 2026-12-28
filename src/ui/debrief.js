import { MISSIONS, requiredDv } from '../sim/missions.js';
import { CHALLENGES } from '../sim/presets.js';
import { W_EFF } from '../sim/constants.js';
import { lesson } from '../sim/lessons.js';
import { analyze } from '../coach/analyze.js';
import { spendRows } from './budget.js';
import { store } from './store.js';
import { modal } from './dialogs.js';
import { lineChart } from './charts.js';
import { esc, num, mass, missionClock } from './dom.js';

export function openReport(result, app, { replay }) {
  const { outcome, design, vehicle: v, max } = result;
  const m = MISSIONS[design.mission.target];
  const why = lesson(outcome.cause);
  const extra = lesson(outcome.secondary);
  const high = store.level === 'high';

  let solved = null;
  if (outcome.success) {
    const id = design.mission.target;
    store.badges[id] = Math.max(store.badges[id] || 0, outcome.stars);
    const c = CHALLENGES.find((x) => x.id === store.challenge);
    // A repair only counts if it still flies the job's mission.
    if (c && c.design().mission.target === id && (design.mission.goHome || !c.design().mission.goHome)) {
      store.solved[c.id] = true;
      solved = c;
    }
    store.persist();
  }

  store.attempted = store.challenge;
  // An abort is the player's call, so there is nothing to account for.
  const account = outcome.cause?.code === 'abort' ? null : analyze(design);
  const safe = outcome.safe && !outcome.pad;
  const headline = outcome.success ? 'Mission success' : outcome.achieved ? 'Partial success' : outcome.pad ? 'Launch scrubbed' : safe ? 'Mission failed, safe landing' : 'Mission failed';
  const tone = outcome.success ? 'good' : outcome.achieved || safe ? 'warn' : 'bad';
  const goals = [
    [outcome.achieved, `Reached the target: ${m.name.toLowerCase()}`],
    [outcome.stars >= 2, design.mission.goHome || design.mission.target === 'hop' ? 'Came home safely' : 'Finished in one piece'],
    [v.cost <= m.budget * (design.mission.goHome ? 1.5 : 1), `On budget, $${num(v.cost)} M of $${num(m.budget * (design.mission.goHome ? 1.5 : 1))} M`],
  ];
  const apex = result.samples.reduce((best, s) => Math.max(best, Math.hypot(s.x, s.y) - 6371000), 0);
  const speed = result.samples.reduce((best, s) => Math.max(best, Math.hypot(s.vx, s.vy)), 0);
  const facts = [
    ['Where it ended up', outcome.where],
    ['Flight time', missionClock(result.duration).slice(2)],
    ['Farthest from Earth', `${num(apex / 1000, apex < 100000 ? 1 : 0)} km`],
    ['Top speed, seen from space', `${num(speed)} m/s`],
    ['Your fuel bought', `${num(v.dv)} m/s`],
    ['Mission cost', account?.measured ? `${num(account.need)} m/s` : `about ${num(requiredDv(design.mission))} m/s`],
    ...(account?.measured || account?.short ? [[account.short ? 'Short by' : 'To spare', `${account.short && !account.measured ? 'at least ' : ''}${num(account.short || Math.max(0, account.margin))} m/s`]] : []),
    ['Max-Q and limit', `${num(max.q / 1000, 1)} / ${num(v.qLimit / 1000)} kPa`],
    ['Peak g-force', `${num(max.g, 1)} g`],
    ...(max.hf > 2 ? [['Peak heat and limit', `${num(max.hf)} / ${v.payload.shieldFlux} W/cm²`], ['Heat soaked and limit', `${num(max.load, 1)} / ${num(v.payload.shieldLoad, 1)} kJ/cm²`]] : []),
    ['Payload share of liftoff', `${num((100 * v.payload.mass) / v.mass, 1)}% of ${mass(v.mass)}`],
  ];

  const d = modal(`
    <header class="report-head ${tone}">
      <p>Flight report · ${esc(design.name)}</p>
      <h2>${headline}</h2>
      <p class="where">${esc(outcome.where)}</p>
      <div class="big-stars" aria-label="${outcome.stars} of 3 stars">${[0, 1, 2].map((i) => `<b class="${i < outcome.stars ? 'on' : ''}">★</b>`).join('')}</div>
    </header>
    <div class="report-body">
      <section class="report-main">
        ${solved ? `<div class="fixed-banner">✓ Repair complete: <b>${esc(solved.title)}</b>. You used ${esc(solved.learn.toLowerCase().replace('newton', 'Newton'))}.</div>` : ''}
        ${why ? `
          <div class="why">
            <h3>${esc(why.title)}</h3>
            <p>${esc(why.why)}</p>
            ${high && why.deep ? `<p class="deep">${esc(why.deep)}</p>` : ''}
            <p class="fix"><b>Try this:</b> ${esc(why.fix)}</p>
            <button class="btn primary" data-fix="${why.sel}">Fix it in the hangar</button>
            ${extra ? `<p class="also"><b>Then, on the way down:</b> ${esc(extra.why)}</p>` : ''}
          </div>` : `
          <div class="why success"><h3>Why it worked</h3><p>${esc(m.idea)}</p>
            <p class="fix"><b>Next:</b> can you do it lighter or cheaper? Or try carrying more cargo until it breaks.</p></div>`}
        <ul class="goals">${goals.map(([ok, text]) => `<li class="${ok ? 'ok' : ''}"><b>${ok ? '✓' : '○'}</b>${esc(text)}</li>`).join('')}</ul>
        ${account?.measured ? `<details class="report-spends" ${account.short ? 'open' : ''}><summary>Where the delta-v went${account.short ? ', including what was missing' : ''}</summary>${spendRows(account)}</details>` : ''}
        <dl class="facts">${facts.map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>
      </section>
      <section class="report-charts"><h3>The first ${result.duration > 640 ? 'ten minutes' : 'part'} of the flight</h3><div data-c="alt"></div><div data-c="speed"></div><div data-c="g"></div></section>
    </div>
    <footer class="report-foot"><button class="btn" data-replay>Watch again</button><button class="btn" data-csv>Download flight data</button><button class="btn" data-home>Pick another mission</button><button class="btn primary" data-fix="">Back to hangar</button></footer>`, 'report');

  const early = result.samples.filter((s) => s.t <= 640);
  const keep = early.filter((_, i) => i % Math.ceil(early.length / 240) === 0 || i === early.length - 1);
  if (keep.length > 1) {
    const chart = (key, title, unit, get, mark) => lineChart(d.querySelector(`[data-c="${key}"]`), { title, unit, xUnit: 's', points: keep.map((s) => [s.t, get(s)]), height: 132, mark });
    const sep = result.events.find((e) => e.id === 'stage-sep' && e.t <= 640);
    chart('alt', 'Altitude', 'km', (s) => (Math.hypot(s.x, s.y) - 6371000) / 1000, sep && { x: sep.t, label: 'separation' });
    chart('speed', 'Speed', 'm/s', (s) => Math.hypot(s.vx + W_EFF * s.y, s.vy - W_EFF * s.x));
    chart('g', 'G-force felt', 'g', (s) => s.g);
  }

  d.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.fix !== undefined) {
      d.close();
      app.build(b.dataset.fix || undefined);
    }
    if (b.dataset.replay !== undefined) {
      d.close();
      replay();
    }
    if (b.dataset.home !== undefined) {
      d.close();
      app.home();
    }
    if (b.dataset.csv !== undefined) downloadCSV(result);
  });
  return d;
}

function downloadCSV(result) {
  const head = ['time_s', 'x_m', 'y_m', 'vx_m_s', 'vy_m_s', 'mass_kg', 'thrust_N', 'g_load', 'dynamic_pressure_Pa', 'heat_flux_W_cm2', 'phase'];
  const rows = result.samples.map((s) => [s.t, s.x, s.y, s.vx, s.vy, s.m, s.th ? s.thrust : 0, s.g, s.q, s.hf].map((n) => +n.toPrecision(8)).concat(s.phase).join(','));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([[head.join(','), ...rows].join('\n')], { type: 'text/csv' }));
  a.download = `${result.design.name.replace(/[^\w-]+/g, '-') || 'rocket'}-flight.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
